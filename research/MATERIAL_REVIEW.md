# Reviewed materials and lagged DART inputs

This change is a technical prototype. No real approvals, raters, participants,
calibration or learning outcomes are asserted.

## Teacher review

`/teaching/material-review` loads materials through `/api/material-review`.
The API is closed unless research is explicitly enabled. A signed NextAuth
session with `teacher` or `admin` role is required; this change grants no new
roles or credentials. Teachers must use separately provisioned accounts and
must not receive another person's admin credentials.

Each approval belongs to study, age group, item, material version and source
content hash. It stores the exact reviewed task prompts/options/answers,
allowed task types, server-derived reviewer identity, time and revision audit.
No item starts approved. A change to the source word invalidates its old hash.
Changing the reviewed tasks creates another revision. Concurrent stale writes
return 409; revocation blocks new schedules and old unconsumed receipts.

Schedule serves only the approved task text, with no runtime LLM generation.
Receipts pin approval revision and source hash. Expected answers are retained
server-side and never included in task responses.

Legacy pretest, posttest, familiarity forms and the duplicate decide path now
return 409. Their original whole-form and age-specific approval contracts are
not implemented; silently filtering a fixed test would change its denominator.
They must be implemented and reviewed before real study use.

## DART input chronology

The server snapshots history strictly before `featureSnapshotAt`, records the
six feature names and values, and pins `dPrev` from that learner/item's latest
completed event. It rejects tied completion timestamps. The prediction time
stored in ReviewLog `scheduledAt` equals the feature snapshot, while receipt
`issuedAt` records actual issuance separately.

`fit_dart.py` reconstructs the lag from complete chronological history before
filtering study conditions, recomputes elapsed time at prediction, cross-checks
receipt dPrev and rejects missing/ambiguous provenance. First exposures have no
lag and are excluded; incomplete attempts never become completed predecessors.
Historical rows lacking trustworthy timestamps/feature contracts are blocked.

The original monotone PHI and nonnegative alpha parameterization remains a
modeling proposal. This code correction does not validate a difficulty scale
or demonstrate learning benefit. Four validated age-specific banks, externally
verified ages, whole-form assessment review and authorized live operations are
still required.

## Preview

`/demo/research-framework` is available on Vercel Preview or local development.
It demonstrates approval/revocation/version changes and lagged-history behavior
using browser memory and explicitly synthetic examples. It never calls a
database, research API or LLM. Actual research/admin routes remain default-off.
