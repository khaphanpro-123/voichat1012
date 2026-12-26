#!/usr/bin/env bash
# daily_export_dq.sh — Export dữ liệu nghiên cứu + chạy data-quality check.
#
# Pipeline: export_logs.py (Mongo → JSONL/CSV đã ẩn danh) → dq_check.py
# (8+2 checks, exit ≠ 0 nếu có 🚨). Chạy hằng ngày trong suốt thu thập dữ liệu
# để phát hiện drift/schema break ngay, không đợi đến cuối nghiên cứu.
#
# Chạy:
#   bash research/daily_export_dq.sh                # export đầy đủ
#   bash research/daily_export_dq.sh --since 2026-09-01   # incremental
#
# Yêu cầu trong .env.research:
#   RESEARCH_MONGO_URI (hoặc MONGO_URI) — URI kèm tên DB nghiên cứu
#   RESEARCH_SALT — bắt buộc, export_logs từ chối chạy nếu thiếu
#
# Lịch gợi ý (Windows Task Scheduler / cron):
#   30 2 * * * cd /path/to/voichat1012 && bash research/daily_export_dq.sh \
#       >> research/data/export/cron.log 2>&1
#
# Lưu ý: script KHÔNG backup DB — đó là việc của backup_research_db.sh.
# Hai job độc lập, có thể chạy cùng giờ.

set -euo pipefail

cd "$(dirname "$0")/.."

if [[ ! -f .env.research ]]; then
    echo "❌ .env.research not found"
    exit 1
fi

# shellcheck disable=SC1091
set -a; source .env.research; set +a

URI="${RESEARCH_MONGO_URI:-${MONGO_URI:-}}"
if [[ -z "$URI" ]]; then
    echo "❌ RESEARCH_MONGO_URI (or MONGO_URI) not set in .env.research"
    exit 1
fi
if [[ -z "${RESEARCH_SALT:-}" ]]; then
    echo "❌ RESEARCH_SALT not set — export_logs.py refuses to export identifiable data"
    exit 1
fi

PY="${PYTHON:-python}"
OUT="research/data/export"
EXTRA_ARGS=("$@")

echo "=== export_logs.py → $OUT ==="
"$PY" research/export_logs.py \
    --mongo-uri "$URI" \
    --salt "$RESEARCH_SALT" \
    --out "$OUT" \
    ${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}

echo "=== dq_check.py ==="
"$PY" research/dq_check.py --dir "$OUT" --study-weeks "${STUDY_WEEKS:-8}"

echo "✅ Daily export + DQ check done."
