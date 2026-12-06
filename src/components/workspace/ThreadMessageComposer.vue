<template>
  <div class="relative w-full">
    <div v-if="invitableUsers.length > 0" class="flex flex-wrap items-center gap-1 px-2 pb-1.5">
      <template v-for="user in invitableUsers" :key="user.id">
        <Badge v-if="invitedUserIds.has(user.id)" variant="secondary" class="gap-1">
          Inviting {{ displayName(user) }}
          <button
            type="button"
            class="opacity-60 hover:opacity-100"
            aria-label="Remove invite"
            @click="invitedUserIds.delete(user.id)"
          >
            <X class="size-3" />
          </button>
        </Badge>

        <Button
          v-else
          variant="outline"
          size="xs"
          class="rounded-full"
          :disabled="sending"
          @click="invitedUserIds.add(user.id)"
        >
          <UserPlus />
          Invite {{ displayName(user) }}
        </Button>
      </template>
    </div>

    <div
      v-if="isOpen"
      class="absolute bottom-full left-2 z-20 mb-1 w-80 overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-md"
    >
      <button
        v-for="(candidate, index) in suggestions"
        :key="candidate.id"
        type="button"
        class="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm"
        :class="index === activeIndex ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60'"
        @mousedown.prevent="selectSuggestion(candidate)"
      >
        <span class="truncate font-medium">{{ displayName(candidate) }}</span>
        <span class="shrink-0 text-xs text-muted-foreground">
          {{ memberIds.includes(candidate.id) ? `@${candidate.handle}` : 'Not in thread' }}
        </span>
      </button>
    </div>

    <div class="flex items-end gap-2 rounded-2xl border border-gray-200 bg-white p-2">
      <textarea
        ref="textareaRef"
        v-model="content"
        rows="1"
        :disabled="sending"
        placeholder="Message"
        class="max-h-48 min-h-9 w-full resize-none bg-transparent px-2 py-1.5 text-sm outline-none disabled:opacity-60"
        @input="onInput"
        @click="refresh"
        @keydown="onKeydown"
      />

      <Button
        size="icon-sm"
        class="rounded-full"
        :disabled="sending || content.trim() === ''"
        aria-label="Send message"
        @click="send"
      >
        <Send />
      </Button>
    </div>

    <p v-if="error" class="px-3 pt-1.5 text-xs text-destructive">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { Send, UserPlus, X } from '@lucide/vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useUserStore } from '@/stores/user'
import { useMentions } from '@/composables/useMentions'
import { displayName, mentionIds } from '@/lib/mentions'
import type { User } from '@/types/workspace'

const props = defineProps<{
  /** Users already in the thread. Mentioning anyone else offers an invite. */
  memberIds: string[]
  sending: boolean
  error: string | null
}>()

const emit = defineEmits<{
  submit: [payload: { content: string; inviteUserIds: string[] }]
}>()

const userStore = useUserStore()
const textareaRef = ref<HTMLTextAreaElement>()
const content = ref('')
const invitedUserIds = reactive(new Set<string>())

const {
  suggestions,
  activeIndex,
  isOpen,
  refresh,
  close,
  onKeydown: onMentionKeydown,
  selectSuggestion,
} = useMentions(textareaRef, () => Array.from(userStore.userMap.values()))

const currentMentionIds = computed(() => mentionIds(content.value))

const invitableUsers = computed<User[]>(() => {
  return currentMentionIds.value
    .filter((userId) => !props.memberIds.includes(userId))
    .map((userId) => userStore.user(userId))
    .filter((user): user is User => user !== undefined)
})

// Editing the draft can drop a mention; drop any invite that depended on it.
watch(currentMentionIds, (ids) => {
  for (const userId of Array.from(invitedUserIds)) {
    if (!ids.includes(userId)) invitedUserIds.delete(userId)
  }
})

function resize() {
  const el = textareaRef.value
  if (!el) return

  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 192)}px`
}

function onInput() {
  refresh()
  resize()
}

function onKeydown(event: KeyboardEvent) {
  if (event.isComposing) return
  if (onMentionKeydown(event)) return

  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    send()
  }
}

function send() {
  if (props.sending || content.value.trim() === '') return

  emit('submit', {
    content: content.value,
    inviteUserIds: Array.from(invitedUserIds),
  })
}

function reset() {
  content.value = ''
  invitedUserIds.clear()
  close()
  void nextTick(resize)
}

defineExpose({ reset })
</script>
