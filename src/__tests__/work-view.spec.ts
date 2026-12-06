import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { ThreadSummaryResponse } from '@/types/workspace'

const mocks = vi.hoisted(() => ({
  onUserEvent: vi.fn<(event: string, callback: unknown) => () => void>(),
  joinUserChannel: vi.fn<() => unknown>(),
  apiFetch: vi.fn<(endpoint: string, options?: RequestInit) => Promise<unknown>>(),
}))

vi.mock('@/stores/socket', () => ({
  useSocketStore: () => ({
    workspaceId: 'workspace-1',
    userId: 'user-1',
    joinUserChannel: mocks.joinUserChannel,
    onUserEvent: mocks.onUserEvent,
  }),
}))

vi.mock('@/api/client', () => ({
  apiFetch: mocks.apiFetch,
}))

import WorkView from '@/views/workspace/WorkView.vue'

function mountWorkView() {
  return mount(WorkView, {
    global: {
      stubs: {
        WorkToolbar: true,
        ThreadSummaryCard: true,
        OldThreadCover: true,
        ThreadMessageContainer: true,
      },
    },
  })
}

function activeThreadSummary(): ThreadSummaryResponse {
  const now = new Date('2026-01-01T00:00:00Z')

  return {
    thread: {
      id: 'thread-1',
      name: 'Project',
      isPrivate: false,
      messageCount: 1,
      isDeleted: false,
      lastMessageAt: now,
      insertedAt: now,
      updatedAt: now,
    },
    threadMembers: [],
    watermark: {
      threadId: 'thread-1',
      sequenceNumber: 0,
      updatedAt: null,
    },
    latestMessage: null,
  }
}

describe('WorkView', () => {
  beforeEach(() => {
    localStorage.clear()
    mocks.apiFetch.mockReset()
    mocks.onUserEvent.mockReset()
    mocks.onUserEvent.mockReturnValue(() => {})
    mocks.joinUserChannel.mockReset()
  })

  it('celebrates when there are no active thread summaries', async () => {
    mocks.apiFetch.mockResolvedValue({ threadSummaries: [] })

    const wrapper = mountWorkView()
    await flushPromises()

    expect(wrapper.text()).toContain("All's quiet on the work front")
  })

  it('keeps the empty state hidden while an active thread exists', async () => {
    mocks.apiFetch.mockResolvedValue({ threadSummaries: [activeThreadSummary()] })

    const wrapper = mountWorkView()
    await flushPromises()

    expect(wrapper.text()).not.toContain("All's quiet on the work front")
  })

  it('binds every user-channel event and joins the shared channel once', async () => {
    mocks.apiFetch.mockResolvedValue({ threadSummaries: [] })

    mountWorkView()
    await flushPromises()

    expect(mocks.onUserEvent.mock.calls.map(([event]) => event)).toEqual([
      'thread',
      'inbound-zap',
      'thread-member',
      'watermark',
      'latest-thread-message',
    ])
    expect(mocks.joinUserChannel).toHaveBeenCalledTimes(1)
  })

  it('unbinds its handlers when unmounted', async () => {
    mocks.apiFetch.mockResolvedValue({ threadSummaries: [] })
    const unsubscribe = vi.fn<() => void>()
    mocks.onUserEvent.mockReturnValue(unsubscribe)

    const wrapper = mountWorkView()
    await flushPromises()
    wrapper.unmount()

    expect(unsubscribe).toHaveBeenCalledTimes(5)
  })
})
