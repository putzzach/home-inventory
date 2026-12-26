import { db } from "./db";
import { ApiError } from "./api";

export type CommentAuthor = { id: string; name: string };

export function listItemComments(itemId: number) {
  const item = db.prepare("SELECT 1 FROM items WHERE id=?").get(itemId);
  if (!item) throw new ApiError(404, "Item not found", "NOT_FOUND");
  return db.prepare(`
    SELECT c.id, c.item_id, c.author_id, u.name AS author_name, c.body, c.kind, c.created_at
    FROM item_comments c
    JOIN users u ON u.id=c.author_id
    WHERE c.item_id=?
    ORDER BY c.created_at ASC, c.id ASC
  `).all(itemId);
}

export function addItemComment(itemId: number, author: CommentAuthor, body: string) {
  const add = db.transaction(() => {
    const item = db.prepare("SELECT 1 FROM items WHERE id=?").get(itemId);
    if (!item) throw new ApiError(404, "Item not found", "NOT_FOUND");

    const result = db.prepare(`
      INSERT INTO item_comments(item_id,author_id,body,kind)
      VALUES (?,? ,?,'comment')
    `).run(itemId, author.id, body);
    return db.prepare(`
      SELECT c.id, c.item_id, c.author_id, u.name AS author_name, c.body, c.kind, c.created_at
      FROM item_comments c JOIN users u ON u.id=c.author_id
      WHERE c.id=?
    `).get(result.lastInsertRowid);
  });
  return add.immediate();
}

export function returnItemWithComment(itemId: number, actor: CommentAuthor, comment: string) {
  const returnItem = db.transaction(() => {
    const item = db.prepare("SELECT id, owner_id, borrower_id, name FROM items WHERE id=?").get(itemId) as {
      id: number;
      owner_id: string;
      borrower_id: string | null;
      name: string;
    } | undefined;
    if (!item) throw new ApiError(404, "Item not found", "NOT_FOUND");
    if (item.owner_id !== actor.id && item.borrower_id !== actor.id) {
      throw new ApiError(403, "Only the borrower or owner can return this item", "FORBIDDEN");
    }
    if (!item.borrower_id) throw new ApiError(409, "This item is already available", "NOT_CHECKED_OUT");

    const now = new Date().toISOString();
    const updated = db.prepare(`
      UPDATE items SET borrower_id=NULL,checked_out_at=NULL,due_at=NULL,updated_at=?,version=version+1
      WHERE id=? AND borrower_id=?
    `).run(now, item.id, item.borrower_id);
    if (updated.changes !== 1) throw new ApiError(409, "The checkout changed before the item could be returned", "CHECKOUT_CONFLICT");

    let commentEntry;
    if (comment) {
      const result = db.prepare(`
        INSERT INTO item_comments(item_id,author_id,body,kind) VALUES (?,?,?,'return')
      `).run(item.id, actor.id, comment);
      commentEntry = db.prepare(`
        SELECT c.id, c.item_id, c.author_id, u.name AS author_name, c.body, c.kind, c.created_at
        FROM item_comments c JOIN users u ON u.id=c.author_id
        WHERE c.id=?
      `).get(result.lastInsertRowid);
    }
    db.prepare("INSERT INTO notifications(user_id,type,message,item_id,request_id) VALUES (?,?,?,?,?)")
      .run(item.owner_id, "item_returned", `${actor.name} returned “${item.name}”.`, item.id, null);
    return commentEntry;
  });
  return returnItem.immediate();
}
