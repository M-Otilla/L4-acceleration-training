import { describe, expect, it } from 'vitest';
import { createTransaction } from '../../src/db/transaction.js';
import { createTripRepository, TripNameTaken, TripNotFound } from '../../src/trips/tripRepository.js';
import { createTripService, TripNameInvalid } from '../../src/trips/tripService.js';

// In-memory stand-in for the trips and users tables. It mirrors the owner
// scoping and the same-surname unique key that the SQL enforces.
function createFakeRepository({ users = {}, trips = [] } = {}) {
  const state = { users: { ...users }, trips: trips.map((t) => ({ ...t })), nextId: 100 };
  const calls = { insert: [], listByOwner: [], deleteOwned: [] };
  return {
    state,
    calls,
    repo: {
      async findOwnerSurname({ ownerId }) {
        return Object.prototype.hasOwnProperty.call(state.users, ownerId) ? state.users[ownerId] : null;
      },
      async insert(row) {
        calls.insert.push(row);
        const clash = state.trips.some(
          (t) =>
            t.ownerSurnameNormalized === row.ownerSurnameNormalized &&
            t.nameNormalized === row.nameNormalized,
        );
        if (clash) {
          throw new TripNameTaken();
        }
        const id = state.nextId++;
        state.trips.push({ id, ...row });
        return id;
      },
      async listByOwner({ ownerId }) {
        calls.listByOwner.push(ownerId);
        return state.trips
          .filter((t) => t.ownerId === ownerId)
          .sort((a, b) => a.createdAt - b.createdAt || a.id - b.id)
          .map((t) => ({ id: t.id, name: t.name, createdAt: t.createdAt }));
      },
      async deleteOwned({ tripId, ownerId }, executor) {
        calls.deleteOwned.push({ tripId, ownerId, executor });
        const index = state.trips.findIndex((t) => t.id === tripId && t.ownerId === ownerId);
        if (index === -1) {
          return false;
        }
        state.trips.splice(index, 1);
        return true;
      },
    },
  };
}

// Fake connection source: records begin, commit, rollback, and release.
function createFakeTransactionSource() {
  const events = [];
  const connection = {
    async beginTransaction() {
      events.push('begin');
    },
    async commit() {
      events.push('commit');
    },
    async rollback() {
      events.push('rollback');
    },
    release() {
      events.push('release');
    },
  };
  return {
    events,
    source: {
      async getConnection() {
        return connection;
      },
    },
    connection,
  };
}

const FIXED_NOW = new Date('2026-12-01T10:00:00.000Z');

function buildService({ users, trips, transactionSource } = {}) {
  const fake = createFakeRepository({ users, trips });
  const tx = transactionSource ?? createFakeTransactionSource();
  const service = createTripService({
    tripRepository: fake.repo,
    transaction: createTransaction(tx.source),
    now: () => FIXED_NOW,
  });
  return { service, fake, tx };
}

describe('tripService.createTrip', () => {
  it('F2.AC1 creating a trip persists one trip owned by the authenticated user', async () => {
    const { service, fake } = buildService({ users: { 1: '  Smith ' } });

    const id = await service.createTrip({ userId: 1, name: '  Lisbon  ' });

    expect(id).toBe(100);
    expect(fake.state.trips).toHaveLength(1);
    expect(fake.state.trips[0].ownerId).toBe(1);
    expect(fake.state.trips[0].name).toBe('Lisbon');
    expect(fake.state.trips[0].ownerSurnameNormalized).toBe('smith');
    expect(fake.state.trips[0].nameNormalized).toBe('lisbon');
    expect(fake.state.trips[0].createdAt).toBe(FIXED_NOW);
  });

  it('F2.AC1 rejects a name that fails validation and creates no trip', async () => {
    const { service, fake } = buildService({ users: { 1: 'Smith' } });

    await expect(service.createTrip({ userId: 1, name: '   ' })).rejects.toBeInstanceOf(TripNameInvalid);
    await expect(service.createTrip({ userId: 1, name: 'a'.repeat(101) })).rejects.toThrow(
      'Trip names must be 100 characters or fewer',
    );
    expect(fake.calls.insert).toHaveLength(0);
  });

  it('F2.AC3 the same name for an owner with a different surname creates a distinct trip', async () => {
    const { service, fake } = buildService({ users: { 1: 'Smith', 2: 'Jones' } });

    const first = await service.createTrip({ userId: 1, name: 'Lisbon' });
    const second = await service.createTrip({ userId: 2, name: 'Lisbon' });

    expect(first).not.toBe(second);
    expect(fake.state.trips).toHaveLength(2);
    expect(fake.state.trips.map((t) => t.ownerSurnameNormalized)).toEqual(['smith', 'jones']);
  });

  it('F2.AC8 the same trimmed name for an owner with the same surname is rejected as TripNameTaken', async () => {
    const { service, fake } = buildService({
      users: { 1: 'Smith', 2: '  SMITH ' },
    });

    await service.createTrip({ userId: 1, name: 'Lisbon' });

    await expect(service.createTrip({ userId: 2, name: '  lisbon  ' })).rejects.toBeInstanceOf(TripNameTaken);
    expect(fake.state.trips).toHaveLength(1);
  });

  it('F2.AC8 the repository maps the surname/name unique-key violation to TripNameTaken', async () => {
    const duplicateError = Object.assign(
      new Error("Duplicate entry 'smith-lisbon' for key 'trips.uq_trips_surname_name'"),
      { code: 'ER_DUP_ENTRY' },
    );
    const db = {
      async execute() {
        throw duplicateError;
      },
    };
    const repo = createTripRepository(db);

    await expect(
      repo.insert({
        ownerId: 1,
        ownerSurnameNormalized: 'smith',
        name: 'Lisbon',
        nameNormalized: 'lisbon',
        createdAt: FIXED_NOW,
      }),
    ).rejects.toBeInstanceOf(TripNameTaken);
  });

  it('re-throws unexpected insert failures to the error handler', async () => {
    const failure = new Error('connection lost');
    const db = {
      async execute() {
        throw failure;
      },
    };
    const repo = createTripRepository(db);

    await expect(
      repo.insert({
        ownerId: 1,
        ownerSurnameNormalized: 'smith',
        name: 'Lisbon',
        nameNormalized: 'lisbon',
        createdAt: FIXED_NOW,
      }),
    ).rejects.toBe(failure);
  });
});

