import { neon } from "@neondatabase/serverless";

export function database(url = process.env.DATABASE_URL ?? process.env.DATABASE_URL_POOLED) {
  if (!url) throw new Error("DATABASE_URL ausente.");
  return neon(url);
}
