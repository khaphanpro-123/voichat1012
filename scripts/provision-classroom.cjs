#!/usr/bin/env node
"use strict";

// Run manually in a visible local terminal. No secret arguments, .env, files,
// logs, Google Drive upload or production MongoDB connection.
const { randomBytes } = require("node:crypto");
const { hash } = require("bcryptjs");
const { readHiddenPassword } = require("./check-classroom-db.cjs");

const HOST = "classroomtest.3otlrtx.mongodb.net";
const DATABASE = "classroom_preview";

function parseOptions(args) {
  if (args.length === 1 && args[0] === "--help") return { help: true };
  if (args.length !== 6 || args[0] !== "--grade" || args[2] !== "--students" || args[4] !== "--user") {
    throw new Error("Use --grade 1|2|3|4|6|7|8|9 --students 1..39 --user <Atlas database user>");
  }
  const grade = Number(args[1]);
  const students = Number(args[3]);
  const username = args[5];
  if (![1, 2, 3, 4, 6, 7, 8, 9].includes(grade) || !Number.isInteger(students) || students < 1 || students > 39 ||
      !/^[^\s:@/]{1,128}$/.test(username)) throw new Error("Invalid grade, student count or user");
  return { grade, students, username };
}

function makeCredentials(students, bytes = randomBytes) {
  const secret = () => bytes(24).toString("base64url");
  return {
    classCode: `CL-${bytes(8).toString("hex").toUpperCase()}`,
    accounts: [
      { accountCode: "T01", role: "teacher", secret: secret() },
      ...Array.from({ length: students }, (_, index) => ({
        accountCode: `S${String(index + 1).padStart(2, "0")}`, role: "student", secret: secret(),
      })),
    ],
  };
}

async function provision({ grade, students, username, password }, { MongoClient, ObjectId, hashSecret = hash, bytes = randomBytes }) {
  const credentials = makeCredentials(students, bytes);
  const client = new MongoClient(`mongodb+srv://${HOST}/${DATABASE}`, {
    auth: { username, password }, authSource: "admin", tls: true,
    maxPoolSize: 1, minPoolSize: 0, serverSelectionTimeoutMS: 10000,
  });
  const classId = new ObjectId();
  try {
    await client.connect();
    const db = client.db(DATABASE);
    if (db.databaseName !== DATABASE) throw new Error("Unexpected database");
    const classes = db.collection("teachingclasses");
    const accounts = db.collection("teachingaccounts");
    const attempts = db.collection("teachingattempts");
    await classes.createIndex({ classCode: 1 }, { unique: true });
    await accounts.createIndex({ classId: 1, accountCode: 1 }, { unique: true });
    const attemptIndex = await attempts.createIndex({ classId: 1, accountId: 1, lessonId: 1 }, { unique: true });
    const index = (await attempts.listIndexes().toArray()).find((row) => row.name === attemptIndex);
    if (!index?.unique || index.key?.classId !== 1 || index.key?.accountId !== 1 || index.key?.lessonId !== 1) {
      throw new Error("Unique attempt index not verified");
    }
    const accountRows = [];
    for (const account of credentials.accounts) {
      accountRows.push({ classId, accountCode: account.accountCode, role: account.role,
        secretHash: await hashSecret(account.secret, 12), active: true,
        createdAt: new Date(), updatedAt: new Date() });
    }
    const session = client.startSession();
    try {
      await session.withTransaction(async () => {
        await classes.insertOne({ _id: classId, classCode: credentials.classCode,
          grade, maxStudents: students, active: false, writeVersion: 0,
          createdAt: new Date(), updatedAt: new Date() }, { session });
        await accounts.insertMany(accountRows, { session });
        const activated = await classes.updateOne({ _id: classId, active: false },
          { $set: { active: true, updatedAt: new Date() }, $inc: { writeVersion: 1 } }, { session });
        if (activated.matchedCount !== 1) throw new Error("Class activation failed");
      });
    } finally { await session.endSession(); }
    return { classId: String(classId), ...credentials };
  } finally { await client.close(); }
}

async function main(args = process.argv.slice(2)) {
  let password = "";
  try {
    const options = parseOptions(args);
    if (options.help) {
      console.log("node scripts/provision-classroom.cjs --grade 7 --students 3 --user <Atlas database user>");
      console.log("Run manually in a visible terminal. Secrets appear once on screen; never redirect output or paste it into chat.");
      return 0;
    }
    if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error("Visible interactive terminal required");
    password = await readHiddenPassword();
    const { MongoClient, ObjectId } = require("mongodb");
    const result = await provision({ ...options, password }, { MongoClient, ObjectId });
    // Only the teacher's own terminal sees these one-time access slips.
    console.log(`Class ID for CLASSROOM_PILOT_CLASS_ID: ${result.classId}`);
    console.log(`Class code: ${result.classCode}`);
    for (const account of result.accounts) console.log(`${account.role} ${account.accountCode}: ${account.secret}`);
    console.log("Store access slips only in a school-approved restricted location. Close this terminal after distribution.");
    return 0;
  } catch {
    console.error("Provisioning failed. Check the Free Atlas connection, scoped permissions and inputs. No credential details were logged.");
    return 1;
  } finally { password = ""; }
}

module.exports = { parseOptions, makeCredentials, provision, main, HOST, DATABASE };
if (require.main === module) main().then((code) => { process.exitCode = code; });
