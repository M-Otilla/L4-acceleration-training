# F2 — Trips implementation plan

_Status: Approved · Last updated: 2026-12-21 · Source: `docs/specs/features/F2-trips.md`_

## Goal
Let an authenticated user create a named trip, list only their own trips oldest first, and delete an owned trip after confirmation, with the same-surname trip-name rule enforced by the database.

## Context and constraints
- Stack and layout: Vue 3, Vite, and JavaScript in `app/web/`; Node.js, Express, JavaScript, and MySQL via `mysql2` in `app/api/`; Vitest for unit tests in both apps. All app files below are new or extend F1's files.
- Rules to preserve: parameterized SQL only; owner taken from the authenticated session, never from the request body; UTC timestamps; multi-record deletion in one transaction; no `console` or print statements; unit tests with fakes; each test name carries its full AC ID; code review for ownership predicates, the uniqueness constraint, and cascades; no trip names or surnames in logs.
- Dependencies: `F1.T1` (users with a surname column, sessions), `F1.T2` (routing after login), `F1.T3` (`requireAuth`, `requireTripOwner`, shared `tripRoutes.js`). F3, F4 and F6 create the people, expenses and payments tables. Their migrations must declare foreign keys to `trips` with `ON DELETE CASCADE`, which is what makes F2.R6 hold once those tables exist.
- Out of scope: editing trip names, creating people or expenses during trip creation, sharing, currencies, deleting trip contents individually, and the trip detail content (F3 onward). The detail page is a placeholder that shows the trip name only.

## Tasks

### F2.T1 — Trips table and same-surname uniqueness

**Files**
- `app/api/src/db/migrations/002-trips.sql` — create: `trips` table with `id`, `owner_id` (foreign key to `users`), `owner_surname_normalized`, `name` (trimmed), `name_normalized`, and UTC `created_at`; unique key on `(owner_surname_normalized, name_normalized)`; index on `(owner_id, created_at, id)` for the owner list.
- `app/api/src/trips/tripNames.js` — create: pure functions to trim and validate a trip name (1–100 characters after trimming), normalize a trip name and a surname by trimming and lowercasing.
- `app/api/test/trips/tripNames.test.js` — create: unit tests for the validation and normalization functions.

**Work**
- Store the owner's normalized surname on each trip when it is created, copied from the owner's account. F1 registration has no surname editing, so the copy stays accurate.
- The unique key enforces F2.R8 at the database level for owners who share a surname, and leaves owners with different surnames unaffected.
- Keep the database layer free of trip-name rules beyond what the key enforces; validation lives in `tripNames.js`.

**Depends on:** `F1.T1`

**Verification**
- `app/api/test/trips/tripNames.test.js` — `F2.AC2 blank and over-100-character trip names are rejected with the specified messages`
- `app/api/test/trips/tripNames.test.js` — `F2.AC2 names of 1 to 100 characters are accepted after trimming`
- **Code review** — `app/api/src/db/migrations/002-trips.sql`: verify `owner_id` references `users`, the unique key is exactly `(owner_surname_normalized, name_normalized)`, and no column is nullable where the spec requires a value.

**Done when**
- From `app/api/`, `npm test` passes the named tests, and a person confirms the migration review item.

### F2.T2 — Trip service: create, list, and delete

**Files**
- `app/api/src/db/transaction.js` — create: begin, commit, and rollback helper over a `mysql2` connection, injectable for tests.
- `app/api/src/trips/tripRepository.js` — create: parameterized insert, owner-scoped list ordered by `created_at, id`, owner-scoped delete, and mapping of the unique-key violation to a domain error.
- `app/api/src/trips/tripService.js` — create: `createTrip`, `listTrips`, and `deleteTrip`, each taking the authenticated user ID from the session.
- `app/api/test/trips/tripService.test.js` — create: unit tests using fake repositories and a fake transaction helper.

**Work**
- `createTrip` loads the owner's surname from the account, validates the name, inserts one trip, and returns its ID. A unique-key violation becomes a `TripNameTaken` error (F2.R8); any other failure is re-thrown to the error handler.
- `listTrips` returns only the authenticated user's trips, oldest first.
- `deleteTrip` runs in one transaction: it deletes the trip only where `id` and `owner_id` both match, returns not-found when no row matches, and rolls back on any error. Dependent rows are removed by the database cascade declared in later feature migrations.

**Depends on:** `F2.T1`, `F1.T1`

