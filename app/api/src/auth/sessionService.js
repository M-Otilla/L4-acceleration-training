import { createHash, randomBytes } from 'node:crypto';

const TOKEN_BYTES = 32;

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function earlier(a, b) {
  return a.getTime() <= b.getTime() ? a : b;
}

// Session rules (F1.R9): expire after 24 hours without authenticated activity
// or seven days after creation, whichever comes first. Only authenticated
// activity renews the idle deadline, and never past the absolute deadline.
//
// Functions take a session repository as their first argument so that the
// same service can run inside a caller's transaction.
export function createSessionService({ clock, timeouts }) {
  const { idleTimeoutMs, absoluteTimeoutMs } = timeouts;

  async function issue(sessions, userId) {
    const token = randomBytes(TOKEN_BYTES).toString('base64url');
    const now = clock();
    const absoluteExpiresAt = new Date(now.getTime() + absoluteTimeoutMs);
    const idleExpiresAt = earlier(new Date(now.getTime() + idleTimeoutMs), absoluteExpiresAt);

    await sessions.insert({
      tokenHash: hashToken(token),
      userId,
      createdAt: now,
      lastActiveAt: now,
      idleExpiresAt,
      absoluteExpiresAt,
    });

    return { token, idleExpiresAt, absoluteExpiresAt };
  }

  // Returns the session's user identity when the token is valid and unexpired,
  // renewing the idle deadline. Returns null otherwise.
  async function authenticate(sessions, token) {
    if (typeof token !== 'string' || token === '') {
      return null;
    }
    const row = await sessions.findByTokenHash(hashToken(token));
    if (!row || row.revokedAt) {
      return null;
    }
    const now = clock();
    if (now.getTime() >= row.idleExpiresAt.getTime() || now.getTime() >= row.absoluteExpiresAt.getTime()) {
      return null;
    }
    const idleExpiresAt = earlier(new Date(now.getTime() + idleTimeoutMs), row.absoluteExpiresAt);
    await sessions.updateActivity(row.id, { lastActiveAt: now, idleExpiresAt });

    return {
      sessionId: row.id,
      userId: row.userId,
      idleExpiresAt,
      absoluteExpiresAt: row.absoluteExpiresAt,
    };
  }

  // Invalidates the session. Repeating the call is harmless.
  async function revoke(sessions, token) {
    if (typeof token !== 'string' || token === '') {
      return;
    }
    await sessions.revokeByTokenHash(hashToken(token), clock());
  }

  return { issue, authenticate, revoke };
}
