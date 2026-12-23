import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(),"home-inventory-test-"));
process.env.DATA_DIR = tempDir;
process.env.DATABASE_PATH = path.join(tempDir,"test.db");

describe("SQLite inventory",()=>{
  let db: typeof import("@/lib/db").db;
  beforeAll(async()=>{
    ({db}=await import("../src/lib/db"));
  });

  it("seeds both demo users and a varied inventory once",()=>{
    expect((db.prepare("SELECT COUNT(*) AS count FROM users").get() as {count:number}).count).toBe(2);
    expect((db.prepare("SELECT COUNT(*) AS count FROM items").get() as {count:number}).count).toBeGreaterThanOrEqual(16);
    expect((db.prepare("SELECT COUNT(*) AS count FROM items WHERE borrower_id IS NOT NULL").get() as {count:number}).count).toBeGreaterThanOrEqual(3);
  });

  it("prevents duplicate pending requests for the same borrower and item",()=>{
    const item=(db.prepare("SELECT id,owner_id FROM items WHERE owner_id='lewis' AND borrower_id IS NULL LIMIT 1").get()) as {id:number;owner_id:string};
    const insert=db.prepare("INSERT INTO checkout_requests(item_id,requester_id,status,expected_checkout_version) VALUES (?,?, 'pending',1)");
    insert.run(item.id,"fornadel");
    expect(()=>insert.run(item.id,"fornadel")).toThrow();
  });

  it("approves a request atomically and creates a borrower notification",()=>{
    const item=(db.prepare("SELECT id,owner_id,version FROM items WHERE owner_id='lewis' AND borrower_id IS NULL LIMIT 1").get()) as {id:number;owner_id:string;version:number};
    const request=db.prepare("INSERT INTO checkout_requests(item_id,requester_id,status,expected_checkout_version) VALUES (?,?, 'pending', ?)").run(item.id,"fornadel",item.version);
    const transaction=db.transaction(()=>{
      db.prepare("UPDATE checkout_requests SET status='approved',reviewed_at=? WHERE id=?").run(new Date().toISOString(),request.lastInsertRowid);
      db.prepare("UPDATE items SET borrower_id='fornadel',checked_out_at=?,due_at=NULL,version=version+1 WHERE id=?").run(new Date().toISOString(),item.id);
      db.prepare("INSERT INTO notifications(user_id,type,message,item_id,request_id) VALUES ('fornadel','request_approved','approved',?,?)").run(item.id,request.lastInsertRowid);
    });
    transaction();
    expect((db.prepare("SELECT borrower_id FROM items WHERE id=?").get(item.id) as {borrower_id:string}).borrower_id).toBe("fornadel");
    expect((db.prepare("SELECT COUNT(*) AS count FROM notifications WHERE user_id='fornadel' AND type='request_approved'").get() as {count:number}).count).toBeGreaterThan(0);
  });
});
