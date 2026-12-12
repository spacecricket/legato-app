import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ThreadSummary } from '@/types/workspace'
import type { ThreadMessage } from '@/types/workspace'
import ThreadSummaryCard from '@/components/workspace/ThreadSummaryCard.vue'

vi.mock('@/stores/socket', () => ({
  useSocketStore: () => ({ userId: 'me' }),
}))

vi.mock('@/stores/user', () => {
  const users = new Map<string, unknown>()

  users.set('me', {
    id: 'me',
    handle: 'me',
    firstName: 'Me',
    lastName: 'Mine',
    avatarUrl: '',
    isGuest: false,
    isDeleted: false,
    updatedAt: new Date(),
  })

  users.set('other', {
    id: 'other',
    handle: 'other',
    firstName: 'Other',
    lastName: 'Person',
    avatarUrl: '',
    isGuest: false,
    isDeleted: false,
    updatedAt: new Date(),
  })

  users.set('joe', {
    id: 'joe',
    handle: 'joe',
    firstName: 'Joe',
    lastName: 'Smith',
    avatarUrl: '',
    isGuest: false,
    isDeleted: false,
    updatedAt: new Date(),
  })

  return {
    useUserStore: () => ({
      userMap: users,
      user: (id: string) => users.get(id),
    }),
  }
})

const now = new Date('2026-01-01T00:00:00Z')

function message(overrides: Partial<ThreadMessage> = {}): ThreadMessage {
  return {
    id: 'm1',
    workspaceId: 'w1',
    version: 1,
    threadId: 't1',
    userId: 'other',
    content: 'hello',
    contentFormatVersion: 2,
    kind: 'user_message',
    metadata: {},
    idempotencyKey: null,
    sequenceNumber: 1,
    isDeleted: false,
    insertedBy: 'other',
    updatedBy: 'other',
    insertedAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function summaryWith(latest: ThreadMessage): ThreadSummary {
  const summary = new ThreadSummary()

  summary.setThread({
    id: 't1',
    name: 'Design',
    isPrivate: false,
    messageCount: 1,
    isDeleted: false,
    lastMessageAt: now,
    insertedAt: now,
    updatedAt: now,
  })
  summary.setLatestMessage(latest)

  return summary
}

describe('ThreadSummaryCard', () => {
  it('renders the latest message as plain-text preview', () => {
    const latest = message({ content: 'hey @[Joe Smith](user:joe) **bold**' })
    const wrapper = mount(ThreadSummaryCard, { props: { threadSummary: summaryWith(latest) } })

    expect(wrapper.text()).toContain('hey @Joe Smith bold')
    expect(wrapper.text()).not.toContain('@other:')
    expect(wrapper.text()).not.toContain('@[Joe Smith]')
    expect(wrapper.text()).not.toContain('**')
  })

  it('renders system messages without a user prefix', () => {
    const latest = message({
      kind: 'thread_invite',
      metadata: { invitedUserId: 'joe', invitedByUserId: 'other' },
      content: 'Other Person invited Joe Smith to this thread',
    })
    const wrapper = mount(ThreadSummaryCard, { props: { threadSummary: summaryWith(latest) } })

    expect(wrapper.text()).toContain('Other Person invited Joe Smith to this thread')
    expect(wrapper.text()).not.toContain('@other:')
  })
})
