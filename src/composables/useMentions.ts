import { computed, ref, type Ref } from 'vue'
import type { User } from '@/types/workspace'
import { displayName, toMentionToken } from '@/lib/mentions'

export type MentionCandidate = Pick<User, 'id' | 'firstName' | 'lastName' | 'handle'>

const MAX_SUGGESTIONS = 8
const MAX_QUERY_LENGTH = 30

// The query is the text after an `@` that follows whitespace (or the start of
// the input) and contains no whitespace.
const QUERY_PATTERN = new RegExp(`(?:^|\\s)@([^\\s@]{0,${MAX_QUERY_LENGTH}})$`)

type QueryMatch = {
  /** Index of the `@` in the text. */
  start: number
  query: string
}

function findQuery(text: string): QueryMatch | null {
  const match = QUERY_PATTERN.exec(text)
  if (!match) return null

  const query = match[1] ?? ''

  // A caret right after an inserted token (`@[Name](user:...)`) is not a query.
  if (query.startsWith('[')) return null

  return { start: text.length - query.length - 1, query }
}

export function useMentions(
  textarea: Ref<HTMLTextAreaElement | null | undefined>,
  candidates: () => MentionCandidate[],
) {
  const query = ref<string | null>(null)
  const activeIndex = ref(0)

  const suggestions = computed<MentionCandidate[]>(() => {
    if (query.value === null) return []

    const needle = query.value.toLowerCase()
    if (needle === '') return candidates().slice(0, MAX_SUGGESTIONS)

    return candidates()
      .filter((candidate) => {
        return (
          displayName(candidate).toLowerCase().includes(needle) ||
          candidate.handle.toLowerCase().includes(needle)
        )
      })
      .slice(0, MAX_SUGGESTIONS)
  })

  const isOpen = computed(() => query.value !== null && suggestions.value.length > 0)

  function close() {
    query.value = null
    activeIndex.value = 0
  }

  function refresh() {
    const el = textarea.value
    if (!el) {
      close()
      return
    }

    query.value = findQuery(el.value.slice(0, el.selectionStart))?.query ?? null
    activeIndex.value = 0
  }

  function move(delta: number) {
    const count = suggestions.value.length
    if (count === 0) return

    activeIndex.value = (activeIndex.value + delta + count) % count
  }

  function selectSuggestion(candidate: MentionCandidate) {
    const el = textarea.value
    if (!el) return

    const match = findQuery(el.value.slice(0, el.selectionStart))
    if (!match) {
      close()
      return
    }

    const token = `${toMentionToken(displayName(candidate), candidate.id)} `
    const before = el.value.slice(0, match.start)
    const after = el.value.slice(el.selectionEnd)

    el.value = `${before}${token}${after}`

    const caret = before.length + token.length
    el.setSelectionRange(caret, caret)
    el.focus()

    // Let v-model pick up the programmatic change.
    el.dispatchEvent(new Event('input', { bubbles: true }))

    close()
  }

  /** Returns true when the key was consumed by the suggestion list. */
  function onKeydown(event: KeyboardEvent): boolean {
    if (!isOpen.value) return false

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        move(1)
        return true

      case 'ArrowUp':
        event.preventDefault()
        move(-1)
        return true

      case 'Enter':
      case 'Tab': {
        const candidate = suggestions.value[activeIndex.value]
        if (!candidate) return false

        event.preventDefault()
        selectSuggestion(candidate)
        return true
      }

      case 'Escape':
        event.preventDefault()
        close()
        return true

      default:
        return false
    }
  }

  return {
    query,
    suggestions,
    activeIndex,
    isOpen,
    refresh,
    close,
    onKeydown,
    selectSuggestion,
  }
}
