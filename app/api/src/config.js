const IDLE_TIMEOUT_MS = 24 * 60 * 60 * 1000;
const ABSOLUTE_TIMEOUT_MS = 7 * 24 * 60 * 60 * 1000;

function requireEnv(env, name) {
  const value = env[name];
  if (typeof value !== 'string' || value === '') {
    throw new Error(`Missing required environment variable ${name}`);
  }
  return value;
}

// Reads configuration from environment variables only. No secret values are
// defined in code, and error messages name variables without printing values.
export function loadConfig(env = process.env) {
  const port = Number(env.PORT ?? 3000);
  const dbPort = Number(env.DB_PORT ?? 3306);

  return {
    port,
    db: {
      host: env.DB_HOST ?? 'localhost',
      port: dbPort,
      user: requireEnv(env, 'DB_USER'),
      password: requireEnv(env, 'DB_PASSWORD'),
      database: requireEnv(env, 'DB_NAME'),
    },
    session: {
      idleTimeoutMs: IDLE_TIMEOUT_MS,
      absoluteTimeoutMs: ABSOLUTE_TIMEOUT_MS,
    },
  };
}
