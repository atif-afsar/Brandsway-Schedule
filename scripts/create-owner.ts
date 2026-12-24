import { Client } from "pg";
import { newToken } from "../src/server/passwords";
import { env } from "./env";

/**
 * Sets up a new installation: creates the agency and its first owner, then prints a join link.
 * Usage: npm run create-owner -- "Agency name" "Full name" email@example.com
 */
async function main() {
  const [agencyName, fullName, email] = process.argv.slice(2);
  if (!agencyName || !fullName || !email?.includes("@")) {
    throw new Error('Usage: npm run create-owner -- "Agency name" "Full name" email@example.com');
  }
  const db = new Client({ connectionString: env("ADMIN_DATABASE_URL") });
  await db.connect();
  try {
    if ((await db.query("select 1 from agencies")).rowCount) {
      throw new Error("An agency already exists. Add more owners from the Team screen.");
    }
    const { token, hash } = newToken();
    await db.query("begin");
    await db.query(
      `with agency as (insert into agencies (name) values ($1) returning id),
            account as (insert into accounts (agency_id, email) select id, $3 from agency returning id, agency_id),
            profile as (insert into profiles (agency_id, user_id, full_name)
                        select agency_id, id, $2 from account returning id, agency_id),
            role as (insert into user_roles (agency_id, profile_id, role) select agency_id, id, 'owner' from profile)
       insert into account_tokens (agency_id, profile_id, kind, token_hash, expires_at)
       select agency_id, id, 'invite', $4, now() + interval '7 days' from profile`,
      [agencyName.trim(), fullName.trim(), email.trim().toLowerCase(), hash],
    );
    await db.query("commit");
    console.log(`Open this link within 7 days to set the password:\n${new URL(`/join/${token}`, env("APP_URL")).href}`);
  } finally {
    await db.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
