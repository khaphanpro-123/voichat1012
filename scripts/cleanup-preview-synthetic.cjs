/* Offline, narrowly scoped QA cleanup. Never import this from an API route. */
const { MongoClient, ObjectId } = require("mongodb");

// Raw Mongo routes use "vocabulary"; the Mongoose Vocabulary model uses "vocabularies".
const ownedCollections = ["vocabulary", "vocabularies", "teaching_exposures", "userprogresses", "learningsessions", "document_history"];

function verifyPreviewHost(env) {
  const expected = env.EXPECTED_MONGO_HOST;
  if (typeof expected !== "string" || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.mongodb\.net$/.test(expected)) {
    throw new Error("EXPECTED_MONGO_HOST must be the exact Atlas SRV hostname verified in ClassroomTest");
  }
  let actual;
  try {
    const uri = new URL(env.MONGO_URI);
    if (uri.protocol !== "mongodb+srv:" || uri.port) throw new Error("Unsupported URI");
    actual = uri.hostname.toLowerCase();
  } catch {
    throw new Error("Expected a private MongoDB Atlas SRV URI");
  }
  if (actual !== expected) throw new Error("Atlas hostname does not match EXPECTED_MONGO_HOST");
}

function validateScope(env, nonce, confirm) {
  if (env.VERCEL_ENV !== "preview" || env.MONGO_DB !== "classroom_preview") {
    throw new Error("Cleanup requires VERCEL_ENV=preview and MONGO_DB=classroom_preview");
  }
  if (!/^[a-f0-9]{8}$/.test(nonce || "")) throw new Error("--nonce must be exactly 8 lowercase hex characters");
  if (confirm !== undefined && confirm !== nonce) throw new Error("--confirm must equal --nonce");
  return ["a", "b"].map((suffix) => ({
    email: `qa-${suffix}-${nonce}@example.invalid`,
    username: `qa_${suffix}_${nonce}`,
  }));
}

async function cleanup(db, identities, execute, nonce, options = {}) {
  if (db.databaseName !== "classroom_preview") throw new Error("Cleanup database mismatch; no deletion performed");
  const users = db.collection("users");
  const markerCollection = db.collection("synthetic_cleanup_runs");
  const marker = await markerCollection.findOne({ _id: nonce });
  const accounts = await users.find({ email: { $in: identities.map((item) => item.email) } },
    { projection: { _id: 1, email: 1, username: 1, fullName: 1, role: 1 } }).toArray();
  if (accounts.some((user) => !identities.some((identity) =>
    user.email === identity.email && user.username === identity.username &&
    user.fullName === "SYNTHETIC QA" && user.role === "user")) ||
    identities.some((identity) => accounts.filter((user) => user.email === identity.email).length > 1)) {
    throw new Error("Account identity mismatch; no deletion performed");
  }
  if (!marker && !options.allowPartial && identities.some((identity) => accounts.filter((user) => user.email === identity.email).length !== 1)) {
    throw new Error("Expected one qa-a and one qa-b account; no deletion performed");
  }
  if (marker && ((!options.allowPartial && marker.accounts?.length !== 2) ||
      !Array.isArray(marker.accounts) || marker.accounts.some((item) =>
        !identities.some((identity) => identity.email === item.email) || !/^[a-f0-9]{24}$/.test(item.id || "")) ||
      new Set(marker.accounts.map((item) => item.email)).size !== marker.accounts.length ||
      accounts.some((user) => !marker.accounts.some((item) => item.email === user.email)) ||
      accounts.some((user) => marker.accounts.find((item) => item.email === user.email)?.id !== String(user._id)))) {
    throw new Error("Cleanup marker mismatch; no deletion performed");
  }
  const markerAccounts = marker?.accounts ?? accounts.map((user) => ({ email: user.email, id: String(user._id) }));
  const ids = markerAccounts.map((item) => item.id);
  const objectIds = ids.map((id) => new ObjectId(id));
  const owned = { userId: { $in: [...ids, ...objectIds] } };
  const available = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((item) => item.name));
  const unknown = [...available].filter((name) => name !== "users" && name !== "synthetic_cleanup_runs" && !ownedCollections.includes(name));
  for (const name of unknown) {
    if (await db.collection(name).countDocuments(owned, { limit: 1 })) {
      throw new Error(`Unexpected owned records in ${name}; no deletion performed`);
    }
  }
  const before = {};
  for (const name of ownedCollections) before[name] = available.has(name) ? await db.collection(name).countDocuments(owned) : 0;
  if (!execute) return { mode: "dry-run", accountCount: accounts.length, ownedCounts: before };

  // Revoke core API access first. The Preview core routes recheck user existence.
  if (!marker) await markerCollection.insertOne({ _id: nonce, accounts: markerAccounts, createdAt: new Date() });
  const removed = await users.deleteMany({ _id: { $in: objectIds }, email: { $in: identities.map((item) => item.email) } });
  if (removed.deletedCount !== accounts.length) throw new Error("Account revocation incomplete; retry cleanup before further QA");
  for (const name of ownedCollections) if (available.has(name)) await db.collection(name).deleteMany(owned);
  const remaining = {};
  for (const name of ownedCollections) remaining[name] = available.has(name) ? await db.collection(name).countDocuments(owned) : 0;
  const remainingAccounts = await users.countDocuments({ _id: { $in: objectIds } });
  if (remainingAccounts || Object.values(remaining).some(Boolean)) {
    throw new Error("Post-delete verification failed; do not claim cleanup complete");
  }
  await markerCollection.updateOne({ _id: nonce }, { $set: { verifiedAt: new Date() } });
  // Database counts alone do not revoke legacy JWTs. Mandatory operational gate:
  // rotate NEXTAUTH_SECRET for Preview ONLY, redeploy Preview, then verify an old
  // cookie is rejected there before claiming session revocation.
  return { mode: "database-cleared", accountCount: removed.deletedCount, ownedCounts: before,
    remainingAccounts, remainingCounts: remaining,
    sessionRevocation: "PENDING_PREVIEW_SECRET_ROTATION_AND_OLD_COOKIE_CHECK" };
}

async function main() {
  const nonce = process.argv.find((arg) => arg.startsWith("--nonce="))?.slice(8);
  const confirm = process.argv.find((arg) => arg.startsWith("--confirm="))?.slice(10);
  // Explicit recovery option for an interrupted runner after only one account
  // was provisioned. Manual cleanup remains strict unless this flag is given.
  const allowPartial = process.argv.includes("--allow-partial");
  const identities = validateScope(process.env, nonce, confirm);
  verifyPreviewHost(process.env); // Before any connection or database operation.
  const client = new MongoClient(process.env.MONGO_URI, { maxPoolSize: 1, serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const result = await cleanup(client.db("classroom_preview"), identities, confirm !== undefined, nonce, { allowPartial });
    console.log(JSON.stringify(result));
  } finally {
    await client.close();
  }
}

if (require.main === module) main().catch((error) => {
  // Driver errors may contain connection details; never echo them to terminal logs.
  console.error("Cleanup stopped. Check local scope/connection and rerun dry-run; no completion is claimed.");
  process.exitCode = 1;
});

module.exports = { validateScope, verifyPreviewHost, cleanup };
