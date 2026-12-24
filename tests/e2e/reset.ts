import { openTestDb } from "../db/setup";

export default async function reset() {
  await (await openTestDb()).close();
}
