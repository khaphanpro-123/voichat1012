#!/usr/bin/env bash
# restore_drill.sh — Ngày 6 exit criterion: chứng minh backup restore được.
#
# "Backup chưa từng restore thử là backup không tồn tại."
#
# Flow:
#   1. Lấy backup .tar.gz MỚI NHẤT trong research/backups/ (hoặc đối số $1)
#   2. Giải nén ra thư mục tạm
#   3. mongorestore vào DB TẠM (<src>_restore_drill_<ts>) — KHÔNG đụng DB thật
#   4. Đếm document từng collection ở cả 2 DB, so sánh phải khớp 100%
#   5. In PASS/FAIL; giữ DB tạm lại để soi nếu FAIL, xoá nếu PASS
#      (set KEEP_RESTORE_DB=1 để luôn giữ)
#
# Chạy:
#   bash research/restore_drill.sh [path/to/backup.tar.gz]
#
# Yêu cầu:
#   - MongoDB Database Tools: mongorestore
#     https://www.mongodb.com/try/download/database-tools
#   - .env.research với MONGO_URI/MONGO_DB (DB nghiên cứu, KHÔNG production)
#   - node + mongoose (đã có trong repo) để đếm documents
#
# Lưu ý: restore ghi vào DB tạm trên CÙNG cluster → cần quyền tạo DB.
# Atlas M0 free cho phép. Sau drill nên xoá DB tạm (script tự xoá khi PASS;
# khi FAIL nó giữ lại và in tên DB để bạn kiểm tra rồi xoá tay).

set -euo pipefail

cd "$(dirname "$0")/.."

if [[ ! -f .env.research ]]; then
    echo "❌ .env.research not found"; exit 1
fi
# shellcheck disable=SC1091
set -a; source .env.research; set +a

URI="${RESEARCH_MONGO_URI:-${MONGO_URI:-}}"
SRC_DB="${RESEARCH_MONGO_DB:-${MONGO_DB:-viettalk_research}}"
if [[ -z "$URI" ]]; then echo "❌ MONGO_URI missing"; exit 1; fi
if [[ "$SRC_DB" == "viettalk" ]]; then echo "❌ Refusing: production DB"; exit 1; fi

TARBALL="${1:-}"
if [[ -z "$TARBALL" ]]; then
    TARBALL=$(ls -t research/backups/*.tar.gz 2>/dev/null | head -1 || true)
fi
if [[ -z "$TARBALL" || ! -f "$TARBALL" ]]; then
    echo "❌ No backup tarball found. Run research/backup_research_db.sh first."
    exit 1
fi
echo "📦 Using backup: $TARBALL"

if ! command -v mongorestore >/dev/null 2>&1; then
    echo "❌ mongorestore not found — install MongoDB Database Tools:"
    echo "   https://www.mongodb.com/try/download/database-tools"
    exit 2
fi

# MongoDB giới hạn tên DB 38 bytes — giữ suffix ngắn.
TMP_DB="${SRC_DB}_rd$(date +%s)"
if [[ ${#TMP_DB} -gt 38 ]]; then
    TMP_DB="${SRC_DB:0:$((38 - 13))}_rd$(date +%s)"
fi
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

echo "🗜️  Extracting…"
tar -xzf "$TARBALL" -C "$WORK"
DUMP_DIR=$(find "$WORK" -maxdepth 1 -mindepth 1 -type d | head -1)
if [[ -z "$DUMP_DIR" ]]; then echo "❌ Tarball has no dump dir"; exit 1; fi

echo "♻️  Restoring into temp DB: $TMP_DB"
mongorestore --uri="$URI" \
    --nsFrom="${SRC_DB}.*" --nsTo="${TMP_DB}.*" \
    --dir="$DUMP_DIR" --quiet

echo "🔢 Counting documents (source vs restored)…"
SRC_JSON=$(node research/db_counts.js "$URI" "$SRC_DB")
TMP_JSON=$(node research/db_counts.js "$URI" "$TMP_DB")

node -e '
const src = JSON.parse(process.argv[1]);
const tmp = JSON.parse(process.argv[2]);
const keys = new Set([...Object.keys(src), ...Object.keys(tmp)]);
let fail = 0;
for (const k of [...keys].sort()) {
  const a = src[k] ?? 0, b = tmp[k] ?? 0;
  const mark = a === b ? "✅" : "🚨";
  if (a !== b) fail++;
  console.log(`  ${mark} ${k}: source=${a} restored=${b}`);
}
process.exit(fail ? 1 : 0);
' "$SRC_JSON" "$TMP_JSON"

RESULT=$?
if [[ $RESULT -eq 0 ]]; then
    echo "✅ RESTORE DRILL PASS — backup $TARBALL restores 100%."
    # Drop temp DB (best effort — no mongosh guaranteed; use node)
    if [[ "${KEEP_RESTORE_DB:-0}" != "1" ]]; then
        node -e '
          const dns = require("dns");
          if (process.env.RESEARCH_DNS_SERVERS) {
            try { dns.setServers(process.env.RESEARCH_DNS_SERVERS.split(",").map(s => s.trim())); } catch {}
          }
          const mongoose = require("mongoose");
          (async () => {
            const conn = await mongoose.createConnection(process.argv[1], {
              dbName: process.argv[2], maxPoolSize: 1, serverSelectionTimeoutMS: 10000,
            }).asPromise();
            await conn.db.dropDatabase();
            await conn.close();
            console.log("🧹 Temp DB dropped.");
          })().catch(e => { console.error("drop failed (drop manually):", e.message); process.exit(0); });
        ' "$URI" "$TMP_DB" || true
    else
        echo "ℹ️  KEEP_RESTORE_DB=1 — temp DB kept: $TMP_DB"
    fi
else
    echo "🚨 RESTORE DRILL FAIL — counts mismatch. Temp DB kept for inspection: $TMP_DB"
    echo "   Inspect rồi xoá tay: db.getSiblingDB(\"$TMP_DB\").dropDatabase()"
    exit 1
fi
