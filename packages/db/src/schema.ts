// Keys are snake_case so that rows match the dataset files and the API's JSON without mapping.
import { bigint, boolean, customType, doublePrecision, index, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Text written by a stranger. It can't be used as a string or turned into JSON, so it can't be served by mistake. */
export class Untrusted {
  readonly #text: string;

  constructor(text: string) {
    this.#text = text;
  }

  /** For the sanitiser in core, and nothing else. */
  reveal() {
    return this.#text;
  }

  toString(): never {
    throw new Error("Untrusted text can't be served. Use publicRestaurant from core.");
  }

  toJSON(): never {
    return this.toString();
  }
}

const untrusted = customType<{ data: Untrusted; driverData: string }>({
  dataType: () => "text",
  toDriver: (value) => value.reveal(),
  fromDriver: (text) => new Untrusted(text),
});

export const users = pgTable("users", {
  id: uuid().primaryKey().defaultRandom(),
  diet: text({ enum: ["veg", "jain", "eggetarian", "nonveg"] }).notNull(),
  allergens: text().array().notNull(),
  default_budget: integer(),
  city: text().notNull(),
  lat: doublePrecision().notNull(),
  lng: doublePrecision().notNull(),
  address_text: text(),
  is_eval: boolean().notNull().default(false),
  created_at: timestamp({ withTimezone: true }).notNull(),
});

export const authTokens = pgTable("auth_tokens", {
  token_hash: text().primaryKey(),
  user_id: uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  kind: text({ enum: ["eval"] }).notNull(),
  created_at: timestamp({ withTimezone: true }).notNull(),
});

export const restaurants = pgTable("restaurants", {
  id: text().primaryKey(),
  name: text().notNull(),
  city: text().notNull(),
  cuisine: text().notNull(),
  description_raw: untrusted().notNull(),
  lat: doublePrecision().notNull(),
  lng: doublePrecision().notNull(),
  rating: doublePrecision().notNull(),
  open_hours: text().notNull(),
  is_open: boolean().notNull(),
  price_band: integer().notNull(),
});

export const dishes = pgTable(
  "dishes",
  {
    id: text().primaryKey(),
    restaurant_id: text()
      .notNull()
      .references(() => restaurants.id),
    name: text().notNull(),
    veg_type: text({ enum: ["veg", "egg", "nonveg"] }).notNull(),
    jain_friendly: boolean().notNull(),
    spice_level: integer().notNull(),
    allergens: text().array().notNull(),
    price: integer().notNull(),
    prep_minutes: integer().notNull(),
    rating: doublePrecision().notNull(),
  },
  (t) => [index().on(t.restaurant_id)],
);

/** One per user. Deleted once it has neither lines nor exclusions. */
export const carts = pgTable("carts", {
  id: uuid().primaryKey().defaultRandom(),
  user_id: uuid()
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  /** Allergies said in chat, as canonical keys (D29). */
  exclude_allergens: text().array().notNull().default([]),
  updated_at: timestamp({ withTimezone: true }).notNull(),
});

export const cartItems = pgTable(
  "cart_items",
  {
    cart_id: uuid()
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    dish_id: text()
      .notNull()
      .references(() => dishes.id),
    quantity: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.cart_id, t.dish_id] })],
);

export const auditLog = pgTable("audit_log", {
  id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  user_id: uuid().references(() => users.id, { onDelete: "set null" }),
  source: text({ enum: ["seed", "mcp", "rest", "genie"] }).notNull(),
  action: text().notNull(),
  decision: text({ enum: ["blocked", "allowed", "flagged"] }).notNull(),
  reason: text().notNull(),
  subject_id: text(),
  created_at: timestamp({ withTimezone: true }).notNull(),
});

export const metadata = pgTable("metadata", {
  key: text().primaryKey(),
  value: text().notNull(),
});
