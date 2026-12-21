import { describe, expect, it, vi } from 'vitest';
import { createSessionService } from '../../src/auth/sessionService.js';
import { createRequireAuth } from '../../src/auth/requireAuth.js';
import { createRequireTripOwner } from '../../src/auth/requireTripOwner.js';
import { createTripRouter } from '../../src/trips/tripRoutes.js';

const HOUR = 60 * 60 * 1000;
const IDLE = 24 * HOUR;
const ABSOLUTE = 7 * 24 * HOUR;
const START = new Date('2026-12-21T09:00:00.000Z');

// Controllable clock: tests move time forward explicitly.
function createControlledClock() {
  let nowMs = START.getTime();
  return {
    clock: () => new Date(nowMs),
    advance(ms) {
      nowMs += ms;
    },
  };
}

// In-memory sessions table keyed by token hash (same contract as the real repository).
function createFakeSessionRepository() {
  const rows = new Map();
  let nextId = 1;
  return {
    rows,
    async insert(row) {
      const id = nextId++;
      rows.set(row.tokenHash, { id, revokedAt: null, ...row });
      return id;
    },
    async findByTokenHash(tokenHash) {
      const row = rows.get(tokenHash);
      return row ? { ...row } : null;
    },
    async updateActivity(id, values) {
      for (const row of rows.values()) {
        if (row.id === id) Object.assign(row, values);
      }
    },
    async revokeByTokenHash(tokenHash, revokedAt) {
      const row = rows.get(tokenHash);
      if (row && !row.revokedAt) row.revokedAt = revokedAt;
    },
  };
}

// In-memory trips table. Records every read and write so tests can prove that
// denied requests never touched trip data.
function createFakeTripAccessRepository(trips = []) {
  const reads = [];
  const writes = [];
  const rows = new Map(trips.map((trip) => [String(trip.id), { ...trip }]));
  return {
    reads,
    writes,
    async findOwnedTrip({ tripId, userId }) {
      reads.push({ tripId, userId });
      const trip = rows.get(String(tripId));
      return trip && trip.userId === userId ? { id: trip.id } : null;
    },
  };
}

// Minimal response double: records status and body, and resolves `finished`
// once a response is sent.
function createFakeResponse() {
  let resolveFinished;
  const res = {
    statusCode: 200,
    body: undefined,
    sent: false,
    finished: new Promise((resolve) => {
      resolveFinished = resolve;
    }),
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      this.sent = true;
      resolveFinished(this);
      return this;
    },
    setHeader() {},
    end() {
      this.sent = true;
      resolveFinished(this);
      return this;
    },
  };
  return res;
}

function createFakeRequest({ cookie, params = {}, query = {}, body } = {}) {
  const headers = cookie === undefined ? {} : { cookie };
  return { headers, params, query, body };
}

// Runs middleware in order. Stops when a layer sends a response or does not call next.
async function runChain(chain, req, res) {
  for (const layer of chain) {
    let advanced = false;
    await layer(req, res, (err) => {
      if (err) throw err;
      advanced = true;
    });
    if (!advanced) return;
  }
}

function setup({ trips = [] } = {}) {
  const time = createControlledClock();
  const sessions = createFakeSessionRepository();
  const sessionService = createSessionService({
    clock: time.clock,
    timeouts: { idleTimeoutMs: IDLE, absoluteTimeoutMs: ABSOLUTE },
  });
  const tripAccessRepository = createFakeTripAccessRepository(trips);
  const requireAuth = createRequireAuth({ sessionService, sessions });
  const requireTripOwner = createRequireTripOwner({ tripAccessRepository });
  // Protected handler stands in for F2–F6 trip routes. It returns trip data only when reached.
  const protectedHandler = vi.fn((req, res) => {
    res.status(200).json({ tripId: req.params.tripId, ownerUserId: req.auth.userId });
  });
  const tripChain = [requireAuth, requireTripOwner, protectedHandler];
  return { time, sessions, sessionService, tripAccessRepository, requireAuth, tripChain, protectedHandler };
}

