import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { CATEGORIES, DEMO_USERS } from "./constants";

const BUSY_TIMEOUT_MS = 10_000;

const globalForDb = globalThis as typeof globalThis & {
  inventoryDb?: Database.Database;
  inventoryDbInitialized?: boolean;
};

const schema = `
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      initials TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS categories (
      name TEXT PRIMARY KEY COLLATE NOCASE CHECK(length(name) BETWEEN 1 AND 40),
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id TEXT NOT NULL REFERENCES users(id),
      name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
      category TEXT NOT NULL,
      location TEXT CHECK(location IS NULL OR length(location) <= 120),
      description TEXT CHECK(description IS NULL OR length(description) <= 2000),
      image_path TEXT,
      borrower_id TEXT REFERENCES users(id),
      checked_out_at TEXT,
      due_at TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      CHECK((borrower_id IS NULL AND checked_out_at IS NULL) OR (borrower_id IS NOT NULL AND checked_out_at IS NOT NULL))
    );
    CREATE TABLE IF NOT EXISTS checkout_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      requester_id TEXT NOT NULL REFERENCES users(id),
      status TEXT NOT NULL CHECK(status IN ('pending','approved','declined','cancelled')),
      expected_checkout_version INTEGER NOT NULL DEFAULT 1,
      due_at TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      reviewed_at TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uniq_pending_request
      ON checkout_requests(item_id, requester_id) WHERE status = 'pending';
    CREATE INDEX IF NOT EXISTS idx_items_owner ON items(owner_id);
    CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);
    CREATE INDEX IF NOT EXISTS idx_items_borrower ON items(borrower_id);
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES users(id),
      type TEXT NOT NULL,
      message TEXT NOT NULL,
      item_id INTEGER REFERENCES items(id) ON DELETE SET NULL,
      request_id INTEGER REFERENCES checkout_requests(id) ON DELETE SET NULL,
      read_at TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, read_at);
`;

type Migration = {
  version: number;
  migrate: (database: Database.Database) => void;
};

const migrations: Migration[] = [
  {
    version: 1,
    migrate(database) {
      const columns = database.prepare("PRAGMA table_info(items)").all() as Array<{ name: string }>;
      if (!columns.some((column) => column.name === "version")) {
        database.exec("ALTER TABLE items ADD COLUMN version INTEGER NOT NULL DEFAULT 1");
      }

      const migratedColumns = database.prepare("PRAGMA table_info(items)").all() as Array<{ name: string }>;
      if (!migratedColumns.some((column) => column.name === "version")) {
        throw new Error("Migration 1 did not add the items.version column");
      }
    },
  },
  {
    version: 2,
    migrate(database) {
      const insertCategory = database.prepare("INSERT OR IGNORE INTO categories(name) VALUES (?)");
      CATEGORIES.forEach((category) => insertCategory.run(category));
      database.exec(`
        INSERT OR IGNORE INTO categories(name)
        SELECT DISTINCT trim(category) FROM items WHERE trim(category) <> ''
      `);

      const seededCategories = database.prepare("SELECT name FROM categories").all() as Array<{ name: string }>;
      const names = new Set(seededCategories.map((category) => category.name.toLocaleLowerCase()));
      const missing = CATEGORIES.filter((category) => !names.has(category.toLocaleLowerCase()));
      if (missing.length > 0) {
        throw new Error(`Migration 2 did not initialize categories: ${missing.join(", ")}`);
      }
    },
  },
  {
    version: 3,
    migrate(database) {
      database.exec(`
        CREATE TABLE IF NOT EXISTS item_comments (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
          author_id TEXT NOT NULL REFERENCES users(id),
          body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 1000),
          kind TEXT NOT NULL CHECK(kind IN ('comment', 'return')),
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
        );
        CREATE INDEX IF NOT EXISTS idx_item_comments_item
          ON item_comments(item_id, created_at, id);
      `);

      const table = database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='item_comments'").get();
      const index = database.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_item_comments_item'").get();
      if (!table || !index) {
        throw new Error("Migration 3 did not create the item comments table and index");
      }
    },
  },
];

