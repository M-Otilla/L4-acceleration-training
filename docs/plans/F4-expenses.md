# F4 — Expenses implementation plan

_Status: Approved · Last updated: 2026-12-21 · Source: `docs/specs/features/F4-expenses.md`_

## Goal
Let a trip owner add, list, and delete expenses on an owned trip. Each expense has a description, an amount stored in whole cents, one payer, and at least one participant. Shares are split equally to the cent, with leftover cents given in trip-addition order.

## Context and constraints
- Stack and layout: Vue 3, Vite, and JavaScript in `app/web/`; Node.js, Express, JavaScript, and MySQL via `mysql2` in `app/api/`; Vitest for unit tests in both apps.
- Rules to preserve: money as integer cents with exact decimal parsing and no floating-point arithmetic; parameterized SQL; owner and trip access from the session via `requireAuth` and `requireTripOwner`; UTC timestamps; expense and participant writes in one transaction; no `console` or print statements; unit tests with fakes; full AC IDs in test names; code review for ownership predicates, the transaction, and cascades.
- Dependencies: `F3.T1`–`F3.T2` (people table and stable addition order), `F2.T2` (transaction helper), `F2.T4` (`ConfirmDialog`), `F3.T4` (people list for the participant selection). F5 consumes the share allocation and the expense rows; F6 has no direct dependency on F4 code.
- Out of scope: editing expenses, uneven splits, currencies, a manually chosen date, and extra expense fields.

## Tasks

### F4.T1 — Expense tables

**Files**
- `app/api/src/db/migrations/004-expenses.sql` — create: `expenses` table with `id`, `trip_id` (foreign key to `trips`, `ON DELETE CASCADE`), trimmed `description`, `amount_cents` (`BIGINT`, greater than zero), `payer_person_id` (foreign key to `people`, `ON DELETE RESTRICT`), and UTC `created_at`; `expense_participants` table with `expense_id` (foreign key to `expenses`, `ON DELETE CASCADE`), `person_id` (foreign key to `people`, `ON DELETE RESTRICT`), and primary key `(expense_id, person_id)`.
- `docs/specs/data-model.md` — modify: document the expense and participant fields and constraints.

**Work**
- The cascade from `expenses` to `expense_participants` removes participant rows with their expense (F4.R8). People references are restricted so the F3 removal guard stays the safety net.
- Insertion order of expenses is the `id` order; listing uses it in reverse for newest-added first.

**Depends on:** `F3.T1`

**Verification**
- **Code review** — `app/api/src/db/migrations/004-expenses.sql`: verify `expense_participants` cascades from `expenses`, `expenses.trip_id` cascades from `trips`, the person foreign keys restrict deletion, and `amount_cents` is an integer greater than zero.

**Done when**
- The migration is reviewed and a person confirms the constraint and cascade review item.

### F4.T2 — Amount parsing, rounding, and equal split

**Files**
- `app/api/src/expenses/money.js` — create: `parseAmountToCents(text)` using exact string arithmetic, rounding to the nearest cent with exact half-cent ties rounded up, and returning `null` for invalid or non-positive results; `splitEqually(totalCents, participantIdsInAddressOrder)` returning shares with leftover cents given one each to participants in order.
- `app/api/src/expenses/expenseText.js` — create: `trimDescription` and validation returning "Enter a description." for blank input.
- `app/api/test/expenses/money.test.js` — create: unit tests for parsing, rounding, and splitting.
- `app/api/test/expenses/expenseText.test.js` — create: unit test for description validation.

**Work**
- Parse the integer part and fraction digits as strings. Cents are the integer part times 100, plus the first two fraction digits, plus one when the third fraction digit is 5 or greater. This yields nearest-cent rounding with ties up and handles any number of extra digits without floating-point.
- Reject results of zero or less with "Enter an amount that rounds to at least 0.01." Reject malformed input as invalid.
- Use `BigInt` internally for cents and convert to a safe value only at the database boundary.
- Each participant starts with `floor(total / count)`; the remainder cents go one each to the first participants in the provided order.

**Depends on:** None

**Verification**
- `app/api/test/expenses/money.test.js` — `F4.AC2 1.005 rounds to 101 cents and other extra-digit amounts round to the nearest cent`
- `app/api/test/expenses/money.test.js` — `F4.AC3 non-positive and rounded-to-zero amounts are rejected with the specified message`
- `app/api/test/expenses/money.test.js` — `F4.AC5 a 10.00 split among three participants gives 3.34, 3.33 and 3.33 in addition order`
- `app/api/test/expenses/money.test.js` — `F4.AC5 a 90.00 and 30.00 pair of expenses splits to 30.00 each for three participants as in Worked example 1`
- `app/api/test/expenses/expenseText.test.js` — `F4.AC3 a blank description after trimming is rejected with "Enter a description."`

