<template>
  <div class="relative w-full min-w-0">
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
      v-if="isMentionOpen"
      class="absolute bottom-full left-2 z-20 mb-1 w-80 overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-md"
    >
      <button
        v-for="(item, index) in mentionState!.items"
        :key="item.id"
        type="button"
        class="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm"
        :class="index === activeIndex ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60'"
        @mousedown.prevent="selectSuggestion(item)"
      >
        <span class="truncate font-medium">{{ item.label }}</span>
        <span class="shrink-0 text-xs text-muted-foreground">
          {{ item.inThread ? `@${item.handle}` : 'Not in thread' }}
        </span>
      </button>
    </div>

    <div
      class="rounded-2xl border-t border-border/70 bg-muted/40 p-2 shadow-sm transition-[background-color,box-shadow,border-color] focus-within:border-ring/50 focus-within:bg-background focus-within:shadow-md"
    >
      <div class="flex items-end gap-2">
        <EditorContent :editor="editor" class="w-full min-w-0" />

        <Button
          size="icon-sm"
          class="rounded-full"
          :disabled="sending || !hasContent"
          aria-label="Send message"
          title="Send (Ctrl/Cmd+Enter)"
          @click="send"
        >
          <Send />
        </Button>
      </div>

      <div
        class="flex items-center gap-0.5 px-1 pt-1 text-xs text-muted-foreground"
        aria-label="Formatting help"
      >
        <Button
          variant="ghost"
          size="icon-xs"
          :class="formats.bold ? 'bg-accent text-accent-foreground' : ''"
          aria-label="Bold"
          title="Bold (Cmd/Ctrl+B)"
          :disabled="sending"
          @click="toggleBold"
        >
          <Bold />
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          :class="formats.italic ? 'bg-accent text-accent-foreground' : ''"
          aria-label="Italic"
          title="Italic (Cmd/Ctrl+I)"
          :disabled="sending"
          @click="toggleItalic"
        >
          <Italic />
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          :class="formats.code ? 'bg-accent text-accent-foreground' : ''"
          aria-label="Inline code"
          title="Inline code (Cmd/Ctrl+E)"
          :disabled="sending"
          @click="toggleCode"
        >
          <Code />
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          :class="formats.quote ? 'bg-accent text-accent-foreground' : ''"
          aria-label="Quote"
          title="Blockquote (Cmd/Ctrl+Shift+B)"
          :disabled="sending"
          @click="toggleQuote"
        >
          <TextQuote />
        </Button>

        <span class="ml-auto hidden whitespace-nowrap pr-1 sm:inline">
          Enter for a new line · Ctrl/Cmd+Enter to send
        </span>
      </div>
    </div>

    <p v-if="error" class="px-3 pt-1.5 text-xs text-destructive">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { Bold, Code, Italic, Send, TextQuote, UserPlus, X } from '@lucide/vue'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import type { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import Mention from '@tiptap/extension-mention'
import { Markdown } from '@tiptap/markdown'
import { Placeholder } from '@tiptap/extensions'
import type { SuggestionKeyDownProps } from '@tiptap/suggestion'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useUserStore } from '@/stores/user'
import { displayName } from '@/lib/mentions'
import type { User } from '@/types/workspace'

type MentionItem = {
  id: string
  label: string
  handle: string
  inThread: boolean
}

type MentionSuggestion = {
  items: MentionItem[]
  query: string
  command: (item: MentionItem) => void
}

const props = defineProps<{
  /** Users already in the thread. Mentioning anyone else offers an invite. */
  memberIds: string[]
  sending: boolean
  error: string | null
}>()

const emit = defineEmits<{
  submit: [payload: { content: string; inviteUserIds: string[] }]
}>()

const MAX_SUGGESTIONS = 8

const userStore = useUserStore()
const invitedUserIds = reactive(new Set<string>())
const mentionedUserIds = ref<string[]>([])
const hasContent = ref(false)
const activeIndex = ref(0)
const mentionState = ref<MentionSuggestion | null>(null)
const formats = reactive({ bold: false, italic: false, code: false, quote: false })

const isMentionOpen = computed(
  () => mentionState.value !== null && mentionState.value.items.length > 0,
)

const invitableUsers = computed<User[]>(() => {
  return mentionedUserIds.value
    .filter((userId) => !props.memberIds.includes(userId))
    .map((userId) => userStore.user(userId))
    .filter((user): user is User => user !== undefined)
})

// Editing the draft can drop a mention; drop any invite that depended on it.
watch(mentionedUserIds, (ids) => {
  for (const userId of Array.from(invitedUserIds)) {
    if (!ids.includes(userId)) invitedUserIds.delete(userId)
  }
})

