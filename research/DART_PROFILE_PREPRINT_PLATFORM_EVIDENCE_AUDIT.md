# DART profile, preprint and VietTalk evidence audit — draft for author review

**Checked 2026-12-16.** Source checkout: `dc506d3834843c59e2df3f2d706d5a9cd53cb785`. Read-only public API and local source review; no profile edit, upload, deployment, participant data or study result. This document is distinct from `OSF_DART_PROJECT_SETUP.md`: it maps author identity and platform claims to evidence. It is not a submission record.

## Verified public identity and preprint state

- [ORCID public record](https://pub.orcid.org/v3.0/0009-0000-5681-4079/record) returned HTTP 200 with name **Van Kha Phan**, country **VN**, a self-entered biography describing an Informatics Teacher Education degree at Can Tho University and a STEM/Robotics/Informatics teaching role at FPT Schools, and zero public ORCID works. The record lists [this portfolio](https://phan-van-kha-vietam.vercel.app/). ORCID statements are profile assertions, not independent verification of degrees, employment or permission to use an affiliation on a submission.
- The [OSF user API](https://api.osf.io/v2/users/c428g/) returned HTTP 200 for **PHAN VAN KHA** and `external_identity.ORCID.id=0009-0000-5681-4079`, `status=VERIFIED`; the matching [public OSF profile](https://osf.io/c428g/) is therefore identified by the exact ORCID link, not a broad subject search. The [profile's public preprints relationship](https://api.osf.io/v2/users/c428g/preprints/) returned HTTP 200, `links.meta.total=0`; public [nodes](https://api.osf.io/v2/users/c428g/nodes/) and [registrations](https://api.osf.io/v2/users/c428g/registrations/) also returned `links.meta.total=0`. This does not exclude a private/draft item or another account. The verified link connects two public profiles; it does not prove the person in this chat controls them. No exact public preprint URL or DOI can be attributed to this author from these checks.
- `SOURCES.md` records new OSF project/component creation as blocked since 2026-11-16. The existing DART Drive folder is a documents backup, not an OSF project, preregistration or research-data repository. Do not describe an OSF preprint as published until its direct public URL, contributor ORCID and metadata have been checked.

## Proposed metadata — do not publish without author review

| Field | Draft or status | Evidence / decision needed |
| --- | --- | --- |
| Author name | Van Kha Phan; confirm preferred display order and diacritics | ORCID public name; OSF displays PHAN VAN KHA |
| ORCID | https://orcid.org/0009-0000-5681-4079 | OSF `external_identity` is `VERIFIED` |
| Title | *Difficulty-Aware Spaced Retrieval for English Vocabulary Learning at Ages 15–18: A Conceptual Model and Evaluation Framework* | Current local Word title; author must approve the exact preprint title and venue compatibility |
| Description | Conceptual design proposal comparing whether previous completed retrieval format improves out-of-sample next-recall prediction beyond matched HLR. No recruitment, dataset or results are claimed. Ages 15–18 is proposed, subject to institutional determination; ages 15–17 need a minors pathway. | Current manuscript and `DART_V1_RESEARCH_DESIGN_PACK.md`; editorial wording to approve |
| Bio | Teacher interested in learning technologies and technology-enhanced second-language learning; exact role wording **TBD** | Self-entered ORCID biography; author to confirm |
| Affiliation | **TBD — author and institution to confirm** | ORCID lists FPT Schools/FPT Education and Can Tho University history, but OSF profile has no listed employment/education and manuscript cover is placeholder |
| Keywords | Spaced retrieval; English vocabulary learning; half-life regression; prediction model; retrieval format; educational technology | Proposed from manuscript, not an existing OSF metadata claim |
| License | **TBD — author/publisher/institution decision** | Confirm copyright, coauthors and target venue policy before choosing a preprint license |
| Data availability | “No participant-level research data were collected or analyzed for this conceptual manuscript. Code/design examples are synthetic; a future authorized study would require a separate controlled-access plan.” | Consistent with current manuscript; no public pupil data or teaching backup |
| Preprint URL/DOI/version | **Blank — no matching public preprint verified** | Exact OSF user preprints relationship currently returns zero |

The broad OSF Education search URL is a discovery page, not an editable author item. Do not derive or invent a preprint URL from it. The verified ORCID link joins two public records; it does not by itself prove that the person currently using this chat controls either account.

## OSF profile update draft

These are proposed profile entries copied or normalized from the author's **self-entered public ORCID record**. They are not independent verification and should be saved only after the author checks the wording in the signed-in OSF profile.

| OSF profile area | Proposed entry | Caution before saving |
| --- | --- | --- |
| Name | Van Kha Phan | Confirm preferred display order; OSF currently displays PHAN VAN KHA |
| Social / ORCID | Connect `0009-0000-5681-4079` through OSF's ORCID authentication | Already shown as `VERIFIED` in the public API; do not create a second OSF account |
| Social / website | `https://phan-van-kha-vietam.vercel.app/` | Public ORCID label contains a spelling error (“Portpolio”); use “Portfolio” in OSF |
| Employment | FPT Schools – FPT Education; Science Education Department; STEM – Robotics – Informatics Teacher; start July 2026 | Confirm official English institution/department/title wording and whether the institution permits public affiliation |
| Education | Can Tho University; School of Education; Informatics Teacher Education; September 2022–June 2026 | Confirm the exact degree title and completion status before publishing it as a credential |
| Research interests / bio | Learning technologies; game-based learning; technology-enhanced second-language learning; computer science education | OSF profile has no dedicated keyword field in the public record checked; place only where the current UI supports it |

Do not add email, funding, coauthors, institutional affiliation assertions, degree awards, a DOI, or a publication record unless the author supplies and verifies the corresponding source.

## Claim → function → evidence → gap

| Claim that may appear in a preprint | Current function/source | Verified level | Gap before stronger wording |
| --- | --- | --- | --- |
| DART v1 tests whether previous completed task format improves out-of-sample next-recall prediction beyond matched HLR | `research/DART_V1_RESEARCH_DESIGN_PACK.md` §§ Scope/Temporal; `lib/researchV1Temporal.ts`, `research/dart_model.py` | Design/code only | Authorized 15–18 cohort, prior-event alignment, held-out grouped validation, baseline fit, calibration and uncertainty; no effect/advantage claim |
| Teaching WHEN offers SM-2, HLR and fixed-weight DART choices | `app/api/teaching-review/route.ts` GET/POST; `lib/teachingScheduler.ts`; `/dashboard-new/teaching-review` | Source implementation; no new live test in this audit | Authenticated environment test and operational records; teaching weights are not fitted research evidence |
| WHAT/HOW selects context/task/medium | `lib/teachingDecisionRules.ts`, `lib/teachingDecisionFlow.ts`; `TEACHING_THREE_DECISIONS_ENABLED` is Preview-only | Server-configured teaching prototype; synthetic scope | Teacher authorization/configuration, real exposure verification, accessibility and outcome evidence; future research protocol |
| Workbench shows DART/CARTS behavior | `app/dashboard-new/dart-lab/page.tsx` and `lib/dartLabDemo.ts` | Client-computed simulation; page says no database write | Cannot support learner effectiveness, PPO or research-result claim |
| Grades 6–9 classroom has lessons, attempts, teacher export/delete | `/classroom` and `app/api/classroom/{lessons,attempts,data}` | Teaching-only source implementation | Independent operational QA and institution-specific teaching permissions; records may not be reused as DART study data |
| Research recruitment/schedule/review is running | `middleware.ts`, `lib/researchLegacyGate.ts`, `/api/research/{enrol,schedule,review}` | **False as an operational claim**: default-off middleware and unconditional legacy route 404 | Isolated DB/connection-scoped models, verified 15–17/18 authorization, approved protocol, safe endpoints and staging before any recruitment |
| VietTalk is deployed at the existing public address | `docs/DART_RESEARCH_EXECUTION_REPORT.md` records earlier `READY` production deployment and alias `https://voichat1012.vercel.app` | Historical deployment evidence, not proof current checkout is deployed | Recheck current deployment ID/commit and authenticated smoke before claiming present feature availability |

## Target architecture: one core platform, role-specific portals

Use the existing VietTalk Next.js project as the single platform. Keep the public/ordinary learning flow, teaching classroom (`/classroom`) and any future approved research portal as route groups and role-specific navigation. A later owned domain could route `learn`, `class`, and `study` subdomains to the **same application**, but subdomains are optional and not a reason to clone code or production databases.

This is a **target architecture, not a description of the current auth stack**. The repository currently uses NextAuth and a parallel JWT layer, while classroom is a separate teaching realm. Before multiple portals can be treated as one secure system, inventory every route, choose a canonical server identity, add explicit organization/site/class/role memberships, migrate route by route, and keep compatibility only behind tests and a dated removal plan. Never silently link ordinary, classroom or research accounts or records. Every data query must bind to the authenticated identity and authorized scope. Classroom codes are teaching credentials, never research identity or consent. A future research registry must be institutionally authorized and isolate research events/storage from the ordinary product and teaching collections, with pseudonymous IDs and a separate controlled linkage. Share UI primitives and scheduling libraries; keep authorization, retention/export and audit policies separate by purpose. Leave research routes default-off and paid AI blocked in teaching mode. Test cross-role and cross-tenant access with synthetic accounts before considering any public rollout.

### Delivery sequence

1. **Core hardening:** inventory NextAuth/JWT boundaries, lock research and paid-AI switches, add route/tenant ownership tests, and publish a current capability matrix. Do not collect research data.
2. **Learning portal:** keep `voichat1012.vercel.app` as the learner-facing production entry; stabilize vocabulary, teaching review and accessible mobile flows.
3. **Teacher portal:** add class setup, approved content/rule configuration, teaching-only exports and deletion controls. This remains instruction, not research.
4. **Transparency portal:** publish protocol status, model cards, synthetic demonstrations, version/change logs and direct links to a verified preprint/registration when one exists. Never show synthetic metrics as study results.
5. **Research portal:** build only after institutional/ethics/data-protection decisions. Ages 15–17 require the approved minors pathway; age 18 follows the approved adult-consent pathway. Use an isolated registry/store and server-side authority checks.
6. **Optional domains:** after the shared core, auth and ownership tests pass, map owned subdomains such as `learn`, `class` and `study` to role-specific route groups. Do not fork repositories or duplicate databases merely to look like multiple websites.

The next website release should therefore be a Preview that exposes a public transparency/capability page and improves role navigation while retaining the existing guards. It should not activate research collection or claim alignment with an unidentified preprint.

**Priority blockers:** (1) author confirms control of the linked profiles, name/affiliation/license and whether a preprint is appropriate; (2) institution determines adolescent research pathway, site and eligibility; (3) actual research implementation and validation. This is an AI draft for review, not approval by a supervisor, ethics body, OSF or a publisher.
