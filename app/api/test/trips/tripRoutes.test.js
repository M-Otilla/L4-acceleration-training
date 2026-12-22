import { describe, expect, it, vi } from 'vitest';
import { createSessionService } from '../../src/auth/sessionService.js';
import { createTripRouter } from '../../src/trips/tripRoutes.js';
import { TripNameInvalid, TripNameTaken, TripNotFound } from '../../src/trips/tripService.js';
import { validateTripName } from '../../src/trips/tripNames.js';

const HOUR = 60 * 60 * 1000;
const START = new Date('2026-12-22T09:00:00.000Z');

// In-memory sessions table keyed by token hash (same contract as the real repository).
function createFakeSessionRepository() {
  const rows = new Map();
  let nextId = 1;
  return {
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

// Ownership lookup fake. Records every read so tests can prove that denied
// requests never reached the trip service.
function createFakeTripAccessRepository(trips = []) {
  const reads = [];
  const rows = new Map(trips.map((trip) => [String(trip.id), { ...trip }]));
  return {
    reads,
    async findOwnedTrip({ tripId, userId }) {
      reads.push({ tripId, userId });
      const trip = rows.get(String(tripId));
      return trip && trip.userId === userId ? { id: trip.id } : null;
    },
  };
}

// In-memory trip service fake. Validation and errors mirror tripService.js, so
// the route's status mapping is tested against the same error classes.
function createFakeTripService(seed = []) {
  const trips = seed.map((trip) => ({ ...trip }));
  let nextId = 100;
  return {
    trips,
    createTrip: vi.fn(async ({ userId, name }) => {
      const validation = validateTripName(name);
      if (!validation.ok) {
        throw new TripNameInvalid(validation.message);
      }
      const id = nextId++;
      trips.push({ id, userId, name: validation.name });
      return id;
    }),
    listTrips: vi.fn(async ({ userId }) =>
      trips
        .filter((trip) => trip.userId === userId)
        .map((trip) => ({ id: trip.id, name: trip.name, createdAt: START })),
    ),
    deleteTrip: vi.fn(async ({ userId, tripId }) => {
      const index = trips.findIndex((trip) => String(trip.id) === String(tripId) && trip.userId === userId);
      if (index === -1) {
        throw new TripNotFound();
      }
      trips.splice(index, 1);
    }),
  };
}

// Response double. Resolves `finished` when a body or end is sent.
function createFakeResponse() {
  let resolveFinished;
  const res = {
    statusCode: 200,
    body: undefined,
    finished: new Promise((resolve) => {
      resolveFinished = resolve;
    }),
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      resolveFinished(this);
      return this;
    },
    setHeader() {},
    end() {
      resolveFinished(this);
      return this;
    },
  };
  return res;
}

function setup({ trips = [], tripService = createFakeTripService() } = {}) {
  const sessions = createFakeSessionRepository();
  const sessionService = createSessionService({
    clock: () => START,
    timeouts: { idleTimeoutMs: 24 * HOUR, absoluteTimeoutMs: 7 * 24 * HOUR },
  });
  const tripAccessRepository = createFakeTripAccessRepository(trips);
  const logger = { logEvent: vi.fn() };
  const router = createTripRouter({ sessionService, sessions, tripAccessRepository, tripService, logger });
  return { sessions, sessionService, tripAccessRepository, tripService, logger, router };
}

async function issueToken(env, userId) {
  return (await env.sessionService.issue(env.sessions, userId)).token;
}

// Calls the shared router the way Express would. Resolves with the response, or
// with `unmatched: true` if no route handled the request.
function send(router, { method, url, cookie, body }) {
  const res = createFakeResponse();
  const req = { method, url, headers: cookie === undefined ? {} : { cookie }, body };
  const unmatched = new Promise((resolve) => {
    const next = (err) => resolve({ unmatched: true, err });
    router(req, res, next);
  });
  return Promise.race([
    res.finished.then((response) => ({ unmatched: false, res: response })),
    unmatched,
  ]);
}

function sessionCookie(token) {
  return `trip_session=${token}`;
}

describe('trip routes', () => {
  it('F2.AC1 creates the trip for the session user and ignores client owner fields', async () => {
    const env = setup();
    const token = await issueToken(env, 1);

    const result = await send(env.router, {
      method: 'POST',
      url: '/',
      cookie: sessionCookie(token),
      body: { name: '  Lisbon  ', userId: 2, ownerId: 2, owner_id: 2 },
    });

    expect(result.unmatched).toBe(false);
    expect(result.res.statusCode).toBe(201);
    expect(result.res.body).toEqual({ id: expect.any(Number) });
    expect(env.tripService.createTrip).toHaveBeenCalledTimes(1);
    // Only the session user and the name reach the service. Client owner fields are dropped.
    expect(env.tripService.createTrip.mock.calls[0][0]).toEqual({ userId: 1, name: '  Lisbon  ' });
    expect(env.tripService.trips).toEqual([{ id: result.res.body.id, userId: 1, name: 'Lisbon' }]);
  });

  it('F2.AC1 lists only the session user trips and ignores a client-supplied user ID', async () => {
    const env = setup({
      tripService: createFakeTripService([
        { id: 1, userId: 1, name: 'Mine' },
        { id: 2, userId: 2, name: 'Theirs' },
      ]),
    });
    const token = await issueToken(env, 1);

    const result = await send(env.router, {
      method: 'GET',
      url: '/?userId=2',
      cookie: sessionCookie(token),
      body: { userId: 2 },
    });

    expect(result.res.statusCode).toBe(200);
    expect(result.res.body.trips.map((trip) => trip.name)).toEqual(['Mine']);
    expect(env.tripService.listTrips).toHaveBeenCalledWith({ userId: 1 });
  });

  // Extra route-level check for F2.AC6 (the planned AC6 tests live in tripService and UI tests).
  it('F2.AC6 deletes the guard-verified trip for the session user and returns 204', async () => {
    const env = setup({
      trips: [{ id: 7, userId: 1 }],
      tripService: createFakeTripService([{ id: 7, userId: 1, name: 'Porto' }]),
    });
    const token = await issueToken(env, 1);

    const result = await send(env.router, {
      method: 'DELETE',
      url: '/7',
      cookie: sessionCookie(token),
      body: { userId: 2 },
    });

    expect(result.res.statusCode).toBe(204);
    expect(env.tripService.deleteTrip).toHaveBeenCalledWith({ userId: 1, tripId: 7 });
    expect(env.tripService.trips).toHaveLength(0);
  });

  it('F2.AC2 a blank trip name returns a 400 field message and creates no trip', async () => {
    const env = setup();
    const token = await issueToken(env, 1);

    for (const body of [{ name: '   ' }, { name: '' }, undefined]) {
      const result = await send(env.router, { method: 'POST', url: '/', cookie: sessionCookie(token), body });
      expect(result.res.statusCode).toBe(400);
      expect(result.res.body).toEqual({
        error: { code: 'validation_failed', fields: { name: 'Enter a trip name' } },
      });
    }
    expect(env.tripService.trips).toHaveLength(0);
  });

  it('F2.AC2 a name over 100 characters after trimming returns 400 and creates no trip', async () => {
    const env = setup();
    const token = await issueToken(env, 1);

    const tooLong = await send(env.router, {
      method: 'POST',
      url: '/',
      cookie: sessionCookie(token),
      body: { name: `  ${'a'.repeat(101)}  ` },
    });
    expect(tooLong.res.statusCode).toBe(400);
    expect(tooLong.res.body).toEqual({
      error: { code: 'validation_failed', fields: { name: 'Trip names must be 100 characters or fewer' } },
    });

    // Exactly 100 characters after trimming is accepted, so the boundary is covered.
    const atLimit = await send(env.router, {
      method: 'POST',
      url: '/',
      cookie: sessionCookie(token),
      body: { name: `  ${'a'.repeat(100)}  ` },
    });
    expect(atLimit.res.statusCode).toBe(201);
    expect(env.tripService.trips).toHaveLength(1);
  });

  it('F2.AC7 unauthenticated trip requests are rejected before the trip service runs', async () => {
    const env = setup({
      trips: [{ id: 7, userId: 1 }],
      tripService: createFakeTripService([{ id: 7, userId: 1, name: 'Porto' }]),
    });
    const validToken = await issueToken(env, 1);
    const revokedToken = await issueToken(env, 1);
    await env.sessionService.revoke(env.sessions, revokedToken);

    const requests = [
      { method: 'POST', url: '/', body: { name: 'Rome' } },
      { method: 'GET', url: '/' },
      { method: 'DELETE', url: '/7' },
    ];
    const credentials = [undefined, 'trip_session=not-a-real-token', sessionCookie(revokedToken)];

    for (const request of requests) {
      for (const cookie of credentials) {
        const result = await send(env.router, { ...request, cookie });
        expect(result.res.statusCode).toBe(401);
        expect(result.res.body).toEqual({ error: { code: 'unauthenticated', message: 'Authentication required.' } });
      }
    }

    expect(env.tripService.createTrip).not.toHaveBeenCalled();
    expect(env.tripService.listTrips).not.toHaveBeenCalled();
    expect(env.tripService.deleteTrip).not.toHaveBeenCalled();
    expect(env.tripAccessRepository.reads).toHaveLength(0);
    expect(env.tripService.trips).toEqual([{ id: 7, userId: 1, name: 'Porto' }]);
    // The owner's valid session still reaches the service, so the rejections above came from authentication.
    const ok = await send(env.router, { method: 'GET', url: '/', cookie: sessionCookie(validToken) });
    expect(ok.res.statusCode).toBe(200);
    expect(env.tripService.listTrips).toHaveBeenCalledTimes(1);
  });

  it('F2.AC7 a non-owner or missing trip DELETE returns 404 and the trip service is not called', async () => {
    const env = setup({
      trips: [{ id: 7, userId: 1 }],
      tripService: createFakeTripService([{ id: 7, userId: 1, name: 'Porto' }]),
    });
    const intruderToken = await issueToken(env, 2);

    const nonOwner = await send(env.router, { method: 'DELETE', url: '/7', cookie: sessionCookie(intruderToken) });
    expect(nonOwner.res.statusCode).toBe(404);
    expect(nonOwner.res.body).toEqual({ error: { code: 'not_found', message: 'Not found.' } });

    const missing = await send(env.router, { method: 'DELETE', url: '/99', cookie: sessionCookie(intruderToken) });
    expect(missing.res.statusCode).toBe(404);
    expect(missing.res.body).toEqual({ error: { code: 'not_found', message: 'Not found.' } });

    expect(env.tripService.deleteTrip).not.toHaveBeenCalled();
    expect(env.tripService.trips).toEqual([{ id: 7, userId: 1, name: 'Porto' }]);
    expect(env.tripAccessRepository.reads).toEqual([
      { tripId: '7', userId: 2 },
      { tripId: '99', userId: 2 },
    ]);
  });

  // Extra mapping check beyond the three planned ACs: the plan's F2.AC8 verification
  // lives in tripService and UI tests, and this only checks the route's status mapping.
  it('F2.AC8 a duplicate trimmed name maps to 409 with the User already exists message', async () => {
    const env = setup();
    const token = await issueToken(env, 1);
    env.tripService.createTrip.mockRejectedValueOnce(new TripNameTaken());

    const result = await send(env.router, {
      method: 'POST',
      url: '/',
      cookie: sessionCookie(token),
      body: { name: 'Rome' },
    });

    expect(result.res.statusCode).toBe(409);
    expect(result.res.body).toEqual({ error: { code: 'trip_name_taken', message: 'User already exists' } });
  });
});
