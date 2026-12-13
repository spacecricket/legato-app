import { describe, expect, it } from 'vitest'
import { dateReviver, reviveDates } from '@/lib/dates'

describe('reviveDates', () => {
  it('converts ISO date fields, including nested arrays', () => {
    const payload = {
      id: 't1',
      updatedAt: '2026-01-01T00:00:00.000Z',
      messages: [{ insertedAt: '2026-01-02T03:04:05Z' }],
    }

    const revived = reviveDates<{
      updatedAt: Date
      messages: Array<{ insertedAt: Date }>
    }>(payload)

    expect(revived.updatedAt).toBeInstanceOf(Date)
    expect(revived.updatedAt.getTime()).toBe(Date.parse('2026-01-01T00:00:00.000Z'))
    expect(revived.messages[0]?.insertedAt).toBeInstanceOf(Date)
  })

  it('leaves non-date strings untouched', () => {
    const payload = {
      content: '2026-01-01T00:00:00.000Z',
      name: '2026-01-01T00:00:00.000Z',
    }

    const revived = reviveDates<{ content: string; name: string }>(payload)

    expect(revived.content).toBe('2026-01-01T00:00:00.000Z')
    expect(revived.name).toBe('2026-01-01T00:00:00.000Z')
  })

  it('leaves existing Date instances alone', () => {
    const updatedAt = new Date('2026-01-01T00:00:00.000Z')

    expect(reviveDates<{ updatedAt: Date }>({ updatedAt }).updatedAt).toBe(updatedAt)
  })
})

describe('dateReviver', () => {
  it('only converts date fields when parsing JSON', () => {
    const parsed = JSON.parse(
      '{"updatedAt":"2026-01-01T00:00:00Z","content":"2026-01-01T00:00:00Z"}',
      dateReviver,
    ) as { updatedAt: Date; content: string }

    expect(parsed.updatedAt).toBeInstanceOf(Date)
    expect(parsed.content).toBe('2026-01-01T00:00:00Z')
  })
})