**Verification**
- `app/api/test/trips/tripService.test.js` — `F2.AC1 creating a trip persists one trip owned by the authenticated user`
- `app/api/test/trips/tripService.test.js` — `F2.AC3 the same name for an owner with a different surname creates a distinct trip`
- `app/api/test/trips/tripService.test.js` — `F2.AC4 listing returns only the owner's trips oldest first and an empty list when none`
- `app/api/test/trips/tripService.test.js` — `F2.AC6 confirmed deletion runs in one transaction and commits`
- `app/api/test/trips/tripService.test.js` — `F2.AC6 a failed deletion rolls back and keeps the trip`
- `app/api/test/trips/tripService.test.js` — `F2.AC8 the same trimmed name for an owner with the same surname is rejected as TripNameTaken`
- **Code review** — `app/api/src/trips/tripRepository.js`: verify the list, insert, and delete queries are parameterized and bind `owner_id` from the session; verify the delete runs inside the transaction helper.

**Done when**
- From `app/api/`, `npm test` passes the named service tests, and a person confirms the repository review item.

### F2.T3 — Trip routes and API contract

**Files**
- `app/api/src/trips/tripRoutes.js` — modify: add `POST /api/trips`, `GET /api/trips`, and `DELETE /api/trips/:tripId` handlers behind the F1 authentication guard; the delete route also passes through `requireTripOwner`.
- `app/api/test/trips/tripRoutes.test.js` — create: route unit tests with fake sessions, a fake trip service, and fake ownership lookup.
- `docs/specs/api.md` — modify: document the three trip endpoints, their status codes, the 400 validation response, the 409 duplicate-name response, and the F1 401/404 behavior.

**Work**
- Build the owner from the validated session only. Ignore any owner or user ID sent by the client.
- Map `TripNameTaken` to HTTP 409 with the message "User already exists". Map validation failures to HTTP 400 with the field message. Return HTTP 204 after a successful delete.
- Route handlers do not run until authentication and, for `DELETE`, ownership have passed.

**Depends on:** `F2.T2`, `F1.T3`

**Verification**
- `app/api/test/trips/tripRoutes.test.js` — `F2.AC1 the trip owner comes from the authenticated session and client owner fields are ignored`
- `app/api/test/trips/tripRoutes.test.js` — `F2.AC2 a blank trip name returns a validation error and creates no trip`
- `app/api/test/trips/tripRoutes.test.js` — `F2.AC7 unauthenticated and non-owner trip requests are rejected before the trip service runs`
- **Code review** — `app/api/src/trips/tripRoutes.js`: verify every trip route uses `requireAuth`, the delete route uses `requireTripOwner`, and the create route never reads an owner ID from the request body.

**Done when**
- From `app/api/`, `npm test` passes the named route tests, `docs/specs/api.md` documents the three endpoints, and a person confirms the route-guard review item.

### F2.T4 — Trip list, create, delete, and detail placeholder screens

**Files**
- `app/web/src/api/tripsClient.js` — create: list, create, and delete requests with cookie credentials.
- `app/web/src/views/TripList.vue` — create: loading state, empty state with a "Create trip" action, oldest-first list, create form with a labeled name field, and a delete control per trip.
- `app/web/src/components/ConfirmDialog.vue` — create: accessible confirmation dialog with an accessible name, focus moved in on open, focus kept inside while open, and focus returned to its trigger on cancel or close.
- `app/web/src/views/TripDetail.vue` — create: placeholder detail page that shows the trip name; F3 adds people content.
- `app/web/src/router.js` — modify: add the trip list route and the trip detail route.
- `app/web/test/trips/TripList.test.js` — create: component tests with a mocked trips client.
- `app/web/test/trips/ConfirmDialog.test.js` — create: dialog focus and cancel behavior.

**Work**
- Show the exact F2 copy: "No trips yet. Create your first trip to get started.", "Enter a trip name", "Trip names must be 100 characters or fewer", "User already exists", "We couldn't create your trip. Please try again.", "We couldn't delete this trip. Please try again.", and the delete confirmation "Delete ‘{trip name}’ and all its people, expenses, and payments? This cannot be undone."
- On a failed create, keep the entered name. On a failed delete, keep the trip visible. Cancel or dismiss leaves the list unchanged.
- Announce successful create and delete, and loading and empty states, to assistive technology.

**Depends on:** `F2.T3`, `F1.T2`

