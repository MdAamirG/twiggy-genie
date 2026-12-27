// Keys are snake_case so that rows match the dataset files and the API's JSON without mapping.
import { bigint, boolean, customType, doublePrecision, index, integer, jsonb, json, pgTable, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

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
  /** Name, email and password are missing for test users, who can't log in. Emails are stored trimmed and lowercase. */
  name: text(),
  email: text().unique(),
  password_hash: text(),
  diet: text({ enum: ["veg", "jain", "eggetarian", "nonveg"] }).notNull(),
  allergens: text().array().notNull(),
  default_budget: integer(),
  city: text().notNull(),
  lat: doublePrecision().notNull(),
  lng: doublePrecision().notNull(),
  address_text: text(),
  is_eval: boolean().notNull().default(false),
  /** Kept up to date for test users only, to the hour. They are deleted once idle (D27). */
  last_active_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  /** When the user last changed their profile. A demo user's is put back an hour later (D108). */
  profile_changed_at: timestamp({ withTimezone: true }),
  created_at: timestamp({ withTimezone: true }).notNull(),
});

export const authTokens = pgTable(
  "auth_tokens",
  {
    token_hash: text().primaryKey(),
    /** What the user sees and revokes by; the hash is never shown. */
    id: uuid().notNull().unique().defaultRandom(),
    name: text(),
    user_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** A session logs in to the web app; the others can only shop (D24). */
    kind: text({ enum: ["session", "mcp", "eval"] }).notNull(),
    expires_at: timestamp({ withTimezone: true }),
    created_at: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [index().on(t.user_id)],
);

/** An assistant that added Twiggy by its URL (D122). It chose its own name, so that proves nothing. */
export const oauthClients = pgTable("oauth_clients", {
  id: text().primaryKey(),
  name: text().notNull(),
  redirect_uris: text().array().notNull(),
  /** Whether a user ever agreed. The others are forgotten after a day, because anyone can register. */
  approved: boolean().notNull().default(false),
  created_at: timestamp({ withTimezone: true }).notNull(),
});

/** A user's yes, until the assistant swaps it for a token. Deleted on the first try. */
export const oauthCodes = pgTable("oauth_codes", {
  code_hash: text().primaryKey(),
  client_id: text()
    .notNull()
    .references(() => oauthClients.id, { onDelete: "cascade" }),
  user_id: uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  redirect_uri: text().notNull(),
  code_challenge: text().notNull(),
  expires_at: timestamp({ withTimezone: true }).notNull(),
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

/** An order that friends fill together. Its id is the secret in the link (D121). Closed once an order has its id, or it has expired. */
export const groups = pgTable("groups", {
  id: text().primaryKey(),
  host_id: uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  restaurant_id: text()
    .notNull()
    .references(() => restaurants.id),
  expires_at: timestamp({ withTimezone: true }).notNull(),
  created_at: timestamp({ withTimezone: true }).notNull(),
});

/** The host is one too. */
export const groupMembers = pgTable(
  "group_members",
  {
    /** What others see, instead of the user's id. */
    id: uuid().primaryKey().defaultRandom(),
    group_id: text()
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    user_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    joined_at: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [unique().on(t.group_id, t.user_id)],
);

export const groupItems = pgTable(
  "group_items",
  {
    /** Who eats it, so whose diet and allergies count. */
    member_id: uuid()
      .notNull()
      .references(() => groupMembers.id, { onDelete: "cascade" }),
    dish_id: text()
      .notNull()
      .references(() => dishes.id),
    quantity: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.member_id, t.dish_id] })],
);

/** An order as the user was shown it. It is spent once an order with its id exists. */
export const orderPreviews = pgTable(
  "order_previews",
  {
    confirmation_id: text().primaryKey(),
    user_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The group it is for. Empty for the user's own cart. */
    group_id: text().references(() => groups.id, { onDelete: "cascade" }),
    /** The dishes, quantities, unit prices and address the user agreed to. */
    cart_hash: text().notNull(),
    /** Why the user must agree to the exact total. Empty when they needn't. */
    ack_reasons: text().array().notNull(),
    expires_at: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [index().on(t.user_id)],
);

/** What was ordered, copied, so that later changes to the menu or profile don't alter it. */
export const orders = pgTable(
  "orders",
  {
    id: text().primaryKey(),
    user_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** One confirmation, one order. */
    confirmation_id: text().notNull().unique(),
    /** The group it was for. Empty for the user's own cart. */
    group_id: text().references(() => groups.id, { onDelete: "set null" }),
    restaurant_id: text()
      .notNull()
      .references(() => restaurants.id),
    total: integer().notNull(),
    address_text: text().notNull(),
    /** Where that is, or the centre of the city. Empty on orders from before the map (D80). */
    lat: doublePrecision(),
    lng: doublePrecision(),
    prep_minutes: integer().notNull(),
    travel_minutes: integer().notNull(),
    placed_at: timestamp({ withTimezone: true }).notNull(),
    cancelled_at: timestamp({ withTimezone: true }),
    /** The rider's way by road, for the map: [lng, lat] each. Empty when there is none, and null until it was asked for (D126). */
    road: jsonb().$type<[number, number][]>(),
  },
  (t) => [index().on(t.user_id)],
);

export const orderItems = pgTable(
  "order_items",
  {
    order_id: text()
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    dish_id: text()
      .notNull()
      .references(() => dishes.id),
    name: text().notNull(),
    quantity: integer().notNull(),
    price: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.order_id, t.dish_id] })],
);

/** A chat with Genie. */
export const conversations = pgTable(
  "conversations",
  {
    id: uuid().primaryKey().defaultRandom(),
    user_id: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    created_at: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [index().on(t.user_id)],
);

export const messages = pgTable(
  "messages",
  {
    /** Also their order in the conversation. */
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    conversation_id: uuid()
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: text({ enum: ["user", "assistant"] }).notNull(),
    /** The AI SDK's UI message parts as they were, provider details included: Gemini needs its own back (D61). */
    parts: json().$type<unknown[]>().notNull(),
    created_at: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [index().on(t.conversation_id)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    user_id: uuid().references(() => users.id, { onDelete: "set null" }),
    source: text({ enum: ["seed", "mcp", "rest", "genie"] }).notNull(),
    action: text().notNull(),
    decision: text({ enum: ["blocked", "allowed", "flagged"] }).notNull(),
    reason: text().notNull(),
    subject_id: text(),
    created_at: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [index().on(t.user_id)],
);

export const metadata = pgTable("metadata", {
  key: text().primaryKey(),
  value: text().notNull(),
});
