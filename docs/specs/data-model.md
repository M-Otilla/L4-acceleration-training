# Data model

_Status: Draft (F1.T1 implemented) · Source: `docs/specs/features/F1-registration-and-login.md`_

Schema is defined in `app/api/src/db/migrations/001-users-sessions.sql` (MySQL, InnoDB, `utf8mb4`). All `DATETIME(3)` values are stored in UTC. The connection uses `timezone: 'Z'`.

## users

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | `BIGINT UNSIGNED`, auto-increment | No | Primary key. Stable account identifier. |
| `email_normalized` | `VARCHAR(254)` | No | Trimmed and case-folded email. Unique (`uq_users_email_normalized`). |
| `surname` | `VARCHAR(100)` | No | Trimmed surname, 1 to 100 characters. Not unique and not an identifier. |
| `password_hash` | `VARCHAR(255)` | No | Argon2id hash in PHC string form. Plaintext passwords are never stored. |
| `created_at` | `DATETIME(3)` | No | UTC. |

Rules:

- Email uniqueness is enforced by the database constraint `uq_users_email_normalized`. The application also checks before insert, and treats a constraint violation as a duplicate.
- Normalization is `trim()` then lowercase, applied at registration and login.
- Surname uniqueness is not enforced. Surname comparison for F2's same-surname trip-name rule is case-insensitive after trimming.

## sessions

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | `BIGINT UNSIGNED`, auto-increment | No | Primary key. |
| `token_hash` | `CHAR(64)` | No | SHA-256 hex digest of the session token. Unique (`uq_sessions_token_hash`). The raw token is held only in the cookie. |
| `user_id` | `BIGINT UNSIGNED` | No | Foreign key to `users.id`, `ON DELETE CASCADE`. Indexed. |
| `created_at` | `DATETIME(3)` | No | UTC. |
| `last_active_at` | `DATETIME(3)` | No | UTC. Updated on authenticated activity. |
| `idle_expires_at` | `DATETIME(3)` | No | UTC. The earlier of `last_active_at` + 24 hours and `absolute_expires_at`. Renewed on authenticated activity. |
| `absolute_expires_at` | `DATETIME(3)` | No | UTC. `created_at` + 7 days. Never extended. |
| `revoked_at` | `DATETIME(3)` | Yes | UTC. Set on logout. A non-null value makes the session unusable. |

Rules:

- A session is valid when `revoked_at` is null, `now < idle_expires_at`, and `now < absolute_expires_at`.
- Registration writes the `users` row and the first `sessions` row in one transaction.
- Logout sets `revoked_at` on the matching row, without deleting it.
