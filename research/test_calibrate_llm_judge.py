"""Synthetic fixtures for the offline teacher/LLM calibration gate."""

from __future__ import annotations

import copy

import pytest

from calibrate_llm_judge import calibrate


def fixture():
    scores = (0, 2, 4, 6, 8)
    keys = [{"testResultId": f"synthetic-{i}", "itemId": f"ct-{i}"} for i in range(5)]
    manifest = {"rubricVersion": "ct-0-8-v1", "frozenAt": "2026-01-01T00:00:00Z", "items": keys}

    def rating(key, score):
        return {**key, "rubric": {"form": min(score, 2), "meaning": min(max(score - 2, 0), 2),
                                   "use": min(max(score - 4, 0), 2),
                                   "contextFit": min(max(score - 6, 0), 2)}, "totalScore": score}

    teacher_a = {"judgeId": "teacher-a", "rubricVersion": "ct-0-8-v1",
                 "ratings": [rating(k, s) for k, s in zip(keys, scores)]}
    teacher_b = {"judgeId": "teacher-b", "rubricVersion": "ct-0-8-v1",
                 "ratings": [rating(k, s) for k, s in zip(keys, scores)]}
    llm = [{**rating(k, s), "judgeType": "llm", "judgeId": "llm:model-v1", "isCalibrationItem": True}
           for k, s in zip(keys, scores)]
    return manifest, teacher_a, teacher_b, llm


def test_exact_agreement_is_only_a_synthetic_software_pass():
    report = calibrate(*fixture(), minimum_items=5)
    assert report["status"] == "PASS"
    assert report["llm_vs_human_mean_icc_2_1"] == pytest.approx(1.0)
    assert "separate audit" in report["method_note"]


def test_missing_teacher_rating_is_blocked():
    docs = list(copy.deepcopy(fixture()))
    docs[2]["ratings"].pop()
    with pytest.raises(ValueError, match="missing 1 frozen items"):
        calibrate(*docs, minimum_items=5)


def test_duplicate_or_unfrozen_llm_score_is_blocked():
    docs = list(copy.deepcopy(fixture()))
    docs[3].append(copy.deepcopy(docs[3][0]))
    with pytest.raises(ValueError, match="duplicate rating"):
        calibrate(*docs, minimum_items=5)


def test_inconsistent_rubric_total_is_blocked():
    docs = list(copy.deepcopy(fixture()))
    docs[1]["ratings"][1]["totalScore"] = 8
    with pytest.raises(ValueError, match="does not equal rubric sum"):
        calibrate(*docs, minimum_items=5)


def test_distinct_humans_and_one_model_are_required():
    docs = list(copy.deepcopy(fixture()))
    docs[2]["judgeId"] = docs[1]["judgeId"]
    with pytest.raises(ValueError, match="distinct named human"):
        calibrate(*docs, minimum_items=5)
    docs = list(copy.deepcopy(fixture()))
    docs[3][0]["judgeId"] = "llm:other"
    with pytest.raises(ValueError, match="one consistent LLM model"):
        calibrate(*docs, minimum_items=5)


def test_non_calibration_llm_score_is_blocked():
    docs = list(copy.deepcopy(fixture()))
    docs[3][0]["isCalibrationItem"] = False
    with pytest.raises(ValueError, match="isCalibrationItem=true"):
        calibrate(*docs, minimum_items=5)
