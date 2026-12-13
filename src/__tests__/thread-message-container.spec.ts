import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import ThreadMessageContainer from '@/components/workspace/ThreadMessageContainer.vue'
import ThreadMessageCard from '@/components/workspace/ThreadMessageCard.vue'
import ThreadMessageComposer from '@/components/workspace/ThreadMessageComposer.vue'
import type { GetMessagesResponse, ThreadMessage } from '@/types/workspace'

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn<(endpoint: string, options?: RequestInit) => Promise<unknown>>(),
  joinUserChannel: vi.fn<() => unknown>(),
  onUserEvent: vi.fn<(event: string, callback: (payload: unknown) => void) => () => void>(),
}))

vi.mock('@/api/client', () => ({ apiFetch: mocks.apiFetch }))

vi.mock('@/stores/socket', () => ({
  useSocketStore: () => ({
    workspaceId: 'w1',
    userId: 'me',
    joinUserChannel: mocks.joinUserChannel,
    onUserEvent: mocks.onUserEvent,
  }),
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

function message(overrides: Partial<ThreadMessage> = {}): ThreadMessage {
  const now = new Date('2026-01-01T00:00:00Z')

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
    insertedBy: null,
    updatedBy: null,
    insertedAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function page(
  messages: ThreadMessage[],
  overrides: Partial<GetMessagesResponse> = {},
): GetMessagesResponse {
  const sequences = messages.map((entry) => entry.sequenceNumber)

  return {
    messages,
    lastReadSequenceNumber: null,
    oldestSequenceNumber: sequences.length ? Math.min(...sequences) : null,
    newestSequenceNumber: sequences.length ? Math.max(...sequences) : null,
    hasMoreBefore: false,
    hasMoreAfter: false,
    ...overrides,
  }
}

function mountContainer() {
  return mount(ThreadMessageContainer, { props: { threadId: 't1', memberIds: [] } })
}

function threadMessageHandler() {
  return mocks.onUserEvent.mock.calls.find(([event]) => event === 'thread-message')?.[1]
}

describe('ThreadMessageContainer', () => {
  beforeEach(() => {
    mocks.apiFetch.mockReset()
    mocks.joinUserChannel.mockReset()
    mocks.onUserEvent.mockReset()
    mocks.onUserEvent.mockReturnValue(() => {})
  })

  it('renders stored messages and ignores other threads on the socket', async () => {
    mocks.apiFetch.mockResolvedValueOnce(page([message({ id: 'm1', content: 'from rest' })]))

    const wrapper = mountContainer()
    await flushPromises()

    expect(wrapper.text()).toContain('from rest')

    const handler = threadMessageHandler()
    handler?.(message({ id: 'm2', threadId: 't2', content: 'other thread' }))
    await nextTick()

    expect(wrapper.text()).not.toContain('other thread')

    handler?.(message({ id: 'm3', content: 'live update', sequenceNumber: 2 }))
    await nextTick()

    expect(wrapper.text()).toContain('live update')
  })

  it('renders message content as markdown', async () => {
    mocks.apiFetch.mockResolvedValueOnce(
      page([message({ id: 'm1', content: '**bold** and *italic*' })]),
    )

    const wrapper = mountContainer()
    await flushPromises()

    expect(wrapper.find('strong').text()).toBe('bold')
    expect(wrapper.find('em').text()).toBe('italic')
  })

  it('renders a message once when the socket and REST both deliver it', async () => {
    mocks.apiFetch.mockResolvedValueOnce(page([message({ id: 'm1' })]))

    const wrapper = mountContainer()
    await flushPromises()

    threadMessageHandler()?.(message({ id: 'm1' }))
    await nextTick()

    expect(wrapper.findAllComponents(ThreadMessageCard)).toHaveLength(1)
  })

  it('requests the first page sized to the page limit', async () => {
    mocks.apiFetch.mockResolvedValueOnce(page([]))

    mountContainer()
    await flushPromises()

    expect(mocks.apiFetch.mock.calls[0]?.[0]).toBe(
      '/api/workspaces/w1/threads/t1/messages?limit=100',
    )
  })

  it('loads older messages when scrolled to the top', async () => {
    mocks.apiFetch.mockResolvedValueOnce(
      page([message({ id: 'm5', sequenceNumber: 5 })], {
        oldestSequenceNumber: 5,
        newestSequenceNumber: 5,
        hasMoreBefore: true,
      }),
    )
    mocks.apiFetch.mockResolvedValueOnce(
      page([message({ id: 'm4', content: 'older', sequenceNumber: 4 })], {
        oldestSequenceNumber: 4,
        newestSequenceNumber: 4,
        hasMoreBefore: false,
        hasMoreAfter: true,
      }),
    )

    const wrapper = mountContainer()
    await flushPromises()

    await wrapper.get('[data-testid="message-scroller"]').trigger('scroll')
    await flushPromises()

    expect(mocks.apiFetch.mock.calls[1]?.[0]).toBe(
      '/api/workspaces/w1/threads/t1/messages?before=5&limit=100',
    )
    expect(wrapper.text()).toContain('older')
  })

  it('loads newer messages when scrolled to the bottom', async () => {
    mocks.apiFetch.mockResolvedValueOnce(
      page([message({ id: 'm1', sequenceNumber: 1 })], {
        oldestSequenceNumber: 1,
        newestSequenceNumber: 1,
        hasMoreAfter: true,
      }),
    )
    mocks.apiFetch.mockResolvedValueOnce(
      page([message({ id: 'm2', content: 'newer', sequenceNumber: 2 })], {
        oldestSequenceNumber: 2,
        newestSequenceNumber: 2,
        hasMoreBefore: true,
        hasMoreAfter: false,
      }),
    )

    const wrapper = mountContainer()
    await flushPromises()

    await wrapper.get('[data-testid="message-scroller"]').trigger('scroll')
    await flushPromises()

    expect(mocks.apiFetch.mock.calls[1]?.[0]).toBe(
      '/api/workspaces/w1/threads/t1/messages?after=1&limit=100',
    )
    expect(wrapper.text()).toContain('newer')
  })

  it('reloads when the selected thread changes', async () => {
    mocks.apiFetch
      .mockResolvedValueOnce(page([message({ id: 'm1', content: 'first thread' })]))
      .mockResolvedValueOnce(
        page([message({ id: 'm2', threadId: 't2', content: 'second thread' })]),
      )

    const wrapper = mountContainer()
    await flushPromises()
    expect(wrapper.text()).toContain('first thread')

    await wrapper.setProps({ threadId: 't2' })
    await flushPromises()

    expect(mocks.apiFetch.mock.calls[1]?.[0]).toBe(
      '/api/workspaces/w1/threads/t2/messages?limit=100',
    )
    expect(wrapper.text()).toContain('second thread')
    expect(wrapper.text()).not.toContain('first thread')
  })

  it('posts optimistically and collapses the ack into one message', async () => {
    const created = message({ id: 'm2', content: 'hi there', sequenceNumber: 1, userId: 'me' })

    mocks.apiFetch.mockResolvedValueOnce(page([]))
    mocks.apiFetch.mockResolvedValueOnce({ ...created, messages: [created] })

    const wrapper = mountContainer()
    await flushPromises()

    wrapper
      .findComponent(ThreadMessageComposer)
      .vm.$emit('submit', { content: 'hi there', inviteUserIds: ['joe'] })
    await flushPromises()

    expect(wrapper.text()).toContain('hi there')
    expect(wrapper.findAllComponents(ThreadMessageCard)).toHaveLength(1)

    const postCall = mocks.apiFetch.mock.calls[1]
    expect(postCall?.[0]).toBe('/api/workspaces/w1/threads/t1/messages')

    const options = postCall?.[1] as RequestInit | undefined
    const body = JSON.parse(String(options?.body))
    expect(body).toMatchObject({ content: 'hi there', inviteUserIds: ['joe'] })
    expect(typeof body.idempotencyKey).toBe('string')
  })

  it('asks the API to post to the workspace/thread in the URL', async () => {
    mocks.apiFetch.mockResolvedValueOnce(page([]))
    mocks.apiFetch.mockResolvedValueOnce({ ...message(), messages: [] })

    const wrapper = mountContainer()
    await flushPromises()

    wrapper
      .findComponent(ThreadMessageComposer)
      .vm.$emit('submit', { content: 'hi', inviteUserIds: [] })
    await flushPromises()

    expect(mocks.apiFetch.mock.calls[1]?.[1]).toMatchObject({ method: 'POST' })
  })

  it('drops the optimistic message and shows the server error', async () => {
    mocks.apiFetch.mockResolvedValueOnce(page([]))
    mocks.apiFetch.mockRejectedValueOnce(new Error("Content can't be blank"))

    const wrapper = mountContainer()
    await flushPromises()

    wrapper
      .findComponent(ThreadMessageComposer)
      .vm.$emit('submit', { content: 'x', inviteUserIds: [] })
    await flushPromises()

    expect(wrapper.text()).toContain("Content can't be blank")
    expect(wrapper.findAllComponents(ThreadMessageCard)).toHaveLength(0)
  })

  it('renders invitation messages as system rows', async () => {
    mocks.apiFetch.mockResolvedValueOnce(
      page([
        message({
          id: 'invite',
          kind: 'thread_invite',
          metadata: { invitedUserId: 'joe', invitedByUserId: 'other' },
          content: 'Other Person invited Joe Smith to this thread',
        }),
      ]),
    )

    const wrapper = mountContainer()
    await flushPromises()

    expect(wrapper.text()).toContain('Other Person invited Joe Smith to this thread')
    expect(wrapper.findComponent(ThreadMessageCard).exists()).toBe(false)
  })

  it('unsubscribes from the shared channel on unmount', async () => {
    const unsubscribe = vi.fn<() => void>()
    mocks.onUserEvent.mockReturnValue(unsubscribe)
    mocks.apiFetch.mockResolvedValueOnce(page([]))

    const wrapper = mountContainer()
    await flushPromises()
    wrapper.unmount()

    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })
})
