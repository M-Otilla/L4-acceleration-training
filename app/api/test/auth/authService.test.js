import { describe, expect, it } from 'vitest';
import { createAuthService, MESSAGES } from '../../src/auth/authService.js';
import { passwordHasher as realPasswordHasher } from '../../src/auth/passwordHasher.js';
import { createSessionService } from '../../src/auth/sessionService.js';
import { DuplicateAccountError } from '../../src/db/userRepository.js';

const START = new Date('2026-12-21T09:00:00.000Z');
const VALID_PASSWORD = 'correct horse battery';

function fixedClock() {
  return () => new Date(START.getTime());
}

// In-memory stand-in for the users and sessions tables. Enforces the
// normalized-email uniqueness that the migration enforces in MySQL, and
// restores its state when a transaction callback throws.
function createFakeStore() {
  const state = { users: [], sessions: [] };
  let nextUserId = 1;
  let nextSessionId = 1;

  const users = {
    async findByEmail(emailNormalized) {
      const row = state.users.find((u) => u.emailNormalized === emailNormalized);
      return row ? { id: row.id, surname: row.surname, passwordHash: row.passwordHash } : null;
    },
    async insert(row) {
      if (state.users.some((u) => u.emailNormalized === row.emailNormalized)) {
        throw new DuplicateAccountError();
      }
      const id = nextUserId++;
      state.users.push({ id, ...row });
      return id;
    },
  };

  const sessions = {
    async insert(row) {
      const id = nextSessionId++;
      state.sessions.push({ id, revokedAt: null, ...row, userId: row.userId });
      return id;
    },
    async findByTokenHash(tokenHash) {
      const row = state.sessions.find((s) => s.tokenHash === tokenHash);
      return row ? { ...row } : null;
    },
    async updateActivity(id, values) {
      Object.assign(state.sessions.find((s) => s.id === id), values);
    },
    async revokeByTokenHash(tokenHash, revokedAt) {
      const row = state.sessions.find((s) => s.tokenHash === tokenHash);
      if (row && !row.revokedAt) row.revokedAt = revokedAt;
    },
  };

  return {
    state,
    users,
    sessions,
    async transaction(work) {
      const snapshot = structuredClone(state);
      try {
        return await work({ users, sessions });
      } catch (err) {
        state.users = snapshot.users;
        state.sessions = snapshot.sessions;
        throw err;
      }
    },
  };
}

// Deterministic fake hasher: the "hash" is not the password, and verify compares.
const fakeHasher = {
  async hash(password) {
    return `fake-hash:${password}`;
  },
  async verify(hash, password) {
    return hash === `fake-hash:${password}`;
  },
};

function setup({ hasher = fakeHasher } = {}) {
  const store = createFakeStore();
  const clock = fixedClock();
  const sessionService = createSessionService({
    clock,
    timeouts: { idleTimeoutMs: 24 * 60 * 60 * 1000, absoluteTimeoutMs: 7 * 24 * 60 * 60 * 1000 },
  });
  const auth = createAuthService({ store, passwordHasher: hasher, sessionService, clock });
  return { store, auth };
}

