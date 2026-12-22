# API contract

_Status: Draft (F1.T1 implemented) · Source: `docs/specs/features/F1-registration-and-login.md`_

Base path: `/api`. All request and response bodies are JSON (`Content-Type: application/json`). Request bodies are limited to 10 KB.

## Authentication

Sessions are server-side. The session token is an opaque random value carried in a cookie. It is never returned in a response body.

### Session cookie

| Attribute | Value |
|---|---|
| Name | `trip_session` |
| Value | Opaque random token (base64url, 32 random bytes) |
| `Path` | `/` |
| `HttpOnly` | Set |
| `Secure` | Set |
| `SameSite` | `Lax` |
| `Expires` | The session's absolute expiry (created + 7 days) |

The server enforces the 24-hour idle timeout. The cookie's `Expires` does not enforce it.

Set on successful registration and login. Cleared (`Expires` in 1970) on logout.

### Session expiry

A session ends after 24 hours without authenticated activity, or seven days after creation, whichever comes first. Authenticated activity renews the idle deadline, but never past the seven-day absolute deadline. Logout invalidates the server-side session immediately.

## Endpoints

### POST /api/auth/register

Creates an account and starts a session in one transaction.

Request:

```json
{ "email": "ada@example.com", "surname": "Lovelace", "password": "correct horse battery" }
```

- `email`: trimmed and case-folded before validation and storage. Must match a practical email syntax (`local@domain.tld`, no whitespace), at most 254 characters.
- `surname`: trimmed. 1 to 100 characters after trimming.
- `password`: at least 12 characters. No composition rules and no user-facing maximum.

Success: `201 Created`, sets the session cookie.

```json
{ "user": { "id": 1, "surname": "Lovelace" } }
```

Validation failure, and duplicate email after normalization: `400 Bad Request`. Both return the same shape, and no account is created. Only the listed fields appear in `fields`.

```json
{
  "error": {
    "code": "validation_failed",
    "fields": { "email": "This email is invalid" }
  }
}
```

Field messages:

| Field | Condition | Message |
|---|---|---|
| `email` | Missing or malformed | `Please enter an email address.` |
| `email` | Already registered after normalization | `This email is invalid` |
| `password` | Fewer than 12 characters, or missing | `Password is weak, minimum length is 12` |
| `surname` | Missing or blank after trimming | `Enter your surname` |
| `surname` | Over 100 characters after trimming | `Surnames must be 100 characters or fewer` |

The duplicate-email response does not reveal whether the address is registered beyond the generic message above.

### POST /api/auth/login

Authenticates with email and password. Email is normalized the same way as at registration.

Request:

```json
{ "email": "  Ada@Example.com ", "password": "correct horse battery" }
```

Success: `200 OK`, sets the session cookie.

```json
{ "user": { "id": 1, "surname": "Lovelace" } }
```

Failure (unknown email, malformed email, or wrong password): `401 Unauthorized`. The response is identical in all these cases, and no session is created.

```json
{ "error": { "code": "invalid_credentials", "message": "Invalid email or password." } }
```

### POST /api/auth/logout

Invalidates the session identified by the cookie and clears the cookie. Repeating the call is harmless.

Success: `204 No Content`, with a `Set-Cookie` header that clears `trip_session`. No body.

## Shared error shapes

| Status | When | Body |
|---|---|---|
| `400` | Malformed JSON | `{ "error": { "code": "bad_request", "message": "The request could not be processed." } }` |
| `413` | Body over 10 KB | Same shape as `bad_request`, with status `413` |
| `404` | Unknown route under `/api` | `{ "error": { "code": "not_found", "message": "Not found." } }` |
| `500` | Unexpected server error | `{ "error": { "code": "internal_error", "message": "Something went wrong." } }` |

Oversized bodies return `413`, using the shape of the `bad_request` row above with the same generic message.

## Protected trip endpoints

Trip endpoints are defined in F2–F6 and are mounted under `/api/trips`. The shared guards are applied in this order before any trip handler runs:

1. **Authentication.** Every `/api/trips` request must carry a valid, unexpired `trip_session` cookie. A request with no cookie, an unknown or logged-out session, or a session past its 24-hour idle or seven-day absolute deadline returns `401 Unauthorized`:

   ```json
   { "error": { "code": "unauthenticated", "message": "Authentication required." } }
   ```

2. **Ownership.** Every trip-specific request (`/api/trips/{tripId}` and anything below it) is checked against the authenticated user. A trip that does not exist, or that belongs to another user, returns `404 Not Found`:

   ```json
   { "error": { "code": "not_found", "message": "Not found." } }
   ```

   The two cases return the same response, so the API does not reveal whether a trip ID exists. Neither response returns or changes trip data.

The user identity is taken only from the validated session. Client-supplied user IDs in the path, query, or body are ignored. Trip creation associates the new trip with the authenticated user and does not accept an owner ID from the client.

### POST /api/trips

Creates one trip owned by the authenticated user (F2.R1, F2.R2, F2.R3). Requires authentication (`401` otherwise, see above).

Request:

```json
{ "name": "  Lisbon 2027  " }
```

- `name`: trimmed. 1 to 100 characters after trimming. Counted in characters.

Success: `201 Created`. Returns the new trip's ID. The owner is never taken from the request.

```json
{ "id": 12 }
```

Validation failure: `400 Bad Request`. No trip is created. `fields` holds the field message.

```json
{
  "error": {
    "code": "validation_failed",
    "fields": { "name": "Enter a trip name" }
  }
}
```

| Field | Condition | Message |
|---|---|---|
| `name` | Missing or blank after trimming | `Enter a trip name` |
| `name` | Over 100 characters after trimming | `Trip names must be 100 characters or fewer` |

Duplicate name: `409 Conflict`. Returned when the trimmed, case-insensitive name already exists for an owner with the same surname (F2.R8). No trip is created.

```json
{ "error": { "code": "trip_name_taken", "message": "User already exists" } }
```

### GET /api/trips

Lists only the authenticated user's trips, oldest first (F2.R4). Requires authentication (`401` otherwise). An empty list is a valid response.

Success: `200 OK`.

```json
{
  "trips": [
    { "id": 12, "name": "Lisbon 2027", "createdAt": "2026-12-22T09:00:00.000Z" }
  ]
}
```

`createdAt` is a UTC timestamp.

### DELETE /api/trips/{tripId}

Deletes an owned trip and all data contained in it, in one transaction (F2.R6). The client must confirm before calling this endpoint (F2.R5). Requires authentication (`401` otherwise). Ownership is checked before the handler runs: a trip that does not exist or belongs to another user returns `404` and nothing is deleted (F2.R7).

Success: `204 No Content`. No body.

Not owned or not found: `404 Not Found`, using the shared not-found shape above.

## Trip endpoint status summary

| Endpoint | Success | Client errors |
|---|---|---|
| `POST /api/trips` | `201` with `{ id }` | `400` `validation_failed` (name); `409` `trip_name_taken`; `401` unauthenticated |
| `GET /api/trips` | `200` with `{ trips }` | `401` unauthenticated |
| `DELETE /api/trips/{tripId}` | `204` | `401` unauthenticated; `404` not found (missing or not owned) |
