<template>
  <div
    v-if="thread"
    class="flex p-2 pb-4 rounded-2xl border border-transparent hover:bg-gray-50!"
  >
    <div class="flex gap-0.5 min-w-44 items-center">
      <div
        class="*:data-[slot=avatar]:ring-background flex -space-x-2 *:data-[slot=avatar]:ring-2 pl-2"
        :class="{ 'grayscale opacity-70': muted }"
      >
        <Avatar v-for="avatar in avatars" :key="avatar.handle" class="size-12">
          <AvatarImage :src="avatar.avatarUrl ?? ''" :alt="`@${avatar.handle}`" />
          <AvatarFallback>{{ avatar.handle[0] }}</AvatarFallback>
        </Avatar>
      </div>
      <Badge v-if="plusN > 0" class="rounded-full px-1 font-mono tabular-nums" variant="outline">
        {{ `+${plusN}` }}
      </Badge>
    </div>
    <div class="flex flex-col gap-1 w-full overflow-x-hidden">
      <div class="flex flex-1 justify-between">
        <div class="flex gap-2 overflow-hidden">
          <Badge v-if="thread.isPrivate" variant="destructive"> Private </Badge>
          <div class="text-ellipsis text-nowrap overflow-hidden font-semibold">
            {{ thread.name }}
          </div>
        </div>
        <div class="text-sm shrink-0 pr-2" :class="{ 'text-neutral-400': muted }">
          {{ formattedTimestamp }}
        </div>
      </div>
      <div
        class="text-ellipsis overflow-hidden text-nowrap"
        :class="muted ? 'text-neutral-500' : 'text-neutral-700'"
      >
        {{ previewMessage }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useSocketStore } from '@/stores/socket'
import { useUserStore } from '@/stores/user'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { ThreadSummary } from '@/types/workspace'
import type { User } from '@/types/workspace'
import { formatTimestamp } from '@/lib/utils'
import { renderPreview } from '@/lib/markdown'

const socketStore = useSocketStore()
const userStore = useUserStore()
const { threadSummary, muted = false } = defineProps<{
  threadSummary: ThreadSummary
  /** Visually de-emphasize the card for inactive/archived threads. */
  muted?: boolean
}>()

type AvatarInfo = {
  avatarUrl: string
  handle: string
}

const thread = computed(() => threadSummary.thread)

const members = computed<User[]>(() => {
  return Array.from(threadSummary.threadMembers.values())
    .map((member) => userStore.user(member.userId))
    .filter((user): user is User => user !== undefined)
})

const avatars = computed<AvatarInfo[]>(() => {
  return members.value
    .filter((user) => user.id !== socketStore.userId)
    .map(({ avatarUrl, handle }) => ({ avatarUrl, handle }))
    .slice(0, 3)
})

const plusN = computed(() => members.value.length - avatars.value.length)

const formattedTimestamp = computed(() => {
  const currentThread = thread.value
  if (!currentThread) return ''

  return formatTimestamp(threadSummary.latestMessage?.updatedAt ?? currentThread.updatedAt)
})

const previewMessage = computed<string>(() => {
  const message = threadSummary.latestMessage

  if (!message) return ''

  // Strip markdown and mention tokens; a preview should read as plain text.
  // Do not prefix the author: `@handle:` can be mistaken for a mention.
  return renderPreview(message.content)
})
</script>