**Done when**
- From `app/api/`, `npm test` passes the named tests with integer-cent fixtures, including Worked examples 1 and 2.

### F4.T3 — Expense service and repository: create, list, and delete

**Files**
- `app/api/src/expenses/expenseRepository.js` — create: parameterized insert of an expense and its participants; owner-scoped list with participants; delete of an expense where `id` and `trip_id` match; a query that returns the trip's people IDs to validate payer and participants.
- `app/api/src/expenses/expenseService.js` — create: `createExpense`, `listExpenses`, and `deleteExpense`.
- `app/api/test/expenses/expenseService.test.js` — create: unit tests with fake repositories and a fake transaction helper.

**Work**
- `createExpense` validates the description and amount with F4.T2, requires at least one participant, verifies the payer and every participant belong to the trip, and writes the expense and participant rows in one transaction (F4.R4, F4.R8).
- `listExpenses` returns only the trip's expenses, newest-added first, each with description, total, payer, and participants.
- `deleteExpense` deletes the expense and its participant rows in one transaction, scoped to the trip.

**Depends on:** `F4.T1`, `F4.T2`, `F2.T2`, `F3.T2`

**Verification**
- `app/api/test/expenses/expenseService.test.js` — `F4.AC1 a valid expense records its amount in cents with the selected payer and participants`
- `app/api/test/expenses/expenseService.test.js` — `F4.AC3 invalid descriptions and amounts create no expense`
- `app/api/test/expenses/expenseService.test.js` — `F4.AC4 an expense with zero participants is rejected`
- `app/api/test/expenses/expenseService.test.js` — `F4.AC6 listing returns only the trip's expenses newest-added first with their participants`
- `app/api/test/expenses/expenseService.test.js` — `F4.AC7 confirmed deletion removes the expense and participants in one transaction`
- `app/api/test/expenses/expenseService.test.js` — `F4.AC7 a failed deletion rolls back and keeps the expense and its participants`
- **Code review** — `app/api/src/expenses/expenseRepository.js`: verify all queries are parameterized and bind `trip_id`, and that the insert and delete both run inside the transaction helper.

**Done when**
- From `app/api/`, `npm test` passes the named service tests, and a person confirms the repository review item.

### F4.T4 — Expense routes and API contract

**Files**
- `app/api/src/expenses/expenseRoutes.js` — create: `GET` and `POST /api/trips/:tripId/expenses` and `DELETE /api/trips/:tripId/expenses/:expenseId`, behind `requireAuth` and `requireTripOwner`.
- `app/api/src/app.js` — modify: mount the expense routes.
- `app/api/test/expenses/expenseRoutes.test.js` — create: route tests with fake sessions, ownership lookup, and service.
- `docs/specs/api.md` — modify: document the three endpoints, validation responses, and the 401 and 404 behavior.

**Work**
- The payer and participant IDs come from the request body but are validated against the trip's people; the owner comes only from the session.
- Return the spec's validation messages for description and amount, and HTTP 400 for them.

**Depends on:** `F4.T3`, `F1.T3`

**Verification**
- `app/api/test/expenses/expenseRoutes.test.js` — `F4.AC8 unauthenticated and non-owner expense requests return 401 or 404 with no expense data and no writes`
- `app/api/test/expenses/expenseRoutes.test.js` — `F4.AC3 an invalid amount returns a validation response and creates no expense`
- **Code review** — `app/api/src/expenses/expenseRoutes.js`: verify every route uses `requireAuth` and `requireTripOwner`, and no owner ID is read from the body.

**Done when**
- From `app/api/`, `npm test` passes the named route tests and `docs/specs/api.md` documents the endpoints.

### F4.T5 — Expense list, add form, and delete UI

**Files**
- `app/web/src/api/expensesClient.js` — create: list, create, and delete requests with cookie credentials.
- `app/web/src/components/ExpenseList.vue` — create: loading and empty states, newest-added first list showing description, total, payer, and participants, and per-expense delete control.
- `app/web/src/components/ExpenseForm.vue` — create: description, amount (decimal text input), payer select, and participant checkboxes; all people selected by default; submission disabled with an explanation when no participants are selected; a "no people" explanation when the trip has no people.
- `app/web/src/views/TripDetail.vue` — modify: include the expense list and form.
- `app/web/test/expenses/ExpenseForm.test.js` — create: default selection, independent payer, zero-participant block, and validation messages.
- `app/web/test/expenses/ExpenseList.test.js` — create: list contents, empty state, and cancel and confirm deletion.

**Work**
- Show the exact copy: "Enter a description.", "Enter an amount that rounds to at least 0.01.", the at-least-one-participant explanation, and "Delete ‘{description}’ ({amount})? This cannot be undone." Reuse `ConfirmDialog` from F2.T4.
- Keep labels, required-field indication, and checkbox selected state accessible. Keep the entered values on failure. Announce successful add and delete and loading and empty states.
- Show amounts as text; the value sent to the API is the string the owner typed, so the browser never converts it.

