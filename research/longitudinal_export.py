"""Restricted longitudinal projection. No raw answers, identity/evidence or tokens.

Used by export_logs.py --protocol-hash. This is a new event contract, not a
conversion of A/B/C receipts into the old TestResult or CEFR schemas.
"""
from __future__ import annotations
from datetime import datetime, timezone
import hashlib
import hmac
import math


def project_longitudinal(source, salt, synthetic=False):
    def token(kind, value):
        if value is None:
            return None
        return hmac.new(salt.encode(), f"{kind}:{value}".encode(), hashlib.sha256).hexdigest()

    def dt(value):
        if isinstance(value, str):
            try:
                value = datetime.fromisoformat(value.replace("Z", "+00:00"))
            except ValueError:
                return None
        if not isinstance(value, datetime):
            return None
        return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value

    def clean(value):
        if isinstance(value, str):
            return value[:200]
        if value is None or isinstance(value, bool):
            return value
        if isinstance(value, (int, float)) and math.isfinite(value):
            return value
        return None

    def fields(row, names):
        return {name: clean(row.get(name)) for name in names.split()}

    def vector(value):
        return list(value) if isinstance(value, list) and all(isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x) for x in value) else None

    allocations = source["allocations"]
    codes = {a["participantCode"] for a in allocations}
    admissions = [a for a in source["admissions"] if a["participantCode"] in codes]
    anchors = {}
    for a in allocations:
        person = next((p for p in admissions if p["participantCode"] == a["participantCode"]), {})
        anchor = dt(person.get("provisionedAt")) or dt(person.get("createdAt")) or dt(a.get("allocatedAt")) or dt(a.get("createdAt"))
        if not anchor:
            raise ValueError("Missing subject time origin")
        anchors[a["participantCode"]] = anchor

    def pid(row):
        return row.get("participantCode", row.get("userId"))

    def rows(kind):
        selected = [r for r in source[kind] if pid(r) in codes]
        selected_hash = source["protocol"]["protocolHash"]
        if kind == "assessments":
            baseline_ids = {a.get("baselineReceiptId") for a in allocations}
            return [r for r in selected if (r.get("stage") == "A" and r.get("receiptId") in baseline_ids) or r.get("protocolHash") == selected_hash]
        if kind == "decisions":
            return [r for r in selected if r.get("policyVersion") == selected_hash]
        if kind in ("reviews", "receipts", "practiceResponses"):
            return [r for r in selected if r.get("protocolHash") == selected_hash]
        return selected

    def day(code, value):
        value = dt(value)
        return (value - anchors[code]).total_seconds() / 86400 if value else None

    def project(row, ordinary, times=None):
        code = pid(row)
        out = {"participant": token("subject", code), **fields(row, ordinary)}
        for key, origin in (times or {}).items():
            out[key] = day(code, row.get(origin))
        return out

    m = source["protocol"].get("manifest", {})
    manifest = {**fields(m, "version ageGroup design commonWhat"),
                "allocationMethod": m.get("allocation", {}).get("method"),
                "featurePolicy": m.get("features", {}).get("policy"),
                "featureNames": [clean(x) for x in m.get("features", {}).get("names", [])],
                "taskCycle": vector(m.get("commonHow", {}).get("taskCycle")),
                "humanRubricVersion": clean(m.get("commonHow", {}).get("humanRubricVersion")),
                "weights": {**fields(m.get("weights", {}), "alpha status"), "theta": vector(m.get("weights", {}).get("theta"))},
                "timing": fields(m.get("timing", {}), "targetRecall minIntervalHours maxIntervalHours firstIntervalHours"),
                "minimumCompletedPerItem": m.get("practice", {}).get("minimumCompletedPerItem"),
                "assessment": fields(m.get("assessment", {}), "immediateWindowHours delayedAfterHours delayedWindowHours delayedAnchor"),
                "materials": [fields(x, "itemId senseId revision contentHash") for x in m.get("materials", [])],
                "forms": fields(m.get("forms", {}), "A B C")}
    tests = rows("assessments")
    missing = [a for a in allocations if not any(r.get("receiptId") == a.get("baselineReceiptId") and r.get("participantCode") == a["participantCode"] and r.get("stage") == "A" and r.get("submittedAt") for r in tests)]
    assessments = []
    for r in tests:
        score = r.get("scoring") or {}
        assessments.append({**project(r, "stage ageGroup condition subjectType formId formHash formVersion approvalRevision planRevision closedReason supportUsed",
            {"issuedDay":"issuedAt", "displayedDay":"displayedAt", "submittedDay":"submittedAt"}),
            "receipt": token("record", r.get("receiptId")), "scoredDay": day(pid(r), score.get("availableAt")),
            "items": [fields(x, "itemId construct status points maxPoints") for x in score.get("itemScores", [])],
            "total": None, "productiveScoring": "Do not interpret pending productive items as zero or as an overall composite"})
    return {"schemaVersion":"longitudinal-export@1.0.0",
        "evidenceLevel":"SYNTHETIC_TEST_ONLY" if synthetic else "RESTRICTED_RECORD_EXPORT_NOT_VALIDATED_RESULTS",
        "timeBasis":"days since each subject provisionedAt; no absolute timestamps; restricted pseudonymous export, not anonymous/public data",
        "safeguards":{"rawResponsesIncluded":False,"invitationOrCredentialIncluded":False,"externalEvidenceReferencesIncluded":False,"inferentialResultsProduced":False},
        "protocol":{"protocolHash":source["protocol"].get("protocolHash"),"status":source["protocol"].get("status"),"version":m.get("version"),"manifest":manifest},
        "subjects":[{**project(a,"ageGroup status"),"baselineCompletedDay":day(pid(a),a.get("baselineCompletedAt")),"evidenceRecorded":bool(a.get("evidence"))} for a in admissions],
        "allocations":[{**project(a,"condition ageGroup protocolHash status",{"allocatedDay":"allocatedAt","practiceOpensDay":"practiceOpensAt","practiceClosesDay":"practiceClosesAt","practiceCompletedDay":"practiceCompletedAt"}),"baselineReceipt":token("record",a.get("baselineReceiptId"))} for a in allocations],
        "assessments":assessments,
        "plans":[{**project(p,"ageGroup revision immediateWindowHours delayedAfterHours delayedWindowHours",{"baselineClosesDay":"baselineClosesAt","trainingCompletedDay":"trainingCompletedAt"}),"curriculumLinks":[fields(x,"targetId materialItemId materialSenseId materialRevision") for x in p.get("curriculumLinks",[])]} for p in rows("plans")],
        "reviews":[{**project({**r,"completedAt":r.get("completedAt") or r.get("createdAt"),"gradedAt":r.get("gradedAt") or r.get("createdAt")},"vocabularyId condition retrievalType dPrev recall quality serverDeltaDays weightsVersion schedulerVersion taskPolicyVersion protocolHash contextId",
            {"featureSnapshotDay":"featureSnapshotAt","scheduledDay":"scheduledAt","servedDay":"servedAt","completedDay":"completedAt","gradedDay":"gradedAt"}),
            "receipt":token("record",r.get("receiptId")),"featureVector":vector(r.get("featureVector")),"featureNames":[clean(x) for x in r.get("featureNames",[])]} for r in rows("reviews")],
        "decisions":[{**project(r,"decisionType itemId senseId policyName policyVersion weightsVersion materialVersion",{"decisionDay":"decisionAt","snapshotCutoffDay":"snapshotCutoff"}),"decision":token("record",r.get("decisionId")),
            "proposedAction":fields(r.get("proposedAction") or {},"itemId type target action"),"finalAction":fields(r.get("finalAction") or {},"itemId type target action"),
            "candidateSnapshot":[{**fields(x,"itemId senseId completed score"),"due":x.get("due") if isinstance(x.get("due"),bool) else None} for x in r.get("candidateSnapshot",[])],
            "reasonCode":"least-completed-due; stable-item-id-tie; same count-based task cycle; no probability in WHAT/HOW" if r.get("policyName")=="matched-common-what-how" else None} for r in rows("decisions")],
        "trainingReceipts":[{**project({**r,"submittedAt":r.get("submittedAt") or r.get("consumedAt"),"displayedAt":r.get("servedAt") or r.get("displayedAt")},"vocabularyId condition retrievalType dPrev protocolHash materialVersion isActive closedReason predictedRecall",{"issuedDay":"issuedAt","displayedDay":"displayedAt","submittedDay":"submittedAt","expiresDay":"expiresAt","featureSnapshotDay":"featureSnapshotAt"}),"receipt":token("record",r.get("receiptId"))} for r in rows("receipts")],
        "practiceResponses":[{**project(r,"vocabularyId retrievalType status rubricVersion recall",{"submittedDay":"submittedAt","gradedDay":"gradedAt"}),"response":token("record",r.get("responseId")),"receipt":token("record",r.get("receiptId"))} for r in rows("practiceResponses")],
        "dataQuality":{"allocationCount":len(allocations),"assessmentCount":len(tests),"originalBaselineLinked":not missing,
            "missingBaselineParticipants":[token("subject",a["participantCode"]) for a in missing],"caveat":"Structural linkage checks only. No psychometric, ethical or statistical validation is inferred."}}


def read_longitudinal(db, protocol_hash, session):
    protocol = db.studyprotocols.find_one({"protocolHash": protocol_hash}, session=session)
    if not protocol:
        raise ValueError("Unknown protocol")
    allocations = list(db.studyallocations.find({"protocolHash": protocol_hash}, session=session).limit(10001))
    if len(allocations) > 10000:
        raise ValueError("Cohort exceeds restricted export limit")
    codes = [a["participantCode"] for a in allocations]
    result = {"protocol": protocol, "allocations": allocations}
    collections = {"admissions":"admissions", "assessments":"assessmentreceipts", "plans":"assessmentplans",
                   "decisions":"decisionlogs", "reviews":"reviewlogs", "receipts":"researchdecisionreceipts", "practiceResponses":"studypracticeresponses"}
    for key, collection in collections.items():
        query = {"userId" if key == "reviews" else "participantCode": {"$in": codes}}
        if key in ("reviews", "receipts", "practiceResponses"):
            query["protocolHash"] = protocol_hash
        if key == "decisions":
            query["policyVersion"] = protocol_hash
        result[key] = list(db[collection].find(query, session=session))
    return result
