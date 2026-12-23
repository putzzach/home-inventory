export const CATEGORIES = [
  "Books",
  "Tools",
  "Furniture",
  "Kitchen & Dining",
  "Appliances",
  "Electronics",
  "Outdoor & Garden",
  "Sports & Recreation",
  "Home Decor",
  "Cleaning",
  "Storage",
  "Other",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const DEMO_USER_IDS = ["lewis", "fornadel", "ludwig"] as const;

export const DEMO_USERS = [
  { id: "lewis", name: "Lewis", initials: "L" },
  { id: "fornadel", name: "Fornadel", initials: "F" },
  { id: "ludwig", name: "Ludwig", initials: "L" },
] as const satisfies readonly { id: (typeof DEMO_USER_IDS)[number]; name: string; initials: string }[];

export type DemoUserId = (typeof DEMO_USERS)[number]["id"];

export const REMINDER_OPTIONS = [
  { value: "", label: "No reminder" },
  { value: "1d", label: "In 1 day" },
  { value: "1w", label: "In 1 week" },
  { value: "2w", label: "In 2 weeks" },
  { value: "1m", label: "In 1 month" },
] as const;
