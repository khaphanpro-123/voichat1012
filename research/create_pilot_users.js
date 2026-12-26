#!/usr/bin/env node
/**
 * create_pilot_users.js — Tạo sẵn tài khoản VietTalk cho lớp pilot.
 *
 * Chạy: node research/create_pilot_users.js [so_luong]   (mặc định 20)
 *
 * Ghi thẳng vào PRODUCTION `viettalk` DB (User collection) — đây là tài
 * khoản app, không phải dữ liệu nghiên cứu. Bypass rate-limit của
 * /api/auth/register vì tạo hàng loạt.
 *
 * Output: research/PILOT_ACCOUNTS.csv (gitignored — chứa mật khẩu, KHÔNG commit).
 * Mapping: pilot_p0001 ↔ participant code P0001, v.v.
 */

const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");

// Load .env (app env — User collection nằm ở production DB)
const envPath = path.join(__dirname, "..", ".env");
const env = {};
for (const line of fs.readFileSync(envPath, "utf-8").split("\n")) {
  const s = line.trim();
  if (!s || s.startsWith("#")) continue;
  const eq = s.indexOf("=");
  if (eq < 0) continue;
  let v = s.slice(eq + 1).trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  env[s.slice(0, eq).trim()] = v;
}
const uri = env.MONGO_URI;
const dbName = env.MONGO_DB || "viettalk";
if (!uri) { console.error("❌ MONGO_URI missing in .env"); process.exit(1); }
if (dbName !== "viettalk") { console.error(`❌ Refusing non-production dbName=${dbName}`); process.exit(1); }

const COUNT = parseInt(process.argv[2] || "20", 10);

function genPassword(tag) {
  // Đủ rule register: 6+ ký tự, hoa, thường, số, ký tự đặc biệt. Duy nhất/user.
  return `Vt!${tag}${crypto.randomBytes(3).toString("hex")}`;
}

(async () => {
  const mongoose = require("mongoose");
  const conn = await mongoose.createConnection(uri, { dbName, maxPoolSize: 2 }).asPromise();
  const users = conn.db.collection("users");

  const rows = ["participant_code,username,email,password"];
  let created = 0, existed = 0;

  for (let i = 1; i <= COUNT; i++) {
    const pcode = `P${String(i).padStart(4, "0")}`;
    const username = `pilot_${pcode.toLowerCase()}`; // pilot_p0001
    const email = `${username}@pilot.local`;
    const existing = await users.findOne({ $or: [{ username }, { email }] });
    if (existing) {
      console.log(`  = ${username} đã tồn tại — bỏ qua`);
      existed++;
      continue;
    }
    const password = genPassword(pcode.slice(1));
    const hashed = await bcrypt.hash(password, 10);
    await users.insertOne({
      username,
      email,
      password: hashed,
      fullName: `Pilot ${pcode}`,
      role: "user",
      emailVerified: true,
      createdAt: new Date(),
    });
    rows.push(`${pcode},${username},${email},${password}`);
    created++;
  }

  const out = path.join(__dirname, "PILOT_ACCOUNTS.csv");
  fs.writeFileSync(out, rows.join("\n") + "\n");
  console.log(`\n✅ Tạo ${created} tài khoản mới, ${existed} đã có sẵn.`);
  console.log(`📄 Credentials → ${out} (gitignored, không commit)`);
  await conn.close();
})();
