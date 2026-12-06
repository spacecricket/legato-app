import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import { Socket, Channel } from 'phoenix'
import { apiFetch } from '@/api/client'
import { useUserStore } from '@/stores/user'
import { useWorkspaceStore } from '@/stores/workspace'

interface TokenResponse {
  token: string
  workspaceId: string
  userId: string
}

export const useSocketStore = defineStore('socket', () => {
  // the Socket must not be made reactive: phoenix.js compares its connection
  // objects by identity, which a Vue proxy breaks
  const socket = shallowRef<Socket>()
  const connectionState = ref<'disconnected' | 'connecting' | 'connected'>('disconnected')
  const isConnected = computed(() => connectionState.value === 'connected')

  const workspaceSlug = ref<string>()
  const workspaceId = ref<string>()
  const userId = ref<string>()

  // Every component that needs `user:<id>` events shares this channel, so the
  // topic is joined once per connection instead of once per subscriber.
  const userChannel = shallowRef<Channel>()
  const joinedUserChannel = shallowRef<Channel>()

  const connect = async (workspaceSlug_: string): Promise<void> => {
    const query = new URLSearchParams({ workspaceSlug: workspaceSlug_ }).toString()
    const {
      token,
      workspaceId: workspaceId_,
      userId: userId_,
    } = await apiFetch<TokenResponse>(`/api/sign-in/token?${query}`)

    // A reconnect starts from a fresh socket, so drop the old channel with it.
    userChannel.value = undefined
    joinedUserChannel.value = undefined

    // instantiate stores before connecting
    useUserStore()
    useWorkspaceStore()

    const socketUrl = import.meta.env.VITE_PHOENIX_SOCKET_URL
    socket.value = new Socket(socketUrl, { params: { token } })

    // Allows the caller to act upon success/failure
    return new Promise((resolve, reject) => {
      if (!socket.value) {
        reject('error - socket ref not initialized')
      } else {
        socket.value.onOpen(() => {
          connectionState.value = 'connected'
          workspaceSlug.value = workspaceSlug_
          workspaceId.value = workspaceId_
          userId.value = userId_
          console.log('socket connected')
          resolve()
        })

        socket.value.onClose(() => {
          connectionState.value = 'disconnected'
          workspaceSlug.value = undefined
          workspaceId.value = undefined
          userId.value = undefined
          userChannel.value = undefined
          joinedUserChannel.value = undefined
          console.log('socket connection closed')
          reject('error')
        })

        socket.value.onError(() => {
          connectionState.value = 'connecting'
        })
        socket.value.connect()
      }
    })
  }

  function ensureUserChannel(): Channel | null {
    if (!socket.value || !userId.value) return null

    if (!userChannel.value) {
      userChannel.value = socket.value.channel(`user:${userId.value}`, {})
    }

    return userChannel.value
  }

  /**
   * Joins the shared `user:<id>` channel. Safe to call from every component:
   * the channel is only joined once per connection.
   */
  function joinUserChannel(): Channel | null {
    const channel = ensureUserChannel()
    if (!channel || joinedUserChannel.value === channel) return channel

    joinedUserChannel.value = channel

    channel
      .join()
      .receive('ok', () => console.log('Attached to channel user.'))
      .receive('error', (reason) => {
        console.error('Failed to attach to user channel:', reason)
        if (joinedUserChannel.value === channel) joinedUserChannel.value = undefined
      })
      .receive('timeout', () => {
        console.error('Timed out attaching to user channel')
        if (joinedUserChannel.value === channel) joinedUserChannel.value = undefined
      })

    return channel
  }

  /**
   * Subscribes to an event on the shared user channel and returns an
   * unsubscribe function. No-op until the socket is connected.
   */
  function onUserEvent<Payload = unknown>(
    event: string,
    callback: (payload: Payload) => void,
  ): () => void {
    const channel = ensureUserChannel()
    if (!channel) return () => {}

    const ref = channel.on(event, callback)

    return () => channel.off(event, ref)
  }

  return {
    // state
    socket,
    connectionState,
    workspaceSlug,
    workspaceId,
    userId,
    // getters
    isConnected,
    // actions
    connect,
    joinUserChannel,
    onUserEvent,
  }
})
