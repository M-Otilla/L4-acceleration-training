# F6 — Settle up implementation plan

_Status: Approved · Last updated: 2026-12-21 · Source: `docs/specs/features/F6-settle-up.md`_

## Goal
Show the suggested payments that settle an owned trip's current balances, let the owner mark a current suggestion as paid (recording exactly one payment), list recorded payments newest first, and delete a recorded payment after confirmation.

## Context and constraints
- Stack and layout: Vue 3, Vite, and JavaScript in `app/web/`; Node.js, Express, JavaScript, and MySQL via `mysql2` in `app/api/`; Vitest for unit tests in both apps.
- Rules to preserve: integer cents; parameterized SQL; owner and trip access from the session via `requireAuth` and `requireTripOwner`; UTC timestamps; each mark-paid and delete in one transaction; no `console` or print statements; unit tests with fakes; full AC IDs in test names; code review for ownership predicates on payment queries.
- Dependencies: `F1.T3` (guard), `F2.T2` (transaction helper, trips), `F3.T1`–`F3.T2` (people and addition order for tie-breaks), `F4.T1`–`F4.T3` (expenses that feed balances), `F5.T1` (balances from `services/balances.js`), `F5.T2` (balance repository query pattern), `F2.T4` (`ConfirmDialog`).
- Out of scope: transferring money, payment-provider integration, editing a payment, currencies, and manual payments not based on a current suggestion.

## Tasks

### F6.T1 — Payments table

**Files**
- `app/api/src/db/migrations/005-payments.sql` — create: `payments` table with `id`, `trip_id` (foreign key to `trips`, `ON DELETE CASCADE`), `payer_person_id` and `recipient_person_id` (foreign keys to `people`, `ON DELETE RESTRICT`), `amount_cents` (`BIGINT`, greater than zero), and UTC `paid_at`; check that payer and recipient differ.
- `docs/specs/data-model.md` — modify: document the payment fields and constraints.

**Work**
- Payments are immutable; there is no update path (F6.R11).
- The recipient and payer restrictions keep the F3 removal guard as the enforcement point for F3.R6 and F3.R7.

**Depends on:** `F3.T1`

**Verification**
- **Code review** — `app/api/src/db/migrations/005-payments.sql`: verify the trip cascade, the `ON DELETE RESTRICT` person references, the positive integer amount, and the payer-differs-from-recipient check.

**Done when**
- The migration is reviewed and a person confirms the constraint review item.

### F6.T2 — Greedy settlement algorithm

**Files**
- `app/api/src/services/settlement.js` — create: `suggestSettlements(balances)` where `balances` is the F5 result in addition order; returns suggestions `{payerId, recipientId, amountCents}` until all balances are zero.
- `app/api/test/services/settlement.test.js` — create: unit tests with integer-cent fixtures.

**Work**
- At each step pick the largest debtor and the largest creditor by absolute balance; ties go to the person earlier in addition order. Suggest the lesser of the two absolute balances, apply it to both, and repeat.
- Stop when all balances are zero. The function does not mutate its input.

**Depends on:** `F5.T1`, `F3.T2` (addition order supplied in the input)

**Verification**
- `app/api/test/services/settlement.test.js` — `F6.AC1 the largest debtor pays the largest creditor the lesser amount, repeated until all balances are zero`
- `app/api/test/services/settlement.test.js` — `F6.AC2 tied largest debtors or creditors are resolved by addition order`
- `app/api/test/services/settlement.test.js` — `F6.AC3 Worked example 1 suggests Jo pays Sam 40.00 and Alex pays Sam 10.00`
- `app/api/test/services/settlement.test.js` — `F6.AC8 after every suggestion is applied all balances are zero and the total remains zero`

**Done when**
- From `app/api/`, `npm test` passes the named settlement tests with integer-cent fixtures.

### F6.T3 — Payment service: suggestions, mark as paid, list, and delete

**Files**
- `app/api/src/payments/paymentRepository.js` — create: parameterized insert of one payment; owner-scoped list ordered newest first; owner-scoped delete where `id` and `trip_id` match.
- `app/api/src/payments/paymentService.js` — create: `getSettlement(tripId)` (suggestions and recorded payments), `markSuggestionPaid`, and `deletePayment`.
- `app/api/test/payments/paymentService.test.js` — create: unit tests with fake repositories, fake balance service, and fake transaction helper.

