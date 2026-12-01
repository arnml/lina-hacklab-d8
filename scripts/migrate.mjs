import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { database } from "../lib/db.mjs";

for (const file of [".env.local", ".env"]) if (existsSync(file)) loadEnvFile(file);
const sql = database(process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL);
await sql`CREATE TABLE IF NOT EXISTS lina_demo_orders (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  state text NOT NULL CHECK (state IN ('waiting_pix', 'pix_received', 'registered', 'redeemed')),
  created_at timestamptz NOT NULL DEFAULT now()
)`;
await sql`CREATE INDEX IF NOT EXISTS lina_demo_orders_session_idx ON lina_demo_orders (session_id)`;
console.log("Neon: tabela lina_demo_orders e índice confirmados.");
