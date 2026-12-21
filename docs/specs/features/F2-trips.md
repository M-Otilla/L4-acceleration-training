# F2 — Trips

_Status: Approved · Last updated: 2026-11-19 · Source: product.md — Goals, Roles, Assumptions, Key terms, MVP scope, Business rule R8; F1 and project-rules.md_

## Summary
An authenticated user can create a trip with a name, view their trips, and delete a trip they own. Each trip is associated with its creating user, and the trip endpoints enforce the ownership and authentication rules defined by F1. Deleting a trip requires confirmation and removes all data contained in that trip.

## User stories
- As a user, I want to create a named trip so that I can organize shared expenses.
- As a user, I want to see only my trips so that I can find and manage my own travel groups.
- As a trip owner, I want to delete a trip after confirming so that a mistake or finished trip can be removed along with its data.

## Scope
**In:** Create a trip with a name, list the authenticated user’s trips, and delete an owned trip after explicit confirmation. A new trip is owned by the authenticated user who created it.

**Out:** Editing trip names, creating people or expenses as part of trip creation, sharing a trip with another account, currencies, and deleting individual trip contents through this feature. People, expenses, and payments are managed by F3, F4, and F6 respectively. Trip deletion removes these contained records as required by product.md Business Rule R8.

## User flow & screens
1. An authenticated user opens the trip list. Only trips they own are shown, oldest first.
2. The user chooses to create a trip and enters a name. The name is trimmed and must contain 1–100 characters.
3. On success, the trip is created for the authenticated user and the app opens its trip detail page, where the user can add people (F3).
4. From the trip list, the user chooses to delete a trip. An accessible confirmation dialog identifies the trip and says, “Delete ‘{trip name}’ and all its people, expenses, and payments? This cannot be undone.” It offers confirm and cancel actions.
5. Cancel closes the dialog and leaves the trip and its contents unchanged. Confirm deletes the trip and all data belonging to it, then returns the user to the trip list.

No screen mockups or application routes exist yet; exact navigation and endpoint names are to be established with the chosen stack.

## Requirements
- **F2.R1** Creating a trip requires authentication. The owner is taken from the authenticated identity, not from client-supplied ownership data.
- **F2.R2** A trip name is required. Trim surrounding whitespace, then accept names from 1 through 100 characters.
- **F2.R3** On successful creation, persist a trip identifier, name, owner, and creation time, then open the new trip’s detail page.
- **F2.R4** The trip list contains only trips owned by the authenticated user and is ordered by creation time, oldest first. An empty list is a valid state.
- **F2.R5** Deleting a trip requires an explicit confirmation that identifies the trip and warns that all its people, expenses, and payments will be deleted and the action cannot be undone. Show “Delete ‘{trip name}’ and all its people, expenses, and payments? This cannot be undone.” Canceling or dismissing confirmation makes no changes.
- **F2.R6** After confirmation, delete the trip and all people, expenses, and payments contained in it. Perform the multi-record deletion atomically, consistent with project-rules.md.
- **F2.R7** All create, list, and delete operations follow F1 authentication and ownership requirements. A user must not be able to read or delete another user’s trip by changing an identifier or making a direct API request.
- **F2.R8** Trip names are unique, after trimming and case-insensitive comparison, among trips whose owners share the same surname. A trip name may be reused by an owner with a different surname. When a conflicting name is submitted, do not create the trip and show “User already exists”. Enforcing this requirement depends on surname data from F1.

## Data & contract
- A trip requires a stable identifier, name, owner reference, and creation timestamp. Store timestamps in UTC as required by project-rules.md. Exact field names and storage types are determined by the selected stack.
- The list operation returns only the authenticated user’s trips, ordered oldest first. Create, list, and delete endpoint names, request/response shapes, and error formats are to be defined in the API contract.
- Trip-name uniqueness depends on the owner surname supplied by F1. F1’s currently approved data contract does not include a surname; this dependency must be resolved before implementing or planning this requirement.
- Deletion must remove all records contained by the trip in one transaction. Cascades and database constraints are subject to code review as required by project-rules.md.
- No currency or other trip-level settings are introduced; the product specifies one currency without a per-trip setting.

## States & errors
- **Loading list:** indicate that trips are being loaded.
- **Empty list:** show “No trips yet. Create your first trip to get started.” and a “Create trip” action.
- **Create validation failure:** show “Enter a trip name” for a blank name and “Trip names must be 100 characters or fewer” for a name longer than 100 characters after trimming; do not create a trip.
- **Duplicate trip name for owners sharing a surname:** do not create the trip and show “User already exists”.
- **Create failure:** keep the entered name available for correction or retry and show “We couldn’t create your trip. Please try again.”
- **Delete confirmation:** identify the selected trip and show “Delete ‘{trip name}’ and all its people, expenses, and payments? This cannot be undone.” Provide clearly labeled confirm and cancel actions.
- **Delete failure:** keep the trip visible and show “We couldn’t delete this trip. Please try again.”
- **Unauthenticated or not-owned trip request:** follow the unauthorized/not-found behavior specified by F1; do not return or change another user’s trip data.

## Accessibility
- Provide an associated label for the trip-name field and make validation errors available to assistive technology.
- The confirmation dialog must have an accessible name, move focus into the dialog when opened, keep keyboard focus within it while open, and return focus to its trigger when canceled or closed.
- Confirm and cancel actions must be distinguishable without relying on color alone and operable by keyboard.
- Announce successful creation/deletion and list loading or empty states to assistive technology.

