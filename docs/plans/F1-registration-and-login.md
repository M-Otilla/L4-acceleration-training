# F1 — Registration and login implementation plan

_Status: Approved · Last updated: 2026-12-21 · Source: `docs/specs/features/F1-registration-and-login.md`_

## Goal
Allow users to register, log in, and log out, and ensure trip requests authenticate the user and restrict access to trips they own.

## Context and constraints
- Stack and layout: Vue 3, Vite, and JavaScript in `app/web/`; Node.js, Express, JavaScript, and MySQL via `mysql2` in `app/api/`; Vitest for unit tests. Both app directories and package manifests are new.
- Rules to preserve: parameterized SQL; hash passwords; load database and session secrets from environment configuration; do not log credentials, tokens, session secrets, or personal data; store times in UTC; transact registration writes that create both an account and session; use fakes for database behavior; name tests with full AC IDs; make authentication UI accessible. A person must review authentication and ownership-query changes.
- Dependencies: F1 provides the auth and ownership foundation for F2–F6. F2 provides the trip-list destination used after successful registration and login.
- Out of scope: email verification, password reset, social login, additional roles, trip sharing, and implementations of trip, people, expense, balance, or payment features.

## Tasks

### F1.T1 — Creating the API account and session foundation

**Files**
- `app/api/package.json` — create: API dependencies and `dev`/non-watch `test` scripts.
- `app/api/vitest.config.js` — create: Vitest configuration.
- `app/api/src/server.js` — create: start the Express API.
- `app/api/src/app.js` — create: configure the Express app and auth routes.
- `app/api/src/config.js` — create: load database and session configuration from environment variables.
- `app/api/src/db/pool.js` — create: configure `mysql2` access.
- `app/api/src/db/migrations/001-users-sessions.sql` — create: users and server-side sessions tables, including a unique constraint on normalized email, a trimmed surname column, and UTC expiry/activity fields.
- `app/api/src/db/userRepository.js` — create: parameterized account lookup and creation.
- `app/api/src/db/sessionRepository.js` — create: parameterized session persistence, invalidation, and expiry lookup.
- `app/api/src/auth/authRoutes.js` — create: `POST /api/auth/register`, `POST /api/auth/login`, and `POST /api/auth/logout`; establish and clear the session cookie.
- `app/api/src/auth/authService.js` — create: email, password, and surname validation; normalization; registration; and login behavior.
- `app/api/src/auth/passwordHasher.js` — create: maintained Argon2id password hashing and verification.
- `app/api/src/auth/sessionService.js` — create: server-side session creation, authenticated-activity renewal, and 24-hour idle/seven-day absolute expiry.
- `app/api/test/auth/authService.test.js` — create: fake repositories and focused registration/login unit tests.
- `app/api/test/auth/sessionService.test.js` — create: session expiry tests with a controllable clock and fake repository.
- `docs/specs/api.md` — create: auth endpoint methods, paths, request/response/error shapes, cookie behavior, and protected-trip status behavior.
- `docs/specs/data-model.md` — create: account and session fields, normalized-email uniqueness, hash storage, and session expiry fields.

**Work**
- Define the three auth endpoints and their contracts in `docs/specs/api.md`. Return the spec’s exact validation and login messages. Keep duplicate-email registration failures generic in both status and response shape so the response does not reveal registration status.
- Normalize email by trimming surrounding whitespace and case-folding consistently for uniqueness and login. Persist only its normalized form and an Argon2id password hash. Trim the surname, reject a blank surname with “Enter your surname” and one over 100 characters with “Surnames must be 100 characters or fewer” (F1.R11), and persist only the trimmed value.
- Create the account and initial server-side session atomically. Set a `Secure`, `HttpOnly`, `SameSite=Lax` cookie; invalidate the session record and clear the cookie on logout. Renew inactivity expiry only on authenticated activity and never past the absolute expiry.
- Keep all database operations parameterized; use fakes in unit tests and do not require MySQL, network access, or a running API.

**Depends on:** None

**Verification**
- `app/api/test/auth/authService.test.js` — `F1.AC1 registration creates one account with a password hash and starts a session`
- `app/api/test/auth/authService.test.js` — `F1.AC2 invalid and normalized duplicate registrations create no account and return specified feedback`
- `app/api/test/auth/authService.test.js` — `F1.AC10 surname is required, trimmed, limited to 100 characters, and stored trimmed`
- **Code review** — `app/api/src/db/migrations/001-users-sessions.sql`: verify normalized email has a database-enforced unique constraint.
- `app/api/test/auth/authService.test.js` — `F1.AC3 login normalizes email and authenticates correct credentials`
- `app/api/test/auth/authService.test.js` — `F1.AC4 unknown email and incorrect password return the same failure`
- `app/api/test/auth/sessionService.test.js` — `F1.AC9 sessions expire at inactivity and absolute deadlines`