**Depends on:** `F4.T4`, `F3.T4`, `F2.T4`

**Verification**
- `app/web/test/expenses/ExpenseForm.test.js` — `F4.AC4 every person is selected by default, the payer can differ from participants, and submission is blocked with zero participants`
- `app/web/test/expenses/ExpenseForm.test.js` — `F4.AC3 blank description and rounded-to-zero amount show their messages and submit nothing`
- `app/web/test/expenses/ExpenseList.test.js` — `F4.AC6 renders only the returned expenses with description, amount, payer and participants`
- `app/web/test/expenses/ExpenseList.test.js` — `F4.AC7 canceling deletion leaves the expense unchanged and confirming removes it from the list`

**Done when**
- From `app/web/`, all named tests pass under `npm test`, and `npm run build` succeeds.

## Acceptance-criterion verification map

| Acceptance criterion | Planned verification | Task |
|---|---|---|
| `F4.AC1` | `app/api/test/expenses/expenseService.test.js` — `F4.AC1 a valid expense records its amount in cents with the selected payer and participants` | `F4.T3` |
| `F4.AC2` | `app/api/test/expenses/money.test.js` — `F4.AC2 1.005 rounds to 101 cents and other extra-digit amounts round to the nearest cent` | `F4.T2` |
| `F4.AC3` | `app/api/test/expenses/money.test.js` — `F4.AC3 non-positive and rounded-to-zero amounts are rejected with the specified message`; `app/api/test/expenses/expenseText.test.js` — `F4.AC3 a blank description after trimming is rejected with "Enter a description."`; `app/api/test/expenses/expenseService.test.js` — `F4.AC3 invalid descriptions and amounts create no expense`; `app/api/test/expenses/expenseRoutes.test.js` — `F4.AC3 an invalid amount returns a validation response and creates no expense`; `app/web/test/expenses/ExpenseForm.test.js` — `F4.AC3 blank description and rounded-to-zero amount show their messages and submit nothing` | `F4.T2`, `F4.T3`, `F4.T4`, `F4.T5` |
| `F4.AC4` | `app/api/test/expenses/expenseService.test.js` — `F4.AC4 an expense with zero participants is rejected`; `app/web/test/expenses/ExpenseForm.test.js` — `F4.AC4 every person is selected by default, the payer can differ from participants, and submission is blocked with zero participants` | `F4.T3`, `F4.T5` |
| `F4.AC5` | `app/api/test/expenses/money.test.js` — `F4.AC5 a 10.00 split among three participants gives 3.34, 3.33 and 3.33 in addition order`; `app/api/test/expenses/money.test.js` — `F4.AC5 a 90.00 and 30.00 pair of expenses splits to 30.00 each for three participants as in Worked example 1` | `F4.T2` |
| `F4.AC6` | `app/api/test/expenses/expenseService.test.js` — `F4.AC6 listing returns only the trip's expenses newest-added first with their participants`; `app/web/test/expenses/ExpenseList.test.js` — `F4.AC6 renders only the returned expenses with description, amount, payer and participants` | `F4.T3`, `F4.T5` |
| `F4.AC7` | `app/api/test/expenses/expenseService.test.js` — `F4.AC7 confirmed deletion removes the expense and participants in one transaction`; `app/api/test/expenses/expenseService.test.js` — `F4.AC7 a failed deletion rolls back and keeps the expense and its participants`; `app/web/test/expenses/ExpenseList.test.js` — `F4.AC7 canceling deletion leaves the expense unchanged and confirming removes it from the list`; **Code review** — cascade and transaction in `004-expenses.sql` and `expenseRepository.js` | `F4.T1`, `F4.T3`, `F4.T5` |
| `F4.AC8` | `app/api/test/expenses/expenseRoutes.test.js` — `F4.AC8 unauthenticated and non-owner expense requests return 401 or 404 with no expense data and no writes`; **Code review** — ownership predicates in `expenseRepository.js` and guards in `expenseRoutes.js` | `F4.T3`, `F4.T4` |

## Plan checks
- [ ] Every AC in the spec is mapped to a named unit test or a concrete code-review check.
- [ ] Every task has an ID, exact files, dependencies, verification, and a measurable done-when check.
- [ ] Tests follow the repository rules and use the commands in `CLAUDE.md`.
- [ ] No product question or unresolved spec behavior was decided in this plan.

## Open implementation questions
None.

## Decisions log
- 2026-12-21: Plan drafted. Rounding uses exact string arithmetic with the third fraction digit deciding ties upward; participant shares are derived from `expense_participants` in person-addition order. The payer and participant foreign keys restrict deletion so the F3 removal guard remains the enforcement point. The expense list is ordered by descending `id`.
- 2026-12-21: User explicitly approved this implementation plan.
