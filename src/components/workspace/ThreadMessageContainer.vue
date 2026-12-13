<template>
  <div class="flex w-full flex-1 min-h-0 flex-col">
    <div
      ref="scroller"
      data-testid="message-scroller"
      class="w-full flex-1 min-h-0 overflow-y-auto"
      @scroll="onScroll"
    >
      <div v-if="loadingOlder" class="w-full p-2 text-center text-sm text-neutral-400">
        Loading earlier messages…
      </div>
      <div
        v-for="message in messages"
        :key="message.id"
        class="w-full p-1"
        :class="{ 'opacity-60': message.id.startsWith(PENDING_ID_PREFIX) }"
        :data-sequence="message.sequenceNumber"
      >
        <ThreadSystemMessage v-if="isSystemMessage(message)" :message="message" />
        <ThreadMessageCard v-else :message="message" />
      </div>
      <div v-if="loadingNewer" class="w-full p-2 text-center text-sm text-neutral-400">
        Loading newer messages…
      </div>
    </div>

    <ThreadMessageComposer
      ref="composer"
      class="shrink-0"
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
  GetMessagesResponse,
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
const PAGE_SIZE = 100
const STICKY_THRESHOLD_PX = 80
const LOAD_MORE_THRESHOLD_PX = 200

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

const oldestSequence = ref<number | null>(null)
const newestSequence = ref<number | null>(null)
const lastReadSequence = ref<number | null>(null)
const hasMoreBefore = ref(false)
const hasMoreAfter = ref(false)
const loadingOlder = ref(false)
const loadingNewer = ref(false)

let unsubscribe: (() => void) | undefined

// Bumped whenever the visible thread changes so responses for a previous thread
// can never be merged into the new one.
let loadToken = 0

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

// Follow new messages only when the reader is already at the bottom. Prepending
// older messages keeps the reader near the top, so it does not trigger this.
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

// Keep the paging bounds in sync with messages that arrive outside a page
// response (socket broadcasts and POST replies). A jump in sequence numbers
// means the reader is missing messages, so newer pages remain available.
function trackBounds(message: ThreadMessage) {
  if (oldestSequence.value === null || message.sequenceNumber < oldestSequence.value) {
    oldestSequence.value = message.sequenceNumber
  }

  if (newestSequence.value === null) {
    newestSequence.value = message.sequenceNumber
    return
  }

  if (message.sequenceNumber > newestSequence.value) {
    if (message.sequenceNumber > newestSequence.value + 1) {
      hasMoreAfter.value = true
    }
    newestSequence.value = message.sequenceNumber
  }
}

type PageDirection = 'initial' | 'before' | 'after'

function mergePage(page: GetMessagesResponse, direction: PageDirection) {
  page.messages.forEach((message) => {
    setMessage(message)
    trackBounds(message)
  })

  if (direction === 'initial') {
    lastReadSequence.value = page.lastReadSequenceNumber
  }

  // The queried direction is authoritative for its own flag; the other side can
  // only gain more messages.
  if (direction === 'before') {
    hasMoreBefore.value = page.hasMoreBefore
  } else {
    hasMoreBefore.value = hasMoreBefore.value || page.hasMoreBefore
  }

  if (direction === 'after') {
    hasMoreAfter.value = page.hasMoreAfter
  } else {
    hasMoreAfter.value = hasMoreAfter.value || page.hasMoreAfter
  }
}

function messagesUrl(params?: Record<string, string | number>) {
  const base = `/api/workspaces/${socketStore.workspaceId}/threads/${props.threadId}/messages`
  if (!params) return base

  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => search.set(key, String(value)))

  const query = search.toString()
  return query ? `${base}?${query}` : base
}

async function loadInitial() {
  const token = loadToken
  const page = await apiFetch<GetMessagesResponse>(messagesUrl({ limit: PAGE_SIZE }))
  if (token !== loadToken) return

  mergePage(page, 'initial')
  await scrollToLastRead()
}