**Done when**
- From `app/api/`, `npm test` passes the named unit tests, and `docs/specs/api.md` and `docs/specs/data-model.md` document the implemented contracts and fields.

### F1.T2 — Building accessible registration and login screens

**Files**
- `app/web/package.json` — create: Vue/Vite dependencies and `dev`, non-watch `test`, and `build` scripts.
- `app/web/vite.config.js` — create: Vite and Vitest configuration.
- `app/web/index.html` — create: frontend entry document.
- `app/web/src/main.js` — create: Vue application entry point.
- `app/web/src/router.js` — create: registration, login, and trip-list route navigation.
- `app/web/src/auth/authClient.js` — create: credential requests with cookie credentials enabled.
- `app/web/src/auth/AuthView.vue` — create: registration (with surname field) and login forms, field-specific validation, pending state, and accessible errors.
- `app/web/test/auth/AuthView.test.js` — create: component unit tests with mocked auth responses and navigation.

**Work**
- Implement registration and login forms with associated required-field labels, appropriate input semantics, keyboard support, accessible error announcements, and focus moved to the first invalid field after submission.
- Include a required surname field on registration, and show the exact F1 validation (including “Enter your surname” and “Surnames must be 100 characters or fewer”), duplicate-registration, and login failure messages. Prevent duplicate registration submissions while pending.
- On successful registration or login, navigate to the trip-list route provided by F2. Do not implement the trip list in this task.

**Depends on:** `F1.T1`

**Verification**
- `app/web/test/auth/AuthView.test.js` — `F1.AC1 successful registration navigates to the trip list`
- `app/web/test/auth/AuthView.test.js` — `F1.AC2 registration shows specified field and duplicate-email feedback`
- `app/web/test/auth/AuthView.test.js` — `F1.AC10 registration form requires a surname and shows its validation messages`
- `app/web/test/auth/AuthView.test.js` — `F1.AC3 login submits credentials and navigates on success`
- `app/web/test/auth/AuthView.test.js` — `F1.AC4 unknown-email and wrong-password failures show the same message`

**Done when**
- From `app/web/`, all named tests pass under `npm test` and `npm run build` succeeds.

### F1.T3 — Protecting trip routes by session and ownership

**Files**
- `app/api/src/auth/requireAuth.js` — create: resolve and validate the session cookie, reject unauthenticated or expired sessions with HTTP 401, and renew eligible activity.
- `app/api/src/auth/requireTripOwner.js` — create: reject a missing or non-owned trip with HTTP 404 before route handlers run.
- `app/api/src/trips/tripAccessRepository.js` — create: parameterized lookup constrained by both trip ID and authenticated user ID.
- `app/api/src/trips/tripRoutes.js` — create: shared trip router applying authentication to all trip routes and ownership lookup to trip-specific routes.
- `app/api/src/app.js` — modify: mount the shared trip router.
- `app/api/test/auth/tripAuthorization.test.js` — create: middleware unit tests using fake sessions, repositories, and protected handlers.
- `docs/specs/api.md` — modify: document 401 unauthenticated and 404 unknown/not-owned trip responses.

**Work**
- Ensure protected route handlers receive identity only from the validated server-side session, never from client-supplied user IDs.
- Apply authentication before every trip route and ownership lookup before any trip-specific read or write. Collection and create routes use the authenticated identity; trip creation must not accept a client-supplied owner ID. A test handler can stand in for the not-yet-built F2–F6 routes; feature plans for those routes must preserve and review this guard.

**Depends on:** `F1.T1`

**Verification**
- `app/api/test/auth/tripAuthorization.test.js` — `F1.AC5 logged-out session is rejected before a protected trip handler runs`
- `app/api/test/auth/tripAuthorization.test.js` — `F1.AC6 another user's trip returns not found without reads or writes`
- **Code review** — `app/api/src/trips/tripAccessRepository.js`, `app/api/src/auth/requireTripOwner.js`, and `app/api/src/trips/tripRoutes.js`: verify the lookup parameterizes both trip ID and authenticated user ID, runs before protected handlers, and all trip routes use the guard.
- `app/api/test/auth/tripAuthorization.test.js` — `F1.AC7 unauthenticated trip requests are rejected before trip data access`
- `app/api/test/auth/tripAuthorization.test.js` — `F1.AC9 expired sessions return unauthorized on protected trip requests`

**Done when**
- From `app/api/`, `npm test` passes the named authorization tests and a person confirms the ownership-query and route-guard review item.

### F1.T4 — Excluding authentication secrets from logs

