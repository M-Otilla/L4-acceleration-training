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

Trip endpoints are defined in F2–F6 and are protected by F1.T3. Their contract is: unauthenticated or expired requests return `401 Unauthorized`; a trip that is unknown or not owned by the requester returns `404 Not Found`. Neither response returns or changes trip data.
