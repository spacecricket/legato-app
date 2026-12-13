import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { Channel } from 'phoenix'
import { useSocketStore } from '@/stores/socket'

type TriggerableChannel = Channel & {
  trigger: (event: string, payload: unknown) => void
}

vi.mock('@/api/client', () => ({
  apiFetch: vi.fn<(endpoint: string) => Promise<unknown>>((endpoint) => {
    if (endpoint.startsWith('/api/sign-in/token')) {
      return Promise.resolve({ token: 'test-token', workspaceId: 'w1', userId: 'u1' })
    }
    if (endpoint.includes('/users')) return Promise.resolve([])
    return Promise.resolve({ id: 'w1' })
  }),
}))

class FakeWebSocket {
  static instances: FakeWebSocket[] = []

  readyState = 0 // CONNECTING
  binaryType = 'arraybuffer'
  timeout = 0
  sent: string[] = []
  onopen: (() => void) | null = null
  onerror: ((error: unknown) => void) | null = null
  onmessage: ((event: unknown) => void) | null = null
  onclose: ((event: CloseEvent) => void) | null = null

  constructor(
    readonly url: string,
    readonly protocols?: string[],
  ) {
    FakeWebSocket.instances.push(this)
  }

  send(data: string) {
    this.sent.push(data)
  }

  close() {
    if (this.readyState === 3) return
    this.readyState = 3
    this.onclose?.({ code: 1000, wasClean: true } as CloseEvent)
  }

  open() {
    this.readyState = 1
    this.onopen?.()
  }
}

describe('useSocketStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    FakeWebSocket.instances = []
    vi.stubGlobal('WebSocket', FakeWebSocket as unknown as typeof WebSocket)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('resolves connect() once the transport opens', async () => {
    const store = useSocketStore()

    const connected = store.connect('acme')

    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1))
    FakeWebSocket.instances[0]!.open()

    // With a deep reactive Socket (ref instead of shallowRef), phoenix.js never
    // recognises the connection as open and this promise never settles.
    await expect(connected).resolves.toBeUndefined()
    expect(store.connectionState).toBe('connected')
    expect(store.isConnected).toBe(true)
    expect(store.workspaceSlug).toBe('acme')
  })

  async function connectStore() {
    const store = useSocketStore()

    const connected = store.connect('acme')
    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1))

    const socket = FakeWebSocket.instances[0]
    if (!socket) throw new Error('socket was not created')
    socket.open()

    await connected

    return { store, socket }
  }

  it('joins the shared user channel exactly once', async () => {
    const { store, socket } = await connectStore()

    const channel = store.joinUserChannel()
    expect(channel).not.toBeNull()
    expect(store.joinUserChannel()).toBe(channel)

    const joinFrames = socket.sent.filter((frame) => frame.includes('phx_join'))
    expect(joinFrames).toHaveLength(1)
  })

  it('delivers user channel events and unsubscribes', async () => {
    const { store } = await connectStore()

    const channel = store.joinUserChannel() as TriggerableChannel | null
    if (!channel) throw new Error('channel was not created')

    const callback = vi.fn<(payload: unknown) => void>()
    const unsubscribe = store.onUserEvent('thread-message', callback)

    channel.trigger('thread-message', { id: 'm1' })
    expect(callback).toHaveBeenCalledTimes(1)
    expect(callback.mock.calls[0]?.[0]).toEqual({ id: 'm1' })

    unsubscribe()
    channel.trigger('thread-message', { id: 'm2' })
    expect(callback).toHaveBeenCalledTimes(1)
  })

  it('revives ISO date fields in user channel payloads', async () => {
    const { store } = await connectStore()

    const channel = store.joinUserChannel() as TriggerableChannel | null
    if (!channel) throw new Error('channel was not created')

    const callback = vi.fn<(payload: { updatedAt: Date }) => void>()
    store.onUserEvent('thread', callback)

    channel.trigger('thread', { id: 't1', updatedAt: '2026-01-01T00:00:00.000Z' })

    const payload = callback.mock.calls[0]?.[0]
    expect(payload?.updatedAt).toBeInstanceOf(Date)
    expect(payload?.updatedAt.getTime()).toBe(Date.parse('2026-01-01T00:00:00.000Z'))
  })

  it('does nothing before the socket connects', () => {
    const store = useSocketStore()
    const unsubscribe = store.onUserEvent('thread', vi.fn<(payload: unknown) => void>())

    expect(store.joinUserChannel()).toBeNull()
    expect(() => unsubscribe()).not.toThrow()
  })
})
