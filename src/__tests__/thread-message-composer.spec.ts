import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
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

function mountComposer() {
  return mount(ThreadMessageComposer, {
    props: { memberIds: [ME], sending: false, error: null },
  })
}

function textareaOf(wrapper: ReturnType<typeof mountComposer>) {
  return wrapper.get('textarea').element as HTMLTextAreaElement
}

describe('ThreadMessageComposer', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('inserts a mention token picked from the suggestions', async () => {
    const wrapper = mountComposer()
    const textarea = wrapper.get('textarea')

    await textarea.setValue('hi @jo')

    const suggestion = wrapper
      .findAll('button')
      .find((button) => button.text().includes('Joe Smith'))
    expect(suggestion).toBeTruthy()

    await suggestion!.trigger('mousedown')

    expect(textareaOf(wrapper).value).toBe(`hi @[Joe Smith](user:${JOE}) `)
  })

  it('offers an explicit invite for mentioned non-members and sends it', async () => {
    const wrapper = mountComposer()
    const textarea = wrapper.get('textarea')

    await textarea.setValue(`ping @[Joe Smith](user:${JOE})`)

    const invite = wrapper.findAll('button').find((button) => button.text().includes('Invite'))
    expect(invite).toBeTruthy()

    await invite!.trigger('click')
    expect(wrapper.text()).toContain('Inviting Joe Smith')

    await textarea.trigger('keydown', { key: 'Enter' })

    expect(wrapper.emitted('submit')?.[0]).toEqual([
      { content: `ping @[Joe Smith](user:${JOE})`, inviteUserIds: [JOE] },
    ])
  })

  it('does not invite users who are already members', async () => {
    const wrapper = mountComposer()
    const textarea = wrapper.get('textarea')

    await textarea.setValue(`ping @[Me Mine](user:${ME})`)

    expect(wrapper.text()).not.toContain('Invite')
  })

  it('sends on Enter but not on Shift+Enter', async () => {
    const wrapper = mountComposer()
    const textarea = wrapper.get('textarea')

    await textarea.setValue('hello')

    await textarea.trigger('keydown', { key: 'Enter', shiftKey: true })
    expect(wrapper.emitted('submit')).toBeUndefined()

    await textarea.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('submit')?.[0]).toEqual([{ content: 'hello', inviteUserIds: [] }])
  })

  it('ignores blank content', async () => {
    const wrapper = mountComposer()
    const textarea = wrapper.get('textarea')

    await textarea.setValue('   ')
    await textarea.trigger('keydown', { key: 'Enter' })

    expect(wrapper.emitted('submit')).toBeUndefined()
  })

  it('clears the draft when reset', async () => {
    const wrapper = mountComposer()
    const textarea = wrapper.get('textarea')

    await textarea.setValue('draft')
    ;(wrapper.vm as unknown as { reset: () => void }).reset()
    await nextTick()

    expect(textareaOf(wrapper).value).toBe('')
  })
})
