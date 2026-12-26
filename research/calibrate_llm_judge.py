"""Offline, fail-closed agreement report from a frozen item list and two teacher files.

No model calls or database connections occur here. Keep all inputs and the report
in restricted study storage; the script cannot verify that ratings were independent
or that the manifest was frozen before scoring.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from judge_icc import analyse


def _read(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def _key(row: dict[str, Any]) -> tuple[str, str]:
    a, b = row.get("testResultId"), row.get("itemId")
    if not isinstance(a, str) or not a or not isinstance(b, str) or not b:
        raise ValueError("each rating needs non-empty testResultId and itemId")
    return a, b


def _rubric(row: dict[str, Any], label: str) -> tuple[dict[str, int], int]:
    values = row.get("rubric")
    names = ("form", "meaning", "use", "contextFit")
    # export_logs.py writes JudgeScore rubric dimensions as flat columns.
    if values is None:
        values = {name: row.get(name) for name in names}
    if not isinstance(values, dict) or set(values) != set(names):
        raise ValueError(f"{label}: rubric must have exactly {', '.join(names)}")
    if any(type(values[name]) is not int or values[name] not in (0, 1, 2) for name in names):
        raise ValueError(f"{label}: every rubric dimension must be integer 0, 1 or 2")
    total = sum(values[name] for name in names)
    if row.get("totalScore", total) != total:
        raise ValueError(f"{label}: totalScore does not equal rubric sum")
    return {name: values[name] for name in names}, total


def _ratings(rows: Any, expected: set[tuple[str, str]], label: str) -> dict[tuple[str, str], dict[str, Any]]:
    if not isinstance(rows, list):
        raise ValueError(f"{label}: ratings must be an array")
    found: dict[tuple[str, str], dict[str, Any]] = {}
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError(f"{label}: rating must be an object")
        key = _key(row)
        if key not in expected or key in found:
            raise ValueError(f"{label}: unexpected or duplicate rating {key}")
        rubric, total = _rubric(row, f"{label} {key}")
        found[key] = {"rubric": rubric, "totalScore": total}
    if found.keys() != expected:
        raise ValueError(f"{label}: missing {len(expected - found.keys())} frozen items")
    return found


def calibrate(manifest: Any, teacher_a: Any, teacher_b: Any, llm_export: Any,
              minimum_items: int = 40, threshold: float = 0.70) -> dict[str, Any]:
    if not isinstance(manifest, dict) or not isinstance(manifest.get("items"), list):
        raise ValueError("manifest needs an items array")
    version = manifest.get("rubricVersion")
    freeze = manifest.get("frozenAt")
    if not isinstance(version, str) or not version or not isinstance(freeze, str) or not freeze:
        raise ValueError("manifest needs rubricVersion and frozenAt provenance")
    keys = [_key(item) for item in manifest["items"] if isinstance(item, dict)]
    if len(keys) != len(manifest["items"]) or len(keys) != len(set(keys)) or not keys:
        raise ValueError("manifest items must be nonempty, unique objects")
    expected = set(keys)

    teachers = []
    for label, document in (("teacher_a", teacher_a), ("teacher_b", teacher_b)):
        if not isinstance(document, dict) or document.get("rubricVersion") != version:
            raise ValueError(f"{label}: rubricVersion does not match frozen manifest")
        judge_id = document.get("judgeId")
        if not isinstance(judge_id, str) or not judge_id or judge_id.startswith("llm:"):
            raise ValueError(f"{label}: a named human judgeId is required")
        teachers.append((judge_id, _ratings(document.get("ratings"), expected, label)))
    if teachers[0][0] == teachers[1][0]:
        raise ValueError("two distinct named human raters are required")

    if not isinstance(llm_export, list):
        raise ValueError("LLM export must be an array of JudgeScore rows")
    llm_rows = [row for row in llm_export if isinstance(row, dict) and
                row.get("judgeType") == "llm" and _key(row) in expected]
    if any(row.get("isCalibrationItem") is not True for row in llm_rows):
        raise ValueError("LLM scores for frozen items must have isCalibrationItem=true")
    llm = _ratings(llm_rows, expected, "llm_export")
    model_ids = {row.get("judgeId") for row in llm_rows}
    if len(model_ids) != 1 or not isinstance(next(iter(model_ids)), str) or not next(iter(model_ids)).startswith("llm:"):
        raise ValueError("one consistent LLM model identifier is required")
    model_id = next(iter(model_ids))
    for row in llm_rows:
        if row.get("rubricVersion") not in (None, version):
            raise ValueError("LLM rubricVersion differs from frozen manifest")

    combined = []
    for key in sorted(expected):
        base = {"testResultId": key[0], "itemId": key[1], "isCalibrationItem": True}
        combined.append({**base, "judgeType": "llm", "judgeId": model_id, **llm[key]})
        for judge_id, ratings in teachers:
            combined.append({**base, "judgeType": "human", "judgeId": judge_id, **ratings[key]})
    report = analyse(combined, minimum_items=minimum_items, threshold=threshold)
    report.update({
        "rubric_version": version,
        "manifest_frozen_at_claim": freeze,
        "llm_judge_id": model_id,
        "method_note": "Two-column ICC(2,1) formula on LLM score versus mean of two named teachers; "
                       "this is an operational agreement diagnostic, not evidence that fixed methods "
                       "are exchangeable random raters. Human-human ICC uses the two named teachers. "
                       "Independence, blinding, manifest freeze, and model provenance need separate audit.",
    })
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("manifest", "teacher-a", "teacher-b", "llm-export", "out"):
        parser.add_argument(f"--{name}", required=True, type=Path)
    parser.add_argument("--minimum-items", type=int, default=40)
    parser.add_argument("--threshold", type=float, default=0.70)
    args = parser.parse_args()
    try:
        report = calibrate(_read(args.manifest), _read(args.teacher_a),
                           _read(args.teacher_b), _read(args.llm_export),
                           args.minimum_items, args.threshold)
        args.out.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        parser.exit(2, f"BLOCKED: {exc}\n")
    print(f"{report['status']}: {report['n_calibration_items']} calibration items; report written")
    if report["status"] != "PASS":
        parser.exit(2)


if __name__ == "__main__":
    main()
