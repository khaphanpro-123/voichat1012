#!/usr/bin/env python3
"""
generate_report.py — Tổng hợp dữ liệu export thành báo cáo Markdown điền
khung Bảng 7A / 7B / 7C của bài báo.

Input : thư mục output của export_logs.py (reviews.jsonl/.csv,
        participants.json, tests.json, judgescores.json)
Output: research/reports/RUN_REPORT_<date>.md (+ .json số liệu thô)

Chạy:
    python research/generate_report.py --dir research/data/export
    python research/generate_report.py --dir research/data/export --boot 200

Lưu ý:
- participant trong export đã được anon hoá (salted hash) — report này
  an toàn để đính kèm/phát hành nội bộ, KHÔNG chứa danh tính.
- Phần mô hình DART (7B) chỉ chạy khi đủ dữ liệu; với ít dữ liệu nó in
  cảnh báo thay vì crash — số liệu mô tả vẫn luôn được sinh.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
from collections import defaultdict
from datetime import datetime, timezone

sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def load_jsonl(path):
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


def load_json(path):
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def fnum(x, nd=3):
    if x is None:
        return "—"
    try:
        v = float(x)
    except (TypeError, ValueError):
        return "—"
    if math.isnan(v) or math.isinf(v):
        return "—"
    return f"{v:.{nd}f}"


def pct(x):
    return "—" if x is None else f"{x * 100:.1f}%"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default="data/export")
    ap.add_argument("--out", default=None, help="thư mục reports (mặc định research/reports)")
    ap.add_argument("--boot", type=int, default=200,
                    help="số bootstrap cho LRT (mặc định 200 cho nhanh; prereg dùng 1000)")
    args = ap.parse_args()

    reviews = load_jsonl(os.path.join(args.dir, "reviews.jsonl"))
    participants = load_json(os.path.join(args.dir, "participants.json"))
    tests = load_json(os.path.join(args.dir, "tests.json"))
    judges = load_json(os.path.join(args.dir, "judgescores.json"))

    stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    outdir = args.out or os.path.join(os.path.dirname(__file__), "reports")
    os.makedirs(outdir, exist_ok=True)
    report_path = os.path.join(outdir, f"RUN_REPORT_{stamp}.md")

    # index participants by anon code (reviews use anon(participantCode))
    part_by_anon = {p.get("participant"): p for p in participants}
    cond_by_anon = {p.get("participant"): p.get("condition") for p in participants}
    age_by_anon = {p.get("participant"): p.get("ageGroup") or "unknown" for p in participants}

    # ---------- Bảng 7A: dòng người học theo nhóm tuổi × điều kiện ----------
    cells = defaultdict(lambda: {"enrolled": 0, "withdrawn": 0, "completed": 0,
                                 "reviews": 0, "pretest": []})
    for p in participants:
        key = (p.get("ageGroup") or "unknown", p.get("condition") or "?")
        c = cells[key]
        c["enrolled"] += 1
        if p.get("dropoutAt"):
            c["withdrawn"] += 1
        if p.get("finishedAt"):
            c["completed"] += 1
        c["reviews"] += p.get("totalReviews") or 0
        if p.get("pretestScore") is not None:
            c["pretest"].append(p["pretestScore"])

    lines = []
    lines.append(f"# RUN REPORT — {stamp}")
    lines.append("")
    lines.append(f"Nguồn: `{args.dir}` · reviews={len(reviews)} · "
                 f"participants={len(participants)} · tests={len(tests)} · judges={len(judges)}")
    lines.append("")
    lines.append("## Bảng 7A — Dòng người học (theo nhóm tuổi × điều kiện)")
    lines.append("")
    lines.append("| Nhóm tuổi | Điều kiện | Enrol | Rút lui | Hoàn thành | "
                 "Pretest TB | Tổng reviews |")
    lines.append("|---|---|---:|---:|---:|---:|---:|")
    for (age, cond) in sorted(cells):
        c = cells[(age, cond)]
        pre = sum(c["pretest"]) / len(c["pretest"]) if c["pretest"] else None
        lines.append(f"| {age} | {cond} | {c['enrolled']} | {c['withdrawn']} | "
                     f"{c['completed']} | {fnum(pre, 1)} | {c['reviews']} |")
    lines.append("")

    # ---------- Tuân thủ theo ngày ----------
    by_day = defaultdict(set)
    for r in reviews:
        ca = r.get("createdAt")
        pid = r.get("participant")
        if ca and pid:
            by_day[str(ca)[:10]].add(pid)
    if by_day:
        days = sorted(by_day)
        active_series = [len(by_day[d]) for d in days]
        lines.append("## Tuân thủ — học viên active mỗi ngày")
        lines.append("")
        lines.append(f"- Số ngày có dữ liệu: {len(days)}")
        lines.append(f"- Active TB/ngày: {sum(active_series)/len(active_series):.1f}")
        lines.append(f"- Max active/ngày: {max(active_series)} "
                     f"({days[active_series.index(max(active_series))]})")
        lines.append(f"- Min active/ngày: {min(active_series)}")
        lines.append("")

    # ---------- retrievalType balance ----------
    rt_counts = defaultdict(int)
    for r in reviews:
        rt_counts[r.get("retrievalType")] += 1
    total_rt = sum(rt_counts.values())
    lines.append("## Cân bằng loại truy hồi (HOW)")
    lines.append("")
    if total_rt:
        for d in sorted(rt_counts):
            lines.append(f"- retrievalType {d}: {rt_counts[d]} ({rt_counts[d]/total_rt*100:.1f}%)")
        thin = [d for d in range(4) if rt_counts.get(d, 0) / total_rt < 0.10]
        if thin:
            lines.append(f"- ⚠️ dưới 10% (α có thể mất định danh): {thin}")
    else:
        lines.append("- Chưa có dữ liệu")
    lines.append("")

    # ---------- recall theo điều kiện × retrievalType ----------
    stats = defaultdict(lambda: [0, 0.0])  # (cond, rt) -> [n, sum_recall]
    for r in reviews:
        cond = cond_by_anon.get(r.get("participant")) or r.get("condition") or "?"
        rt = r.get("retrievalType")
        rec = r.get("recall")
        if rt is None or rec is None:
            continue
        k = (cond, rt)
        stats[k][0] += 1
        stats[k][1] += float(rec)
    lines.append("## Recall theo điều kiện × loại truy hồi")
    lines.append("")
    lines.append("| Điều kiện | d | n | Recall TB |")
    lines.append("|---|---:|---:|---:|")
    for (cond, rt) in sorted(stats):
        n, s = stats[(cond, rt)]
        lines.append(f"| {cond} | {rt} | {n} | {s/n:.3f} |")
    lines.append("")

    # ---------- Bảng 7B: DART vs HLR ----------
    lines.append("## Bảng 7B — Dự báo DART vs HLR")
    lines.append("")
    model_rows = []
    for r in reviews:
        fv = r.get("featureVector")
        delta = r.get("serverDeltaDays", r.get("deltaDays"))
        cond = cond_by_anon.get(r.get("participant")) or r.get("condition")
        if (not fv or delta is None or r.get("recall") is None
                or cond not in ("dart", "hlr")):
            continue
        model_rows.append({
            "userId": r.get("participant"),
            "featureVector": fv,
            "retrievalType": r.get("retrievalType") or 0,
            "deltaDays": float(delta),
            "recall": float(r["recall"]),
        })
    cond_map = {r.get("participant"): (cond_by_anon.get(r.get("participant")) or r.get("condition"))
                for r in reviews}
    dart_rows = [r for r in model_rows if cond_map.get(r["userId"]) == "dart"]
    hlr_rows = [r for r in model_rows if cond_map.get(r["userId"]) == "hlr"]
    lines.append(f"- Rows DART: {len(dart_rows)} · HLR: {len(hlr_rows)}")
    if len(dart_rows) >= 30 and len(hlr_rows) >= 30:
        try:
            sys.path.insert(0, os.path.dirname(__file__))
            import dart_model  # noqa: E402

            def eval_arm(rows, label):
                import numpy as np
                X = np.array([r["featureVector"] for r in rows], dtype=float)
                D = np.array([r["deltaDays"] for r in rows], dtype=float)
                R = np.array([r["retrievalType"] for r in rows], dtype=float)
                Y = np.array([r["recall"] for r in rows], dtype=float)
                theta, alpha, *_ = dart_model.fit(X, D, R, Y, lam=1e-3, fit_alpha=True, seed=42)
                p = dart_model.recall_prob(dart_model.half_life(theta, alpha, X, D), D)
                return {
                    "arm": label, "n": len(rows), "alpha": float(alpha),
                    "auc": dart_model.auc(Y, p), "brier": dart_model.brier(Y, p),
                    "ece": dart_model.ece(Y, p),
                }

            res = [eval_arm(dart_rows, "dart"), eval_arm(hlr_rows, "hlr")]
            lines.append("")
            lines.append("| Nhánh | n | α (độ nhạy loại truy hồi) | AUC | Brier | ECE |")
            lines.append("|---|---:|---:|---:|---:|---:|")
            for x in res:
                lines.append(f"| {x['arm']} | {x['n']} | {fnum(x['alpha'],4)} | "
                             f"{fnum(x['auc'],3)} | {fnum(x['brier'],3)} | {fnum(x['ece'],3)} |")
            # LRT so sánh DART (α tự do) vs HLR (α=0) trên pooled rows
            pooled = dart_rows + hlr_rows
            try:
                lrt = dart_model.lrt_alpha_cluster_bootstrap(
                    pooled, n_boot=args.boot, lam=1e-3, seed=42, verbose=False)
                lines.append("")
                lines.append(f"- LRT α (cluster bootstrap, B={args.boot}): "
                             f"LR*={fnum(lrt.get('lr_observed'),3)}, "
                             f"p_naive={fnum(lrt.get('p_cluster_naive'),4)}, "
                             f"p_boundary={fnum(lrt.get('p_cluster_boundary'),4)}")
            except Exception as e:  # noqa: BLE001
                lines.append(f"- LRT α bỏ qua: {e}")
        except Exception as e:  # noqa: BLE001
            lines.append(f"- Model DART bỏ qua (lỗi import/fit): {e}")
    else:
        lines.append("")
        lines.append("> Chưa đủ ≥30 rows/nhánh — chạy lại khi pilot có dữ liệu.")
    lines.append("")

    # ---------- Posttest ----------
    if tests:
        lines.append("## Posttest theo điều kiện")
        lines.append("")
        tstats = defaultdict(list)
        for t in tests:
            cond = cond_by_anon.get(t.get("participant")) or "?"
            if t.get("totalScore") is not None:
                tstats[(t.get("testType") or "?", cond)].append(float(t["totalScore"]))
        lines.append("| Loại test | Điều kiện | n | Điểm TB |")
        lines.append("|---|---|---:|---:|")
        for (tt, cond) in sorted(tstats):
            v = tstats[(tt, cond)]
            lines.append(f"| {tt} | {cond} | {len(v)} | {sum(v)/len(v):.1f} |")
        lines.append("")

    # ---------- Quyết định WHAT/HOW (nếu có DecisionLog export sau này) ----
    lines.append("## Ghi chú")
    lines.append("")
    lines.append("- Số liệu mô tả trên là đầu vào cho Bảng 7A/7B/7C; phần luận ")
    lines.append("  giải và diễn giải viết tay theo protocol.")
    lines.append("- Compliance ngưỡng ≥70% active/ngày học đối chiếu với ")
    lines.append("  `/api/admin/research/compliance` trên dashboard.")
    lines.append("")

    with open(report_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))

    # JSON thô để tái sử dụng
    raw_path = report_path.replace(".md", ".json")
    with open(raw_path, "w", encoding="utf-8") as f:
        json.dump({
            "generatedAt": stamp,
            "counts": {"reviews": len(reviews), "participants": len(participants),
                       "tests": len(tests), "judges": len(judges)},
            "cells7A": {f"{a}|{c}": v for (a, c), v in cells.items()},
        }, f, indent=2, ensure_ascii=False, default=str)

    print(f"Report : {report_path}")
    print(f"Raw    : {raw_path}")
    print(f"reviews={len(reviews)} participants={len(participants)} tests={len(tests)}")


if __name__ == "__main__":
    main()
