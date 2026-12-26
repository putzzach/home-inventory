import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import Database from "better-sqlite3";
import { initializeDatabase } from "../src/lib/db";
import { addCategory, removeCategory } from "../src/lib/categories";
import { ApiError } from "../src/lib/api";
import { addItemComment, listItemComments, returnItemWithComment } from "../src/lib/item-comments";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(),"home-inventory-test-"));
process.env.DATA_DIR = tempDir;
process.env.DATABASE_PATH = path.join(tempDir,"test.db");

describe("SQLite inventory",()=>{
  let db: typeof import("@/lib/db").db;
  beforeAll(async()=>{
    ({db}=await import("../src/lib/db"));
  });

  it("does not open or initialize SQLite on module import",()=>{
    expect(fs.existsSync(path.join(tempDir,"test.db"))).toBe(false);
  });

  it("seeds all three demo users and a varied inventory once",()=>{
    expect((db.prepare("SELECT COUNT(*) AS count FROM users").get() as {count:number}).count).toBe(3);
    expect((db.prepare("SELECT COUNT(*) AS count FROM items").get() as {count:number}).count).toBeGreaterThanOrEqual(16);
    expect((db.prepare("SELECT COUNT(*) AS count FROM items WHERE borrower_id IS NOT NULL").get() as {count:number}).count).toBeGreaterThanOrEqual(3);
    expect((db.prepare("SELECT COUNT(*) AS count FROM categories").get() as {count:number}).count).toBeGreaterThanOrEqual(12);
  });

  it("prevents duplicate pending requests for the same borrower and item",()=>{
    const item=(db.prepare("SELECT id,owner_id FROM items WHERE owner_id='lewis' AND borrower_id IS NULL LIMIT 1").get()) as {id:number;owner_id:string};
    const insert=db.prepare("INSERT INTO checkout_requests(item_id,requester_id,status,expected_checkout_version) VALUES (?,?, 'pending',1)");
    insert.run(item.id,"fornadel");
    expect(()=>insert.run(item.id,"fornadel")).toThrow();
  });

  it("manages shared categories and prevents deleting categories in use",()=>{
    addCategory("Seasonal");
    expect(()=>addCategory("seasonal")).toThrow(ApiError);
    expect(()=>removeCategory("Tools")).toThrowError(/used by 2 items/);
    removeCategory("Seasonal");
    expect(db.prepare("SELECT 1 FROM categories WHERE name='Seasonal'").get()).toBeUndefined();
  });

  it("can scope checked-out items to the active borrower",()=>{
    const lewisItems=db.prepare("SELECT name FROM items WHERE borrower_id = ? ORDER BY name").all("lewis") as Array<{name:string}>;
    const fornadelItems=db.prepare("SELECT name FROM items WHERE borrower_id = ? ORDER BY name").all("fornadel") as Array<{name:string}>;
    expect(lewisItems.map(item=>item.name)).toContain("Nine-Inch Serving Platter");
    expect(lewisItems.every(item=>item.name!=="Six-Foot Folding Table")).toBe(true);
    expect(fornadelItems.map(item=>item.name)).toContain("Six-Foot Folding Table");
  });

  it("adds shared discussion comments and records return notes atomically",()=>{
    const item = db.prepare("SELECT id FROM items WHERE name='Nine-Inch Serving Platter'").get() as {id:number};
    const question = addItemComment(item.id, {id:"fornadel",name:"Fornadel"}, "Can I borrow this again next week?");
    expect(question).toMatchObject({author_name:"Fornadel",body:"Can I borrow this again next week?",kind:"comment"});

    const returnNote = returnItemWithComment(item.id, {id:"lewis",name:"Lewis"}, "Returned clean and wrapped.");
    expect(returnNote).toMatchObject({author_name:"Lewis",body:"Returned clean and wrapped.",kind:"return"});
    expect((db.prepare("SELECT borrower_id FROM items WHERE id=?").get(item.id) as {borrower_id:string|null}).borrower_id).toBeNull();
    expect(listItemComments(item.id)).toHaveLength(2);
    expect((db.prepare("SELECT COUNT(*) AS count FROM notifications WHERE item_id=? AND type='item_returned'").get(item.id) as {count:number}).count).toBe(1);
  });

  it("approves a request atomically and creates a borrower notification",()=>{
    const item=(db.prepare("SELECT id,owner_id,version FROM items WHERE owner_id='fornadel' AND borrower_id IS NULL LIMIT 1").get()) as {id:number;owner_id:string;version:number};
    const request=db.prepare("INSERT INTO checkout_requests(item_id,requester_id,status,expected_checkout_version) VALUES (?,?, 'pending', ?)").run(item.id,"lewis",item.version);
    const transaction=db.transaction(()=>{
      db.prepare("UPDATE checkout_requests SET status='approved',reviewed_at=? WHERE id=?").run(new Date().toISOString(),request.lastInsertRowid);
      db.prepare("UPDATE items SET borrower_id='lewis',checked_out_at=?,due_at=NULL,version=version+1 WHERE id=?").run(new Date().toISOString(),item.id);
      db.prepare("INSERT INTO notifications(user_id,type,message,item_id,request_id) VALUES ('lewis','request_approved','approved',?,?)").run(item.id,request.lastInsertRowid);
    });
    transaction();
    expect((db.prepare("SELECT borrower_id FROM items WHERE id=?").get(item.id) as {borrower_id:string}).borrower_id).toBe("lewis");
    expect((db.prepare("SELECT COUNT(*) AS count FROM notifications WHERE user_id='lewis' AND type='request_approved'").get() as {count:number}).count).toBeGreaterThan(0);
  });

  it("migrates an existing database without replacing its data and is safe to re-run",()=>{
    const legacyPath=path.join(tempDir,"legacy.db");
    const first=new Database(legacyPath);
    first.exec(`
      CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, initials TEXT NOT NULL);
      INSERT INTO users VALUES ('lewis','Lewis','L');
      CREATE TABLE items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        owner_id TEXT NOT NULL REFERENCES users(id),
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        location TEXT,
        description TEXT,
        image_path TEXT,
        borrower_id TEXT REFERENCES users(id),
        checked_out_at TEXT,
        due_at TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      INSERT INTO items(owner_id,name,category) VALUES ('lewis','Saved item','Tools');
    `);

    initializeDatabase(first);
    const second=new Database(legacyPath);
    initializeDatabase(second);

    const existing=first.prepare("SELECT name,version FROM items WHERE id=1").get() as {name:string;version:number};
    expect(existing).toEqual({name:"Saved item",version:1});
    expect((first.prepare("SELECT COUNT(*) AS count FROM schema_migrations").get() as {count:number}).count).toBe(3);
    expect((first.prepare("SELECT name FROM users WHERE id='ludwig'").get() as {name:string}).name).toBe("Ludwig");
    expect((first.prepare("SELECT COUNT(*) AS count FROM items").get() as {count:number}).count).toBe(1);
    first.prepare("INSERT INTO categories(name) VALUES ('One-off category')").run();
    first.prepare("DELETE FROM categories WHERE name='Books'").run();
    initializeDatabase(first);
    expect((first.prepare("SELECT 1 FROM categories WHERE name='One-off category'").get())).toBeDefined();
    expect((first.prepare("SELECT 1 FROM categories WHERE name='Books'").get())).toBeUndefined();
    second.close();
    first.close();
  });
});
