// ISO 8601 date format regex (matches formats like 2026-09-02T11:42:34.000Z)
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/

// Every date field in the API payloads is named `*At` (insertedAt, updatedAt, …).
// Matching on the key avoids turning a message body that looks like a timestamp
// into a Date.
function isDateField(key: string): boolean {
  return key.endsWith('At') || key.endsWith('_at')
}

function reviveValue(value: unknown, key: string): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => reviveValue(item, ''))
  }

  if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
    const record = value as Record<string, unknown>
    for (const childKey of Object.keys(record)) {
      record[childKey] = reviveValue(record[childKey], childKey)
    }

    return value
  }

  if (isDateField(key) && typeof value === 'string' && ISO_DATE_REGEX.test(value)) {
    return new Date(value)
  }

  return value
}

/** `JSON.parse` reviver that restores ISO date fields to `Date` instances. */
export function dateReviver(key: string, value: unknown): unknown {
  return reviveValue(value, key)
}

/**
 * Restores ISO date fields to `Date` instances in an already-parsed payload,
 * e.g. a Phoenix socket event. Mirrors `dateReviver`.
 */
export function reviveDates<T = unknown>(value: unknown): T {
  return reviveValue(value, '') as T
}