**Verification**
- `app/web/test/trips/TripList.test.js` — `F2.AC1 successful creation opens the new trip's detail page`
- `app/web/test/trips/TripList.test.js` — `F2.AC2 blank and over-100-character names show the specified messages and submit nothing`
- `app/web/test/trips/TripList.test.js` — `F2.AC4 renders only the returned trips in order and the empty state with a Create trip action`
- `app/web/test/trips/TripList.test.js` — `F2.AC6 confirmed deletion removes the trip from the list`
- `app/web/test/trips/TripList.test.js` — `F2.AC8 a duplicate name shows User already exists and creates nothing`
- `app/web/test/trips/ConfirmDialog.test.js` — `F2.AC5 canceling or dismissing the confirmation leaves the trip unchanged and returns focus to its trigger`

**Done when**
- From `app/web/`, all named tests pass under `npm test`, and `npm run build` succeeds.

## Acceptance-criterion verification map

| Acceptance criterion | Planned verification | Task |
|---|---|---|
| `F2.AC1` | `app/api/test/trips/tripService.test.js` — `F2.AC1 creating a trip persists one trip owned by the authenticated user`; `app/api/test/trips/tripRoutes.test.js` — `F2.AC1 the trip owner comes from the authenticated session and client owner fields are ignored`; `app/web/test/trips/TripList.test.js` — `F2.AC1 successful creation opens the new trip's detail page` | `F2.T2`, `F2.T3`, `F2.T4` |
| `F2.AC2` | `app/api/test/trips/tripNames.test.js` — `F2.AC2 blank and over-100-character trip names are rejected with the specified messages`; `app/api/test/trips/tripNames.test.js` — `F2.AC2 names of 1 to 100 characters are accepted after trimming`; `app/api/test/trips/tripRoutes.test.js` — `F2.AC2 a blank trip name returns a validation error and creates no trip`; `app/web/test/trips/TripList.test.js` — `F2.AC2 blank and over-100-character names show the specified messages and submit nothing` | `F2.T1`, `F2.T3`, `F2.T4` |
| `F2.AC3` | `app/api/test/trips/tripService.test.js` — `F2.AC3 the same name for an owner with a different surname creates a distinct trip` | `F2.T2` |
| `F2.AC4` | `app/api/test/trips/tripService.test.js` — `F2.AC4 listing returns only the owner's trips oldest first and an empty list when none`; `app/web/test/trips/TripList.test.js` — `F2.AC4 renders only the returned trips in order and the empty state with a Create trip action` | `F2.T2`, `F2.T4` |
| `F2.AC5` | `app/web/test/trips/ConfirmDialog.test.js` — `F2.AC5 canceling or dismissing the confirmation leaves the trip unchanged and returns focus to its trigger` | `F2.T4` |
| `F2.AC6` | `app/api/test/trips/tripService.test.js` — `F2.AC6 confirmed deletion runs in one transaction and commits`; `app/api/test/trips/tripService.test.js` — `F2.AC6 a failed deletion rolls back and keeps the trip`; `app/web/test/trips/TripList.test.js` — `F2.AC6 confirmed deletion removes the trip from the list`; **Code review** — cascade declarations on the people, expenses and payments tables in their F3, F4 and F6 migrations, confirmed when those tables exist | `F2.T2`, `F2.T4` |
| `F2.AC7` | `app/api/test/trips/tripRoutes.test.js` — `F2.AC7 unauthenticated and non-owner trip requests are rejected before the trip service runs`; **Code review** — route guard order in `app/api/src/trips/tripRoutes.js` | `F2.T3` |
| `F2.AC8` | `app/api/test/trips/tripService.test.js` — `F2.AC8 the same trimmed name for an owner with the same surname is rejected as TripNameTaken`; `app/web/test/trips/TripList.test.js` — `F2.AC8 a duplicate name shows User already exists and creates nothing`; **Code review** — unique key in `app/api/src/db/migrations/002-trips.sql` | `F2.T1`, `F2.T2`, `F2.T4` |

## Plan checks
- [ ] Every AC in the spec is mapped to a named unit test or a concrete code-review check.
- [ ] Every task has an ID, exact files, dependencies, verification, and a measurable done-when check.
- [ ] Tests follow the repository rules and use the commands in `CLAUDE.md`.
- [ ] No product question or unresolved spec behavior was decided in this plan.

## Open implementation questions
None.

## Decisions log
- 2026-12-21: Plan drafted after the F1 surname revision and F2's open question closed. Choices within implementation scope: duplicate trip name returns HTTP 409 with the spec's "User already exists" message; surnames are normalized by trimming and lowercasing; the trip stores the owner's normalized surname at creation so the database unique key enforces F2.R8; dependent-record deletion relies on `ON DELETE CASCADE` declared by F3, F4 and F6 migrations, verified by code review.
- 2026-12-21: User explicitly approved this implementation plan.
