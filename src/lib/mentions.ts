import type { User } from '@/types/workspace'

// Mirrors the backend token: @[Display Name](user:<uuid>). The display name is
// rendered as plain text and the uuid is what makes it a mention.
const DISPLAY_NAME = '([^\\]\\n]{1,200})'
const MENTION_SOURCE = `@\\[${DISPLAY_NAME}\\]\\(user:([^)\\s]+)\\)`

// Ecto.UUID.cast/1 only accepts canonical uuids, and the backend ignores tokens
// whose uuid does not parse, so the client does the same.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type Mention = {
  displayName: string
  userId: string
  /** Number of source characters the token occupies. */
  length: number
}

/** Matches a mention token starting at the beginning of `source`. */
export function matchMention(source: string): Mention | null {
  const match = new RegExp(`^${MENTION_SOURCE}`).exec(source)
  if (!match) return null

  const [full, displayName, userId] = match
  if (full === undefined || displayName === undefined || userId === undefined) return null
  if (!UUID_PATTERN.test(userId)) return null

  return { displayName, userId, length: full.length }
}

/** Every valid mention token in `content`, in source order. */
export function parseMentions(content: string): Mention[] {
  const pattern = new RegExp(MENTION_SOURCE, 'g')
  const mentions: Mention[] = []

  for (const match of content.matchAll(pattern)) {
    const [full, displayName, userId] = match
    if (full === undefined || displayName === undefined || userId === undefined) continue
    if (!UUID_PATTERN.test(userId)) continue

    mentions.push({ displayName, userId, length: full.length })
  }

  return mentions
}

/** Distinct user ids mentioned in `content`. */
export function mentionIds(content: string): string[] {
  return [...new Set(parseMentions(content).map((mention) => mention.userId))]
}

export function toMentionToken(displayName: string, userId: string): string {
  return `@[${displayName}](user:${userId})`
}

/** Matches `Chat.display_name/1` on the backend. */
export function displayName(user: Pick<User, 'firstName' | 'lastName' | 'handle'>): string {
  const firstName = user.firstName?.trim()
  const lastName = user.lastName?.trim()

  if (firstName && lastName) return `${firstName} ${lastName}`
  if (firstName) return firstName

  return `@${user.handle}`
}
