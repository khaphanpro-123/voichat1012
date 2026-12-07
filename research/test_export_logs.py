"""Synthetic, network-free tests for the restricted cohort exporter."""
import contextlib
import io
import json
import os
import tempfile
import unittest
import sys
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

try:
    from research.export_logs import anon, load_cohort, validate_config, validate_output_path, write_export, main
except ModuleNotFoundError:
    from export_logs import anon, load_cohort, validate_config, validate_output_path, write_export, main


class Cursor(list):
    def sort(self, key, direction):
        return Cursor(sorted(self, key=lambda item: item.get(key)))


class Collection:
    def __init__(self, rows):
        self.rows = rows
        self.queries = []

    def find(self, query):
        self.queries.append(query)
        if not query:
            raise AssertionError("Unrestricted collection read")
        def matches(row):
            for key, rule in query.items():
                if "$in" in rule and row.get(key) not in rule["$in"]:
                    return False
                if "$gte" in rule and row.get(key) < rule["$gte"]:
                    return False
            return True
        return Cursor(row for row in self.rows if matches(row))


def fixture():
    created = datetime(2026, 1, 1)
    return SimpleNamespace(
        participants=Collection([
            {"participantCode": "P0001", "condition": "dart", "dropoutReason": "private narrative"},
            {"participantCode": "P0002", "condition": "hlr"},
        ]),
        reviewlogs=Collection([
            {"userId": "P0001", "word": "lexical-item", "sessionId": "raw-session",
             "createdAt": created, "recall": 1, "featureVector": [1, .5]},
            {"userId": "P0002", "word": "excluded-item", "createdAt": created},
        ]),
        testresults=Collection([
            {"_id": "raw-test-1", "participantCode": "P0001", "totalScore": 50},
            {"_id": "raw-test-2", "participantCode": "P0002", "totalScore": 20},
        ]),
        judgescores=Collection([
            {"testResultId": "raw-test-1", "judgeId": "raw-rater", "itemId": "item1", "rubric": {"form": 1}},
            {"testResultId": "raw-test-2", "judgeId": "other-rater", "itemId": "item2"},
        ]),
    )


