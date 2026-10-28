# P3c focused follow-up review

**Final verdict: no remaining material code-review findings within this focused scope.** The four original findings and the three additional defects found during this follow-up are closed on the snapshot below. This verdict does not claim human creative-quality or real-model qualification.

Review basis: repository AGENTS, PROJECT/CURRENT, P3c-01–04 in delivery, the P3c domain/architecture contract, the product-design reference mapping, and the four findings in `review-report.md`.

Final reviewed snapshot: base `490ec0b96f65179fb03190e5dedc478734ed2a41` plus `review-scoped-cancel-target.json` (SHA-256 `77787e874ae284e7efba78b4608e441694833fbe0ca5c9dab637f2e1e530d344`). All 14 implementation/test hashes matched at the final check. In particular, `web/studio-production.js` is `a74e5ad9832a03b045b0a5ebf6c78e93b40b335e0c6ecf3aa58b9c937c31068e`, and its test file is `e3927bdc2bdc57e31d1d0507c5ecc58020820c0e944c4d32ef7fb155a6f1d834`. Intermediate manifests were inspected as the parent supplied narrowly scoped fixes; subsequent implementation changes require a scoped recheck.

## Original four findings: closed

1. **Exact human-review text.** `readProductionReview` (`web/studio-production.js:41`) verifies project/object/revision identity, decodes the actual target's `text/v1` body as `av-plan/v1`, and fails closed on malformed/unrelated content. `prepareReview` (line 192) renders that decoded body, including actual shot, cue, instruction and requirement text, with no draft fallback. Tests cover content and wrong-version/malformed targets. Final browser b11 also passed the separate exact review/cancellation/approval gate.

2. **Audio cue identity.** Draft audio requirements carry explicit `cueKey`; the inspector rejects absent, unrelated or cross-shot links before durable acceptance (`src/production-draft.mjs:178`). The UI exposes an explicit same-shot cue selector and clears incompatible bindings when changing medium. Splitting partitions audio requirements with their cue, preserving their keys, and refuses unfinished unbound audio (`web/studio-production.js:24`). The service maps the declared key to actual AV cue identity (`src/production-service.mjs:66`), and the independent closure validator checks the same relation (`src/production.mjs:77`). The service regression uses manual requirement keys and the real adopted audio-basis preparation path; b11 passed manual audio association after a split.

3. **Partial-save deadlock after external AV editing.** The typed cancellation record retains the original request, children and text; it rejects another member, requires current edit permission before receipt replay, rejects completed operations, and releases the outstanding request without mutating existing Shot/AV/Revision facts (`src/production.mjs:84`, `src/core.mjs:533`). Replaying the original stopped save is rejected. A fresh explicit request freezes the observed AV heads, forks when an outside head differs, and leaves the outside plan and untouched plans intact (`src/production-service.mjs:67`). Tests cover interruption, external editing, exact cancellation replay, permission revocation, successful new fork, backup preservation and cancellation/capture corruption. The UI recovers stopped draft text from history. The three related regressions below are also closed. No unconditional latest-head overwrite was introduced.

4. **Source scene boundaries.** The inspector derives expected scene partitions directly from source headings and requires an explicit bounded adaptation for changed/removed partitions (`src/production-draft.mjs:197`). The original two-scenes-merged case yields `SCENE_BOUNDARY_CHANGED`; a covering explanation permits the adaptation while leaving a visible warning. Existing exact shot scope, episode and occurrence checks remain.

## Additional defects found during this review: closed

### A. P1 — Legal AV draft version blocked independent backup validation

The initial historical-head reconstruction recognized only `createRevision`, `saveAVRevision` and `submitAgentCandidate`. A legal AV `saveDraft` → `saveDraftVersion` followed by a production request captured the true new head, but independent validation rejected it with `PRODUCTION_RELATION_MISMATCH`.

I reproduced this by copying the b4 synthetic short-film database into in-memory SQLite, invoking the real `executeDraft` and `executeProduction` functions, and then invoking `validateProductionFacts`. The synthetic source was opened immutable/read-only and disk mutations were blocked; no original user data was involved. Initial output was `saveDraftVersionSucceeded: true`, `capturedHeadMatchesSaved: true`, followed by `PRODUCTION_RELATION_MISMATCH`. Changing only the in-memory event type to a recognized writer made the control pass.

The parent added `saveDraftVersion` at `src/production.mjs:111` and a real Core backup/restore regression (`tests/production-service.test.mjs:107`). I repeated the original in-memory probe against the corrected implementation: **PASS**. The parent's recorded regression first failed during `createBackup` in `validateCapture` (`draft-head-red.tap`) and then passed. Final 67-test and r5 recovery evidence include the corrected implementation.

### B. P2 — Stopping an unaccepted request left a permanent cancellation retry

Previously, `stopPending` treated `readProductionOperation: absent` as eligible for durable cancellation; subsequent reconciliation retried cancellation of that nonexistent request before reaching its absent branch. This left the editing controls frozen. The parent reproduced the failure in b8.

`notAccepted` now releases the matching frozen request, pointers and catalog operation while preserving current text and dirty state (`web/studio-production.js:183`). Both `reconcile` and `stopPending` handle confirmed absence first and do not send a cancellation for an unaccepted request (lines 184 and 187). Pointer cleanup is conditional on exact request ownership. Source review confirms the failed state transition is corrected; final b11 passed the full failure-before-acceptance → stop → continue editing → explicit new save gate.

