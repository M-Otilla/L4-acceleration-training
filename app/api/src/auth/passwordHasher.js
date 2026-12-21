import argon2 from 'argon2';

// Argon2id with the library's default cost parameters. Only the resulting
// PHC-format hash is stored; the plaintext password is never persisted or logged.
export const passwordHasher = {
  hash(password) {
    return argon2.hash(password, { type: argon2.argon2id });
  },

  verify(hash, password) {
    return argon2.verify(hash, password);
  },
};