class ExportSafetyTests(unittest.TestCase):
    salt = "synthetic-test-salt-at-least-32-characters"

    def test_cli_rejects_live_export_and_writes_only_fixed_synthetic_example(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / "sample"
            with patch.object(sys, "argv", ["export_logs.py", "--approved-cohort", "cohort.json", "--out", str(target)]):
                with contextlib.redirect_stderr(io.StringIO()):
                    with self.assertRaises(SystemExit):
                        main()
            self.assertFalse(target.exists())
            with patch.object(sys, "argv", ["export_logs.py", "--synthetic-example", "--out", str(target)]):
                with contextlib.redirect_stdout(io.StringIO()):
                    main()
            self.assertIn("SIMULATED", (target / "SYNTHETIC_ONLY.txt").read_text())
            self.assertEqual(len((target / "reviews.jsonl").read_text().splitlines()), 1)

    def test_export_destination_requires_explicit_restricted_location(self):
        with self.assertRaises(ValueError):
            validate_output_path("")
        with self.assertRaises(ValueError):
            validate_output_path(Path(__file__).parent / "data" / "export")
        with self.assertRaises(ValueError):
            validate_output_path(Path(tempfile.gettempdir()) / "Google Drive" / "export")
        with tempfile.TemporaryDirectory() as directory:
            self.assertEqual(validate_output_path(directory), Path(directory).resolve())

    def test_config_rejects_generic_target_reuse(self):
        uri = "mongodb+srv://synthetic:synthetic@research-test.mongodb.net/research_v1"
        base = {"RESEARCH_MONGO_URI": uri, "RESEARCH_MONGO_DB": "research_v1",
                "RESEARCH_SALT": self.salt}
        with patch.dict(os.environ, {**base, "MONGO_URI": uri}, clear=True):
            with self.assertRaises(ValueError):
                validate_config()
        with patch.dict(os.environ, {**base, "RESEARCH_MONGO_DB": "classroom_preview"}, clear=True):
            with self.assertRaises(ValueError):
                validate_config()
        with patch.dict(os.environ, base, clear=True):
            self.assertEqual(validate_config(), (uri, "research_v1", self.salt))

    def test_config_requires_namespaced_uri_and_db(self):
        with patch.dict(os.environ, {"MONGO_URI": "mongodb://example.invalid/viettalk",
                                     "RESEARCH_SALT": self.salt}, clear=True):
            with self.assertRaises(ValueError):
                validate_config()

    def test_config_rejects_production_db_and_short_salt(self):
        for db, salt in [("viettalk", self.salt), ("research_test", "short")]:
            with patch.dict(os.environ, {"RESEARCH_MONGO_URI": "mongodb://example.invalid/",
                                         "RESEARCH_MONGO_DB": db, "RESEARCH_SALT": salt}, clear=True):
                with self.assertRaises(ValueError):
                    validate_config()

    def test_allowlist_requires_purpose_unique_nonempty_codes(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "cohort.json"
            for obj in [{}, {"purpose": "approved-study", "participantCodes": ["P0001"]},
                        {"purpose": "synthetic", "participantCodes": []},
                        {"purpose": "synthetic", "participantCodes": ["P0001", "P0001"]},
                        {"purpose": "synthetic", "participantCodes": ["invalid"]}]:
                path.write_text(json.dumps(obj), encoding="utf-8")
                with self.assertRaises(ValueError):
                    load_cohort(path)
            path.write_text(json.dumps({"purpose": "synthetic", "participantCodes": ["P0001"]}), encoding="utf-8")
            self.assertEqual(load_cohort(path), ["P0001"])

    def test_export_filters_every_collection_and_preserves_pseudonymous_join(self):
        db = fixture()
        with tempfile.TemporaryDirectory() as directory:
            with contextlib.redirect_stdout(io.StringIO()) as output:
                write_export(db, directory, self.salt, ["P0001"])
            participants = json.loads((Path(directory) / "participants.json").read_text())
            tests = json.loads((Path(directory) / "tests.json").read_text())
            judges = json.loads((Path(directory) / "judgescores.json").read_text())
            reviews = [json.loads(line) for line in (Path(directory) / "reviews.jsonl").read_text().splitlines()]
            self.assertNotIn("featureVector", reviews[0])
            self.assertEqual([len(participants), len(tests), len(judges), len(reviews)], [1, 1, 1, 1])
            self.assertEqual(participants[0]["participant"], tests[0]["participant"])
            self.assertEqual(tests[0]["participant"], reviews[0]["participant"])
            self.assertEqual(tests[0]["testResult"], judges[0]["testResult"])
            content = "\n".join(p.read_text() for p in Path(directory).iterdir()) + output.getvalue()
            for forbidden in ["P0001", "P0002", "participantCode", "private narrative",
                              "dropoutReason", "raw-test-1", "raw-session", "raw-rater",
                              "2026-01-01", "excluded-item"]:
                self.assertNotIn(forbidden, content)
            self.assertEqual(db.participants.queries[0], {"participantCode": {"$in": ["P0001"]}})
            self.assertEqual(db.judgescores.queries[0], {"testResultId": {"$in": ["raw-test-1"]}})
            self.assertFalse((Path(directory) / "INCOMPLETE.json").exists())
            self.assertEqual(json.loads((Path(directory) / "manifest.json").read_text())["status"], "COMPLETE")

    def test_partial_write_stays_marked_incomplete_and_cannot_mix_with_next_run(self):
        db = fixture()
        db.judgescores.find = lambda _: (_ for _ in ()).throw(RuntimeError("synthetic failure"))
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaises(RuntimeError):
                write_export(db, directory, self.salt, ["P0001"])
            self.assertTrue((Path(directory) / "INCOMPLETE.json").exists())
            self.assertFalse((Path(directory) / "manifest.json").exists())
            with self.assertRaises(ValueError):
                write_export(fixture(), directory, self.salt, ["P0001"])

    def test_missing_participant_or_test_id_fails_before_writing(self):
        for missing_test_id in [False, True]:
            db = fixture()
            if missing_test_id:
                del db.testresults.rows[0]["_id"]
            codes = ["P0001"] if missing_test_id else ["P9999"]
            with tempfile.TemporaryDirectory() as directory:
                out = Path(directory) / "not-created"
                with self.assertRaises(ValueError):
                    write_export(db, out, self.salt, codes)
                self.assertFalse(out.exists())

    def test_empty_identifiers_are_not_pseudonymized_as_a_shared_empty_key(self):
        for identifier in [None, "", " "]:
            with self.assertRaises(ValueError):
                anon(identifier, self.salt)


if __name__ == "__main__":
    unittest.main()
