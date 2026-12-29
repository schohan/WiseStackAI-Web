// Looks at a database after a restore, or changes the key that protects its saved provider keys.
// Runs in a container of the app's image: deploy/vps/rehearse.sh and deploy/vps/secrets.sh pass it in.
//   MODE=counts   {"collection": documents, ...} as one line of JSON
//   MODE=check    can the saved provider keys be read with PROVIDER_CREDENTIALS_KEY, and does the backup
//                 hold the uploads the database refers to (paths on stdin, one per line)? Prints
//                 "PASS|WARN|FAIL <text>" lines.
//   MODE=rekey    re-encrypt the saved provider keys from OLD_KEY to NEW_KEY, all or none. Safe to rerun:
//                 keys already on NEW_KEY are left alone.
// Database: DATABASE_URL. Encryption: credentials-crypto.ts (AES-256-GCM, a 32-byte base64 key).
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { MongoClient } from "mongodb";

const { MODE, DATABASE_URL, PROVIDER_CREDENTIALS_KEY, OLD_KEY, NEW_KEY, FILE_STORAGE_S3_PREFIX = "" } = process.env;
const FIELDS = ["apiKey", "secretKey"];

function decrypt(secret, key) {
  const decipher = createDecipheriv("aes-256-gcm", Buffer.from(key ?? "", "base64"), Buffer.from(secret.iv, "base64"));
  decipher.setAuthTag(Buffer.from(secret.tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(secret.ciphertext, "base64")), decipher.final()]);
}
function encrypt(plain, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(key, "base64"), iv);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]).toString("base64");
  return { ciphertext, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64") };
}
const opens = (secret, key) => {
  try {
    decrypt(secret, key);
    return true;
  } catch {
    return false;
  }
};
/** Every saved secret as [connection, field name, secret]. */
const saved = (connections) =>
  connections.flatMap((c) => FIELDS.filter((f) => c.credentials?.[f]?.ciphertext).map((f) => [c, f, c.credentials[f]]));

/** Adds every storageKey of a file kept in S3, at any depth, to `found`. */
function storageKeys(value, found) {
  if (!value || typeof value !== "object" || value._bsontype) return;
  if (typeof value.storageKey === "string" && value.storageProvider !== "local") found.add(value.storageKey);
  for (const child of Object.values(value)) storageKeys(child, found);
}

const client = new MongoClient(DATABASE_URL, { serverSelectionTimeoutMS: 15_000 });
try {
  const db = client.db();
  const names = (await db.listCollections({ type: "collection" }).toArray()).map((c) => c.name).sort();
  const connections = await db.collection("providerConnections").find().toArray();

  if (MODE === "counts") {
    const counts = {};
    for (const name of names) counts[name] = await db.collection(name).countDocuments();
    console.log(JSON.stringify(counts));
  } else if (MODE === "check") {
    const secrets = saved(connections);
    const bad = secrets.filter(([, , secret]) => !opens(secret, PROVIDER_CREDENTIALS_KEY));
    if (!secrets.length) console.log("PASS No provider keys are saved in this backup, so there are none to unlock");
    else if (!bad.length) console.log(`PASS All ${secrets.length} saved provider keys unlock with PROVIDER_CREDENTIALS_KEY`);
    else console.log(`FAIL ${bad.length} of ${secrets.length} saved provider keys don't unlock with PROVIDER_CREDENTIALS_KEY: ${bad.map(([c]) => c.name).join(", ")}`);

    const prefix = FILE_STORAGE_S3_PREFIX.replace(/^\/+/, "").replace(/([^/])$/, "$1/");
    const present = new Set(readFileSync(0, "utf8").split("\n").filter(Boolean).map((path) => prefix + path));
    const wanted = new Set();
    for (const name of names) for await (const doc of db.collection(name).find()) storageKeys(doc, wanted);
    const missing = [...wanted].filter((key) => !present.has(key));
    if (!wanted.size) console.log(`PASS The database refers to no uploaded files (${present.size} in the backup)`);
    else if (!missing.length) console.log(`PASS All ${wanted.size} uploaded files the database refers to are in the backup`);
    else {
      // A few can be missing for a harmless reason: deleted between the database copy and the file copy.
      const level = missing.length === wanted.size ? "FAIL" : "WARN";
      console.log(`${level} ${missing.length} of ${wanted.size} uploaded files the database refers to are not in the backup, such as ${missing[0]}`);
    }
  } else if (MODE === "rekey") {
    if (Buffer.from(NEW_KEY ?? "", "base64").length !== 32) throw new Error("NEW_KEY must be 32 bytes in base64.");
    const updates = [];
    for (const [connection, field, secret] of saved(connections)) {
      if (opens(secret, NEW_KEY)) continue;
      if (!opens(secret, OLD_KEY)) throw new Error(`The saved key of "${connection.name}" opens with neither the old nor the new key. Nothing was changed.`);
      const path = `credentials.${field}`;
      updates.push({ updateOne: { filter: { _id: connection._id, [`${path}.iv`]: secret.iv }, update: { $set: { [path]: encrypt(decrypt(secret, OLD_KEY), NEW_KEY) } } } });
    }
    if (updates.length) {
      await client.withSession((session) =>
        session.withTransaction(async () => {
          const result = await db.collection("providerConnections").bulkWrite(updates, { session });
          if (result.matchedCount !== updates.length) throw new Error("A provider connection changed meanwhile. Nothing was changed; try again.");
        }),
      );
    }
    console.log(`${updates.length} saved provider keys re-encrypted`);
  } else throw new Error("MODE must be counts, check or rekey.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.close();
}
