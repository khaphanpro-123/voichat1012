#!/usr/bin/env node
/**
 * db_counts.js — Đếm document từng collection trong một MongoDB database.
 *
 * Dùng bởi restore_drill.sh để so sánh source DB vs DB restore thử.
 *
 * Chạy:
 *   node research/db_counts.js "<mongo-uri>" <dbName>
 *
 * Output: JSON một dòng { "<collection>": <count>, ... } ra stdout.
 * KHÔNG in URI ra ngoài (có thể chứa credential).
 */

const mongoose = require("mongoose");
const dns = require("dns");

// Một số mạng chặn SRV query mongodb+srv (querySrv ECONNREFUSED) — cùng workaround
// với verify_env.js: RESEARCH_DNS_SERVERS=8.8.8.8,1.1.1.1
if (process.env.RESEARCH_DNS_SERVERS) {
  try {
    dns.setServers(process.env.RESEARCH_DNS_SERVERS.split(",").map((s) => s.trim()));
  } catch { /* ignore */ }
}

async function main() {
  const [uri, dbName] = process.argv.slice(2);
  if (!uri || !dbName) {
    console.error("usage: node db_counts.js <mongo-uri> <dbName>");
    process.exit(2);
  }
  const conn = await mongoose.createConnection(uri, {
    dbName,
    maxPoolSize: 1,
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 10000,
  }).asPromise();
  try {
    const cols = await conn.db.listCollections().toArray();
    const out = {};
    for (const c of cols) {
      out[c.name] = await conn.db.collection(c.name).countDocuments();
    }
    // In JSON thuần ra stdout — caller parse, không thêm text nào khác.
    process.stdout.write(JSON.stringify(out));
  } finally {
    await conn.close();
  }
}

main().catch((e) => {
  console.error(`db_counts failed: ${e.message}`);
  process.exit(1);
});