## Edge cases
- Names containing only whitespace are invalid after trimming.
- Names that differ only by surrounding whitespace are stored without that whitespace.
- Trip names differing only by case or surrounding whitespace conflict when their owners share the same surname; names may be reused when the owners’ surnames differ.
- A user with no trips sees the empty state rather than an error.
- Canceling deletion, dismissing the dialog, or a failed delete leaves the trip and all its contents intact.
- A trip identifier belonging to another user must not be treated as permission to access or delete that trip.
- If deletion fails partway through, the transaction must leave the trip and all its contents intact.

## Acceptance criteria
- **F2.AC1** Given an authenticated user enters a trimmed trip name of 1–100 characters, when they create the trip, then one trip is persisted with that user as owner and the user is taken to the new trip’s detail page.
- **F2.AC2** Given a trip name is blank after trimming or exceeds 100 characters after trimming, when creation is submitted, then validation fails and no trip is created.
- **F2.AC3** Given a trip exists with a particular trimmed name and a user whose surname differs from its owner submits the same name, when they create the trip, then creation succeeds and the trips have distinct identifiers.
- **F2.AC4** Given a user owns trips and another user owns different trips, when the first user opens the trip list, then only the first user’s trips are returned, oldest first; if they own none, the list is empty.
- **F2.AC5** Given a user starts deleting an owned trip, when they see the confirmation identifying the trip and warning that its people, expenses, and payments will be deleted and the action cannot be undone, then the user can confirm or cancel; when they cancel or dismiss the confirmation, the trip and all its contents remain unchanged.
- **F2.AC6** Given a user confirms deletion of an owned trip, when deletion succeeds, then the trip and all its contained people, expenses, and payments are deleted atomically and the user returns to the trip list.
- **F2.AC7** Given a user is unauthenticated or does not own the requested trip, when they call a trip endpoint directly, then the request is rejected according to F1 and no unauthorized trip data is returned or changed.
- **F2.AC8** Given a trip exists with a particular trimmed name and another user with the same surname attempts to create a trip with that name, when creation is submitted, then no trip is created and the app shows “User already exists”.

## Dependencies
- F1 provides authentication and trip-ownership enforcement.
- F2 is a prerequisite for F3–F6, which add people, expenses, balances, and payments to a trip.
- F3 and later features provide the trip detail content; no external service is required.
- The application stack must be selected before fixing API shapes, persistence details, and cascade implementation.

## Test plan
Every test must include the full acceptance-criterion ID in its name or a comment, as required by project-rules.md.

- **F2.AC1–F2.AC3:** Unit-test name validation, owner assignment from authenticated identity, duplicate-name behavior for owners with different surnames, successful creation, and absence of records on invalid input using fakes.
- **F2.AC4:** Unit-test owner-scoped listing, oldest-first ordering, and the empty-list state.
- **F2.AC5–F2.AC6:** Unit-test confirmation/cancel outcomes and transaction behavior using fakes. Code review the database cascade/constraints to verify all dependent records are deleted atomically.
- **F2.AC7:** Unit-test authorization decisions and verify that denied requests return no trip data and perform no writes; code review ownership predicates on every trip endpoint as required by project-rules.md.
- **F2.AC8:** Unit-test the same-surname duplicate-name rejection and the generic conflict message using fake owner records. Code review the trip-name uniqueness constraint or equivalent transaction-safe repository enforcement for collisions between owners with the same normalized surname. These checks remain dependent on F1 making surname data available.

## Open questions
- [x] F1’s approved spec and plan do not provide a surname. Resolved 2026-12-21: revised F1 (F1.R11, F1.AC10) adds a required surname with trimming and case-insensitive comparison, and the user approved it. The F1 plan must be revised before F2 is planned.

## Decisions log
- 2026-11-16: Clarification response indicated the user was unavailable and requested pragmatic defaults → selected trimmed names of 1–100 characters, allowed duplicate names, newest-first ordering, and navigation to the new trip detail page after creation. Product Rule R8 supplies the requirement for confirmation before deletion; a standard confirmation dialog with confirm/cancel actions was used as the UI default.
- 2026-11-17: Clarification response indicated the user was unavailable and requested pragmatic defaults → selected confirmation copy that names the trip, lists the data deleted, and warns that deletion cannot be undone. API routes, persistence fields, timestamp representation (UTC), and cascade implementation remain stack/data-model details; multi-record deletion must be atomic and cascades are subject to code review under project-rules.md.
- 2026-11-19: User confirmed trimmed trip names of 1–100 characters, case-insensitive trip-name comparison, oldest-first trip ordering, navigation to the new trip’s detail page, and the existing deletion confirmation copy. Trip names conflict only when their owners share a surname; the user chose to collect surname during F1 registration but deferred revising F1, so that dependency remains open.
- 2026-11-19: User confirmed the blank-name and overlong-name messages, the duplicate-name message “User already exists”, the empty-list copy and “Create trip” action, and the create/delete failure messages specified above.
- 2026-11-19: User explicitly approved this specification while keeping the F1 surname dependency open. The plan gate remains blocked until F1 is revised and approved to provide surname data.
- 2026-12-21: User chose to add a required surname to F1 registration (trimmed, 1–100 characters, case-insensitive comparison like email) and to keep F2.R8’s same-surname rule. F1 was reopened to Draft to add it; this spec remains Approved, and its open question closes once the revised F1 is approved.