**Work**
- `markSuggestionPaid` runs in one transaction: it recomputes suggestions from current balances and records a payment only if the submitted payer, recipient, and amount match a current suggestion; otherwise it rejects with `StaleSuggestion` and records nothing (F6 Data & contract).
- `deletePayment` deletes one payment in a transaction scoped to the trip; balances and suggestions are derived on the next read.
- `getSettlement` returns suggestions in algorithm order and payments newest first.

**Depends on:** `F6.T1`, `F6.T2`, `F5.T1`, `F2.T2`

**Verification**
- `app/api/test/payments/paymentService.test.js` — `F6.AC4 marking a current suggestion records exactly one payment and recalculates in one transaction`
- `app/api/test/payments/paymentService.test.js` — `F6.AC5 after Jo pays Sam 40.00 is recorded, only Alex pays Sam 10.00 remains`
- `app/api/test/payments/paymentService.test.js` — `F6.AC4 a stale suggestion is rejected and records nothing`
- `app/api/test/payments/paymentService.test.js` — `F6.AC7 confirmed deletion removes one payment and balances reflect its removal`
- `app/api/test/payments/paymentService.test.js` — `F6.AC6 recorded payments are returned newest first`
- **Code review** — `app/api/src/payments/paymentRepository.js`: verify every query is parameterized and binds `trip_id` from the session-validated trip, and that mark-paid and delete run inside the transaction helper.

**Done when**
- From `app/api/`, `npm test` passes the named service tests, and a person confirms the repository review item.

### F6.T4 — Settlement routes and API contract

**Files**
- `app/api/src/payments/paymentRoutes.js` — create: `GET /api/trips/:tripId/settlement`, `POST /api/trips/:tripId/payments` (body contains only payer person ID, recipient person ID, and amount in cents), and `DELETE /api/trips/:tripId/payments/:paymentId`, all behind `requireAuth` and `requireTripOwner`.
- `app/api/src/app.js` — modify: mount the payment routes.
- `app/api/test/payments/paymentRoutes.test.js` — create: route tests with fake sessions, ownership lookup, and service.
- `docs/specs/api.md` — modify: document the three endpoints, the stale-suggestion response (409), and the 401 and 404 behavior.

**Work**
- Reject a mark-paid request that is not a current suggestion with HTTP 409 and no record.
- The trip owner comes from the session only; person IDs are validated against the trip.

**Depends on:** `F6.T3`, `F1.T3`

**Verification**
- `app/api/test/payments/paymentRoutes.test.js` — `F6.AC9 unauthenticated and non-owner payment requests return 401 or 404 with no payment data and no writes`
- `app/api/test/payments/paymentRoutes.test.js` — `F6.AC4 a mark-paid request for a non-current suggestion returns 409 and records nothing`
- **Code review** — `app/api/src/payments/paymentRoutes.js`: verify every route uses `requireAuth` and `requireTripOwner`.

**Done when**
- From `app/api/`, `npm test` passes the named route tests and `docs/specs/api.md` documents the endpoints.

### F6.T5 — Settle-up UI

**Files**
- `app/web/src/api/settlementClient.js` — create: settlement read, mark-paid, and delete requests with cookie credentials.
- `app/web/src/views/SettleUp.vue` — create: separate "Suggested payments" and "Recorded payments" sections, "Mark as paid" buttons with no second dialog, settled state when all balances are zero, and delete controls for recorded payments.
- `app/web/src/views/TripDetail.vue` — modify: link to the settle-up view.
- `app/web/test/payments/SettleUp.test.js` — create: component tests with a mocked client.

**Work**
- Show the exact delete copy: "Delete payment: {payer} paid {recipient} {amount}? Balances will change; this will not reverse the external transfer." Reuse `ConfirmDialog` from F2.T4.
- After a successful mark-paid, refresh suggestions and payments from the server. On failure, do not show the suggestion as paid; refresh and report the failure.
- Use headings and semantic grouping for the two sections, keyboard-operable buttons, and announce status changes.

**Depends on:** `F6.T4`, `F2.T4`