function suggestMentions(query: string): MentionItem[] {
  const needle = query.toLowerCase()

  return Array.from(userStore.userMap.values())
    .map((user) => ({
      id: user.id,
      label: displayName(user),
      handle: user.handle,
      inThread: props.memberIds.includes(user.id),
    }))
    .filter(
      (item) =>
        needle === '' ||
        item.label.toLowerCase().includes(needle) ||
        item.handle.toLowerCase().includes(needle),
    )
    .slice(0, MAX_SUGGESTIONS)
}

// TipTap serializes unknown nodes as their text content. Mentions must round-trip
// to the backend token: @[Display Name](user:<uuid>).
const MarkdownMention = Mention.extend({
  renderMarkdown(node) {
    const id = String(node.attrs?.id ?? '')
    const label = String(node.attrs?.label ?? '')

    return `@[${label}](user:${id})`
  },
})

function onMentionKeyDown({ event }: SuggestionKeyDownProps): boolean {
  const items = mentionState.value?.items ?? []
  if (items.length === 0) return false

  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      activeIndex.value = (activeIndex.value + 1) % items.length
      return true

    case 'ArrowUp':
      event.preventDefault()
      activeIndex.value = (activeIndex.value - 1 + items.length) % items.length
      return true

    case 'Enter':
    case 'Tab': {
      const item = items[activeIndex.value]
      if (!item) return false

      event.preventDefault()
      mentionState.value?.command(item)
      return true
    }

    default:
      return false
  }
}

const editor = useEditor({
  content: '',
  editable: !props.sending,
  extensions: [
    StarterKit.configure({
      heading: false,
      horizontalRule: false,
      link: { openOnClick: false },
    }),
    MarkdownMention.configure({
      HTMLAttributes: { class: 'md-mention' },
      suggestion: {
        char: '@',
        items: ({ query }) => suggestMentions(query),
        command: ({ editor, range, props: item }) => {
          editor
            .chain()
            .focus()
            .insertContentAt(range, [
              { type: 'mention', attrs: { id: item.id, label: item.label } },
              { type: 'text', text: ' ' },
            ])
            .run()
        },
        render: () => ({
          onStart: (suggestionProps) => {
            mentionState.value = suggestionProps
            activeIndex.value = 0
          },
          onUpdate: (suggestionProps) => {
            mentionState.value = suggestionProps
            activeIndex.value = 0
          },
          onKeyDown: onMentionKeyDown,
          onExit: () => {
            mentionState.value = null
          },
        }),
      },
    }),
    Markdown,
    Placeholder.configure({ placeholder: 'Message' }),
  ],
  editorProps: {
    attributes: {
      class:
        'message-composer md-content max-h-72 min-h-24 w-full overflow-y-auto px-2 py-1.5 text-sm outline-none',
      role: 'textbox',
      'aria-label': 'Message',
      'aria-multiline': 'true',
    },
    handleKeyDown: (_view, event) => {
      if (event.isComposing) return false

      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        send()
        return true
      }

      return false
    },
  },
  onUpdate: ({ editor }) => {
    hasContent.value = !editor.isEmpty
    mentionedUserIds.value = collectMentionIds(editor)
    refreshFormats()
  },
  onSelectionUpdate: () => refreshFormats(),
})

watch(
  () => props.sending,
  (sending) => {
    editor.value?.setEditable(!sending)
  },
)

function collectMentionIds(currentEditor: Editor): string[] {
  const ids: string[] = []

  currentEditor.state.doc.descendants((node) => {
    if (node.type.name !== 'mention') return
    if (typeof node.attrs.id === 'string' && !ids.includes(node.attrs.id)) {
      ids.push(node.attrs.id)
    }
  })

  return ids
}

function refreshFormats() {
  const currentEditor = editor.value
  if (!currentEditor) return

  formats.bold = currentEditor.isActive('bold')
  formats.italic = currentEditor.isActive('italic')
  formats.code = currentEditor.isActive('code')
  formats.quote = currentEditor.isActive('blockquote')
}

function toggleBold() {
  editor.value?.chain().focus().toggleBold().run()
}

function toggleItalic() {
  editor.value?.chain().focus().toggleItalic().run()
}

function toggleCode() {
  editor.value?.chain().focus().toggleCode().run()
}

function toggleQuote() {
  editor.value?.chain().focus().toggleBlockquote().run()
}

function selectSuggestion(item: MentionItem) {
  mentionState.value?.command(item)
}

function send() {
  if (props.sending || !editor.value || editor.value.isEmpty) return

  const content = editor.value.getMarkdown().trim()
  if (content === '') return

  emit('submit', {
    content,
    inviteUserIds: Array.from(invitedUserIds),
  })
}

function reset() {
  editor.value?.commands.clearContent(true)
  hasContent.value = false
  mentionedUserIds.value = []
  invitedUserIds.clear()
  mentionState.value = null
  activeIndex.value = 0
  formats.bold = false
  formats.italic = false
  formats.code = false
  formats.quote = false
  void nextTick(() => editor.value?.commands.focus())
}

defineExpose({ reset, editor })
</script>
