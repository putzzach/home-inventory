import { db } from "./db";
import { ApiError } from "./api";

export function addCategory(name: string) {
  try {
    db.prepare("INSERT INTO categories(name) VALUES (?)").run(name);
  } catch (error) {
    if (error instanceof Error && error.message.includes("UNIQUE constraint failed")) {
      throw new ApiError(409, "That category already exists", "CATEGORY_EXISTS");
    }
    throw error;
  }
}

export function removeCategory(name: string) {
  const remove = db.transaction(() => {
    const category = db.prepare("SELECT name FROM categories WHERE name = ? COLLATE NOCASE").get(name) as { name: string } | undefined;
    if (!category) throw new ApiError(404, "Category not found", "CATEGORY_NOT_FOUND");

    const { count } = db.prepare("SELECT COUNT(*) AS count FROM items WHERE category COLLATE NOCASE = ?")
      .get(category.name) as { count: number };
    if (count > 0) {
      throw new ApiError(409, `This category is used by ${count} item${count === 1 ? "" : "s"}. Reassign those items before deleting it.`, "CATEGORY_IN_USE");
    }

    db.prepare("DELETE FROM categories WHERE name = ? COLLATE NOCASE").run(category.name);
  });
  remove.immediate();
}
