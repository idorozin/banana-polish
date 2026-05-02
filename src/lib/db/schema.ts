import {
  pgTable,
  text,
  integer,
  timestamp,
  jsonb,
  primaryKey,
} from "drizzle-orm/pg-core";
import type { RepairOptions } from "../types";

export const jobs = pgTable("jobs", {
  id: text("id").primaryKey(),
  phase: text("phase", {
    enum: ["uploaded", "processing", "reviewing", "reprocessing", "complete"],
  })
    .notNull()
    .default("uploaded"),
  basePath: text("base_path").notNull(),
  repairPrompt: text("repair_prompt").notNull().default(""),
  model: text("model").notNull(),
  concurrency: integer("concurrency").notNull().default(5),
  folders: jsonb("folders").$type<string[]>().notNull().default([]),
  repairOptions: jsonb("repair_options").$type<RepairOptions>(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const jobImages = pgTable(
  "job_images",
  {
    jobId: text("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    relativePath: text("relative_path").notNull(),
    filename: text("filename").notNull(),
    directory: text("directory").notNull().default(""),
    mimeType: text("mime_type").notNull(),
    originalSize: integer("original_size").notNull(),
    status: text("status", {
      enum: [
        "pending",
        "processing",
        "completed",
        "failed",
        "accepted",
        "rejected",
      ],
    })
      .notNull()
      .default("pending"),
    error: text("error"),
    reviewReason: text("review_reason"),
    processCount: integer("process_count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.jobId, t.relativePath] })],
);
