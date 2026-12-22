-- Migration 002: trips and same-surname trip-name uniqueness (F2.R8).
-- All DATETIME values are stored in UTC (the connection uses timezone 'Z').

CREATE TABLE trips (
  id                        BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  -- Owner from users; set from the authenticated session, never from the client.
  owner_id                  BIGINT UNSIGNED NOT NULL,
  -- Copy of the owner's normalized surname (trimmed, lowercased) taken at creation.
  owner_surname_normalized  VARCHAR(100) NOT NULL,
  -- Trimmed trip name, 1 to 100 characters (validated by the application).
  name                      VARCHAR(100) NOT NULL,
  -- Trimmed, lowercased trip name used for the uniqueness rule.
  name_normalized           VARCHAR(100) NOT NULL,
  created_at                DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  -- F2.R8: names are unique among owners who share a normalized surname.
  CONSTRAINT uq_trips_surname_name UNIQUE (owner_surname_normalized, name_normalized),
  KEY idx_trips_owner_created (owner_id, created_at, id),
  CONSTRAINT fk_trips_owner FOREIGN KEY (owner_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
