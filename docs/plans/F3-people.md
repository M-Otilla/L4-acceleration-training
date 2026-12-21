# F3 — People implementation plan

_Status: Approved · Last updated: 2026-12-21 · Source: `docs/specs/features/F3-people.md`_

## Goal
Let a trip owner add and remove named people on their trip, keep unique trip-local names, preserve addition order for F4's cent allocation, and block removal of any person referenced by an expense or payment.

## Context and constraints
- Stack and layout: Vue 3, Vite, and JavaScript in `app/web/`; Node.js, Express, JavaScript, and MySQL via `mysql2` in `app/api/`; Vitest for unit tests in both apps.
- Rules to preserve: parameterized SQL only; owner and trip access from the authenticated session via `requireAuth` and `requireTripOwner`; UTC timestamps; one transaction for multi-record writes; no `console` or print statements; person names never logged (F3.R9); unit tests with fakes; full AC IDs in test names; code review for ownership predicates, the removal-guard queries, and cascades.
- Dependencies: `F1.T1`, `F1.T3` (authentication and ownership guard), `F2.T1`–`F2.T3` (trips table, trip routes, transaction helper), `F2.T4` (`ConfirmDialog`). The removal guard reads the expense and payment tables created by `F4.T1` and `F6.T1`, so `F3.T3` runs after those.
- Out of scope: person accounts, editing a person's name, and managing expenses or payments.

## Tasks

### F3.T1 — People table and name rules

**Files**
- `app/api/src/db/migrations/003-people.sql` — create: `people` table with an auto-increment `id` (its order is the addition order), `trip_id` foreign key to `trips` with `ON DELETE CASCADE`, trimmed `name`, `name_normalized`, and UTC `created_at`; unique key on `(trip_id, name_normalized)`.
- `app/api/src/people/personNames.js` — create: pure functions that trim a name, reject a name empty after trimming with "Enter a person's name.", and normalize by trimming and lowercasing.
- `app/api/test/people/personNames.test.js` — create: unit tests for trimming, blank rejection, and normalization.

**Work**
- Addition order is the `id` order, which is monotonically increasing for inserts within a trip; no separate position column is needed.
- The `(trip_id, name_normalized)` unique key enforces F3.R3 under concurrent adds, and the same name may exist on another trip.
- The cascade from `trips` makes F2.R6 cover people.

**Depends on:** `F2.T1`

**Verification**
- `app/api/test/people/personNames.test.js` — `F3.AC2 a name empty after trimming is rejected with "Enter a person's name."`
- `app/api/test/people/personNames.test.js` — `F3.AC1 surrounding whitespace is removed before storing or comparing a name`
- **Code review** — `app/api/src/db/migrations/003-people.sql`: verify the unique key is `(trip_id, name_normalized)`, the `trip_id` foreign key cascades on delete, and `name` is stored trimmed.

**Done when**
- From `app/api/`, `npm test` passes the named tests, and a person confirms the migration review item.

### F3.T2 — People service and routes: add, list, and remove unused people

**Files**
- `app/api/src/people/peopleRepository.js` — create: parameterized insert, list ordered by `id`, and delete where `id` and `trip_id` both match, mapping the unique-key violation to a domain error.
- `app/api/src/people/peopleService.js` — create: `addPerson`, `listPeople`, and `removePerson` for an already-authorized trip.
- `app/api/src/people/peopleRoutes.js` — create: `POST`, `GET`, and `DELETE` under `/api/trips/:tripId/people/:personId`, all behind `requireAuth` and `requireTripOwner`.
- `app/api/src/app.js` — modify: mount the people routes.
- `app/api/test/people/peopleService.test.js` — create: unit tests with fake repositories.
- `app/api/test/people/peopleRoutes.test.js` — create: route tests with fake sessions and ownership lookup.
- `docs/specs/api.md` — modify: document the people endpoints, status codes, and the 409 duplicate response.

**Work**
- `addPerson` validates the name, inserts the person after existing people, and maps a duplicate to `DuplicatePersonName` (409 "A person with this name is already on this trip.").
- `listPeople` returns people in addition order.
- `removePerson` is the unguarded delete path only in this task; F3.T3 adds the reference check before it is used in the UI.
- Routes never accept an owner or trip-owner ID from the request body.

