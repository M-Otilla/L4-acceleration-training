export const TRIP_NAME_MAX_LENGTH = 100;

export const TRIP_NAME_MESSAGES = {
  required: 'Enter a trip name',
  tooLong: 'Trip names must be 100 characters or fewer',
};

function asString(value) {
  return typeof value === 'string' ? value : '';
}

// Trims surrounding whitespace. Non-string input becomes an empty string.
export function trimTripName(value) {
  return asString(value).trim();
}

// Returns { ok: true, name } with the trimmed name, or { ok: false, message }.
// Length is counted in characters (code points), after trimming.
export function validateTripName(value) {
  const name = trimTripName(value);
  if (name === '') {
    return { ok: false, message: TRIP_NAME_MESSAGES.required };
  }
  if ([...name].length > TRIP_NAME_MAX_LENGTH) {
    return { ok: false, message: TRIP_NAME_MESSAGES.tooLong };
  }
  return { ok: true, name };
}

// Trimmed and lowercased form of a trip name, used for the uniqueness key.
export function normalizeTripName(value) {
  return trimTripName(value).toLowerCase();
}

// Trimmed and lowercased form of a surname, matching the F1 comparison rule.
export function normalizeSurname(value) {
  return asString(value).trim().toLowerCase();
}
