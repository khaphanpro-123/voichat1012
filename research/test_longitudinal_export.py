"""No Mongo connection or participant data: authored fixtures only."""
import json
import unittest
from longitudinal_export import project_longitudinal


class LongitudinalExportTests(unittest.TestCase):
    def fixture(self):
        return {"protocol":{"protocolHash":"a"*64,"externalApprovalRef":"SECRET-APPROVAL","manifest":{"version":"synthetic@1","allocation":{"sequenceRef":"SECRET-SEQUENCE"},"weights":{"provenanceRef":"SECRET-WEIGHTS"}}},
            "allocations":[{"participantCode":"PRIVATE-CODE","baselineReceiptId":"A0","allocatedAt":"2030-01-01T00:00:00Z","condition":"hlr"}],
            "admissions":[{"participantCode":"PRIVATE-CODE","provisionedAt":"2030-01-01T00:00:00Z","evidence":{"guardianConsentRef":"SECRET-GUARDIAN"},"invitationDigest":"SECRET-INVITE"}],
            "assessments":[{"participantCode":"PRIVATE-CODE","receiptId":"A0","stage":"A","condition":"unallocated","submittedAt":"2030-01-02T00:00:00Z","responses":["SECRET-ANSWER"],"scoring":{"itemScores":[{"points":None,"status":"manual_pending"}]}}],
            "plans":[],"decisions":[],"reviews":[],"receipts":[],"practiceResponses":[]}

    def test_join_and_safeguards(self):
        result = project_longitudinal(self.fixture(), "synthetic-key-not-a-secret", True)
        self.assertTrue(result["dataQuality"]["originalBaselineLinked"])
        self.assertEqual(result["assessments"][0]["submittedDay"], 1)
        self.assertIsNone(result["assessments"][0]["items"][0]["points"])
        self.assertEqual(result["allocations"][0]["baselineReceipt"], result["assessments"][0]["receipt"])
        for forbidden in ("PRIVATE-CODE", "SECRET-", "2030-01-01", '"responses"', '"sequenceRef"', '"provenanceRef"'):
            self.assertNotIn(forbidden, json.dumps(result))

    def test_missing_baseline_never_fabricated(self):
        source = self.fixture(); source["assessments"] = []
        result = project_longitudinal(source, "synthetic-key", True)
        self.assertFalse(result["dataQuality"]["originalBaselineLinked"])
        self.assertEqual(result["assessments"], [])

    def test_other_subject_excluded(self):
        source = self.fixture(); source["assessments"].append({"participantCode":"OTHER","responses":["SECRET-OTHER"]})
        self.assertEqual(len(project_longitudinal(source,"synthetic-key")["assessments"]),1)


if __name__ == "__main__":
    unittest.main()
