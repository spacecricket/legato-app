import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ThreadSystemMessage from '@/components/workspace/ThreadSystemMessage.vue'
import type { ThreadMessage } from '@/types/workspace'

vi.mock('@/stores/user', () => {
  const users = new Map<string, unknown>()

  users.set('inviter', {
    id: 'inviter',
    handle: 'alice',
    firstName: 'Alice',
    lastName: 'Anderson',
    avatarUrl: '',
    isGuest: false,
    isDeleted: false,
    updatedAt: new Date(),
  })

  users.set('invitee', {
    id: 'invitee',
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

function message(overrides: Partial<ThreadMessage> = {}): ThreadMessage {
  const now = new Date('2026-01-01T00:00:00Z')

  return {
    id: 'invite-1',
    workspaceId: 'w1',
    version: 1,
    threadId: 't1',
    userId: 'inviter',
    content: 'fallback text from the server',
    contentFormatVersion: 2,
    kind: 'thread_invite',
    metadata: { invitedUserId: 'invitee', invitedByUserId: 'inviter' },
    idempotencyKey: null,
    sequenceNumber: 1,
    isDeleted: false,
    insertedBy: 'inviter',
    updatedBy: 'inviter',
    insertedAt: now,
    updatedAt: now,
    ...overrides,
  }
}

describe('ThreadSystemMessage', () => {
  it('renders an invitation from kind + metadata', () => {
    const wrapper = mount(ThreadSystemMessage, { props: { message: message() } })

    expect(wrapper.text()).toContain('Alice Anderson invited Joe Smith to this thread')
  })

  it('falls back to the server content when a user is missing', () => {
    const wrapper = mount(ThreadSystemMessage, {
      props: {
        message: message({ metadata: { invitedUserId: 'missing', invitedByUserId: 'inviter' } }),
      },
    })

    expect(wrapper.text()).toContain('fallback text from the server')
  })
})
