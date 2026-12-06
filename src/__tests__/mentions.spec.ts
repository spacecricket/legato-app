import { describe, expect, it } from 'vitest'
import {
  displayName,
  matchMention,
  mentionIds,
  parseMentions,
  toMentionToken,
} from '@/lib/mentions'

const alice = '11111111-1111-4111-8111-111111111111'
const bob = '22222222-2222-4222-8222-222222222222'

describe('matchMention', () => {
  it('matches a token at the start of the string', () => {
    expect(matchMention(`@[Joe Smith](user:${alice}) and more`)).toEqual({
      displayName: 'Joe Smith',
      userId: alice,
      length: `@[Joe Smith](user:${alice})`.length,
    })
  })

  it('ignores tokens with a malformed uuid', () => {
    expect(matchMention('@[Joe](user:not-a-uuid)')).toBeNull()
  })

  it('ignores tokens that do not start the string', () => {
    expect(matchMention(`hi @[Joe](user:${alice})`)).toBeNull()
  })
})

describe('parseMentions', () => {
  it('returns tokens in source order, including duplicates', () => {
    const content = `hi @[Alice](user:${alice}) and @[Alice again](user:${alice}) and @[Bob](user:${bob})`

    expect(parseMentions(content).map((parsed) => parsed.displayName)).toEqual([
      'Alice',
      'Alice again',
      'Bob',
    ])
  })

  it('skips malformed tokens', () => {
    expect(parseMentions('@[Joe](user:not-a-uuid)')).toEqual([])
  })
})

describe('mentionIds', () => {
  it('returns distinct uuids', () => {
    const content = `@[Alice](user:${alice}) @[Alice again](user:${alice}) @[Bob](user:${bob})`

    expect(mentionIds(content)).toEqual([alice, bob])
  })
})

describe('toMentionToken', () => {
  it('round-trips through matchMention', () => {
    expect(matchMention(toMentionToken('Joe Smith', alice))).toMatchObject({
      displayName: 'Joe Smith',
      userId: alice,
    })
  })
})

describe('displayName', () => {
  it('matches the backend display name rules', () => {
    expect(displayName({ firstName: 'Alice', lastName: 'Anderson', handle: 'alice' })).toBe(
      'Alice Anderson',
    )
    expect(displayName({ firstName: 'Alice', lastName: '', handle: 'alice' })).toBe('Alice')
    expect(displayName({ firstName: ' ', lastName: '', handle: 'alice' })).toBe('@alice')
  })
})