describe('tripService.listTrips', () => {
  it('F2.AC4 listing returns only the owner\'s trips oldest first and an empty list when none', async () => {
    const trips = [
      { id: 3, ownerId: 1, name: 'Newest', createdAt: new Date('2026-03-01T00:00:00.000Z') },
      { id: 1, ownerId: 1, name: 'Oldest', createdAt: new Date('2026-01-01T00:00:00.000Z') },
      { id: 2, ownerId: 2, name: 'Other user', createdAt: new Date('2026-02-01T00:00:00.000Z') },
      { id: 4, ownerId: 1, name: 'Middle', createdAt: new Date('2026-02-01T00:00:00.000Z') },
    ].map((t) => ({ ...t, ownerSurnameNormalized: 'x', nameNormalized: t.name.toLowerCase() }));
    const { service, fake } = buildService({ users: { 1: 'Smith', 2: 'Jones' }, trips });

    const list = await service.listTrips({ userId: 1 });

    expect(fake.calls.listByOwner).toEqual([1]);
    expect(list.map((t) => t.name)).toEqual(['Oldest', 'Middle', 'Newest']);
    expect(list.every((t) => t.id !== 2)).toBe(true);

    const empty = await buildService({ users: { 5: 'Lee' } }).service.listTrips({ userId: 5 });
    expect(empty).toEqual([]);
  });
});

describe('tripService.deleteTrip', () => {
  it('F2.AC6 confirmed deletion runs in one transaction and commits', async () => {
    const trips = [
      { id: 7, ownerId: 1, name: 'Paris', ownerSurnameNormalized: 'smith', nameNormalized: 'paris', createdAt: FIXED_NOW },
    ];
    const tx = createFakeTransactionSource();
    const { service, fake } = buildService({ users: { 1: 'Smith' }, trips, transactionSource: tx });

    await service.deleteTrip({ userId: 1, tripId: 7 });

    expect(tx.events).toEqual(['begin', 'commit', 'release']);
    expect(fake.calls.deleteOwned).toEqual([{ tripId: 7, ownerId: 1, executor: tx.connection }]);
    expect(fake.state.trips).toHaveLength(0);
  });

  it('F2.AC6 a failed deletion rolls back and keeps the trip', async () => {
    const trips = [
      { id: 7, ownerId: 1, name: 'Paris', ownerSurnameNormalized: 'smith', nameNormalized: 'paris', createdAt: FIXED_NOW },
    ];
    const tx = createFakeTransactionSource();
    const { service, fake } = buildService({ users: { 1: 'Smith' }, trips, transactionSource: tx });
    const failure = new Error('deadlock');
    fake.repo.deleteOwned = async () => {
      throw failure;
    };

    await expect(service.deleteTrip({ userId: 1, tripId: 7 })).rejects.toBe(failure);

    expect(tx.events).toEqual(['begin', 'rollback', 'release']);
    expect(fake.state.trips).toHaveLength(1);
  });

  it('F2.AC6 deleting a trip the user does not own rolls back and reports TripNotFound', async () => {
    const trips = [
      { id: 7, ownerId: 2, name: 'Paris', ownerSurnameNormalized: 'jones', nameNormalized: 'paris', createdAt: FIXED_NOW },
    ];
    const tx = createFakeTransactionSource();
    const { service, fake } = buildService({ users: { 1: 'Smith', 2: 'Jones' }, trips, transactionSource: tx });

    await expect(service.deleteTrip({ userId: 1, tripId: 7 })).rejects.toBeInstanceOf(TripNotFound);

    expect(tx.events).toEqual(['begin', 'rollback', 'release']);
    expect(fake.state.trips).toHaveLength(1);
  });
});
