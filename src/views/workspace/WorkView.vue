<template>
  <!-- Inner Wrapper: must fill remaining space and allow shrinking -->
  <div class="w-full max-w-5xl flex-1 min-h-0 flex flex-col items-center">
    <WorkToolbar
      :is-thread-selected="selectedThreadId !== undefined"
      @back="selectedThreadId = undefined"
    />

    <!-- Inbox Items: fills remaining space inside the inner wrapper -->
    <div
      class="w-full shrink min-h-0 overflow-y-auto overflow-x-hidden"
      @scroll="onThreadListScroll"
    >
      <div v-if="!selectedThreadId" class="group">
        <div
          v-if="threadSummariesLoaded && activeThreadSummaries.length === 0"
          class="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center"
          role="status"
        >
          <div class="flex size-16 items-center justify-center rounded-full text-emerald-500">
            <ThumbsUp class="size-8" aria-hidden="true" />
          </div>
          <div>
            <p class="text-lg font-semibold text-neutral-800">All's quiet on the work front</p>
            <p class="mt-1 text-sm text-neutral-500">
              No active threads right now. Enjoy the calm.
            </p>
          </div>
        </div>
        <ThreadSummaryCard
          v-for="threadSummary in activeThreadSummaries"
          :key="threadSummary.thread.id"
          :thread-summary="threadSummary"
          @click.stop="selectedThreadId = threadSummary.thread.id"
          class="cursor-pointer"
        />
        <section
          v-if="showInactiveThreads"
          class="mt-3 border-t border-dashed border-neutral-200 pt-3"
          aria-label="Inactive threads"
        >
          <div class="px-3 pb-2">
            <Badge variant="secondary" class="font-medium text-neutral-500">Inactive</Badge>
          </div>
          <ThreadSummaryCard
            v-for="threadSummary in inactiveThreadSummaries"
            :key="threadSummary.thread.id"
            :thread-summary="threadSummary"
            muted
            @click.stop="selectedThreadId = threadSummary.thread.id"
            class="cursor-pointer"
          />
        </section>
      </div>
      <ThreadSummaryCard v-else :thread-summary="threadSummaryMap.get(selectedThreadId)!" />
    </div>

    <!-- Blanket: always pinned to the bottom -->
    <OldThreadCover v-if="!selectedThreadId" v-model:show-inactive-threads="showInactiveThreads" />
    <div
      v-else
      class="w-full flex-1 min-h-0 flex flex-col overflow-hidden border rounded-3xl border-gray-200 p-1 m-1 mb-4 items-center align-top"
    >
      <ThreadMessageContainer :thread-id="selectedThreadId" :member-ids="selectedThreadMemberIds" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, reactive, onMounted, onUnmounted, watch } from 'vue'
import { ThumbsUp } from '@lucide/vue'
import { useSocketStore } from '@/stores/socket'
import type {
  Thread,
  ThreadMember,
  ThreadMessage,
  ThreadSummaryResponse,
  Watermark,
  Zap,
} from '@/types/workspace'
import { ThreadSummary } from '@/types/workspace'
import { apiFetch } from '@/api/client'
import { useLocalStorage } from '@/composables/localStorage'
import { Badge } from '@/components/ui/badge'
import OldThreadCover from '@/components/workspace/OldThreadCover.vue'
import WorkToolbar from '@/components/workspace/WorkToolbar.vue'
import ThreadSummaryCard from '@/components/workspace/ThreadSummaryCard.vue'
import ThreadMessageContainer from '@/components/workspace/ThreadMessageContainer.vue'

const socketStore = useSocketStore()
const selectedThreadId = ref<string>()
const threadSummariesLoaded = ref(false)

const INACTIVE_TARGET = 50
const MAX_AUTO_PAGES = 10
const LOAD_MORE_THRESHOLD_PX = 200

const { data: showInactiveThreadsData, setData: persistShowInactiveThreads } = useLocalStorage(
  'showInactiveThreads',
  false,
)

const showInactiveThreads = computed<boolean>({
  get: () => showInactiveThreadsData.value,
  set: (value) => persistShowInactiveThreads(value),
})

let inactiveLoaded = false
const inactiveLoading = ref(false)
const nextInactiveCursor = ref<string | null>(null)

const threadSummaryMap = reactive(new Map<string /* threadId */, ThreadSummary>())

function getThreadSummary(threadId: string): ThreadSummary {
  const threadSummary = threadSummaryMap.get(threadId) ?? new ThreadSummary()
  threadSummaryMap.set(threadId, threadSummary)
  return threadSummary
}

function mergeThreadSummary(raw: ThreadSummaryResponse) {
  if (!raw.thread) return

  const threadSummary = getThreadSummary(raw.thread.id)
  threadSummary.setThread(raw.thread)
  raw.threadMembers.forEach((member) => threadSummary.setThreadMember(member))
  raw.inboundZaps?.forEach((zap) => threadSummary.setInboundZap(zap))
  if (raw.watermark) threadSummary.setWatermark(raw.watermark)
  if (raw.latestMessage) threadSummary.setLatestMessage(raw.latestMessage)
}

async function fetchActiveThreadSummaries() {
  const { threadSummaries } = await apiFetch<{ threadSummaries: ThreadSummaryResponse[] }>(
    `/api/workspaces/${socketStore.workspaceId}/users/${socketStore.userId}/active-thread-summaries`,
  )
  threadSummaries.forEach(mergeThreadSummary)
  threadSummariesLoaded.value = true
}

