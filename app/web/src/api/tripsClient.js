const TRIPS_BASE_PATH = '/api/trips';

async function send(path, { method = 'GET', payload } = {}) {
  const headers = { Accept: 'application/json' };
  const init = { method, credentials: 'include', headers };

  if (payload !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(payload);
  }

  const response = await fetch(`${TRIPS_BASE_PATH}${path}`, init);
  // 204 No Content has no body to parse.
  const body = response.status === 204 ? null : await response.json();

  return {
    ok: response.ok,
    status: response.status,
    body,
  };
}

/**
 * Lists the signed-in user's trips, oldest first. Resolves with { ok, status, body: { trips } }.
 */
export function listTrips() {
  return send('');
}

/**
 * Creates a trip. Resolves with { ok, status, body }; on success body is { id }.
 * @param {{ name: string }} trip
 */
export function createTrip({ name }) {
  return send('', { method: 'POST', payload: { name } });
}

/**
 * Deletes an owned trip. Resolves with { ok, status, body: null } on 204.
 * @param {number|string} tripId
 */
export function deleteTrip(tripId) {
  return send(`/${encodeURIComponent(String(tripId))}`, { method: 'DELETE' });
}
