import { config } from "dotenv";

config();

const { getMongoDb } = await import("../apps/control-plane/src/lib/db-config.ts");

const db = getMongoDb();
const email = "pending-guard-check@wisestackai.com";
const inviteCount = await db.collection("invites").countDocuments({ email });
const user = await db.collection("users").findOne({ email });
console.log("databaseUrlSet", Boolean(process.env.DATABASE_URL));
console.log("inviteCount", inviteCount);
console.log("userFound", Boolean(user));
if (user) {
  const ids = [user.id, user._id, String(user._id)].filter(Boolean);
  let sessions = 0;
  let accounts = 0;
  for (const userId of ids) {
    sessions += (await db.collection("sessions").deleteMany({ userId })).deletedCount;
    accounts += (await db.collection("accounts").deleteMany({ userId })).deletedCount;
  }
  const users = await db.collection("users").deleteOne({ _id: user._id });
  console.log("deleted", { sessions, accounts, users: users.deletedCount });
}
const invites = await db.collection("invites").deleteMany({ email });
console.log("invitesDeleted", invites.deletedCount);
process.exit(0);