async function fetchInactiveThreadSummariesPage(cursor: string | null) {
  const params = new URLSearchParams()
  if (cursor) params.set('cursor', cursor)
  const query = params.toString()

  const { threadSummaries, nextCursor } = await apiFetch<{
    threadSummaries: ThreadSummaryResponse[]
    nextCursor: string | null
  }>(
    `/api/workspaces/${socketStore.workspaceId}/users/${socketStore.userId}/thread-summaries${query ? `?${query}` : ''}`,
  )

  threadSummaries.forEach(mergeThreadSummary)
  nextInactiveCursor.value = nextCursor
}

async function loadInactiveThreadSummaries() {
  if (inactiveLoaded || inactiveLoading.value) return

  inactiveLoading.value = true
  try {
    let pages = 0

    // The feed is activity-sorted and includes active threads, so keep paging
    // until we have enough inactive rows to show or we run out of pages.
    do {
      await fetchInactiveThreadSummariesPage(nextInactiveCursor.value)
      pages += 1
    } while (
      nextInactiveCursor.value !== null &&
      inactiveThreadSummaries.value.length < INACTIVE_TARGET &&
      pages < MAX_AUTO_PAGES
    )

    inactiveLoaded = true
  } finally {
    inactiveLoading.value = false
  }
}

async function loadMoreInactiveThreadSummaries() {
  if (inactiveLoading.value || nextInactiveCursor.value === null) return

  inactiveLoading.value = true
  try {
    await fetchInactiveThreadSummariesPage(nextInactiveCursor.value)
  } finally {
    inactiveLoading.value = false
  }
}

function onThreadListScroll(event: Event) {
  if (!showInactiveThreads.value) return

  const target = event.target as HTMLElement
  const distanceFromBottom = target.scrollHeight - target.scrollTop - target.clientHeight
  if (distanceFromBottom < LOAD_MORE_THRESHOLD_PX) {
    loadMoreInactiveThreadSummaries()
  }
}

const unsubscribers: Array<() => void> = []

// The socket payload carries the numeric watermark, so convert it: a member
// added by an invite needs a watermark for the thread to count as active.
function applyThreadMember(threadMember: ThreadMember) {
  const threadSummary = getThreadSummary(threadMember.threadId)
  threadSummary.setThreadMember(threadMember)
  threadSummary.setWatermark({
    threadId: threadMember.threadId,
    sequenceNumber: threadMember.watermark,
    updatedAt: threadMember.watermarkUpdatedAt ?? threadMember.updatedAt,
  })
}

onMounted(async () => {
  // Bind before joining so no event is missed between join and subscription.
  unsubscribers.push(
    socketStore.onUserEvent<Thread>('thread', (thread) => {
      getThreadSummary(thread.id).setThread(thread)
    }),
    socketStore.onUserEvent<Zap>('inbound-zap', (zap) => {
      getThreadSummary(zap.threadId).setInboundZap(zap)
    }),
    socketStore.onUserEvent<ThreadMember>('thread-member', applyThreadMember),
    socketStore.onUserEvent<Watermark>('watermark', (watermark) => {
      getThreadSummary(watermark.threadId).setWatermark(watermark)
    }),
    socketStore.onUserEvent<ThreadMessage>('latest-thread-message', (threadMessage) => {
      getThreadSummary(threadMessage.threadId).setLatestMessage(threadMessage)
    }),
  )

  socketStore.joinUserChannel()

  // get all active thread summaries
  await fetchActiveThreadSummaries()

  // get inactive thread summaries if the section is expanded
  if (showInactiveThreads.value) {
    await loadInactiveThreadSummaries()
  }
})

onUnmounted(() => {
  unsubscribers.forEach((unsubscribe) => unsubscribe())
})

watch(showInactiveThreads, (show) => {
  if (show) loadInactiveThreadSummaries()
})

type ThreadedThreadSummary = ThreadSummary & { thread: Thread }

function threadIsActive(threadSummary: ThreadSummary): boolean {
  if (!threadSummary.thread) return false
  if (threadSummary.inboundZaps.size > 0) return true

  return (
    threadSummary.watermark !== null &&
    threadSummary.watermark.sequenceNumber < threadSummary.thread.messageCount
  )
}

function compareThreadSummaries(a: ThreadedThreadSummary, b: ThreadedThreadSummary): number {
  const aTime = a.thread.lastMessageAt?.getTime() ?? -Infinity
  const bTime = b.thread.lastMessageAt?.getTime() ?? -Infinity
  if (aTime !== bTime) return bTime - aTime

  if (a.thread.id === b.thread.id) return 0
  return a.thread.id < b.thread.id ? 1 : -1
}

function sortThreadSummaries(summaries: ThreadedThreadSummary[]): ThreadedThreadSummary[] {
  return [...summaries].sort(compareThreadSummaries)
}

const selectedThreadMemberIds = computed<string[]>(() => {
  const threadId = selectedThreadId.value
  if (!threadId) return []

  const threadSummary = threadSummaryMap.get(threadId)
  if (!threadSummary) return []

  return Array.from(threadSummary.threadMembers.values())
    .filter((member) => !member.isDeleted)
    .map((member) => member.userId)
})

function summarizedThreads(
  predicate: (threadSummary: ThreadSummary) => boolean,
): ThreadedThreadSummary[] {
  return sortThreadSummaries(
    Array.from(threadSummaryMap.values()).filter(
      (threadSummary): threadSummary is ThreadedThreadSummary =>
        threadSummary.thread !== null && predicate(threadSummary),
    ),
  )
}

const activeThreadSummaries = computed(() => summarizedThreads(threadIsActive))
const inactiveThreadSummaries = computed(() =>
  summarizedThreads((summary) => !threadIsActive(summary)),
)
</script>
