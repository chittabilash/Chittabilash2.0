import { relations } from "drizzle-orm";
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  uid: text("uid").notNull().unique(),
  email: text("email").notNull(),
  role: text("role").notNull().default("staff"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const allowedEmails = pgTable("allowed_emails", {
  email: text("email").primaryKey(),
  role: text("role").notNull().default("staff"),
  addedBy: text("added_by").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const staffUsers = pgTable("staff_users", {
  username: text("username").primaryKey(),
  displayName: text("display_name").notNull(),
  role: text("role").notNull().default("staff"),
  isActive: boolean("is_active").notNull().default(true),
  passwordHash: text("password_hash").notNull(),
  salt: text("salt").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const categories = pgTable("categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const products = pgTable("products", {
  id: text("id").primaryKey(),
  category: text("category").notNull(),
  brand: text("brand").notNull(),
  name: text("name").notNull(),
  buyingPrice: integer("buying_price").notNull(),
  sellingPrice: integer("selling_price").notNull(),
  stock: integer("stock").notNull(),
  reorderThreshold: integer("reorder_threshold").notNull(),
  monthlySalesVelocity: integer("monthly_sales_velocity").notNull().default(15),
  expiryDate: text("expiry_date"),
  soldThisMonth: integer("sold_this_month").default(0),
  aiDemandNote: text("ai_demand_note"),
  lastSoldBy: text("last_sold_by"),
  updatedBy: text("updated_by").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const customerDues = pgTable("customer_dues", {
  id: text("id").primaryKey(),
  customerName: text("customer_name").notNull(),
  phone: text("phone").notNull().default(""),
  totalDue: integer("total_due").notNull().default(0),
  lastTransactionDate: text("last_transaction_date").notNull(),
  updatedBy: text("updated_by").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const dueHistoryItems = pgTable("due_history_items", {
  id: text("id").primaryKey(),
  dueId: text("due_id")
    .notNull()
    .references(() => customerDues.id, { onDelete: "cascade" }),
  date: text("date").notNull(),
  type: text("type").notNull(),
  amount: integer("amount").notNull(),
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const ledgerEntries = pgTable("ledger_entries", {
  id: text("id").primaryKey(),
  date: text("date").notNull(),
  type: text("type").notNull(),
  title: text("title").notNull(),
  partyOrCategory: text("party_or_category").notNull(),
  amount: integer("amount").notNull(),
  realizedCost: integer("realized_cost").notNull().default(0),
  note: text("note"),
  soldBy: text("sold_by").notNull(),
  productId: text("product_id"),
  productName: text("product_name"),
  quantity: integer("quantity"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const shopMeta = pgTable("shop_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const customerDuesRelations = relations(customerDues, ({ many }) => ({
  history: many(dueHistoryItems),
}));

export const dueHistoryItemsRelations = relations(dueHistoryItems, ({ one }) => ({
  customerDue: one(customerDues, {
    fields: [dueHistoryItems.dueId],
    references: [customerDues.id],
  }),
}));
