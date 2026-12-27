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

## Age-specific assessment drafts — Word sections 6.2–6.4

`lib/ageAssessments.ts` contains original authored prototypes for groups 7–9,
11–12, 15–16 and 18–19. Each group has A baseline, B immediate and C delayed
forms with six common target words and corresponding constructs: two
recognition, two cued-recall and two productive-use tasks. Prompts/context IDs
change across stages. These 12 forms / 72 prompts are implementation drafts;
neither the word counts nor their psychometric equivalence are established by
the Word. They do not assign CEFR levels or justify cross-age score comparison.

The current drafts support written text only. Images, oral responses and
assessor transcription for young learners require separately reviewed versions.
No common composite score is defined. Closed tasks use explicit keys; open
responses remain pending independent human scoring. The public projection
removes keys, accepted responses, hidden meanings and rubric anchors, and hides
the target word when it would reveal the cued-recall answer.

`/teaching/assessment-review` reviews whole forms and configures explicit
per-participant windows with a teacher-attested training-completion milestone.
There is no live default of eight weeks, week ten or seven days. The approved
schedule must identify its source and timezone. The server checks windows;
missing B does not silently remove the delayed C outcome.

Every target also needs a link to an approved training material revision. Word
spelling is checked automatically; matching the intended meaning is a recorded
teacher attestation, not an automatic semantic verification. The new age banks
are not silently equated with the existing shared B1/B2 training bank. Missing
training links block a live schedule.

`/api/research/assessments` binds receipts to the signed participant, group,
condition, whole-form hash and approval/plan revision. Transactions lock the
participant, approvals, curriculum revisions and schedule to serialize with
withdrawal/revocation. Changed unsubmitted receipts are superseded with audit;
completed stages cannot be resubmitted. Display reports are server-received
client events, not independent proof that the learner saw the page. Empty
items must be explicit nulls. Answers or item feedback are not returned between
tests. Raw response storage additionally requires the explicit environment gate
`ASSESSMENT_ALLOW_TEXT_RESPONSES=true`; this is a technical control, not evidence
that research or retention authorization exists.

`/demo/assessments` runs only on Preview/development, consumes server-projected
public forms and keeps all actions in browser memory. Its clock and approval
buttons are labelled simulations. No database or model is called.

Before a real study: validate age/accessibility and forms with educators, approve
the target training banks and meaning links, specify the estimand and delay,
complete the separately authorized allocation/Participant transition after
the pre-baseline Admission flow below, test indexes/transactions on an isolated
database, establish blind manual scoring/adjudication and export the new event
contract. No real enrollment flow, real approvals, real scores or learning
effects are claimed by these synthetic tests.

## Admission before baseline and age-specific practice banks

`lib/ageVocabularyBank.ts` contains 24 original authored practice drafts (six
per group), with stable item/target IDs, canonical sense IDs, English definitions,
Vietnamese target meanings and fresh practice contexts. It does not import
assessment runtime code or keys. Entries remain pending and CEFR-unclassified;
teacher approval is stored separately against the entire content hash and task
revision. The assessment curriculum mapper checks the actual age/target/sense ID
and source Vietnamese meaning, plus a server-recorded teacher attestation.

Teachers review these entries at `/teaching/material-review`; draft task templates
are suggestions only. `/teaching/admissions` creates a separate Admission, not
a Participant row with invented CEFR, pretest scores, dates or allocation. It
records pseudonymous external-reference codes for age/permission/consent records
and the server-derived attesting teacher. These attestations are not automatic
verification of external records. Minors need both guardian-consent and
child-assent references; the 18–19 group needs its applicable learner-consent
reference under the protocol. No names, DOBs or document contents are requested.

An invitation is random, expires within an explicitly chosen bounded window,
and is displayed once. Only its digest is stored. Claim at `/research/access`
consumes it in a transaction and issues a JWT limited to baseline A, the current
Admission epoch, and the approved baseline closing time (at most 24 hours).
Reissue/revoke increments the epoch, so old credentials cannot be used. Lost
claim responses require teacher reissue; there is no participant-code-only
recovery. Legacy `/api/research/enrol` now fails closed with 409. Rate buckets
limit claim attempts and expire automatically; platform IP provenance and
deployment-level abuse controls still need validation before real use.

The baseline assessment path locks Admission status/epoch in the same transaction
as its receipt. It cannot serve practice, B or C, and never mints the legacy full
study credential. The authorized post-baseline allocation step remains separate
and is not implemented by pretending the learner has completed an assessment or
has an estimated CEFR. New unclassified entries also cannot silently enter the
legacy CEFR-dependent timing/task heuristic. The existing model feature policy
needs an explicit reviewed treatment of missing CEFR before intervention use.

New Admission operations require explicit `RESEARCH_MONGO_URI` and
`RESEARCH_MONGO_DB` different from the application database, plus
`RESEARCH_ADMISSION_ENABLED=true` and a separately configured
`ADMISSION_TOKEN_SECRET` (at least 32 characters). No secrets are in the bundle.
Preview keeps research/admission/raw-response storage off. `/demo/admissions`
models the workflow using public authored examples and browser memory; its
teacher/learner selector is a simulation, not authentication. Viewing practice
examples in this demo means it cannot be used as a blinded vocabulary outcome
test. There is no real participant or research result in these fixtures.
