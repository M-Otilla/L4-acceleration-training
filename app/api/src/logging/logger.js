import pino from 'pino';

// Only these metadata keys can reach the log output (F1.AC8). Anything else,
// including request bodies, emails, password hashes, tokens, and session IDs,
// is dropped before the record is written.
export const ALLOWED_METADATA_FIELDS = Object.freeze(['outcome', 'method', 'statusCode', 'code']);

const ALLOWED_VALUE_TYPES = new Set(['string', 'number', 'boolean']);

// Creates a structured logger. `destination` is optional and defaults to stdout;
// tests pass a capture stream. Timestamps are ISO 8601 in UTC.
export function createLogger({ destination, level = 'info' } = {}) {
  const pinoLogger = pino(
    {
      level,
      base: undefined,
      timestamp: pino.stdTimeFunctions.isoTime,
    },
    destination,
  );

  return {
    // Records an event name plus allowlisted metadata only.
    logEvent(event, metadata = {}) {
      const safe = {};
      for (const key of ALLOWED_METADATA_FIELDS) {
        const value = metadata[key];
        if (ALLOWED_VALUE_TYPES.has(typeof value)) {
          safe[key] = value;
        }
      }
      pinoLogger.info({ event: String(event), ...safe });
    },
  };
}

// Project-wide logger instance for application code.
export const logger = createLogger();
