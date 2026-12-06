<template>
  <div class="md-content" v-html="html" @click="onClick" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { renderMarkdown } from '@/lib/markdown'

const props = withDefaults(
  defineProps<{
    content: string
    /** Hosts whose images/embeds may render. Empty means render nothing remote. */
    allowedHosts?: string[]
  }>(),
  { allowedHosts: () => [] },
)

const emit = defineEmits<{ mentionClick: [userId: string] }>()

const html = computed(() => renderMarkdown(props.content, { allowedHosts: props.allowedHosts }))

function onClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null
  const userId = target?.closest<HTMLElement>('[data-user-id]')?.dataset.userId

  if (userId) emit('mentionClick', userId)
}
</script>