**Depends on:** `F3.T1`, `F2.T3`

**Verification**
- `app/api/test/people/peopleService.test.js` — `F3.AC1 an added person is appended after existing people`
- `app/api/test/people/peopleService.test.js` — `F3.AC3 a case-insensitive duplicate on the same trip is rejected and the same name is valid on another trip`
- `app/api/test/people/peopleService.test.js` — `F3.AC4 listing returns people in addition order`
- `app/api/test/people/peopleRoutes.test.js` — `F3.AC7 unauthenticated and non-owner people requests are rejected before the service runs`
- **Code review** — `app/api/src/people/peopleRoutes.js` and `peopleRepository.js`: verify every route uses `requireAuth` and `requireTripOwner`, and every query binds `trip_id` from the validated trip.

**Done when**
- From `app/api/`, `npm test` passes the named tests, and `docs/specs/api.md` documents the people endpoints.

### F3.T3 — Removal guard for people referenced by expenses or payments

**Files**
- `app/api/src/people/peopleReferenceRepository.js` — create: parameterized `EXISTS` checks over `expenses` (payer), `expense_participants` (participant), and `payments` (payer and recipient), and a `inUse` flag for each person in the list.
- `app/api/src/people/peopleService.js` — modify: `removePerson` runs the reference check and the delete in one transaction; a referenced person raises `PersonInUse` (409 "Delete linked expenses and payments before removing this person.") and nothing is deleted.
- `app/api/src/people/peopleRoutes.js` — modify: include `inUse` in the list response and map `PersonInUse` to HTTP 409.
- `app/api/test/people/peopleService.test.js` — modify: add the reference-guard tests.
- `app/api/test/people/peopleReferenceRepository.test.js` — create: unit tests for the reference predicate using a fake database client that records the parameterized SQL and bound values.

**Work**
- The guard runs inside the same transaction as the delete so a concurrently added expense or payment cannot slip in between the check and the delete.
- The list reports `inUse` so the UI can disable removal and explain it; the server still rejects a stale removal.

**Depends on:** `F3.T2`, `F4.T1`, `F6.T1`

**Verification**
- `app/api/test/people/peopleService.test.js` — `F3.AC5 an unreferenced person is removed after confirmation and remains when the request is canceled`
- `app/api/test/people/peopleService.test.js` — `F3.AC6 a person referenced as payer, participant, payment sender or recipient is not removed`
- `app/api/test/people/peopleReferenceRepository.test.js` — `F3.AC6 the reference predicate binds trip and person IDs and checks all four reference kinds`
- **Code review** — `app/api/src/people/peopleReferenceRepository.js`: verify the reference queries are parameterized, bound to the trip, and checked inside the removal transaction.

**Done when**
- From `app/api/`, `npm test` passes the named tests, and a person confirms the reference-query review item.

### F3.T4 — People list and removal UI

**Files**
- `app/web/src/api/peopleClient.js` — create: list, add, and remove requests with cookie credentials.
- `app/web/src/components/PeopleList.vue` — create: loading, empty state with an add action, people in addition order, add form with a labeled name field, and per-person removal control.
- `app/web/test/people/PeopleList.test.js` — create: component tests with a mocked people client.
- `app/web/src/views/TripDetail.vue` — modify: include the people list.

**Work**
- Show the exact F3 copy: "Enter a person's name.", "A person with this name is already on this trip.", "Delete linked expenses and payments before removing this person.", and "Remove ‘{person name}’ from this trip?".
- For `inUse` people, disable removal and give it an accessible explanation with `aria-describedby`.
- Reuse `ConfirmDialog` from F2.T4 for removal confirmation; cancel or dismiss leaves the person unchanged.
- On a request failure, keep the displayed list unchanged and show the failure.

**Depends on:** `F3.T3`, `F2.T4`

**Verification**
- `app/web/test/people/PeopleList.test.js` — `F3.AC1 a submitted name appears after existing people`
- `app/web/test/people/PeopleList.test.js` — `F3.AC2 a blank name shows "Enter a person's name." and submits nothing`
- `app/web/test/people/PeopleList.test.js` — `F3.AC3 a duplicate name shows the duplicate message and creates nothing`
- `app/web/test/people/PeopleList.test.js` — `F3.AC5 removal asks for confirmation and cancel leaves the person unchanged`
- `app/web/test/people/PeopleList.test.js` — `F3.AC6 a referenced person has disabled removal with an accessible explanation`

