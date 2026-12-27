"""Synthetic chronology fixtures; no study data or model fitting."""

from copy import deepcopy
from datetime import datetime, timedelta, timezone

import numpy as np
import pytest

from dart_model import FEATURE_NAMES
from fit_dart import to_arrays


def event(user, item, day, kind, recall=1):
    stamp = datetime(2026, 1, 1, tzinfo=timezone.utc) + timedelta(days=day)
    return {"userId": user, "vocabularyId": item, "retrievalType": kind,
            "recall": recall, "featureVector": [1, .4, .5, .5, .2, .5],
            "featureNames": FEATURE_NAMES.copy(), "featureSnapshotAt": stamp.isoformat(),
            "scheduledAt": (stamp + timedelta(seconds=1)).isoformat(),
            "createdAt": (stamp + timedelta(minutes=1)).isoformat(), "deltaDays": 999}


def test_lag_is_same_learner_item_and_input_order_independent():
    rows = [event("a", "x", 0, 3), event("b", "x", 0, 1),
            event("a", "y", 0, 2), event("a", "x", 2, 0),
            event("b", "x", 3, 2), event("a", "y", 4, 1)]
    X, D, delta, y, groups, kept = to_arrays(rows[::-1])
    assert D.tolist() == [3, 1, 2]
    assert groups.tolist() == ["a", "b", "a"]
    assert delta[0] == pytest.approx(2 - 59 / 86400)
    assert X.shape == (3, 6)
    assert all(row["d_prev"] != row["retrievalType"] for row in kept)


def test_current_type_outcome_and_future_events_do_not_change_target_predictors():
    rows = [event("a", "x", 0, 3), event("a", "x", 2, 0)]
    before = to_arrays(rows)
    changed = deepcopy(rows)
    changed[-1]["retrievalType"] = 2
    changed[-1]["recall"] = 0
    changed.append(event("a", "x", 8, 1))
    after = to_arrays(changed)
    for index in (0, 1, 2):
        np.testing.assert_array_equal(before[index][0], after[index][0])
    assert after[3][0] == 0


def test_incomplete_attempt_cannot_become_prior_event():
    abandoned = event("a", "x", 1, 1, recall=None)
    rows = [event("a", "x", 0, 3), abandoned, event("a", "x", 2, 0)]
    assert to_arrays(rows)[1].tolist() == [3]


@pytest.mark.parametrize("field", ["createdAt", "scheduledAt", "featureSnapshotAt", "featureNames", "vocabularyId"])
def test_missing_provenance_blocks_legacy_rows(field):
    rows = [event("a", "x", 0, 3), event("a", "x", 2, 0)]
    del rows[1][field]
    with pytest.raises(ValueError):
        to_arrays(rows)


def test_tied_completions_and_equal_prediction_boundary_fail_closed():
    first, second = event("a", "x", 0, 3), event("a", "x", 2, 0)
    tied = deepcopy(second)
    tied["createdAt"] = first["createdAt"]
    with pytest.raises(ValueError):
        to_arrays([first, tied])
    second["featureSnapshotAt"] = first["createdAt"]
    with pytest.raises(ValueError, match="boundary"):
        to_arrays([first, second])


def test_first_exposure_excluded_and_no_zero_imputation():
    with pytest.raises(ValueError, match="No eligible"):
        to_arrays([event("a", "x", 0, 3)])
    with pytest.raises(ValueError, match="cold-start"):
        to_arrays([event("a", "x", 0, 3)], drop_first_exposure=False)


def test_stale_snapshot_and_inconsistent_receipt_lag_are_blocked():
    first, second, third = event("a", "x", 0, 3), event("a", "x", 1, 1), event("a", "x", 2, 0)
    third["featureSnapshotAt"] = event("a", "x", .5, 0)["featureSnapshotAt"]
    with pytest.raises(ValueError, match="Stale snapshot"):
        to_arrays([first, second, third])
    third = event("a", "x", 2, 0)
    third["dPrev"] = 2
    with pytest.raises(ValueError, match="dPrev disagrees"):
        to_arrays([first, second, third])


def test_delayed_grading_keeps_elapsed_time_anchored_to_actual_completion():
    first, second = event("a", "x", 0, 3), event("a", "x", 2, 0)
    first["completedAt"] = first["createdAt"]
    first["gradedAt"] = event("a", "x", 1, 0)["createdAt"]
    first["createdAt"] = first["gradedAt"]
    delta = to_arrays([first, second])[2]
    assert delta[0] == pytest.approx(2 - 59 / 86400)
    first["gradedAt"] = event("a", "x", 3, 0)["createdAt"]
    with pytest.raises(ValueError, match="unavailable"):
        to_arrays([first, second])
