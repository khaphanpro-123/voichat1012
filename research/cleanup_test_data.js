#!/usr/bin/env node
/**
 * cleanup_test_data.js — Xoá dữ liệu nghiên cứu của tài khoản test/pilot.
 *
 * Dùng TRƯỚC khi mở pilot thật: xoá toàn bộ vết của các participantCode
 * đã dùng để test hệ thống (vd P0001 mô phỏng, P9901 verify local) để chúng
 * không lọt vào phân tích.
 *
 * Chạy:
 *   node research/cleanup_test_data.js --codes P0001,P9901            # dry-run (mặc định)
 *   node research/cleanup_test_data.js --codes P0001,P9901 --apply    # xoá thật
 *   node research/cleanup_test_data.js --pilot --apply                # mọi P#### có ≤5 reviews
 *
 * Mặc định KHÔNG xoá bản ghi Participant (enrolment) — chỉ xoá dữ liệu
 * hành vi. Thêm --include-participants để xoá luôn (participantCode sẽ
 * được giải phóng cho người khác dùng — chỉ dùng cho tài khoản test,
 * KHÔNG dùng cho người tham gia thật đã withdraw; withdraw dùng
 * /api/research/withdraw).
 *
 * Collections quét (db viettalk_research):
 *   reviewlogs (userId), researchdecisionreceipts, researchsm2states,
 *   researchtimingstates, decisionlogs (participantCode),
 *   testresults + judgescores (participantCode / testResultId),
 *   pretestsubmissions (usedByParticipantCode), participants (tuỳ chọn)
 */

const path = require("path");
const fs = require("fs");
const dns = require("dns");

// Load env giống create_pilot_users.js + .env.research nếu có
function loadEnv(file) {
  const p = path.join(__dirname, "..", file);
  if (!fs.existsSync(p)) return {};
  const env = {};
  for (const line of fs.readFileSync(p, "utf-8").split("\n")) {
    const s = line.trim();
    if (!s || s.startsWith("#")) continue;
    const eq = s.indexOf("=");
    if (eq < 0) continue;
    let v = s.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    env[s.slice(0, eq).trim()] = v;
  }
  return env;
}
const env = { ...loadEnv(".env"), ...loadEnv(".env.local"), ...loadEnv(".env.research") };
if (env.RESEARCH_DNS_SERVERS) {
  try { dns.setServers(env.RESEARCH_DNS_SERVERS.split(",").map((s) => s.trim())); } catch {}
}

const uri = env.RESEARCH_MONGO_URI || env.MONGO_URI;
if (!uri) { console.error("MONGO_URI / RESEARCH_MONGO_URI missing"); process.exit(1); }
// Đổi db path → viettalk_research (giống lib/researchDb.ts)
const researchUri = /\/[^/?]+(\?|#|$)/.test(uri)
  ? uri.replace(/\/[^/?]+(\?|#|$)/, "/viettalk_research$1")
  : uri.replace(/(\?|#|$)/, "/viettalk_research$1");
if (/\/viettalk(\?|$)/.test(researchUri) && !researchUri.includes("viettalk_research")) {
  console.error("URI trỏ nhầm production DB — dừng."); process.exit(1);
}

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const INCLUDE_PARTICIPANTS = args.includes("--include-participants");
const PILOT_MODE = args.includes("--pilot");
const codesIdx = args.indexOf("--codes");
const CODES = codesIdx >= 0 ? args[codesIdx + 1].split(",").map((s) => s.trim()).filter(Boolean) : [];

if (!APPLY) console.log("MODE: dry-run (thêm --apply để xoá thật)\n");
if (PILOT_MODE) console.log("MODE: --pilot (participant có ≤5 reviews)\n");

const COLLECTIONS_BY_CODE = [
  "reviewlogs",
  "researchdecisionreceipts",
  "researchsm2states",
  "researchtimingstates",
  "decisionlogs",
  "testresults",
  "pretestsubmissions",
];

(async () => {
  const mongoose = require("mongoose");
  const conn = await mongoose.createConnection(researchUri, {
    dbName: "viettalk_research", maxPoolSize: 2,
  }).asPromise();
  const db = conn.db;

  // Resolve danh sách codes
  let codes = CODES;
  if (PILOT_MODE) {
    // Mọi participantCode có tổng reviews ≤ 5 — heuristic "tài khoản test".
    const agg = await db.collection("reviewlogs").aggregate([
      { $group: { _id: "$userId", n: { $sum: 1 } } },
      { $match: { n: { $lte: 5 } } },
    ]).toArray();
    codes = agg.map((r) => r._id).filter(Boolean);
    console.log(`--pilot resolved ${codes.length} codes (≤5 reviews)`);
  }
  if (!codes.length) { console.log("Không có codes nào — thoát."); await conn.close(); return; }
  console.log("Codes:", codes.join(", "));

  const inCodes = { $in: codes };
  let totalDeleted = 0;

  // judgescores liên kết qua testResultId — phải lấy ids TRƯỚC khi xoá
  // testresults, nếu không sẽ bỏ sót điểm chấm mồ côi.
  const testResultIds = (await db.collection("testresults")
    .find({ participantCode: inCodes }, { projection: { _id: 1 } }).toArray())
    .map((x) => x._id);
  if (testResultIds.length) {
    const q = { testResultId: { $in: testResultIds } };
    const count = await db.collection("judgescores").countDocuments(q);
    if (APPLY && count > 0) {
      const res = await db.collection("judgescores").deleteMany(q);
      console.log(`  judgescores(by testResultId): deleted ${res.deletedCount}/${count}`);
      totalDeleted += res.deletedCount;
    } else {
      console.log(`  judgescores(by testResultId): ${count} docs ${APPLY ? "" : "(dry-run)"}`);
      totalDeleted += count;
    }
  }

  for (const name of COLLECTIONS_BY_CODE) {
    const q = name === "reviewlogs" ? { userId: inCodes }
      : name === "pretestsubmissions" ? { usedByParticipantCode: inCodes }
      : { participantCode: inCodes };
    const col = db.collection(name);
    const count = await col.countDocuments(q);
    if (APPLY && count > 0) {
      const res = await col.deleteMany(q);
      console.log(`  ${name}: deleted ${res.deletedCount}/${count}`);
      totalDeleted += res.deletedCount;
    } else {
      console.log(`  ${name}: ${count} docs ${APPLY ? "" : "(dry-run)"}`);
      totalDeleted += count;
    }
  }

  if (INCLUDE_PARTICIPANTS) {
    const q = { participantCode: inCodes };
    const count = await db.collection("participants").countDocuments(q);
    if (APPLY && count > 0) {
      const res = await db.collection("participants").deleteMany(q);
      console.log(`  participants: deleted ${res.deletedCount}/${count}`);
      totalDeleted += res.deletedCount;
    } else {
      console.log(`  participants: ${count} docs ${APPLY ? "" : "(dry-run)"}`);
      totalDeleted += count;
    }
  } else {
    console.log("  participants: GIỮ NGUYÊN (bỏ qua — thêm --include-participants để xoá)");
  }

  console.log(`\nTotal ${APPLY ? "deleted" : "would delete"}: ${totalDeleted} documents`);
  if (!APPLY) console.log("Chạy lại với --apply để thực thi.");
  await conn.close();
})().catch((e) => { console.error(e); process.exit(1); });