**Done when**
- From `app/web/`, all named tests pass under `npm test`, and `npm run build` succeeds.

### F3.T5 — Keep person names out of logs

**Files**
- `app/api/src/people/peopleService.js` — modify: log only the event name, trip ID, and person ID through the project logger.
- `app/api/test/people/logging.test.js` — create: captured-logger test using a representative name.

**Work**
- Remove any name from log metadata; the allowlist from `F1.T4` is the only permitted metadata.

**Depends on:** `F3.T2`, `F1.T4`

**Verification**
- `app/api/test/people/logging.test.js` — `F3.AC8 person add and remove logs exclude person names`

**Done when**
- From `app/api/`, `npm test` passes the named log test, and captured output does not contain the representative name.

## Acceptance-criterion verification map

| Acceptance criterion | Planned verification | Task |
|---|---|---|
| `F3.AC1` | `app/api/test/people/personNames.test.js` — `F3.AC1 surrounding whitespace is removed before storing or comparing a name`; `app/api/test/people/peopleService.test.js` — `F3.AC1 an added person is appended after existing people`; `app/web/test/people/PeopleList.test.js` — `F3.AC1 a submitted name appears after existing people` | `F3.T1`, `F3.T2`, `F3.T4` |
| `F3.AC2` | `app/api/test/people/personNames.test.js` — `F3.AC2 a name empty after trimming is rejected with "Enter a person's name."`; `app/web/test/people/PeopleList.test.js` — `F3.AC2 a blank name shows "Enter a person's name." and submits nothing` | `F3.T1`, `F3.T4` |
| `F3.AC3` | `app/api/test/people/peopleService.test.js` — `F3.AC3 a case-insensitive duplicate on the same trip is rejected and the same name is valid on another trip`; `app/web/test/people/PeopleList.test.js` — `F3.AC3 a duplicate name shows the duplicate message and creates nothing`; **Code review** — unique key in `003-people.sql` | `F3.T1`, `F3.T2`, `F3.T4` |
| `F3.AC4` | `app/api/test/people/peopleService.test.js` — `F3.AC4 listing returns people in addition order` | `F3.T2` |
| `F3.AC5` | `app/api/test/people/peopleService.test.js` — `F3.AC5 an unreferenced person is removed after confirmation and remains when the request is canceled`; `app/web/test/people/PeopleList.test.js` — `F3.AC5 removal asks for confirmation and cancel leaves the person unchanged` | `F3.T3`, `F3.T4` |
| `F3.AC6` | `app/api/test/people/peopleService.test.js` — `F3.AC6 a person referenced as payer, participant, payment sender or recipient is not removed`; `app/api/test/people/peopleReferenceRepository.test.js` — `F3.AC6 the reference predicate binds trip and person IDs and checks all four reference kinds`; `app/web/test/people/PeopleList.test.js` — `F3.AC6 a referenced person has disabled removal with an accessible explanation`; **Code review** — `peopleReferenceRepository.js` | `F3.T3`, `F3.T4` |
| `F3.AC7` | `app/api/test/people/peopleRoutes.test.js` — `F3.AC7 unauthenticated and non-owner people requests are rejected before the service runs`; **Code review** — `peopleRoutes.js` and `peopleRepository.js` | `F3.T2` |
| `F3.AC8` | `app/api/test/people/logging.test.js` — `F3.AC8 person add and remove logs exclude person names` | `F3.T5` |

## Plan checks
- [ ] Every AC in the spec is mapped to a named unit test or a concrete code-review check.
- [ ] Every task has an ID, exact files, dependencies, verification, and a measurable done-when check.
- [ ] Tests follow the repository rules and use the commands in `CLAUDE.md`.
- [ ] No product question or unresolved spec behavior was decided in this plan.

## Open implementation questions
None.

## Decisions log
- 2026-12-21: Plan drafted. Addition order is the auto-increment `id` order within a trip; the removal guard and its reference check are scheduled after F4 and F6 create the tables they read, and the list response carries `inUse` for the UI. Duplicate name returns HTTP 409 and in-use removal returns HTTP 409, both with the spec's copy.
- 2026-12-21: User explicitly approved this implementation plan.
