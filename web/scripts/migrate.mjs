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
  chain_tx_hash text,
  chain_tx_submitted_at timestamptz,
  chain_recovery_cursor bigint,
  created_at timestamptz NOT NULL DEFAULT now()
)`;
await sql`ALTER TABLE lina_demo_orders ADD COLUMN IF NOT EXISTS chain_tx_hash text`;
await sql`ALTER TABLE lina_demo_orders ADD COLUMN IF NOT EXISTS chain_tx_submitted_at timestamptz`;
await sql`ALTER TABLE lina_demo_orders ADD COLUMN IF NOT EXISTS chain_recovery_cursor bigint`;
await sql`CREATE INDEX IF NOT EXISTS lina_demo_orders_session_idx ON lina_demo_orders (session_id)`;

// A redemption takes any quantity from the registered balance. Its id comes from the client,
// so a repeated request with the same id is recorded once. The old 'redeemed' order state stays
// allowed by the CHECK above for rows created before this table existed; new code never sets it.
await sql`CREATE TABLE IF NOT EXISTS lina_demo_redemptions (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT now()
)`;
await sql`CREATE INDEX IF NOT EXISTS lina_demo_redemptions_session_idx ON lina_demo_redemptions (session_id)`;

await sql`CREATE TABLE IF NOT EXISTS lina_demo_chain_issuer_lock (
  id integer PRIMARY KEY CHECK (id = 1),
  lock_token uuid,
  locked_until timestamptz
)`;
await sql`INSERT INTO lina_demo_chain_issuer_lock (id) VALUES (1) ON CONFLICT (id) DO NOTHING`;
console.log("Neon: tabelas, índices e trava do emissor Lina confirmados.");