describe('authService registration', () => {
  it('F1.AC1 registration creates one account with a password hash and starts a session', async () => {
    const { store, auth } = setup({ hasher: realPasswordHasher });

    const result = await auth.register({
      email: 'Ada@Example.com',
      surname: 'Lovelace',
      password: VALID_PASSWORD,
    });

    expect(result.ok).toBe(true);
    expect(result.user).toEqual({ id: 1, surname: 'Lovelace' });
    expect(store.state.users).toHaveLength(1);
    const [account] = store.state.users;
    expect(account.emailNormalized).toBe('ada@example.com');
    expect(account.passwordHash).toMatch(/^\$argon2id\$/);
    expect(account.passwordHash).not.toContain(VALID_PASSWORD);

    expect(store.state.sessions).toHaveLength(1);
    expect(store.state.sessions[0].userId).toBe(account.id);
    expect(store.state.sessions[0].tokenHash).not.toBe(result.session.token);
    expect(result.session.token.length).toBeGreaterThan(20);
  });

  it('F1.AC2 invalid and normalized duplicate registrations create no account and return specified feedback', async () => {
    const { store, auth } = setup();

    const malformed = await auth.register({ email: 'not-an-email', surname: 'Lovelace', password: VALID_PASSWORD });
    expect(malformed).toEqual({ ok: false, fields: { email: MESSAGES.email } });
    expect(MESSAGES.email).toBe('Please enter an email address.');

    const shortPassword = await auth.register({
      email: 'ada@example.com',
      surname: 'Lovelace',
      password: 'short-pass1',
    });
    expect(shortPassword).toEqual({ ok: false, fields: { password: 'Password is weak, minimum length is 12' } });

    expect(await auth.register({ email: 'ada@example.com', surname: 'Lovelace', password: VALID_PASSWORD })).toMatchObject({ ok: true });
    const duplicate = await auth.register({
      email: '  ADA@example.com ',
      surname: 'Lovelace',
      password: VALID_PASSWORD,
    });
    expect(duplicate).toEqual({ ok: false, fields: { email: 'This email is invalid' } });

    expect(store.state.users).toHaveLength(1);
    expect(store.state.sessions).toHaveLength(1);
  });

  it('F1.AC2 a duplicate detected by the database rolls back the transaction and creates no session', async () => {
    const { store, auth } = setup();
    // Simulate a race: the pre-check misses, but the unique constraint rejects the insert.
    store.users.findByEmail = async () => null;
    await store.users.insert({
      emailNormalized: 'ada@example.com',
      surname: 'Other',
      passwordHash: 'x',
      createdAt: START,
    });

    const result = await auth.register({ email: 'ada@example.com', surname: 'Lovelace', password: VALID_PASSWORD });

    expect(result).toEqual({ ok: false, fields: { email: 'This email is invalid' } });
    expect(store.state.users).toHaveLength(1);
    expect(store.state.sessions).toHaveLength(0);
  });
});

describe('authService login', () => {
  it('F1.AC3 login normalizes email and authenticates correct credentials', async () => {
    const { store, auth } = setup();
    await auth.register({ email: 'ada@example.com', surname: 'Lovelace', password: VALID_PASSWORD });

    const result = await auth.login({ email: '  Ada@EXAMPLE.com ', password: VALID_PASSWORD });

    expect(result.ok).toBe(true);
    expect(result.user).toEqual({ id: 1, surname: 'Lovelace' });
    expect(result.session.token.length).toBeGreaterThan(20);
    expect(store.state.sessions).toHaveLength(2);
  });

  it('F1.AC4 unknown email and incorrect password return the same failure', async () => {
    const { store, auth } = setup();
    await auth.register({ email: 'ada@example.com', surname: 'Lovelace', password: VALID_PASSWORD });
    const sessionsBefore = store.state.sessions.length;

    const unknownEmail = await auth.login({ email: 'nobody@example.com', password: VALID_PASSWORD });
    const wrongPassword = await auth.login({ email: 'ada@example.com', password: 'wrong password here' });

    expect(unknownEmail).toEqual({ ok: false, message: 'Invalid email or password.' });
    expect(wrongPassword).toEqual(unknownEmail);
    expect(store.state.sessions).toHaveLength(sessionsBefore);
  });
});

describe('authService surname validation', () => {
  it('F1.AC10 surname is required, trimmed, limited to 100 characters, and stored trimmed', async () => {
    const { store, auth } = setup();

    const blank = await auth.register({ email: 'a@example.com', surname: '   ', password: VALID_PASSWORD });
    expect(blank).toEqual({ ok: false, fields: { surname: 'Enter your surname' } });

    const missing = await auth.register({ email: 'a@example.com', password: VALID_PASSWORD });
    expect(missing).toEqual({ ok: false, fields: { surname: 'Enter your surname' } });

    const tooLong = await auth.register({
      email: 'a@example.com',
      surname: 'x'.repeat(101),
      password: VALID_PASSWORD,
    });
    expect(tooLong).toEqual({ ok: false, fields: { surname: 'Surnames must be 100 characters or fewer' } });
    expect(store.state.users).toHaveLength(0);

    const exactlyMax = await auth.register({
      email: 'a@example.com',
      surname: `  ${'x'.repeat(100)}  `,
      password: VALID_PASSWORD,
    });
    expect(exactlyMax.ok).toBe(true);
    expect(store.state.users[0].surname).toBe('x'.repeat(100));
  });
});