describe('trip route authorization', () => {
  it('F1.AC5 logged-out session is rejected before a protected trip handler runs', async () => {
    const { sessionService, sessions, tripAccessRepository, tripChain, protectedHandler } = setup({
      trips: [{ id: 7, userId: 1 }],
    });
    const token = (await sessionService.issue(sessions, 1)).token;
    await sessionService.revoke(sessions, token);

    const res = createFakeResponse();
    await runChain(tripChain, createFakeRequest({ cookie: `trip_session=${token}`, params: { tripId: '7' } }), res);

    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ error: { code: 'unauthenticated', message: 'Authentication required.' } });
    expect(protectedHandler).not.toHaveBeenCalled();
    expect(tripAccessRepository.reads).toHaveLength(0);
  });

  it("F1.AC6 another user's trip returns not found without reads or writes", async () => {
    const { sessionService, sessions, tripAccessRepository, tripChain, protectedHandler } = setup({
      trips: [{ id: 7, userId: 1 }],
    });
    // User 2 is authenticated and asks for user 1's trip.
    const token = (await sessionService.issue(sessions, 2)).token;

    const res = createFakeResponse();
    await runChain(tripChain, createFakeRequest({ cookie: `trip_session=${token}`, params: { tripId: '7' } }), res);

    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ error: { code: 'not_found', message: 'Not found.' } });
    expect(JSON.stringify(res.body)).not.toContain('ownerUserId');
    expect(protectedHandler).not.toHaveBeenCalled();
    // The only data access is the ownership lookup, bound to user 2. No trip data is written.
    expect(tripAccessRepository.reads).toEqual([{ tripId: '7', userId: 2 }]);
    expect(tripAccessRepository.writes).toHaveLength(0);
  });

  it('F1.AC6 unknown trip returns not found, and a client-supplied user ID is ignored', async () => {
    const { sessionService, sessions, tripAccessRepository, tripChain, protectedHandler } = setup({
      trips: [{ id: 7, userId: 1 }],
    });
    const token = (await sessionService.issue(sessions, 1)).token;

    // Client sends another user's ID in the query and body. The guard must use only the session identity.
    const res = createFakeResponse();
    await runChain(
      tripChain,
      createFakeRequest({
        cookie: `trip_session=${token}`,
        params: { tripId: '99' },
        query: { userId: '2' },
        body: { userId: 2 },
      }),
      res,
    );

    expect(res.statusCode).toBe(404);
    expect(protectedHandler).not.toHaveBeenCalled();
    expect(tripAccessRepository.reads).toEqual([{ tripId: '99', userId: 1 }]);
  });

  it('F1.AC7 unauthenticated trip requests are rejected before trip data access', async () => {
    const { sessionService, sessions, tripAccessRepository, tripChain, protectedHandler } = setup({
      trips: [{ id: 7, userId: 1 }],
    });
    const validToken = (await sessionService.issue(sessions, 1)).token;

    const cases = [
      createFakeRequest({ params: { tripId: '7' } }), // no cookie
      createFakeRequest({ cookie: '', params: { tripId: '7' } }), // empty cookie
      createFakeRequest({ cookie: 'other=abc', params: { tripId: '7' } }), // wrong cookie name
      createFakeRequest({ cookie: 'trip_session=not-a-real-token', params: { tripId: '7' } }), // unknown token
    ];

    for (const req of cases) {
      const res = createFakeResponse();
      await runChain(tripChain, req, res);
      expect(res.statusCode).toBe(401);
    }
    // A valid token for the owner still succeeds, which shows the rejections above came from the auth check.
    const okRes = createFakeResponse();
    await runChain(tripChain, createFakeRequest({ cookie: `trip_session=${validToken}`, params: { tripId: '7' } }), okRes);
    expect(okRes.statusCode).toBe(200);

    expect(protectedHandler).toHaveBeenCalledTimes(1);
    expect(tripAccessRepository.reads).toHaveLength(1);
  });

  it('F1.AC9 expired sessions return unauthorized on protected trip requests', async () => {
    const { time, sessionService, sessions, tripAccessRepository, tripChain, protectedHandler } = setup({
      trips: [{ id: 7, userId: 1 }],
    });

    // Inactivity: 24 hours with no authenticated activity expires the session.
    const idleToken = (await sessionService.issue(sessions, 1)).token;
    time.advance(IDLE);
    const idleRes = createFakeResponse();
    await runChain(tripChain, createFakeRequest({ cookie: `trip_session=${idleToken}`, params: { tripId: '7' } }), idleRes);
    expect(idleRes.statusCode).toBe(401);

    // Absolute: activity every 23 hours keeps the idle deadline alive until seven days after creation.
    const absoluteToken = (await sessionService.issue(sessions, 1)).token;
    for (let i = 0; i < 7; i += 1) {
      time.advance(23 * HOUR);
      const renewRes = createFakeResponse();
      await runChain(
        tripChain,
        createFakeRequest({ cookie: `trip_session=${absoluteToken}`, params: { tripId: '7' } }),
        renewRes,
      );
      expect(renewRes.statusCode).toBe(200);
    }
    time.advance(7 * HOUR); // now exactly seven days after creation
    const absoluteRes = createFakeResponse();
    await runChain(
      tripChain,
      createFakeRequest({ cookie: `trip_session=${absoluteToken}`, params: { tripId: '7' } }),
      absoluteRes,
    );
    expect(absoluteRes.statusCode).toBe(401);

    // Only the renewal requests reached the handler. The expired ones did not.
    expect(protectedHandler).toHaveBeenCalledTimes(7);
    expect(tripAccessRepository.reads).toHaveLength(7);
  });

  it('F1.AC5 the shared trip router rejects a logged-out session before any trip lookup', async () => {
    const { sessionService, sessions, tripAccessRepository } = setup();
    const token = (await sessionService.issue(sessions, 1)).token;
    await sessionService.revoke(sessions, token);

    const router = createTripRouter({ sessionService, sessions, tripAccessRepository });
    const res = createFakeResponse();
    const req = {
      method: 'GET',
      url: '/7',
      headers: { cookie: `trip_session=${token}` },
    };
    router(req, res, () => {});
    await res.finished;

    expect(res.statusCode).toBe(401);
    expect(tripAccessRepository.reads).toHaveLength(0);
  });

  it('F1.AC6 the shared trip router returns not found for a trip owned by another user', async () => {
    const { sessionService, sessions, tripAccessRepository } = setup({ trips: [{ id: 7, userId: 1 }] });
    const token = (await sessionService.issue(sessions, 2)).token;

    const router = createTripRouter({ sessionService, sessions, tripAccessRepository });
    const res = createFakeResponse();
    const req = {
      method: 'GET',
      url: '/7',
      headers: { cookie: `trip_session=${token}` },
    };
    router(req, res, () => {});
    await res.finished;

    expect(res.statusCode).toBe(404);
    expect(tripAccessRepository.reads).toEqual([{ tripId: '7', userId: 2 }]);
    expect(tripAccessRepository.writes).toHaveLength(0);
  });
});
