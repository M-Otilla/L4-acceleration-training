import { describe, expect, it } from 'vitest';
import { createSessionService } from '../../src/auth/sessionService.js';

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

// In-memory sessions table keyed by token hash.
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

function setup() {
  const time = createControlledClock();
  const sessions = createFakeSessionRepository();
  const service = createSessionService({
    clock: time.clock,
    timeouts: { idleTimeoutMs: IDLE, absoluteTimeoutMs: ABSOLUTE },
  });
  return { time, sessions, service };
}

describe('sessionService expiry', () => {
  it('F1.AC9 sessions expire at inactivity and absolute deadlines', async () => {
    // Inactivity: no authenticated activity for 24 hours expires the session.
    {
      const { time, sessions, service } = setup();
      const { token } = await service.issue(sessions, 42);
      time.advance(IDLE - 1);
      expect(await service.authenticate(sessions, token)).not.toBeNull();
    }
    {
      const { time, sessions, service } = setup();
      const { token } = await service.issue(sessions, 42);
      time.advance(IDLE);
      expect(await service.authenticate(sessions, token)).toBeNull();
    }

    // Activity renews the idle deadline, but not past the absolute deadline.
    {
      const { time, sessions, service } = setup();
      const { token } = await service.issue(sessions, 42);
      for (let i = 0; i < 6; i++) {
        time.advance(23 * HOUR);
        expect(await service.authenticate(sessions, token)).not.toBeNull();
      }
      // 138 hours elapsed. Seven days (168 hours) is the absolute limit.
      time.advance(23 * HOUR);
      expect(await service.authenticate(sessions, token)).not.toBeNull();
      time.advance(7 * HOUR);
      expect(await service.authenticate(sessions, token)).toBeNull();
    }

    // Absolute expiry: exactly seven days after creation, even with recent activity.
    {
      const { time, sessions, service } = setup();
      const { token, absoluteExpiresAt } = await service.issue(sessions, 42);
      expect(absoluteExpiresAt.getTime()).toBe(START.getTime() + ABSOLUTE);
      for (let i = 0; i < 7; i++) {
        time.advance(23 * HOUR);
        expect(await service.authenticate(sessions, token)).not.toBeNull();
      }
      // 161 hours elapsed with activity throughout. Seven hours and 1 ms remain before the seven-day limit.
      time.advance(7 * HOUR - 1);
      expect(await service.authenticate(sessions, token)).not.toBeNull();
      time.advance(1);
      expect(await service.authenticate(sessions, token)).toBeNull();
    }
  });

  it('F1.AC5 logout revokes the session so later requests are rejected', async () => {
    const { sessions, service } = setup();
    const { token } = await service.issue(sessions, 42);

    await service.revoke(sessions, token);
    await service.revoke(sessions, token);

    expect(await service.authenticate(sessions, token)).toBeNull();
  });

  it('F1.AC9 unknown, missing, or empty tokens are not authenticated', async () => {
    const { sessions, service } = setup();
    await service.issue(sessions, 42);

    expect(await service.authenticate(sessions, 'not-a-real-token')).toBeNull();
    expect(await service.authenticate(sessions, '')).toBeNull();
    expect(await service.authenticate(sessions, undefined)).toBeNull();
  });
});
