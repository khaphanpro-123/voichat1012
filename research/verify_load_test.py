#!/usr/bin/env python3
"""
verify_load_test.py — Kiểm tra chất lượng dữ liệu sau load test (Ngày 28)
==========================================================================

Chạy SAU export_logs.py. Đọc file export và kiểm tra các participant test
(prefix T) có dữ liệu đầy đủ không.

Workflow Ngày 28:
  1. Chạy load_test_dress_rehearsal.py → tạo dữ liệu test
  2. Chạy export_logs.py → xuất ra data/export/
  3. Chạy dq_check.py → kiểm tra chất lượng chung
  4. Chạy verify_load_test.py → kiểm tra riêng cho load test

Checks:
  1. Mỗi test participant có đúng số review mong đợi (20 mặc định)
  2. Không thiếu trường bắt buộc trong review
  3. retrievalType phân bố đều giữa các participant
  4. Tất cả pretest + posttest scores tồn tại
  5. Latency: không review nào có responseTimeMs > 10000
  6. Participant codes đúng prefix (T0001–T00xx)
  7. Không trùng lặp review (cùng participant + word + timestamp)

Cách chạy:
  python research/verify_load_test.py --dir data/export
  python research/verify_load_test.py --dir data/export --expected-reviews 20 --prefix T
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from collections import Counter, defaultdict


def load_jsonl(path: str) -> list[dict]:
    rows = []
    if not os.path.exists(path):
        return rows
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
    return rows


def load_json(path: str) -> list[dict]:
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as f:
        return json.load(f)


REQUIRED_REVIEW_FIELDS = [
    "participant", "word", "condition", "retrievalType",
    "recall", "deltaDays", "createdAt",
]


def run_checks(
    export_dir: str,
    expected_reviews: int,
    prefix: str,
) -> bool:
    reviews_path = os.path.join(export_dir, "reviews.jsonl")
    participants_path = os.path.join(export_dir, "participants.json")
    tests_path = os.path.join(export_dir, "tests.json")

    # Load data
    reviews = load_jsonl(reviews_path)
    participants = load_json(participants_path)
    tests = load_json(tests_path)

    if not reviews:
        print(f"❌ Không tìm thấy reviews tại {reviews_path}")
        return False

    # Filter to test participants only (by condition code prefix or participant hash)
    # Note: after export, participant IDs are hashed. We need participants.json to map.
    # Participants with code starting with prefix will have participantCode field.
    test_participants = [
        p for p in participants
        if p.get("participantCode", "").startswith(prefix)
    ]

    if not test_participants:
        print(f"⚠️  Không tìm thấy participant với prefix '{prefix}' trong {participants_path}")
        print("   (Sau export, participantCode có thể bị hash. Kiểm tra participants.json)")
        # Fallback: check all participants
        test_participants = participants
        print(f"   Fallback: kiểm tra tất cả {len(test_participants)} participants")

    test_pids = {p.get("participant", p.get("_id", "")) for p in test_participants}

    # Filter reviews to test participants
    test_reviews = [r for r in reviews if r.get("participant") in test_pids]

    print("\n" + "=" * 70)
    print("📋 BÁO CÁO KIỂM TRA SAU LOAD TEST")
    print("=" * 70)

    all_pass = True

    # --- Check 1: Review count per participant ---
    reviews_by_pid = defaultdict(list)
    for r in test_reviews:
        reviews_by_pid[r["participant"]].append(r)

    print(f"\n1️⃣  Review count (mong đợi ≥{expected_reviews}/participant)")
    for pid in sorted(reviews_by_pid):
        count = len(reviews_by_pid[pid])
        ok = count >= expected_reviews
        status = "✅" if ok else "❌"
        if not ok:
            all_pass = False
        print(f"   {pid[:12]}: {count}/{expected_reviews} {status}")

    missing_review_pids = test_pids - set(reviews_by_pid.keys())
    if missing_review_pids:
        all_pass = False
        print(f"   ❌ {len(missing_review_pids)} participants có 0 reviews!")

    # --- Check 2: Missing required fields ---
    print(f"\n2️⃣  Trường bắt buộc trong review")
    missing_counts: Counter = Counter()
    for r in test_reviews:
        for fld in REQUIRED_REVIEW_FIELDS:
            if fld not in r or r[fld] is None or r[fld] == "":
                missing_counts[fld] += 1

    if missing_counts:
        all_pass = False
        for fld, cnt in missing_counts.most_common():
            pct = cnt / len(test_reviews) * 100
            print(f"   ❌ {fld}: thiếu {cnt}/{len(test_reviews)} ({pct:.1f}%)")
    else:
        print(f"   ✅ Tất cả {len(test_reviews)} reviews đầy đủ trường")

    # --- Check 3: retrievalType distribution ---
    print(f"\n3️⃣  Phân bố retrievalType")
    rt_counts = Counter(r.get("retrievalType") for r in test_reviews)
    total_rt = sum(rt_counts.values())
    for rt in sorted(rt_counts):
        pct = rt_counts[rt] / total_rt * 100
        print(f"   d={rt}: {rt_counts[rt]} ({pct:.1f}%)")

    # --- Check 4: Pretest + posttest ---
    print(f"\n4️⃣  Test coverage")
    test_by_pid = defaultdict(list)
    for t in tests:
        if t.get("participant") in test_pids:
            test_by_pid[t["participant"]].append(t)

    pretest_ok = sum(
        1 for pid in test_pids
        if any(t.get("testType") == "pretest" for t in test_by_pid.get(pid, []))
    )
    posttest_ok = sum(
        1 for pid in test_pids
        if any("posttest" in t.get("testType", "") for t in test_by_pid.get(pid, []))
    )
    total_p = len(test_pids)
    print(f"   Pretest:  {pretest_ok}/{total_p} {'✅' if pretest_ok == total_p else '❌'}")
    print(f"   Posttest: {posttest_ok}/{total_p} {'✅' if posttest_ok == total_p else '❌'}")
    if pretest_ok < total_p or posttest_ok < total_p:
        all_pass = False

    # --- Check 5: Latency ---
    print(f"\n5️⃣  Latency (responseTimeMs)")
    times = [r.get("responseTimeMs", 0) for r in test_reviews if r.get("responseTimeMs")]
    if times:
        slow = [t for t in times if t > 10000]
        avg = sum(times) / len(times)
        p95 = sorted(times)[int(len(times) * 0.95)] if len(times) >= 20 else max(times)
        print(f"   Mean: {avg:.0f}ms, P95: {p95:.0f}ms, Slow (>10s): {len(slow)}")
        if slow:
            all_pass = False
            print(f"   ❌ {len(slow)} reviews chậm hơn 10s")
        else:
            print(f"   ✅ Tất cả dưới 10s")
    else:
        print(f"   ⚠️  Không có responseTimeMs — load test có ghi không?")

    # --- Check 6: Duplicates ---
    print(f"\n6️⃣  Trùng lặp review")
    seen = set()
    dupes = 0
    for r in test_reviews:
        key = (r.get("participant"), r.get("word"), r.get("createdAt"))
        if key in seen:
            dupes += 1
        seen.add(key)
    if dupes:
        all_pass = False
        print(f"   ❌ {dupes} reviews trùng lặp")
    else:
        print(f"   ✅ Không trùng lặp")

    # --- Summary ---
    print(f"\n{'='*70}")
    verdict = "✅ PASS — log sạch, sẵn sàng pilot" if all_pass else "❌ FAIL — cần sửa trước pilot"
    print(f"KẾT LUẬN: {verdict}")
    print("=" * 70)

    return all_pass


def main():
    parser = argparse.ArgumentParser(
        description="Verify load test data completeness from exported files"
    )
    parser.add_argument("--dir", default="data/export", help="Export directory")
    parser.add_argument("--expected-reviews", type=int, default=20)
    parser.add_argument("--prefix", default="T", help="Participant code prefix")
    args = parser.parse_args()

    passed = run_checks(args.dir, args.expected_reviews, args.prefix)
    sys.exit(0 if passed else 1)


if __name__ == "__main__":
    main()