### C. P2 — Shared multi-tab cancellation could affect the wrong request or lose a stop intent

The first defect allowed a tab with frozen request A to replay a project-level cancellation for B, then clear A's local state and announce that A had stopped. A dependency-free probe executed the exact then-current `reconcile` function text with stub transport/storage and produced:

```json
{"calls":[["readProductionOperation","A",null],["cancelProduction","cancel-B","B"]],"applied":{"bufferRequest":"A","inputRequest":"A","cancelledRequest":"B"}}
```

The first corrective iteration made request selection and cleanup conditional, but still stored cancellation intent only in a project-wide scalar. A second ordered probe found the remaining write-side branch: B's cancellation had failed before acceptance; A then stopped successfully, overwriting and clearing B's intent; B's next reconciliation resumed the save instead of retrying the stop. Its output was:

```json
{"calls":[["readProductionOperation","A",null],["cancelProduction","cancel-A","A"],["readProductionOperation","B",null]],"cancelBPointerAfterStoppingA":null,"resumedInsteadOfRetryingCancelB":"B"}
```

The final fix closes both branches. `productionRequestIdentity` prioritizes the current page's frozen request and accepts cancellation only for that exact request (`web/studio-production.js:53`). Cancellation intent is saved under the original request ID before updating the project-level discovery hint (line 187). `clearProductionRequest` conditionally removes only matching request, discovery-hint and scoped-cancellation keys through the shared client's `removeIf` (line 58). `cancelled` validates input/result/current-pending identity (line 186). Reconciliation protects unrelated unsaved text; recovery identity lets the same recovered edit retry its lost cancellation receipt. Stopping A therefore cannot erase B's pending cancellation, even when B's first cancellation never reached the backend.

I ran the exact final `stopPending`/`reconcile` functions with the final helpers in an ordered A/B probe. A stopped, B's scoped intent survived A's cleanup, and B replayed its original cancellation key; the stub would throw if B's save were resubmitted. Result:

```json
{"calls":[["readProductionOperation","A",null],["cancelProduction","cancel-A","A"],["readProductionOperation","B",null],["cancelProduction","cancel-B","B"]],"eachResultMatched":true,"cancelBReplayed":true,"saveBResubmitted":false}
```

The new tests use two real writing clients sharing storage, cover identity selection and conditional replacement, and preserve B's not-yet-sent cancellation through A's stop/cleanup (`tests/studio-production.test.mjs:26`, `:34`, `:38`). These are behavioral shared-storage tests rather than source-text assertions. The independent probes above did not modify modules, start browsers or send network requests.

## Other scoped integration delta

The parent identified that an existing host can serve the changed `studio.js` while lacking a route for the new module. The static top-level import became a caught dynamic import (`web/studio.js:12`), retaining prior production links and a visible restart/update explanation when unavailable (`web/studio.js:210`). I reviewed that delta; b11 passed the deliberately unavailable-module gate. I did not access or restart the original user host.

Conservative local character recognition remains a stated local-organizing limitation with explicit manual character selection. No claim of complete semantic cast detection is made; expanding that behavior was outside this scoped repair review.

## Evidence and limits

- **Independently executed final pure tests:** `node --test tests/production-draft.test.mjs tests/studio-production.test.mjs tests/writing-client.test.mjs` — **51/51 PASS**, zero failures, skips or cancellations. No project/service/browser/model creation.
- **Independent probes:** historical-head failure/control and corrected repeat; exact-function A/B mismatch, overwritten-stop-intent reproduction, and final successful ordered cancellation replay. These were bounded in-memory/read-only probes, not substitutes for Core/service or browser tests.
- **Parent's final relevant test evidence inspected:** `control/final-scoped.tap` — **67/67 PASS**, zero failures, skips or cancellations, covering production draft/service/UI and writing client. I inspected the relevant service regressions but did not rerun the service suite.
- **Parent's final browser evidence inspected:** `b11/results.json` — **19/19 gates true**, `ok: true`, `stableTarget: true`, `changedSources: []`, zero real model calls and account reads. All reviewed implementation hashes represented in its source binding match the final manifest.
- **Parent's final OS recovery evidence inspected:** `r5/results.json` — **4/4 scenarios PASS** (short/serial × offline/localhost), `targetUnchanged: true`, with the same source hashes as b11. Each records original/private reads and external network denied, initial facts/bytes equal, accurate history/projection equal, continued local repair and independent review, and zero automatic model starts. Serial recovery includes the stopped request and rejects changed cancellation facts. I did not rerun browser or OS recovery.
- **Prior failed evidence remains history:** b8 established the absent-stop defect. b10 later failed to open the stop confirmation on an older UI snapshot; its separate cause was not established. The same operation passed in b11. This review does not recast b10 as a proven root-cause fix or erase the failed run.
- The parent's **1,010-test full suite belongs to the earlier stable point** before the final UI/test-only cancellation increment. It is not rebound to this final snapshot. Final incremental coverage is the source-bound 67 relevant tests, 19 browser gates and 4 recovery scenarios above. Earlier 998/15/4 and intermediate 54/55 results are historical evidence.
- Only this report was written by this reviewer. No source/docs, original data, Git state, service, browser or model was changed or started. No tool action was denied, is pending approval, or has an uncertain outcome. There is no remaining material blocker in this focused review; human creative-quality/real qualification remains separate.
