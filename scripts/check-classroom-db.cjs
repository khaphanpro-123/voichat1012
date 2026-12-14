#!/usr/bin/env node
"use strict";

// Local interactive diagnostic. No dotenv, password argument, saved URI,
// documents, writes, indexes, sample data or app/research model imports.
const readline = require("node:readline");
const DATABASE = "classroom_preview";

function parseArguments(args) {
  if (args.length === 1 && args[0] === "--help") return { help: true };
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    if (!["--host", "--user"].includes(args[i]) || !args[i + 1] || options[args[i]]) {
      throw new Error("Invalid arguments");
    }
    options[args[i]] = args[i + 1];
  }
  const host = options["--host"];
  const username = options["--user"];
  // Host only: never accept credentials, a URI, port, path or query string.
  if (typeof host !== "string" || host.length > 253 ||
      !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.mongodb\.net$/i.test(host) || host.includes("..")) {
    throw new Error("Atlas hostname required");
  }
  if (typeof username !== "string" || !username.trim() || username.length > 128 || /[\x00-\x20]/.test(username)) {
    throw new Error("Database username required");
  }
  return { host, username };
}

function readHiddenPassword(input = process.stdin, output = process.stderr) {
  if (!input.isTTY || typeof input.setRawMode !== "function") {
    return Promise.reject(new Error("Interactive terminal required"));
  }
  return new Promise((resolve, reject) => {
    let password = "";
    const wasRaw = Boolean(input.isRaw);
    const wasPaused = input.isPaused();
    const finish = (error) => {
      input.removeListener("keypress", onKey);
      input.removeListener("end", onEnd);
      input.removeListener("error", onError);
      input.setRawMode(wasRaw);
      if (wasPaused) input.pause();
      output.write("\n");
      const value = password;
      password = "";
      if (error) reject(error);
      else if (!value) reject(new Error("Password required"));
      else resolve(value);
    };
    const onEnd = () => finish(new Error("Input ended"));
    const onError = () => finish(new Error("Input failed"));
    const onKey = (text, key = {}) => {
      if ((key.ctrl && key.name === "c") || (key.ctrl && key.name === "d")) {
        finish(new Error("Cancelled"));
      } else if (key.name === "return" || key.name === "enter") finish();
      else if (key.name === "backspace") password = password.slice(0, -1);
      else if (!key.ctrl && !key.meta && typeof text === "string" && !/[\r\n\x00-\x1f]/.test(text)) {
        password += text;
        if (password.length > 1024) finish(new Error("Input too long"));
      }
    };
    readline.emitKeypressEvents(input);
    input.setRawMode(true);
    output.write("Database password (hidden; local terminal only): ");
    input.on("keypress", onKey);
    input.once("end", onEnd);
    input.once("error", onError);
    input.resume();
  });
}

async function checkConnection({ host, username, password }, MongoClient) {
  // No password appears in this URI, including in driver error strings.
  const client = new MongoClient(`mongodb+srv://${host}/${DATABASE}`, {
    auth: { username, password }, authSource: "admin", tls: true,
    maxPoolSize: 1, minPoolSize: 0, serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000, socketTimeoutMS: 10000,
  });
  try {
    await client.connect();
    const db = client.db(DATABASE);
    if (db.databaseName !== DATABASE) throw new Error("Unexpected database");
    const ping = await db.command({ ping: 1 }, { maxTimeMS: 10000 });
    if (ping.ok !== 1) throw new Error("Ping failed");
    const collections = await db.listCollections({}, { nameOnly: true, maxTimeMS: 10000 }).toArray();
    return { database: DATABASE, ping: true, collectionAccess: true,
      collectionCount: collections.length, diagnosticReadOnly: true };
  } finally { await client.close(); }
}

async function main(args = process.argv.slice(2), dependencies = {}) {
  let password = "";
  try {
    const options = parseArguments(args);
    if (options.help) {
      console.log("node scripts/check-classroom-db.cjs --host <cluster.mongodb.net> --user <database-user>");
      console.log("Enter the password only at the hidden local prompt. No data or indexes are written.");
      console.log("An empty database listing confirms access, not that a stored database already exists.");
      return 0;
    }
    password = await (dependencies.readPassword || readHiddenPassword)();
    const MongoClient = dependencies.loadMongoClient
      ? dependencies.loadMongoClient() : require("mongodb").MongoClient;
    const result = await checkConnection({ ...options, password }, MongoClient);
    console.log(JSON.stringify(result));
    return 0;
  } catch {
    // Never print an error object/message that might contain connection input.
    console.error("CHECK FAILED: verify local input, scoped DB-user permissions and the Atlas IP access list. No error details or credentials were logged.");
    return 1;
  } finally { password = ""; }
}

module.exports = { parseArguments, readHiddenPassword, checkConnection, main, DATABASE };
if (require.main === module) main().then((code) => { process.exitCode = code; });
