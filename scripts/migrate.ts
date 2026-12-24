import { env } from "./env";
import { migrate } from "./migrate-lib";

async function main() {
  await migrate(env("ADMIN_DATABASE_URL"), env("DATABASE_URL"));
  console.log("Database is up to date.");
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
