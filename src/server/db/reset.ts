import { reset } from "drizzle-seed";
import { conn, db } from "~/server/db";
import * as schema from "~/server/db/schema";

async function main() {
  await reset(db, schema);
}

void main().then(() => {
  console.log("done!");
  return conn.end();
});
