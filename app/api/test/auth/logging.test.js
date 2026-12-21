import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createAuthRouter } from '../../src/auth/authRoutes.js';
import { createRequireAuth } from '../../src/auth/requireAuth.js';
import { createRequireTripOwner } from '../../src/auth/requireTripOwner.js';
import { createLogger } from '../../src/logging/logger.js';

// Representative secret sentinels. None of these may appear in captured log output (F1.AC8).
const SENTINELS = {
  password: 'SentinelPassw0rd-ZZ-plaintext',
  passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$SentinelSaltValue$SentinelHashValue',
  sessionToken: 'sentinel-session-token-0a1b2c3d4e5f',
  sessionId: 'sentinel-session-id-987654',
  email: 'sentinel.person@example.test',
  surname: 'SentinelSurname',
};

// Writable stream that keeps everything the logger writes, so tests inspect the real output.
function createCaptureStream() {
  const chunks = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });
  return { stream, text: () => chunks.join('') };
}

// Runs one middleware or route handler with fake request and response objects.
// Resolves when the response ends or when next() is called, so no network is needed.
function runHandler(handler, req) {
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(name, value) {
        this.headers[name] = value;
      },
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        resolve({ status: this.statusCode, body });
        return this;
      },
      end() {
        resolve({ status: this.statusCode });
        return this;
      },
    };
    const next = (err) => (err ? reject(err) : resolve({ next: true }));
    const fullReq = { method: 'POST', headers: {}, body: {}, params: {}, ...req };
    Promise.resolve(handler(fullReq, res, next)).catch(reject);
  });
}

// Finds a router handler by method and path, without starting a server.
function routeHandler(router, method, path) {
  const layer = router.stack.find(
    (entry) => entry.route && entry.route.path === path && entry.route.methods[method],
  );
  if (!layer) throw new Error(`no route ${method} ${path}`);
  return layer.route.stack[0].handle;
}

function fakeAuthService({ registerResult, loginResult }) {
  return {
    async register() {
      return registerResult;
    },
    async login() {
      return loginResult;
    },
    async logout() {},
  };
}

const SESSION = { token: SENTINELS.sessionToken, absoluteExpiresAt: new Date('2027-01-01T00:00:00.000Z') };
const USER = { id: 42, email: SENTINELS.email, surname: SENTINELS.surname };
const REQUEST_BODY = {
  email: SENTINELS.email,
  password: SENTINELS.password,
  passwordHash: SENTINELS.passwordHash,
  surname: SENTINELS.surname,
};
const SESSION_COOKIE = { cookie: `trip_session=${SENTINELS.sessionToken}` };

describe('F1.AC8 registration, login, and trip-request logs omit credentials, hashes, tokens, and session secrets', () => {
  it('F1.AC8 registration, login, and trip-request logs omit credentials, hashes, tokens, and session secrets', async () => {
    const capture = createCaptureStream();
    const logger = createLogger({ destination: capture.stream });

    // Registration succeeds, so the session token is issued and must stay out of logs.
    const registerRouter = createAuthRouter({
      authService: fakeAuthService({ registerResult: { ok: true, user: USER, session: SESSION } }),
      logger,
    });
    await runHandler(routeHandler(registerRouter, 'post', '/register'), { body: REQUEST_BODY });

    // Login fails for a wrong password or unknown email.
    const failedLoginRouter = createAuthRouter({
      authService: fakeAuthService({ loginResult: { ok: false, message: 'Invalid email or password.' } }),
      logger,
    });
    await runHandler(routeHandler(failedLoginRouter, 'post', '/login'), { body: REQUEST_BODY });

    // Login succeeds, so the session token is issued and must stay out of logs.
    const loginRouter = createAuthRouter({
      authService: fakeAuthService({ loginResult: { ok: true, user: USER, session: SESSION } }),
      logger,
    });
    await runHandler(routeHandler(loginRouter, 'post', '/login'), { body: REQUEST_BODY });

    // Logout carries the session cookie, which must not be logged.
    await runHandler(routeHandler(loginRouter, 'post', '/logout'), { headers: SESSION_COOKIE });

    // A request with a rejected session gets 401 from the auth guard.
    const rejectingAuth = createRequireAuth({
      sessionService: { async authenticate() { return null; } },
      sessions: {},
      logger,
    });
    await runHandler(rejectingAuth, { method: 'GET', headers: SESSION_COOKIE });

    // A request with a valid session passes the auth guard, so the session ID must not be logged.
    const acceptingAuth = createRequireAuth({
      sessionService: {
        async authenticate() {
          return { userId: 42, sessionId: SENTINELS.sessionId };
        },
      },
      sessions: {},
      logger,
    });
    await runHandler(acceptingAuth, { method: 'GET', headers: SESSION_COOKIE });

    // Trip ownership guard: one granted request and one denied request.
    const tripOwner = createRequireTripOwner({
      tripAccessRepository: {
        async findOwnedTrip({ userId }) {
          return userId === 42 ? { id: 7 } : null;
        },
      },
      logger,
    });
    await runHandler(tripOwner, { method: 'GET', params: { tripId: '7' }, auth: { userId: 42, sessionId: SENTINELS.sessionId } });
    await runHandler(tripOwner, { method: 'GET', params: { tripId: '8' }, auth: { userId: 99, sessionId: SENTINELS.sessionId } });

    const output = capture.text();

    expect(output).toMatch(/"event":"auth\.register"/);
    expect(output).toMatch(/"event":"auth\.login"/);
    expect(output).toMatch(/"event":"auth\.logout"/);
    expect(output).toMatch(/"event":"auth\.session"/);
    expect(output).toMatch(/"event":"trip\.access"/);
    for (const [name, value] of Object.entries(SENTINELS)) {
      expect(output, `sentinel ${name} must not appear in logs`).not.toContain(value);
    }
  });

  it('F1.AC8 logger keeps only allowlisted metadata fields', () => {
    const capture = createCaptureStream();
    const logger = createLogger({ destination: capture.stream });

    logger.logEvent('test.event', {
      outcome: 'ok',
      statusCode: 200,
      password: SENTINELS.password,
      passwordHash: SENTINELS.passwordHash,
      token: SENTINELS.sessionToken,
      sessionId: SENTINELS.sessionId,
      email: SENTINELS.email,
      body: { password: SENTINELS.password },
    });

    const output = capture.text();
    expect(output).toContain('"outcome":"ok"');
    expect(output).toContain('"statusCode":200');
    for (const value of Object.values(SENTINELS)) {
      expect(output).not.toContain(value);
    }
  });

  it('F1.AC8 log records carry an ISO UTC timestamp and no pid or hostname', () => {
    const capture = createCaptureStream();
    const logger = createLogger({ destination: capture.stream });
    logger.logEvent('test.event', { outcome: 'ok' });

    const record = JSON.parse(capture.text().trim());
    expect(record.time).toMatch(/Z$/);
    expect(record).not.toHaveProperty('pid');
    expect(record).not.toHaveProperty('hostname');
  });
});
