import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import type { Editor } from '@tiptap/core'
import ThreadMessageComposer from '@/components/workspace/ThreadMessageComposer.vue'

vi.mock('@/stores/user', () => {
  const users = new Map<string, unknown>()

  users.set('11111111-1111-4111-8111-111111111111', {
    id: '11111111-1111-4111-8111-111111111111',
    handle: 'me',
    firstName: 'Me',
    lastName: 'Mine',
    avatarUrl: '',
    isGuest: false,
    isDeleted: false,
    updatedAt: new Date(),
  })

  users.set('22222222-2222-4222-8222-222222222222', {
    id: '22222222-2222-4222-8222-222222222222',
    handle: 'joe',
    firstName: 'Joe',
    lastName: 'Smith',
    avatarUrl: '',
    isGuest: false,
    isDeleted: false,
    updatedAt: new Date(),
  })

  return {
    useUserStore: () => ({
      userMap: users,
      user: (id: string) => users.get(id),
    }),
  }
})

const ME = '11111111-1111-4111-8111-111111111111'
const JOE = '22222222-2222-4222-8222-222222222222'

function mountSync() {
  return mount(ThreadMessageComposer, {
    props: { memberIds: [ME], sending: false, error: null },
  })
}

type ComposerWrapper = ReturnType<typeof mountSync>

// EditorContent attaches the ProseMirror view on the tick after `useEditor`
// creates it, so tests need a settled DOM before querying `.tiptap`.
async function mountComposer(): Promise<ComposerWrapper> {
  const wrapper = mountSync()
  await flushPromises()
  return wrapper
}

function editorOf(wrapper: ComposerWrapper): Editor {
  const editor = (wrapper.vm as unknown as { editor?: Editor }).editor
  if (!editor) throw new Error('editor not mounted')
  return editor
}

function paragraphWithMention(mentionId: string, label: string) {
  return {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'ping ' },
          { type: 'mention', attrs: { id: mentionId, label } },
        ],
      },
    ],
  }
}

describe('ThreadMessageComposer', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('inserts a mention picked from the suggestions', async () => {
    const wrapper = await mountComposer()
    const editor = editorOf(wrapper)

    editor.commands.setContent('hi @jo')
    editor.commands.setTextSelection(editor.state.doc.content.size)
    await flushPromises()
    await nextTick()

    const suggestion = wrapper
      .findAll('button')
      .find((button) => button.text().includes('Joe Smith'))
    expect(suggestion).toBeTruthy()

    await suggestion!.trigger('mousedown')
    await nextTick()

    expect(editor.getText().trim()).toBe('hi @Joe Smith')
    expect(editor.getMarkdown()).toContain(`@[Joe Smith](user:${JOE})`)
  })

  it('offers an explicit invite for mentioned non-members and sends it', async () => {
    const wrapper = await mountComposer()
    const editor = editorOf(wrapper)

    editor.commands.setContent(paragraphWithMention(JOE, 'Joe Smith'))
    await nextTick()

    const invite = wrapper.findAll('button').find((button) => button.text().includes('Invite'))
    expect(invite).toBeTruthy()

    await invite!.trigger('click')
    expect(wrapper.text()).toContain('Inviting Joe Smith')

    await wrapper.get('.tiptap').trigger('keydown', { key: 'Enter', ctrlKey: true })

    expect(wrapper.emitted('submit')?.[0]).toEqual([
      { content: `ping @[Joe Smith](user:${JOE})`, inviteUserIds: [JOE] },
    ])
  })

  it('does not invite users who are already members', async () => {
    const wrapper = await mountComposer()
    const editor = editorOf(wrapper)

    editor.commands.setContent(paragraphWithMention(ME, 'Me Mine'))
    await nextTick()

    expect(wrapper.text()).not.toContain('Invite')
  })

  it('renders formatting inline and sends it back as markdown on Ctrl/Cmd+Enter', async () => {
    const wrapper = await mountComposer()
    const editor = editorOf(wrapper)

    editor.commands.setContent({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'bold', marks: [{ type: 'bold' }] },
            { type: 'text', text: ' and ' },
            { type: 'text', text: 'italic', marks: [{ type: 'italic' }] },
          ],
        },
      ],
    })
    await nextTick()

    expect(wrapper.find('strong').text()).toBe('bold')
    expect(wrapper.find('em').text()).toBe('italic')

    await wrapper.get('.tiptap').trigger('keydown', { key: 'Enter', metaKey: true })

    expect(wrapper.emitted('submit')?.[0]).toEqual([
      { content: '**bold** and *italic*', inviteUserIds: [] },
    ])
  })

  it('applies a blockquote from the toolbar', async () => {
    const wrapper = await mountComposer()
    const editor = editorOf(wrapper)

    editor.commands.setContent('quoted')
    editor.commands.focus('end')
    await nextTick()

    await wrapper.get('[aria-label="Quote"]').trigger('click')
    await nextTick()

    expect(wrapper.find('.tiptap blockquote').exists()).toBe(true)

    await wrapper.get('.tiptap').trigger('keydown', { key: 'Enter', ctrlKey: true })

    expect(wrapper.emitted('submit')?.[0]).toEqual([{ content: '> quoted', inviteUserIds: [] }])
  })

  it('inserts a new line on Enter and does not send', async () => {
    const wrapper = await mountComposer()
    const editor = editorOf(wrapper)

    editor.commands.setContent('hello')
    editor.commands.focus('end')
    await nextTick()

    await wrapper.get('.tiptap').trigger('keydown', { key: 'Enter' })

    expect(wrapper.emitted('submit')).toBeUndefined()
    expect(editor.getJSON().content).toHaveLength(2)
  })

  it('ignores blank content', async () => {
    const wrapper = await mountComposer()
    const editor = editorOf(wrapper)

    editor.commands.setContent('   ')
    await nextTick()

    await wrapper.get('.tiptap').trigger('keydown', { key: 'Enter', ctrlKey: true })

    expect(wrapper.emitted('submit')).toBeUndefined()
  })

  it('shows formatting tools and keyboard hints', async () => {
    const wrapper = await mountComposer()

    expect(wrapper.get('[aria-label="Formatting help"]').text()).toContain('Ctrl/Cmd+Enter to send')
    expect(wrapper.find('[aria-label="Bold"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Italic"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Quote"]').exists()).toBe(true)
  })

  it('clears the draft when reset', async () => {
    const wrapper = await mountComposer()
    const editor = editorOf(wrapper)

    editor.commands.setContent('draft')
    await nextTick()

    ;(wrapper.vm as unknown as { reset: () => void }).reset()
    await nextTick()

    expect(editor.getText()).toBe('')
  })
})