**Verification**
- `app/web/test/payments/SettleUp.test.js` — `F6.AC4 mark as paid records one payment without a second confirmation dialog`
- `app/web/test/payments/SettleUp.test.js` — `F6.AC6 outstanding suggestions and recorded payments appear in separate sections with payments newest first`
- `app/web/test/payments/SettleUp.test.js` — `F6.AC7 canceling payment deletion leaves the payment unchanged and confirming removes it`
- `app/web/test/payments/SettleUp.test.js` — `F6.AC8 a settled trip shows no suggestions and an indication that it is settled`

**Done when**
- From `app/web/`, all named tests pass under `npm test`, and `npm run build` succeeds.

## Acceptance-criterion verification map

| Acceptance criterion | Planned verification | Task |
|---|---|---|
| `F6.AC1` | `app/api/test/services/settlement.test.js` — `F6.AC1 the largest debtor pays the largest creditor the lesser amount, repeated until all balances are zero` | `F6.T2` |
| `F6.AC2` | `app/api/test/services/settlement.test.js` — `F6.AC2 tied largest debtors or creditors are resolved by addition order` | `F6.T2` |
| `F6.AC3` | `app/api/test/services/settlement.test.js` — `F6.AC3 Worked example 1 suggests Jo pays Sam 40.00 and Alex pays Sam 10.00` | `F6.T2` |
| `F6.AC4` | `app/api/test/payments/paymentService.test.js` — `F6.AC4 marking a current suggestion records exactly one payment and recalculates in one transaction`; `app/api/test/payments/paymentService.test.js` — `F6.AC4 a stale suggestion is rejected and records nothing`; `app/api/test/payments/paymentRoutes.test.js` — `F6.AC4 a mark-paid request for a non-current suggestion returns 409 and records nothing`; `app/web/test/payments/SettleUp.test.js` — `F6.AC4 mark as paid records one payment without a second confirmation dialog` | `F6.T3`, `F6.T4`, `F6.T5` |
| `F6.AC5` | `app/api/test/payments/paymentService.test.js` — `F6.AC5 after Jo pays Sam 40.00 is recorded, only Alex pays Sam 10.00 remains` | `F6.T3` |
| `F6.AC6` | `app/api/test/payments/paymentService.test.js` — `F6.AC6 recorded payments are returned newest first`; `app/web/test/payments/SettleUp.test.js` — `F6.AC6 outstanding suggestions and recorded payments appear in separate sections with payments newest first` | `F6.T3`, `F6.T5` |
| `F6.AC7` | `app/api/test/payments/paymentService.test.js` — `F6.AC7 confirmed deletion removes one payment and balances reflect its removal`; `app/web/test/payments/SettleUp.test.js` — `F6.AC7 canceling payment deletion leaves the payment unchanged and confirming removes it` | `F6.T3`, `F6.T5` |
| `F6.AC8` | `app/api/test/services/settlement.test.js` — `F6.AC8 after every suggestion is applied all balances are zero and the total remains zero`; `app/web/test/payments/SettleUp.test.js` — `F6.AC8 a settled trip shows no suggestions and an indication that it is settled` | `F6.T2`, `F6.T5` |
| `F6.AC9` | `app/api/test/payments/paymentRoutes.test.js` — `F6.AC9 unauthenticated and non-owner payment requests return 401 or 404 with no payment data and no writes`; **Code review** — `app/api/src/payments/paymentRepository.js` and `paymentRoutes.js` | `F6.T3`, `F6.T4` |

## Plan checks
- [ ] Every AC in the spec is mapped to a named unit test or a concrete code-review check.
- [ ] Every task has an ID, exact files, dependencies, verification, and a measurable done-when check.
- [ ] Tests follow the repository rules and use the commands in `CLAUDE.md`.
- [ ] No product question or unresolved spec behavior was decided in this plan.

## Open implementation questions
- The F6 spec does not give exact wording for a stale-suggestion failure. The plan returns HTTP 409 and shows the generic failure pattern from the trip copy in F2 ("We couldn't record this payment. Please try again."). Confirm this wording before the UI task is built; otherwise it goes back to `/spec-feature F6`.

## Decisions log
- 2026-12-21: Plan drafted. Suggestions are recomputed inside the mark-paid transaction so a stale request cannot record a payment. Tie-breaks follow F3 addition order. The stale-suggestion response uses HTTP 409.
- 2026-12-21: User explicitly approved this implementation plan, with the stale-suggestion wording still listed as an open implementation question.
