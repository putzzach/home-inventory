import { cookies } from "next/headers";
import { DEMO_USERS, type DemoUserId } from "./constants";

export const DEMO_SESSION_COOKIE = "home_inventory_demo_user";

export async function getActiveUser() {
  const cookieStore = await cookies();
  const id = cookieStore.get(DEMO_SESSION_COOKIE)?.value as DemoUserId | undefined;
  return DEMO_USERS.find((user) => user.id === id) || null;
}
