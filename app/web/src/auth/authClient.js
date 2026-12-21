const AUTH_BASE_PATH = '/api/auth';

async function postJson(path, payload) {
  const response = await fetch(`${AUTH_BASE_PATH}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });

  return {
    ok: response.ok,
    status: response.status,
    body: await response.json(),
  };
}

/**
 * Registers an account. Resolves with { ok, status, body }; the session cookie is set by the server.
 * @param {{ email: string, surname: string, password: string }} credentials
 */
export function register(credentials) {
  return postJson('/register', credentials);
}

/**
 * Logs in. Resolves with { ok, status, body }; the session cookie is set by the server on success.
 * @param {{ email: string, password: string }} credentials
 */
export function login(credentials) {
  return postJson('/login', credentials);
}
