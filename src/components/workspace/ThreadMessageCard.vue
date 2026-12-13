<template>
  <div
    v-if="user"
    class="message-container flex w-full gap-3 p-2 rounded-2xl border border-transparent hover:bg-gray-50!"
  >
    <Avatar class="size-12">
      <AvatarImage :src="user.avatarUrl" :alt="`@${user.handle}`" />
      <AvatarFallback>{{ user.handle[0] }}</AvatarFallback>
    </Avatar>

    <div class="message-details flex flex-col gap-1 w-full">
      <div class="message-header flex justify-between">
        <div class="sender-name-and-time flex gap-3">
          <div class="sender-name font-semibold">{{ senderName }}</div>
          <div class="time text-xs font-light text-gray-600 pt-1">{{ formattedTimestamp }}</div>
        </div>
        <Button variant="ghost" class="rounded-full" size="xs">
          <Ellipsis />
        </Button>
      </div>

      <MarkdownContent :content="message.content" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { ThreadMessage } from '@/types/workspace'
import { useUserStore } from '@/stores/user'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import MarkdownContent from '@/components/workspace/MarkdownContent.vue'
import { Ellipsis } from '@lucide/vue'
import { formatTimestamp } from '@/lib/utils'

const { message } = defineProps<{ message: ThreadMessage }>()
const userStore = useUserStore()

const user = computed(() => userStore.user(message.userId))
const formattedTimestamp = computed(() => formatTimestamp(message.updatedAt, { weekday: true }))

const senderName = computed(() => {
  const currentUser = user.value
  if (!currentUser) return ''
  if (!currentUser.firstName) return `@${currentUser.handle}`

  const lastInitial = currentUser.lastName[0]
  return lastInitial ? `${currentUser.firstName} ${lastInitial}` : currentUser.firstName
})
</script>
