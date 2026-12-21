import { DuplicateAccountError } from '../db/userRepository.js';

export const PASSWORD_MIN_LENGTH = 12;
export const SURNAME_MAX_LENGTH = 100;
const EMAIL_MAX_LENGTH = 254;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const MESSAGES = {
  email: 'Please enter an email address.',
  password: 'Password is weak, minimum length is 12',
  surnameRequired: 'Enter your surname',
  surnameTooLong: 'Surnames must be 100 characters or fewer',
  duplicateEmail: 'This email is invalid',
  loginFailed: 'Invalid email or password.',
};

// Trim and case-fold so that uniqueness and login use the same form (F1.R1, F1.R4).
export function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function asString(value) {
  return typeof value === 'string' ? value : '';
}

export function validateRegistration(input) {
  const fields = {};

  const email = normalizeEmail(input.email);
  if (email.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(email)) {
    fields.email = MESSAGES.email;
  }

  const password = asString(input.password);
  if ([...password].length < PASSWORD_MIN_LENGTH) {
    fields.password = MESSAGES.password;
  }

  const surname = asString(input.surname).trim();
  if (surname === '') {
    fields.surname = MESSAGES.surnameRequired;
  } else if ([...surname].length > SURNAME_MAX_LENGTH) {
    fields.surname = MESSAGES.surnameTooLong;
  }

  return { fields, values: { email, surname, password } };
}

// Auth business logic. `store` provides `users`, `sessions`, and
// `transaction(work)`, where `work` receives `{ users, sessions }` bound to one
// transaction. `passwordHasher` provides `hash` and `verify`.
export function createAuthService({ store, passwordHasher, sessionService, clock }) {
  let dummyHashPromise;

  // Used so an unknown email costs the same verification work as a wrong password.
  function getDummyHash() {
    dummyHashPromise ??= passwordHasher.hash('unused-placeholder-password');
    return dummyHashPromise;
  }

  async function register(input = {}) {
    const { fields, values } = validateRegistration(input);
    if (Object.keys(fields).length > 0) {
      return { ok: false, fields };
    }

    const duplicateResult = { ok: false, fields: { email: MESSAGES.duplicateEmail } };
    if (await store.users.findByEmail(values.email)) {
      return duplicateResult;
    }

    const passwordHash = await passwordHasher.hash(values.password);

    try {
      return await store.transaction(async ({ users, sessions }) => {
        const userId = await users.insert({
          emailNormalized: values.email,
          surname: values.surname,
          passwordHash,
          createdAt: clock(),
        });
        const session = await sessionService.issue(sessions, userId);
        return { ok: true, user: { id: userId, surname: values.surname }, session };
      });
    } catch (err) {
      if (err instanceof DuplicateAccountError) {
        return duplicateResult;
      }
      throw err;
    }
  }

  async function login(input = {}) {
    const email = normalizeEmail(input.email);
    const password = asString(input.password);

    const user = email === '' ? null : await store.users.findByEmail(email);
    const hash = user ? user.passwordHash : await getDummyHash();
    const passwordMatches = await passwordHasher.verify(hash, password);

    if (!user || !passwordMatches) {
      return { ok: false, message: MESSAGES.loginFailed };
    }

    const session = await sessionService.issue(store.sessions, user.id);
    return { ok: true, user: { id: user.id, surname: user.surname }, session };
  }

  async function logout(token) {
    await sessionService.revoke(store.sessions, token);
  }

  return { register, login, logout };
}
