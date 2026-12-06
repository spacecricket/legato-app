import { afterEach, describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { useMentions, type MentionCandidate } from '@/composables/useMentions'

const alice: MentionCandidate = {
  id: '11111111-1111-4111-8111-111111111111',
  firstName: 'Alice',
  lastName: 'Anderson',
  handle: 'alice',
}

const bob: MentionCandidate = {
  id: '22222222-2222-4222-8222-222222222222',
  firstName: 'Bob',
  lastName: 'Brown',
  handle: 'bob',
}

function setup(value = '') {
  const element = document.createElement('textarea')
  element.value = value
  element.setSelectionRange(value.length, value.length)
  document.body.appendChild(element)

  const mentions = useMentions(ref<HTMLTextAreaElement>(element), () => [alice, bob])

  return { element, mentions }
}

function type(element: HTMLTextAreaElement, value: string) {
  element.value = value
  element.setSelectionRange(value.length, value.length)
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('useMentions', () => {
  it('opens with matching candidates for the typed query', () => {
    const { element, mentions } = setup()
    type(element, 'hi @ali')

    mentions.refresh()

    expect(mentions.isOpen.value).toBe(true)
    expect(mentions.suggestions.value).toEqual([alice])
  })

  it('matches handles as well as names', () => {
    const { element, mentions } = setup()
    type(element, '@bro')

    mentions.refresh()

    expect(mentions.suggestions.value).toEqual([bob])
  })

  it('does not open inside a word', () => {
    const { element, mentions } = setup()
    type(element, 'email@ali')

    mentions.refresh()

    expect(mentions.isOpen.value).toBe(false)
  })

  it('does not reopen right after an inserted token', () => {
    const { element, mentions } = setup()
    type(element, 'hi @[Alice Anderson](user:11111111-1111-4111-8111-111111111111)')

    mentions.refresh()

    expect(mentions.isOpen.value).toBe(false)
  })

  it('replaces the query with a mention token', () => {
    const { element, mentions } = setup()
    type(element, 'hi @ali')

    mentions.refresh()
    mentions.selectSuggestion(alice)

    expect(element.value).toBe(`hi @[Alice Anderson](user:${alice.id}) `)
    expect(element.selectionStart).toBe(element.value.length)
    expect(mentions.isOpen.value).toBe(false)
  })

  it('keeps following text when replacing a query', () => {
    const { element, mentions } = setup()
    element.value = 'hi @ali and welcome'
    element.setSelectionRange('hi @ali'.length, 'hi @ali'.length)

    mentions.refresh()
    mentions.selectSuggestion(alice)

    expect(element.value).toBe(`hi @[Alice Anderson](user:${alice.id})  and welcome`)
  })

  it('selects a candidate with Enter and moves with the arrow keys', () => {
    const { element, mentions } = setup()
    type(element, '@')
    mentions.refresh()

    expect(mentions.suggestions.value).toEqual([alice, bob])

    const down = new KeyboardEvent('keydown', { key: 'ArrowDown' })
    expect(mentions.onKeydown(down)).toBe(true)
    expect(mentions.activeIndex.value).toBe(1)

    const enter = new KeyboardEvent('keydown', { key: 'Enter' })
    expect(mentions.onKeydown(enter)).toBe(true)
    expect(element.value).toBe(`@[Bob Brown](user:${bob.id}) `)
  })

  it('closes on Escape', () => {
    const { element, mentions } = setup()
    type(element, '@ali')
    mentions.refresh()

    const escape = new KeyboardEvent('keydown', { key: 'Escape' })
    expect(mentions.onKeydown(escape)).toBe(true)
    expect(mentions.isOpen.value).toBe(false)
  })

  it('ignores keys while closed', () => {
    const { mentions } = setup()

    expect(mentions.onKeydown(new KeyboardEvent('keydown', { key: 'Enter' }))).toBe(false)
  })
})
