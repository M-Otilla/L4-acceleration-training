-- Migration 001: user accounts and server-side sessions.
-- All DATETIME values are stored in UTC (the connection uses timezone 'Z').

CREATE TABLE users (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  -- Trimmed, case-folded email. Uniqueness is enforced by the database.
  email_normalized VARCHAR(254) NOT NULL,
  -- Trimmed surname, 1 to 100 characters (validated by the application).
  surname         VARCHAR(100) NOT NULL,
  -- Argon2id hash in PHC string form. Plaintext passwords are never stored.
  password_hash   VARCHAR(255) NOT NULL,
  created_at      DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT uq_users_email_normalized UNIQUE (email_normalized)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE sessions (
  id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  -- SHA-256 hex digest of the random session token. The raw token lives only in the cookie.
  token_hash          CHAR(64) NOT NULL,
  user_id             BIGINT UNSIGNED NOT NULL,
  created_at          DATETIME(3) NOT NULL,
  last_active_at      DATETIME(3) NOT NULL,
  -- Earlier of last_active_at + 24 hours and absolute_expires_at.
  idle_expires_at     DATETIME(3) NOT NULL,
  -- created_at + 7 days. Never extended.
  absolute_expires_at DATETIME(3) NOT NULL,
  -- Set on logout. A non-null value makes the session unusable.
  revoked_at          DATETIME(3) NULL,
  PRIMARY KEY (id),
  CONSTRAINT uq_sessions_token_hash UNIQUE (token_hash),
  KEY idx_sessions_user_id (user_id),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
