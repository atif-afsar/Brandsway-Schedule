import { existsSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Copy .env.example to .env.local first.`);
  return value;
}

/** Stops demo data and test resets from ever touching a real server. */
export function assertLocal(url: string) {
  const host = new URL(url).hostname;
  if (!["127.0.0.1", "localhost"].includes(host) || process.env.NODE_ENV === "production") {
    throw new Error(`Refusing to run: ${host} is not a local database.`);
  }
}
