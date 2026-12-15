# DART v1 research design pack — proposed, not approved

Status: working proposal, updated 2026-12-16. This is the current **design proposal**, not an executed study, preregistration, ethics approval, or a claim of results. The proposed DART v1 research population is **English learners aged 15–18 years inclusive**. Ages 15–17 require an institutionally determined pathway for minors, including guardian permission and learner assent as applicable; age 18 follows the applicable adult informed-consent pathway. Site, proficiency, eligibility details, recruitment route, and institutional authorization remain open. The investigator's internal approval of this proposal is not institutional/ethics approval. Historical `DESIGN_FREEZE.md` and `PREREGISTRATION.md` remain traceable drafts; their unsigned three-arm/population statements do not constitute a v1 decision. The grades 6–9 classroom pilot is teaching-only. Its records are not DART research data and must not be retrospectively relabelled or reused without a separately authorized process.

## Scope and prediction question

Primary prediction question: among eligible learners with a previously **completed** vocabulary retrieval, does the *previous completed retrieval format* add out-of-sample predictive information about the next delayed recall outcome beyond a matched half-life regression (HLR) baseline? DART v1 is a prediction model comparison. It does not estimate the causal benefit of a DART scheduling policy. A policy evaluation would require a separately authorized randomized allocation and prospective protocol; `WHEN–WHAT–HOW` and CARTS content/presentation policies are future work.

Pre-specify the HLR baseline, DART feature set, horizons, outcome coding, fitting procedure, grouped split, metrics and decision thresholds **before** any authorized analysis. No advantage, effect size, or 2× claim is asserted here.

## Target trial and estimands to decide

| Element | Proposed v1 prediction study | Pending decision |
| --- | --- | --- |
| Population | Proposed English learners aged 15–18 inclusive; age 15–17 minor pathway and age 18 adult consent pathway, each subject to institutional determination | Site, proficiency, recruitment, age verification, inclusion/exclusion and institution-approved consent/permission/assent procedures |
| Unit | Learner–item next retrieval opportunity after a completed prior event | Minimum history and allowable interval |
| Predictor | Previous completed retrieval format and prior-only state, elapsed time, item/learner context | Exact coding; missing prior format exclusion/imputation policy |
| Outcome | Next observed delayed retrieval success, recorded after prediction | Horizon/window, binary rubric, productive response scoring and adjudication |
| Primary estimand | Out-of-sample difference in pre-specified proper scoring rule (for example log loss or Brier) between DART and matched HLR, on the same held-out opportunities | Metric, direction, clinically/educationally meaningful margin, uncertainty method |
| Secondary | Calibration and discrimination on same holdout; pre-specified subgroups | ECE bins, calibration slope/intercept, AUROC/PR-AUC, multiplicity |

The counterfactual policy estimand (for example effect of DART-assigned review timing versus HLR timing) is **not identifiable** from this prediction comparison. If future policy evaluation is approved, define arms, allocation unit (learner/class), contamination handling, intention-to-treat outcome, follow-up and stopping rules separately. No allocation or participant recruitment is active.

## Temporal event contract and leakage controls

Each authorized research row would pair event `t` (completed) with a **later** outcome event `t+1` for the same pseudonymous learner and item. Prediction is made when the decision for `t+1` is issued, **before** its response, using completed history through `t` and elapsed time since completion of `t`. `previousCompletedTaskFormat` comes from event `t`; `nextOutcome` comes from event `t+1`. The format or response of the target event, teacher score, or post-outcome state must never enter the feature vector. An issue time is not proof of actual display/exposure; capture exposure separately where possible. Require server-issued decision time before response and reject impossible/duplicate clocks. Record issued receipt fields separately from mutable response/completion fields: scheduled time, issued time, actual exposure time when observable, selected item/sense/context/prompt version, task format, medium, rule/model version, previous completed format, predicted probability, then answer/score/completion and missingness reason. Teaching receipts in `teaching_exposures` are **not** research events and must not be relabeled as such.

Split by learner or a higher contamination cluster (such as site/cohort, if applicable) before preprocessing, fit or hyperparameter selection. Keep all events from a learner in one split; use time-aware checks within training. Fit preprocessing and calibration on training/validation only; lock once before test. Report uncertainty with cluster-aware intervals. Avoid identity, pupil code, email, raw answer, audio, exact free-text notes and unreviewed operational logs in analysis exports.

## Assessment, missingness, exposure

Design a delayed assessment window independent of the learning schedule. Define recognition and productive scoring rubrics before collection; blind dual scoring/adjudication if human rating is used. Log exposure and nonresponse so a missing test is not silently coded incorrect. Predefine withdrawal, attrition, item missingness, impossible timestamps, technical failures, duplicate submissions and exposure imbalance; describe complete-case and sensitivity analyses. Power/sample size, expected event rate, cluster correlation, feasible recruitment, and final analysis code are **TODO**, not estimated from synthetic fixtures.

## Operational gates and risks

Research flag is off by default. The existing `/api/research/enrol`, `/api/research/schedule`, and `/api/research/review` flows are **not approved for live research**: enrol trusts a client consent assertion and can reissue a token for a guessed participant code; schedule/review use product connection/models. `lib/researchV1Gate.ts` is an unwired scaffold requiring two flags, isolated research DB config and server-verified authority; it does not establish that a registry/consent workflow exists. Research models must be bound to a dedicated connection before any route is wired. Do not enable these routes or use the legacy `P0001` token flow. Paid/AI task generation needs deterministic stubs for synthetic QA and separate approval before study use.

Next blocker: investigator and institution must approve the 15–18 eligibility details, protocol, ethics and separate 15–17 versus 18 participation pathways, then implement and audit the isolated authorization/collection path before recruitment or real-data testing. The AI professor-style critique above is a simulated review, not approval from a supervisor, ethics board or venue.