function seedDemoData(database: Database.Database) {
  const count = database.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number };
  const insertUser = database.prepare("INSERT OR IGNORE INTO users(id,name,initials) VALUES (?,?,?)");
  DEMO_USERS.forEach((user) => insertUser.run(user.id, user.name, user.initials));

  if (count.count === 0) {
    const seedItem = database.prepare(`
      INSERT INTO items(owner_id,name,category,location,description,image_path,borrower_id,checked_out_at,due_at)
      VALUES (@owner_id,@name,@category,@location,@description,NULL,@borrower_id,@checked_out_at,@due_at)
    `);
    const items = [
      ["lewis","The Left Hand of Darkness","Books","Library shelf","A vintage 1969 paperback edition.",null,null,null],
      ["lewis","Claw Hammer","Tools","Garage pegboard","16 oz hammer with a hickory handle.",null,null,null],
      ["lewis","Ryobi Table Saw","Tools","Garage - lower bay","Portable table saw with fence and blade guard.",null,null,null],
      ["lewis","Six-Foot Folding Table","Furniture","Garage rafters","Commercial-grade folding table for events.", "fornadel","2026-12-20T16:00:00.000Z","2026-12-27T17:00:00.000Z"],
      ["fornadel","Nine-Inch Serving Platter","Kitchen & Dining","China cabinet","Blue-glazed stoneware serving platter.","lewis","2026-12-18T14:30:00.000Z","2026-12-25T14:30:00.000Z"],
      ["fornadel","Cast Iron Skillet","Kitchen & Dining","Kitchen - pot rack","12-inch preseasoned skillet.","lewis","2026-12-22T18:00:00.000Z","2027-01-05T18:00:00.000Z"],
      ["fornadel","20-inch Box Fan","Appliances","Hall closet","Three-speed fan, stored in the original box.",null,null,null],
      ["lewis","Bluetooth Speaker","Electronics","Office cabinet","Weather-resistant small speaker with USB-C charging.",null,null,null],
      ["fornadel","Cordless Leaf Blower","Outdoor & Garden","Garden shed","Battery-powered blower; battery is stored with it.",null,null,null],
      ["lewis","Camping Cookset","Outdoor & Garden","Garage - camping bins","Nested pots, pan, and mugs for two.",null,null,null],
      ["fornadel","Board Game Box","Sports & Recreation","Den - low shelf","Collection of Catan, Ticket to Ride, and Pandemic.",null,null,null],
      ["lewis","Vacuum Sealer","Appliances","Kitchen drawer","Compact sealer with spare rolls in the box.",null,null,null],
      ["fornadel","Framed Landscape Print","Home Decor","Guest room closet","18 x 24 inch framed mountain landscape.",null,null,null],
      ["lewis","Shop Vacuum","Cleaning","Garage utility closet","Wet/dry vacuum with hose and crevice attachments.",null,null,null],
      ["fornadel","Clear Storage Bins","Storage","Attic - west bay","Set of six stackable 27-gallon bins.",null,null,null],
      ["lewis","Other Projector","Electronics","Office closet","Compact projector for movie nights and presentations.",null,null,null],
    ] as const;

    items.forEach((item) => {
      seedItem.run({
        owner_id: item[0],
        name: item[1],
        category: CATEGORIES.includes(item[2] as never) ? item[2] : "Other",
        location: item[3],
        description: item[4],
        borrower_id: item[5] || null,
        checked_out_at: item[6] || null,
        due_at: item[7] || null,
      });
    });
  }

  const checkedOut = database.prepare(`
    SELECT i.id, i.borrower_id, i.name, i.due_at
    FROM items i WHERE i.borrower_id IS NOT NULL AND i.due_at IS NOT NULL
  `).all() as Array<{ id: number; borrower_id: string; name: string; due_at: string }>;
  const insertReminder = database.prepare(`
    INSERT INTO notifications(user_id,type,message,item_id,read_at)
    SELECT ?, 'due_reminder', ?, ?, NULL
    WHERE NOT EXISTS (
      SELECT 1 FROM notifications WHERE user_id=? AND item_id=? AND type='due_reminder'
    )
  `);
  checkedOut.forEach((item) => {
    insertReminder.run(
      item.borrower_id,
      `Return reminder: ${item.name} is due.`,
      item.id,
      item.borrower_id,
      item.id,
    );
  });
}

/**
 * Runs schema creation, migrations, and seed setup under one SQLite write lock.
 * The immediate transaction serializes startup across processes/Next workers.
 */
export function initializeDatabase(database: Database.Database) {
  database.pragma(`busy_timeout = ${BUSY_TIMEOUT_MS}`);
  database.pragma("foreign_keys = ON");

  const initialize = database.transaction(() => {
    database.exec(schema);
    database.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      )
    `);
    for (const migration of migrations) {
      const applied = database
        .prepare("SELECT 1 FROM schema_migrations WHERE version = ?")
        .get(migration.version);

      if (!applied) {
        migration.migrate(database);
        database
          .prepare("INSERT INTO schema_migrations(version) VALUES (?)")
          .run(migration.version);
      } else if (migration.version === 1) {
        const columns = database.prepare("PRAGMA table_info(items)").all() as Array<{ name: string }>;
        if (!columns.some((column) => column.name === "version")) {
          throw new Error("Migration 1 is recorded, but items.version is missing");
        }
      }
    }

    seedDemoData(database);
  });

  initialize.immediate();
}

function getDatabase() {
  if (!globalForDb.inventoryDb) {
    const dataDir = process.env.DATA_DIR || path.join(process.cwd(), "data");
    fs.mkdirSync(dataDir, { recursive: true });
    const dbPath = process.env.DATABASE_PATH || path.join(dataDir, "inventory.db");
    globalForDb.inventoryDb = new Database(dbPath, {
      timeout: BUSY_TIMEOUT_MS,
      verbose: process.env.SQL_VERBOSE === "1" ? console.log : undefined,
    });
  }

  if (!globalForDb.inventoryDbInitialized) {
    initializeDatabase(globalForDb.inventoryDb);
    globalForDb.inventoryDbInitialized = true;
  }

  return globalForDb.inventoryDb;
}

// Keep route imports side-effect-free during Next.js build and prerender analysis.
// The first actual database operation initializes and migrates the persistent DB.
export const db = new Proxy({} as Database.Database, {
  get(_target, property) {
    const database = getDatabase();
    const value = Reflect.get(database, property, database) as unknown;
    return typeof value === "function" ? value.bind(database) : value;
  },
});
