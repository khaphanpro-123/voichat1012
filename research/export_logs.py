"""
export_logs.py — Pull ReviewLog / Participant / TestResult / JudgeScore out of
MongoDB, pseudonymise, and write restricted JSONL + CSV.

Pseudonymized exports are still restricted research material. The cohort file
is an operator selection artifact, not proof of consent or ethics approval.
Keep it, RESEARCH_SALT, and exports outside Git, Drive and public artifacts.

Field names here MUST stay in sync with:
  - app/models/ReviewLog.ts
  - app/models/Participant.ts
  - app/models/TestResult.ts
  - app/models/JudgeScore.ts

Any renaming in the TS models means updating this file too, or the analysis
scripts (fit_dart.py, power_analysis.py) will see NaN columns and silently
drop rows.

Usage (offline synthetic example only)
-----
    python export_logs.py --synthetic-example --out /private/synthetic-example

There is no live Atlas CLI path. A cohort file declaration does not establish
ethics/consent approval; approved-study exports remain blocked.
Compatibility: production MONGO_* fallback and URI/salt CLI arguments are removed.
Raw codes, exact timestamps, dropout text and database IDs are not exported.
Tests and judge rows join through a new pseudonymous testResult key.
PROTOTYPE ONLY: not compatible with the current dq_check.py/fit_dart.py contracts.
Purpose is an operator declaration, not verified row provenance. Word/context
fields still require a vetted word bank. Do not use for teaching-class exports.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import re
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse

REVIEW_FIELDS = [
    "participant", "word", "condition", "schedulerVersion", "weightsVersion",
    "sessionId", "deltaDays", "serverDeltaDays", "retrievalType", "recall",
    "taskPolicyVersion", "heuristicRetrievalType", "explorationEpsilon",
    "explorationDraw", "explorationSelected", "explorationEligibleTypes",
    "explorationSelectionDraw",
    "responseTimeMs", "elapsedMs", "quality", "contextId", "isCatchUp",
    "dayIndex",
]


def anon(user_id: str, salt: str) -> str:
    if user_id is None or not str(user_id).strip():
        raise ValueError("Missing identifier; refusing export")
    return hashlib.sha256((salt + "|" + str(user_id)).encode()).hexdigest()[:32]


def load_cohort(path):
    with open(path, encoding="utf-8") as f:
        obj = json.load(f)
    codes = obj.get("participantCodes") if isinstance(obj, dict) else None
    if not isinstance(obj, dict) or obj.get("purpose") != "synthetic":
        raise ValueError("Exporter is synthetic-only until approved authority is verified")
    if (not isinstance(codes, list) or not codes or
            any(not isinstance(c, str) or not re.fullmatch(r"P\d{4}", c) for c in codes) or
            len(codes) != len(set(codes))):
        raise ValueError("Cohort file requires a nonempty unique participantCodes list")
    return codes


def validate_config():
    uri = os.environ.get("RESEARCH_MONGO_URI")
    name = os.environ.get("RESEARCH_MONGO_DB")
    salt = os.environ.get("RESEARCH_SALT")
    if (not uri or not name or
            not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{2,63}", name) or
            name.lower() in {"viettalk", "classroom_preview"} or
            name == os.environ.get("MONGO_DB") or uri == os.environ.get("MONGO_URI")):
        raise ValueError("Explicit isolated RESEARCH_MONGO_URI and RESEARCH_MONGO_DB required")
    parsed = urlparse(uri)
    if (parsed.scheme != "mongodb+srv" or not parsed.hostname or
            not parsed.hostname.endswith(".mongodb.net") or parsed.port or
            parsed.path not in {"", "/", "/" + name}):
        raise ValueError("Dedicated Atlas research URI required")
    if not salt or len(salt) < 32:
        raise ValueError("RESEARCH_SALT must contain at least 32 characters")
    return uri, name, salt


def validate_output_path(path):
    if not path:
        raise ValueError("Explicit restricted export path required")
    target = Path(path).expanduser().resolve()
    repo = Path(__file__).resolve().parent.parent
    if target == repo or repo in target.parents or any(
            part.lower() in {"drive", "google drive", "my drive", "onedrive"}
            for part in target.parts):
        raise ValueError("Export destination must be outside repository and synced Drive")
    return target


def iso(v):
    return v.isoformat() if hasattr(v, "isoformat") else (str(v) if v else None)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--synthetic-example", action="store_true", required=True)
    ap.add_argument("--out", required=True, help="Explicit restricted path outside Git/Drive")
    args = ap.parse_args()
    out = validate_output_path(args.out)
    class SyntheticCursor(list):
        def sort(self, key, direction):
            return SyntheticCursor(sorted(self, key=lambda row: row.get(key)))

    class SyntheticCollection:
        def __init__(self, rows):
            self.rows = rows

        def find(self, query):
            if not query:
                raise ValueError("Unrestricted synthetic query")
            return SyntheticCursor(row for row in self.rows if all(
                row.get(key) in rule["$in"] for key, rule in query.items()))

    from types import SimpleNamespace
    sample = SimpleNamespace(
        participants=SyntheticCollection([{"participantCode": "P0001", "condition": "synthetic"}]),
        reviewlogs=SyntheticCollection([{"userId": "P0001", "word": "synthetic_word",
            "createdAt": datetime(2026, 1, 1), "retrievalType": 1, "recall": 1}]),
        testresults=SyntheticCollection([]),
        judgescores=SyntheticCollection([]),
    )
    write_export(sample, out, "synthetic-example-fixed-salt-never-use-for-study", ["P0001"])
    with open(os.path.join(out, "SYNTHETIC_ONLY.txt"), "w", encoding="utf-8") as f:
        f.write("SIMULATED EXAMPLE ONLY. NOT STUDY DATA OR EVIDENCE.\n")


def write_export(db, out, salt, cohort, since=None):
    # Materialize cohort and selected tests first. Missing codes/IDs fail closed
    # before an output directory is created. No unrestricted collection reads.
    selected_parts = list(db.participants.find({"participantCode": {"$in": cohort}}))
    selected_codes = [p.get("participantCode") for p in selected_parts]
    if len(selected_codes) != len(cohort) or set(selected_codes) != set(cohort):
        raise ValueError("Cohort selection did not resolve uniquely; refusing export")
    selected_tests = list(db.testresults.find({"participantCode": {"$in": selected_codes}}))
    if any(t.get("participantCode") not in selected_codes for t in selected_tests):
        raise ValueError("Test outside selected cohort; refusing export")
    test_ids = [t.get("_id") for t in selected_tests]
    if any(tid is None for tid in test_ids) or len(set(map(str, test_ids))) != len(test_ids):
        raise ValueError("Missing or duplicate test identifiers; refusing export")

    q = {"userId": {"$in": selected_codes}}
    if since:
        q["createdAt"] = {"$gte": datetime.fromisoformat(since)}

    if os.path.isdir(out) and os.listdir(out):
        raise ValueError("Output directory must be empty; refusing to mix exports")
    os.makedirs(out, exist_ok=True)
    incomplete_path = os.path.join(out, "INCOMPLETE.json")
    with open(incomplete_path, "w", encoding="utf-8") as f:
        json.dump({"status": "INCOMPLETE", "prototype": True}, f)

    # ---- reviews -----------------------------------------------------------
    # ReviewLog.userId in the RCT context stores the participantCode (see
    # /api/research/review). No cross-join with the Participant table needed
    # to pseudonymize the selected study identifier.
    n = 0
    first_day = {}
    rows = []
    for r in db.reviewlogs.find(q).sort("createdAt", 1):
        raw_uid = str(r.get("userId", ""))
        if raw_uid not in selected_codes:
            raise ValueError("Review outside selected cohort; refusing export")
        pid = anon(raw_uid, salt)
        created = r.get("createdAt")
        if pid not in first_day and created:
            first_day[pid] = created
        day_index = None
        if created and pid in first_day:
            day_index = round((created - first_day[pid]).total_seconds() / 86400.0, 3)

        rows.append({
            "participant": pid,
            "word": r.get("word"),
            "condition": r.get("condition"),
            "schedulerVersion": r.get("schedulerVersion"),
            "weightsVersion": r.get("weightsVersion"),
            "sessionId": anon("session:" + str(r["sessionId"]), salt) if r.get("sessionId") else None,
            "deltaDays": r.get("deltaDays"),
            "serverDeltaDays": r.get("serverDeltaDays"),
            "retrievalType": r.get("retrievalType"),
            "taskPolicyVersion": r.get("taskPolicyVersion"),
            "heuristicRetrievalType": r.get("heuristicRetrievalType"),
            "explorationEpsilon": r.get("explorationEpsilon"),
            "explorationDraw": r.get("explorationDraw"),
            "explorationSelected": r.get("explorationSelected"),
            "explorationEligibleTypes": r.get("explorationEligibleTypes"),
            "explorationSelectionDraw": r.get("explorationSelectionDraw"),
            "recall": r.get("recall"),
            "responseTimeMs": r.get("responseTimeMs"),
            "elapsedMs": r.get("elapsedMs"),
            "quality": r.get("quality"),
            "contextId": r.get("contextId"),
            "isCatchUp": r.get("isCatchUp"),
            "dayIndex": day_index,
        })
        n += 1

    with open(os.path.join(out, "reviews.jsonl"), "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, default=str) + "\n")

    with open(os.path.join(out, "reviews.csv"), "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=REVIEW_FIELDS, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)

    # ---- participants ------------------------------------------------------
    # Sequential participant codes remain linkable; emit salted keys only.
    parts = []
    for p in selected_parts:
        pcode = str(p.get("participantCode", ""))
        parts.append({
            "participant": anon(pcode, salt),
            "condition": p.get("condition"),
            "cefrLevel": p.get("cefrLevel"),
            "stratum": p.get("stratum"),
            "pretestScore": p.get("pretestScore"),
            "droppedOut": bool(p.get("dropoutAt")),
            "finished": bool(p.get("finishedAt")),
            "daysActive": p.get("daysActive"),
            "totalReviews": p.get("totalReviews"),
        })
    with open(os.path.join(out, "participants.json"), "w", encoding="utf-8") as f:
        json.dump(parts, f, indent=2)

    # ---- tests -------------------------------------------------------------
    tests = []
    for t in selected_tests:
        pcode = str(t.get("participantCode", ""))
        sec = t.get("sectionScores") or {}
        tests.append({
            "participant": anon(pcode, salt),
            "testResult": anon("test:" + str(t["_id"]), salt),
            "testType": t.get("testType"),
            "totalScore": t.get("totalScore"),
            "recallScore": sec.get("recall"),
            "clozeScore": sec.get("cloze"),
            "contextTransferScore": sec.get("contextTransfer"),
            "formVersion": t.get("formVersion"),
            "isBlindGraded": t.get("isBlindGraded"),
        })
    with open(os.path.join(out, "tests.json"), "w", encoding="utf-8") as f:
        json.dump(tests, f, indent=2)

    # ---- judge scores (rubric) --------------------------------------------
    # Needed for ICC (LLM vs human) validation on the calibration subset.
    judges = []
    for j in db.judgescores.find({"testResultId": {"$in": test_ids}}):
        if j.get("testResultId") not in test_ids:
            raise ValueError("Rating outside selected tests; refusing export")
        rub = j.get("rubric") or {}
        judges.append({
            "testResult": anon("test:" + str(j["testResultId"]), salt),
            "itemId": j.get("itemId"),
            "judgeType": j.get("judgeType"),
            "judgeId": anon("judge:" + str(j["judgeId"]), salt) if j.get("judgeId") else None,
            "form": rub.get("form"),
            "meaning": rub.get("meaning"),
            "use": rub.get("use"),
            "contextFit": rub.get("contextFit"),
            "totalScore": j.get("totalScore"),
            "isCalibrationItem": j.get("isCalibrationItem"),
        })
    with open(os.path.join(out, "judgescores.json"), "w", encoding="utf-8") as f:
        json.dump(judges, f, indent=2)

    print(f"reviews       : {n:,}")
    print(f"participants  : {len(parts)}")
    print(f"test results  : {len(tests)}")
    print(f"judge scores  : {len(judges)}")
    with open(os.path.join(out, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump({"status": "COMPLETE", "prototype": True, "pipelineCompatible": False,
                   "counts": {"reviews": n, "participants": len(parts),
                              "tests": len(tests), "ratings": len(judges)}}, f)
    os.remove(incomplete_path)
    print("Restricted prototype export written; not compatible with the analysis pipeline.")


if __name__ == "__main__":
    main()

