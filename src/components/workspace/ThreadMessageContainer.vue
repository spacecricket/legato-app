<template>
  <div class="flex w-full flex-1 flex-col">
    <div ref="scroller" class="w-full flex-1 min-h-0 overflow-y-auto">
      <div
        v-for="message in messages"
        :key="message.id"
        class="w-full p-1"
        :class="{ 'opacity-60': message.id.startsWith(PENDING_ID_PREFIX) }"
      >
        <ThreadSystemMessage v-if="isSystemMessage(message)" :message="message" />
        <ThreadMessageCard v-else :message="message" />
      </div>
    </div>

    <ThreadMessageComposer
      ref="composer"
      :member-ids="memberIds"
      :sending="sending"
      :error="sendError"
      @submit="send"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useSocketStore } from '@/stores/socket'
import type {
  PendingThreadMessage,
  PostMessageRequest,
  PostMessageResponse,
  ThreadMessage,
} from '@/types/workspace'
import { apiFetch } from '@/api/client'
import ThreadMessageCard from '@/components/workspace/ThreadMessageCard.vue'
import ThreadMessageComposer from '@/components/workspace/ThreadMessageComposer.vue'
import ThreadSystemMessage from '@/components/workspace/ThreadSystemMessage.vue'

const PENDING_ID_PREFIX = 'pending:'

const props = defineProps<{
  threadId: string
  memberIds: string[]
}>()

const socketStore = useSocketStore()

const messageMap = reactive(new Map<string /* thread message id */, ThreadMessage>())
const pendingMessages = reactive(new Map<string /* idempotency key */, PendingThreadMessage>())
const composer = ref<InstanceType<typeof ThreadMessageComposer>>()

const sending = ref(false)
const sendError = ref<string | null>(null)

const scroller = ref<HTMLElement>()

let unsubscribe: (() => void) | undefined

const STICKY_THRESHOLD_PX = 80

function isSystemMessage(message: ThreadMessage) {
  return message.kind !== 'user_message'
}

async function scrollToBottom() {
  await nextTick()
  const el = scroller.value
  if (el) el.scrollTop = el.scrollHeight
}

function isNearBottom() {
  const el = scroller.value
  if (!el) return true

  return el.scrollHeight - el.scrollTop - el.clientHeight < STICKY_THRESHOLD_PX
}

function bySequence(a: ThreadMessage, b: ThreadMessage) {
  return a.sequenceNumber - b.sequenceNumber
}

// Pending messages have no server id or sequence number yet; shape them like a
// thread message so the same card renders both.
function asThreadMessage(message: PendingThreadMessage): ThreadMessage {
  return {
    id: `${PENDING_ID_PREFIX}${message.idempotencyKey}`,
    workspaceId: '',
    version: 1,
    threadId: message.threadId,
    userId: message.userId,
    content: message.content,
    contentFormatVersion: 2,
    kind: 'user_message',
    metadata: {},
    idempotencyKey: message.idempotencyKey,
    sequenceNumber: Number.MAX_SAFE_INTEGER,
    isDeleted: false,
    insertedBy: null,
    updatedBy: null,
    insertedAt: message.insertedAt,
    updatedAt: message.insertedAt,
  }
}

const messages = computed<ThreadMessage[]>(() => {
  const settled = Array.from(messageMap.values()).sort(bySequence)
  const pending = Array.from(pendingMessages.values())
    .sort((a, b) => a.insertedAt.getTime() - b.insertedAt.getTime())
    .map(asThreadMessage)

  return [...settled, ...pending]
})

// Follow new messages only when the reader is already at the bottom.
watch(
  () => messages.value.length,
  () => {
    const stick = isNearBottom()
    void nextTick(() => {
      const el = scroller.value
      if (stick && el) el.scrollTop = el.scrollHeight
    })
  },
)

// Server messages are authoritative and messages are not editable yet, so the
// latest copy wins. This collapses the POST response and the socket broadcast
// of the same message, and clears the optimistic copy through the idempotency
// key.
function setMessage(message: ThreadMessage) {
  messageMap.set(message.id, message)
  if (message.idempotencyKey) pendingMessages.delete(message.idempotencyKey)
}

async function send(payload: { content: string; inviteUserIds: string[] }) {
  const userId = socketStore.userId
  const workspaceId = socketStore.workspaceId
  if (!userId || !workspaceId) return

  const idempotencyKey = crypto.randomUUID()

  pendingMessages.set(idempotencyKey, {
    pending: true,
    idempotencyKey,
    threadId: props.threadId,
    userId,
    content: payload.content,
    insertedAt: new Date(),
  })
  sending.value = true
  sendError.value = null
  void scrollToBottom()

  try {
    const response = await apiFetch<PostMessageResponse>(
      `/api/workspaces/${workspaceId}/threads/${props.threadId}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({
          content: payload.content,
          idempotencyKey,
          inviteUserIds: payload.inviteUserIds,
        } satisfies PostMessageRequest),
      },
    )

    // The response carries every message written by the post (invites first).
    response.messages.forEach(setMessage)
    pendingMessages.delete(idempotencyKey)
    composer.value?.reset()
  } catch (error) {
    pendingMessages.delete(idempotencyKey)
    sendError.value = error instanceof Error ? error.message : 'Could not send message'
  } finally {
    sending.value = false
  }
}

onMounted(async () => {
  // Bind before joining so no event is missed between join and subscription.
  unsubscribe = socketStore.onUserEvent<ThreadMessage>('thread-message', (message) => {
    // The topic is shared by every thread, so ignore other threads' messages.
    if (message.threadId !== props.threadId) return
    setMessage(message)
  })

  socketStore.joinUserChannel()

  const existing = await apiFetch<ThreadMessage[]>(
    `/api/workspaces/${socketStore.workspaceId}/threads/${props.threadId}/messages`,
  )
  existing.forEach(setMessage)
  await scrollToBottom()
})

onUnmounted(() => {
  // The channel is shared; only drop this component's binding.
  unsubscribe?.()
})
</script>
