<template>
  <div class="flex items-center justify-center gap-2 py-1 text-xs text-muted-foreground">
    <span class="text-center">{{ text }}</span>
    <span class="shrink-0">{{ formattedTimestamp }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { ThreadMessage } from '@/types/workspace'
import { useUserStore } from '@/stores/user'
import { displayName } from '@/lib/mentions'
import { formatTimestamp } from '@/lib/utils'

const { message } = defineProps<{ message: ThreadMessage }>()
const userStore = useUserStore()

// System rows are rendered from `kind` + `metadata`; `content` is the
// server-generated fallback when a referenced user is missing locally.
const text = computed(() => {
  const invitedUserId = message.metadata.invitedUserId
  const invitedByUserId = message.metadata.invitedByUserId

  if (message.kind === 'thread_invite' && invitedUserId && invitedByUserId) {
    const invited = userStore.user(invitedUserId)
    const inviter = userStore.user(invitedByUserId)

    if (invited && inviter) {
      return `${displayName(inviter)} invited ${displayName(invited)} to this thread`
    }
  }

  return message.content
})

const formattedTimestamp = computed(() => formatTimestamp(message.insertedAt))
</script>
