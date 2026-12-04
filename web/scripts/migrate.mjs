import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { database } from "../lib/db.mjs";

for (const file of [".env.local", ".env"]) if (existsSync(file)) loadEnvFile(file);
const sql = database(process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL);
await sql`CREATE TABLE IF NOT EXISTS lina_demo_orders (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL,
  identity_id text NOT NULL DEFAULT 'luiza',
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
await sql`ALTER TABLE lina_demo_orders ADD COLUMN IF NOT EXISTS identity_id text NOT NULL DEFAULT 'luiza'`;
await sql`CREATE INDEX IF NOT EXISTS lina_demo_orders_session_idx ON lina_demo_orders (session_id)`;

// A redemption takes any quantity from the registered balance. Its id comes from the client,
// so a repeated request with the same id is recorded once. The old 'redeemed' order state stays
// allowed by the CHECK above for rows created before this table existed; new code never sets it.
await sql`CREATE TABLE IF NOT EXISTS lina_demo_redemptions (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL,
  identity_id text NOT NULL DEFAULT 'luiza',
  quantity integer NOT NULL CHECK (quantity > 0),
  state text NOT NULL DEFAULT 'finalized',
  value_brl integer NOT NULL DEFAULT 0,
  pix_destination text NOT NULL DEFAULT 'luiza-pix',
  lock_tx_hash text,
  finalize_tx_hash text,
  credited_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
)`;
await sql`ALTER TABLE lina_demo_redemptions ADD COLUMN IF NOT EXISTS identity_id text NOT NULL DEFAULT 'luiza'`;
await sql`ALTER TABLE lina_demo_redemptions ADD COLUMN IF NOT EXISTS state text NOT NULL DEFAULT 'finalized'`;
await sql`ALTER TABLE lina_demo_redemptions ADD COLUMN IF NOT EXISTS value_brl integer NOT NULL DEFAULT 0`;
await sql`ALTER TABLE lina_demo_redemptions ADD COLUMN IF NOT EXISTS pix_destination text NOT NULL DEFAULT 'luiza-pix'`;
await sql`ALTER TABLE lina_demo_redemptions ADD COLUMN IF NOT EXISTS credited_at timestamptz`;
await sql`ALTER TABLE lina_demo_redemptions ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()`;
await sql`ALTER TABLE lina_demo_redemptions ADD COLUMN IF NOT EXISTS lock_tx_hash text`;
await sql`ALTER TABLE lina_demo_redemptions ADD COLUMN IF NOT EXISTS finalize_tx_hash text`;
// On-chain burn of a Sepolia redemption: hash, broadcast time and log-recovery cursor, as for purchases.
await sql`ALTER TABLE lina_demo_redemptions ADD COLUMN IF NOT EXISTS burn_tx_hash text`;
await sql`ALTER TABLE lina_demo_redemptions ADD COLUMN IF NOT EXISTS burn_submitted_at timestamptz`;
await sql`ALTER TABLE lina_demo_redemptions ADD COLUMN IF NOT EXISTS burn_recovery_cursor bigint`;
await sql`CREATE INDEX IF NOT EXISTS lina_demo_redemptions_session_idx ON lina_demo_redemptions (session_id)`;

await sql`CREATE TABLE IF NOT EXISTS lina_demo_sessions (
  session_id uuid PRIMARY KEY,
  identity_id text NOT NULL CHECK (identity_id IN ('luiza', 'guardian')),
  created_at timestamptz NOT NULL DEFAULT now()
)`;
await sql`ALTER TABLE lina_demo_sessions ADD COLUMN IF NOT EXISTS display_name text`;
await sql`CREATE TABLE IF NOT EXISTS lina_demo_transfers (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL,
  from_identity text NOT NULL CHECK (from_identity IN ('luiza', 'guardian')),
  to_identity text NOT NULL CHECK (to_identity IN ('luiza', 'guardian')),
  quantity integer NOT NULL CHECK (quantity > 0),
  state text NOT NULL DEFAULT 'completed' CHECK (state IN ('completed', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (from_identity <> to_identity)
)`;
await sql`ALTER TABLE lina_demo_transfers ADD COLUMN IF NOT EXISTS session_id uuid`;
await sql`UPDATE lina_demo_transfers SET session_id = gen_random_uuid() WHERE session_id IS NULL`;
await sql`ALTER TABLE lina_demo_transfers ALTER COLUMN session_id SET NOT NULL`;
// A Sepolia transfer is 'pending' until its on-chain transaction is confirmed. It already holds the
// sender's balance and daily limit; the receiver is credited only when it becomes 'completed'.
await sql`ALTER TABLE lina_demo_transfers DROP CONSTRAINT IF EXISTS lina_demo_transfers_state_check`;
await sql`ALTER TABLE lina_demo_transfers ADD CONSTRAINT lina_demo_transfers_state_check CHECK (state IN ('pending', 'completed', 'cancelled'))`;
await sql`ALTER TABLE lina_demo_transfers ADD COLUMN IF NOT EXISTS chain_tx_hash text`;
await sql`ALTER TABLE lina_demo_transfers ADD COLUMN IF NOT EXISTS chain_tx_submitted_at timestamptz`;
await sql`ALTER TABLE lina_demo_transfers ADD COLUMN IF NOT EXISTS chain_recovery_cursor bigint`;
await sql`CREATE INDEX IF NOT EXISTS lina_demo_transfers_session_from_idx ON lina_demo_transfers (session_id, from_identity, created_at)`;
await sql`CREATE INDEX IF NOT EXISTS lina_demo_transfers_session_to_idx ON lina_demo_transfers (session_id, to_identity, created_at)`;
await sql`CREATE INDEX IF NOT EXISTS lina_demo_transfers_from_day_idx ON lina_demo_transfers (from_identity, created_at)`;
await sql`CREATE INDEX IF NOT EXISTS lina_demo_transfers_to_idx ON lina_demo_transfers (to_identity, created_at)`;
await sql`CREATE TABLE IF NOT EXISTS lina_demo_pix_ledger (
  id bigserial PRIMARY KEY,
  redemption_id uuid NOT NULL REFERENCES lina_demo_redemptions(id),
  entry_type text NOT NULL CHECK (entry_type IN ('credit', 'compensation')),
  amount_brl integer NOT NULL CHECK (amount_brl <> 0),
  created_at timestamptz NOT NULL DEFAULT now()
)`;
await sql`CREATE UNIQUE INDEX IF NOT EXISTS lina_demo_pix_credit_once_idx ON lina_demo_pix_ledger (redemption_id) WHERE entry_type = 'credit'`;
await sql`CREATE TABLE IF NOT EXISTS lina_demo_identities (
  id text PRIMARY KEY CHECK (id IN ('luiza', 'guardian')),
  display_name text NOT NULL,
  pix_destination text NOT NULL,
  wallet_label text NOT NULL
)`;
await sql`INSERT INTO lina_demo_identities (id, display_name, pix_destination, wallet_label) VALUES
  ('luiza', 'Luiza Moya', 'Luiza Moya ••42', 'Carteira da Luiza'),
  ('guardian', 'Pessoa de confiança', 'Pessoa de confiança ••18', 'Carteira da pessoa de confiança')
ON CONFLICT (id) DO NOTHING`;
await sql`CREATE TABLE IF NOT EXISTS lina_demo_recovery_requests (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL,
  owner_identity text NOT NULL DEFAULT 'luiza' CHECK (owner_identity = 'luiza'),
  guardian_identity text NOT NULL DEFAULT 'guardian' CHECK (guardian_identity = 'guardian'),
  device_label text NOT NULL,
  state text NOT NULL CHECK (state IN ('waiting_guardian', 'waiting_delay', 'completed', 'cancelled', 'expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  execute_at timestamptz,
  expires_at timestamptz NOT NULL,
  completed_at timestamptz,
  cancelled_at timestamptz
)`;
await sql`ALTER TABLE lina_demo_recovery_requests ADD COLUMN IF NOT EXISTS session_id uuid`;
await sql`UPDATE lina_demo_recovery_requests SET session_id = gen_random_uuid() WHERE session_id IS NULL`;
await sql`ALTER TABLE lina_demo_recovery_requests ALTER COLUMN session_id SET NOT NULL`;
await sql`CREATE INDEX IF NOT EXISTS lina_demo_recovery_session_idx ON lina_demo_recovery_requests (session_id, created_at)`;
await sql`DROP INDEX IF EXISTS lina_demo_recovery_active_idx`;
await sql`CREATE UNIQUE INDEX lina_demo_recovery_active_idx ON lina_demo_recovery_requests (session_id, owner_identity)
  WHERE state IN ('waiting_guardian', 'waiting_delay')`;

await sql`CREATE TABLE IF NOT EXISTS lina_demo_chain_issuer_lock (
  id integer PRIMARY KEY CHECK (id = 1),
  lock_token uuid,
  locked_until timestamptz
)`;
await sql`INSERT INTO lina_demo_chain_issuer_lock (id) VALUES (1) ON CONFLICT (id) DO NOTHING`;
// Passkeys: one credential per session and profile (public key only) and one-time challenges that bind
// a signature to a single operation.
await sql`CREATE TABLE IF NOT EXISTS lina_demo_passkeys (
  credential_id text PRIMARY KEY,
  session_id uuid NOT NULL,
  identity_id text NOT NULL CHECK (identity_id IN ('luiza', 'guardian')),
  public_key text NOT NULL,
  counter bigint NOT NULL DEFAULT 0,
  transports text,
  created_at timestamptz NOT NULL DEFAULT now()
)`;
await sql`CREATE INDEX IF NOT EXISTS lina_demo_passkeys_session_idx ON lina_demo_passkeys (session_id, identity_id)`;
await sql`CREATE TABLE IF NOT EXISTS lina_demo_passkey_challenges (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL,
  identity_id text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('register', 'sign')),
  nonce text NOT NULL,
  action_hash text NOT NULL,
  signature_hash text,
  used_at timestamptz,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
)`;
await sql`CREATE INDEX IF NOT EXISTS lina_demo_passkey_challenges_session_idx ON lina_demo_passkey_challenges (session_id, created_at)`;
console.log("Neon: tabelas, índices e trava do emissor Lina confirmados.");