async function loadOlder() {
  if (loadingOlder.value || !hasMoreBefore.value || oldestSequence.value === null) return

  const token = loadToken
  const before = oldestSequence.value
  const el = scroller.value
  const previousHeight = el?.scrollHeight ?? 0
  const previousTop = el?.scrollTop ?? 0

  loadingOlder.value = true
  try {
    const page = await apiFetch<GetMessagesResponse>(messagesUrl({ before, limit: PAGE_SIZE }))
    if (token !== loadToken) return

    mergePage(page, 'before')

    // Prepend without jumping: hold the reader's current position by offsetting
    // the height that the older messages added above it.
    await nextTick()
    if (el) el.scrollTop = previousTop + (el.scrollHeight - previousHeight)
  } finally {
    if (token === loadToken) loadingOlder.value = false
  }
}

async function loadNewer() {
  if (loadingNewer.value || !hasMoreAfter.value || newestSequence.value === null) return

  const token = loadToken
  const after = newestSequence.value
  const stick = isNearBottom()

  loadingNewer.value = true
  try {
    const page = await apiFetch<GetMessagesResponse>(messagesUrl({ after, limit: PAGE_SIZE }))
    if (token !== loadToken) return

    mergePage(page, 'after')
    if (stick) await scrollToBottom()
  } finally {
    if (token === loadToken) loadingNewer.value = false
  }
}

function onScroll() {
  const el = scroller.value
  if (!el) return

  if (el.scrollTop <= LOAD_MORE_THRESHOLD_PX) void loadOlder()

  const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
  if (distanceFromBottom <= LOAD_MORE_THRESHOLD_PX) void loadNewer()
}

// Members resume twenty messages before their watermark server-side, so anchor
// the viewport on that last-read message. Readers without a watermark get the
// tail of the thread and start at the bottom.
async function scrollToLastRead() {
  await nextTick()
  const el = scroller.value
  if (!el) return

  const target = lastReadSequence.value
  if (target === null) {
    el.scrollTop = el.scrollHeight
    return
  }

  const node = el.querySelector<HTMLElement>(`[data-sequence="${target}"]`)
  if (!node) {
    // The last-read message is outside the loaded window; the window starts
    // before it, so show its beginning.
    el.scrollTop = 0
    return
  }

  const elRect = el.getBoundingClientRect()
  const nodeRect = node.getBoundingClientRect()
  const nodeTop = nodeRect.top - elRect.top + el.scrollTop
  el.scrollTop = Math.max(0, nodeTop - Math.max(0, el.clientHeight - nodeRect.height))
}

function onThreadMessage(message: ThreadMessage) {
  // The topic is shared by every thread, so ignore other threads' messages.
  if (message.threadId !== props.threadId) return
  setMessage(message)
  trackBounds(message)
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
    const response = await apiFetch<PostMessageResponse>(messagesUrl(), {
      method: 'POST',
      body: JSON.stringify({
        content: payload.content,
        idempotencyKey,
        inviteUserIds: payload.inviteUserIds,
      } satisfies PostMessageRequest),
    })

    // The response carries every message written by the post (invites first).
    response.messages.forEach((message) => {
      setMessage(message)
      trackBounds(message)
    })
    pendingMessages.delete(idempotencyKey)
    composer.value?.reset()
  } catch (error) {
    pendingMessages.delete(idempotencyKey)
    sendError.value = error instanceof Error ? error.message : 'Could not send message'
  } finally {
    sending.value = false
  }
}

function resetThreadState() {
  loadToken += 1
  messageMap.clear()
  pendingMessages.clear()
  sendError.value = null
  oldestSequence.value = null
  newestSequence.value = null
  lastReadSequence.value = null
  hasMoreBefore.value = false
  hasMoreAfter.value = false
  loadingOlder.value = false
  loadingNewer.value = false
}

onMounted(async () => {
  // Bind before joining so no event is missed between join and subscription.
  unsubscribe = socketStore.onUserEvent<ThreadMessage>('thread-message', onThreadMessage)

  socketStore.joinUserChannel()

  await loadInitial()
})

onUnmounted(() => {
  // The channel is shared; only drop this component's binding.
  unsubscribe?.()
})

watch(
  () => props.threadId,
  async () => {
    resetThreadState()
    await loadInitial()
  },
)
</script>