**Files**
- `app/api/package.json` — modify: add Pino as the structured logging dependency.
- `app/api/src/logging/logger.js` — create: structured logger that records only allowlisted event metadata.
- `app/api/src/auth/authRoutes.js` — modify: use the logger without logging request bodies or credentials.
- `app/api/src/auth/requireAuth.js` — modify: log only safe authentication outcome metadata.
- `app/api/src/auth/requireTripOwner.js` — modify: log only safe authorization outcome metadata.
- `app/api/test/auth/logging.test.js` — create: unit test with a captured logger and representative secret sentinels.

**Work**
- Ensure registration, login, and trip authorization paths do not log passwords, password hashes, session IDs/secrets, tokens, email addresses, or raw request data. Do not add console or print statements.

**Depends on:** `F1.T1`, `F1.T3`

**Verification**
- `app/api/test/auth/logging.test.js` — `F1.AC8 registration, login, and trip-request logs omit credentials, hashes, tokens, and session secrets`

**Done when**
- From `app/api/`, `npm test` passes the named log-capture test and captured output contains none of its representative sensitive values.

## Acceptance-criterion verification map

| Acceptance criterion | Planned verification | Task |
|---|---|---|
| `F1.AC1` | `app/api/test/auth/authService.test.js` — `F1.AC1 registration creates one account with a password hash and starts a session`; `app/web/test/auth/AuthView.test.js` — `F1.AC1 successful registration navigates to the trip list` | `F1.T1`, `F1.T2` |
| `F1.AC2` | `app/api/test/auth/authService.test.js` — `F1.AC2 invalid and normalized duplicate registrations create no account and return specified feedback`; `app/web/test/auth/AuthView.test.js` — `F1.AC2 registration shows specified field and duplicate-email feedback`; **Code review** — unique normalized-email constraint in `app/api/src/db/migrations/001-users-sessions.sql` | `F1.T1`, `F1.T2` |
| `F1.AC3` | `app/api/test/auth/authService.test.js` — `F1.AC3 login normalizes email and authenticates correct credentials`; `app/web/test/auth/AuthView.test.js` — `F1.AC3 login submits credentials and navigates on success` | `F1.T1`, `F1.T2` |
| `F1.AC4` | `app/api/test/auth/authService.test.js` — `F1.AC4 unknown email and incorrect password return the same failure`; `app/web/test/auth/AuthView.test.js` — `F1.AC4 unknown-email and wrong-password failures show the same message` | `F1.T1`, `F1.T2` |
| `F1.AC5` | `app/api/test/auth/tripAuthorization.test.js` — `F1.AC5 logged-out session is rejected before a protected trip handler runs` | `F1.T3` |
| `F1.AC6` | `app/api/test/auth/tripAuthorization.test.js` — `F1.AC6 another user's trip returns not found without reads or writes`; **Code review** — ownership predicate and guard ordering in `tripAccessRepository.js`, `requireTripOwner.js`, and `tripRoutes.js` | `F1.T3` |
| `F1.AC7` | `app/api/test/auth/tripAuthorization.test.js` — `F1.AC7 unauthenticated trip requests are rejected before trip data access` | `F1.T3` |
| `F1.AC8` | `app/api/test/auth/logging.test.js` — `F1.AC8 registration, login, and trip-request logs omit credentials, hashes, tokens, and session secrets` | `F1.T4` |
| `F1.AC9` | `app/api/test/auth/sessionService.test.js` — `F1.AC9 sessions expire at inactivity and absolute deadlines`; `app/api/test/auth/tripAuthorization.test.js` — `F1.AC9 expired sessions return unauthorized on protected trip requests` | `F1.T1`, `F1.T3` |
| `F1.AC10` | `app/api/test/auth/authService.test.js` — `F1.AC10 surname is required, trimmed, limited to 100 characters, and stored trimmed`; `app/web/test/auth/AuthView.test.js` — `F1.AC10 registration form requires a surname and shows its validation messages` | `F1.T1`, `F1.T2` |

## Plan checks
- [ ] Every AC in the spec is mapped to a named unit test or a concrete code-review check.
- [ ] Every task has an ID, exact files, dependencies, verification, and a measurable done-when check.
- [ ] Tests follow the repository rules and use the commands in `CLAUDE.md`.
- [ ] No product question or unresolved spec behavior was decided in this plan.

## Open implementation questions
None.

## Decisions log
- 2026-11-19: The approved spec leaves endpoint paths and persistence fields stack-specific. This plan uses three `/api/auth` endpoints, Argon2id password hashing, MySQL-backed server-side sessions, Pino with allowlisted log metadata, and a `SameSite=Lax` session cookie; F2 supplies the post-auth trip-list route.
- 2026-11-19: User explicitly approved this implementation plan.
- 2026-12-21: Returned to Draft because the approved spec added a required surname (F1.R11, F1.AC10). Added surname storage and validation to F1.T1, the surname field and messages to F1.T2, and mapped F1.AC10 in verification and the map. Approval must be given again.
- 2026-12-21: User explicitly approved the revised implementation plan.
