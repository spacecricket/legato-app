import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { renderMarkdown, renderPreview } from '@/lib/markdown'
import MarkdownContent from '@/components/workspace/MarkdownContent.vue'

const userId = '11111111-1111-4111-8111-111111111111'
const mention = `@[Joe Smith](user:${userId})`

describe('renderMarkdown', () => {
  it('renders mention tokens as chips', () => {
    const html = renderMarkdown(`hi ${mention}`)

    expect(html).toContain(`<span class="md-mention" data-user-id="${userId}">@Joe Smith</span>`)
  })

  it('escapes the mention display name', () => {
    const html = renderMarkdown(`@[<img src=x onerror=alert(1)>](user:${userId})`)

    expect(html).not.toContain('<img src=x')
    expect(html).toContain('&lt;img src=x')
  })

  it('leaves mention tokens inside code spans literal', () => {
    const html = renderMarkdown('`' + mention + '`')

    expect(html).toContain('<code>')
    expect(html).not.toContain('md-mention')
  })

  it('renders markdown and hardens links', () => {
    const html = renderMarkdown('**bold** and https://example.com')

    expect(html).toContain('<strong>bold</strong>')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer nofollow"')
  })

  it('never renders raw html', () => {
    const html = renderMarkdown('<script>alert(1)</script>')

    expect(html).not.toContain('<script>')
  })

  it('renders images only from allowlisted hosts', () => {
    const allowed = renderMarkdown('![logo](https://cdn.example.com/logo.png)', {
      allowedHosts: ['cdn.example.com'],
    })

    expect(allowed).toContain('<img')
    expect(allowed).toContain('src="https://cdn.example.com/logo.png"')
    expect(allowed).toContain('loading="lazy"')
    expect(allowed).toContain('referrerpolicy="no-referrer"')

    const blocked = renderMarkdown('![logo](https://tracker.example.net/logo.png)', {
      allowedHosts: ['cdn.example.com'],
    })

    expect(blocked).not.toContain('<img')
    expect(blocked).toContain('href="https://tracker.example.net/logo.png"')
  })

  it('treats www. hosts as the bare host', () => {
    const html = renderMarkdown('![logo](https://www.cdn.example.com/logo.png)', {
      allowedHosts: ['cdn.example.com'],
    })

    expect(html).toContain('<img')
  })

  it('renders provider embeds only for allowlisted hosts', () => {
    const url = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'

    expect(renderMarkdown(url)).not.toContain('<iframe')

    const html = renderMarkdown(url, { allowedHosts: ['youtube.com'] })

    expect(html).toContain('<iframe')
    expect(html).toContain('src="https://www.youtube.com/embed/dQw4w9WgXcQ"')
    expect(html).toContain('sandbox="allow-scripts')
    expect(html).toContain('referrerpolicy="no-referrer"')
  })
})

describe('renderPreview', () => {
  it('drops markdown and mention syntax', () => {
    expect(renderPreview(`**hello** ${mention}`)).toBe('hello @Joe Smith')
  })

  it('truncates long content', () => {
    expect(renderPreview('a'.repeat(50), 10)).toBe(`${'a'.repeat(10)}…`)
  })
})

describe('MarkdownContent', () => {
  it('renders content and emits mention clicks', async () => {
    const wrapper = mount(MarkdownContent, { props: { content: `hi ${mention}` } })
    const chip = wrapper.get('[data-user-id]')

    expect(chip.text()).toBe('@Joe Smith')

    await chip.trigger('click')

    expect(wrapper.emitted('mentionClick')?.[0]).toEqual([userId])
  })
})
