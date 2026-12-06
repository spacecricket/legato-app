import MarkdownIt, { type Env, type StateInline, type Token } from 'markdown-it'
import { matchMention } from '@/lib/mentions'

export type Embed = {
  src: string
  title: string
}

type MarkdownEnv = Env & {
  allowedHosts?: ReadonlySet<string>
}

export type RenderOptions = {
  /**
   * Hosts whose images may be rendered. Provider embeds (YouTube, Vimeo) only
   * render when their host is in this list too. Defaults to allowing nothing.
   */
  allowedHosts?: Iterable<string>
}

type EmbedProvider = {
  hosts: string[]
  toEmbed: (url: URL) => Embed | null
}

// Providers are built in; the workspace allowlist decides whether they may
// render. Adding a provider here does not enable it.
const EMBED_PROVIDERS: EmbedProvider[] = [
  {
    hosts: ['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'],
    toEmbed: (url) => {
      const videoId =
        url.hostname === 'youtu.be'
          ? url.pathname.split('/').filter(Boolean)[0]
          : url.searchParams.get('v')

      return videoId
        ? {
            src: `https://www.youtube.com/embed/${encodeURIComponent(videoId)}`,
            title: 'YouTube video',
          }
        : null
    },
  },
  {
    hosts: ['vimeo.com', 'player.vimeo.com'],
    toEmbed: (url) => {
      const videoId = url.pathname.split('/').filter(Boolean)[0]

      return videoId && /^\d+$/.test(videoId)
        ? { src: `https://player.vimeo.com/video/${videoId}`, title: 'Vimeo video' }
        : null
    },
  },
]

function normalizeHost(host: string): string {
  // A workspace allowlist entry for `example.com` also allows `www.example.com`.
  return host.toLowerCase().replace(/^www\./, '')
}

function toHostSet(hosts?: Iterable<string>): ReadonlySet<string> {
  return new Set(Array.from(hosts ?? [], normalizeHost))
}

function urlHost(url: string): string | null {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null

    return normalizeHost(parsed.hostname)
  } catch {
    return null
  }
}

function findEmbed(url: string, allowedHosts?: ReadonlySet<string>): Embed | null {
  const host = urlHost(url)
  if (!host || !allowedHosts?.has(host)) return null

  const provider = EMBED_PROVIDERS.find((candidate) => candidate.hosts.includes(host))
  if (!provider) return null

  return provider.toEmbed(new URL(url))
}

function mentionRule(state: StateInline, silent: boolean): boolean {
  if (state.src.charCodeAt(state.pos) !== 0x40 /* @ */) return false

  const mention = matchMention(state.src.slice(state.pos))
  if (!mention) return false

  if (!silent) {
    const token = state.push('mention', '', 0)
    token.content = mention.displayName
    token.meta = { userId: mention.userId }
  }

  state.pos += mention.length
  return true
}

// Bare links become link_open/text/link_close triples. When the href points at
// an allowlisted provider, replace the triple with a single embed token.
function replaceEmbeds(children: Token[], allowedHosts?: ReadonlySet<string>): Token[] {
  const result: Token[] = []

  for (let index = 0; index < children.length; index++) {
    const token = children[index]
    if (!token) continue

    const text = children[index + 1]
    const close = children[index + 2]

    if (
      token.type === 'link_open' &&
      token.markup === 'linkify' &&
      text?.type === 'text' &&
      close?.type === 'link_close'
    ) {
      const embed = findEmbed(String(token.attrGet('href') ?? ''), allowedHosts)

      if (embed) {
        token.type = 'embed'
        token.tag = ''
        token.nesting = 0
        token.meta = embed
        token.content = text.content
        result.push(token)
        index += 2
        continue
      }
    }

    result.push(token)
  }

  return result
}

function inlineTokens(tokens: Token[], env: MarkdownEnv): void {
  for (const token of tokens) {
    if (token.type === 'inline' && token.children) {
      token.children = replaceEmbeds(token.children, env.allowedHosts)
    }
  }
}

const md = new MarkdownIt({
  // Raw html is never rendered, so user content cannot inject markup.
  html: false,
  linkify: true,
  breaks: true,
})

md.inline.ruler.before('emphasis', 'mention', mentionRule)

const escapeHtml = (value: string) => md.utils.escapeHtml(value)

md.renderer.rules.mention = (tokens, index) => {
  const token = tokens[index]
  if (!token) return ''

  const userId = escapeHtml(String((token.meta as { userId?: string } | null)?.userId ?? ''))

  return `<span class="md-mention" data-user-id="${userId}">@${escapeHtml(token.content)}</span>`
}

md.renderer.rules.embed = (tokens, index) => {
  const embed = tokens[index]?.meta as Embed | undefined
  if (!embed) return ''

  return [
    '<div class="md-embed">',
    `<iframe src="${escapeHtml(embed.src)}" title="${escapeHtml(embed.title)}" loading="lazy"`,
    ' referrerpolicy="no-referrer" allowfullscreen',
    ' sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"',
    ' allow="fullscreen; encrypted-media; picture-in-picture"></iframe>',
    '</div>',
  ].join('')
}

md.renderer.rules.link_open = (tokens, index, options, _env, self) => {
  const token = tokens[index]
  if (!token) return ''

  token.attrSet('target', '_blank')
  token.attrSet('rel', 'noopener noreferrer nofollow')

  return self.renderToken(tokens, index, options)
}

// Images are rendered only from allowlisted hosts. Anything else degrades to a
// link so the content is not lost.
md.renderer.rules.image = (tokens, index, _options, env) => {
  const token = tokens[index]
  if (!token) return ''

  const src = String(token.attrGet('src') ?? '')
  const alt = token.content ?? ''
  const allowedHosts = (env as MarkdownEnv | undefined)?.allowedHosts
  const host = urlHost(src)

  if (host && allowedHosts?.has(host)) {
    const title = token.attrGet('title')
    const titleAttribute = title ? ` title="${escapeHtml(String(title))}"` : ''

    return `<img src="${escapeHtml(md.normalizeLink(src))}" alt="${escapeHtml(alt)}"${titleAttribute} class="md-image" loading="lazy" referrerpolicy="no-referrer">`
  }

  const label = alt || src
  const href = md.validateLink(src) ? md.normalizeLink(src) : null

  return href
    ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer nofollow">${escapeHtml(label)}</a>`
    : `<span>${escapeHtml(label)}</span>`
}

export function renderMarkdown(content: string, options: RenderOptions = {}): string {
  const env: MarkdownEnv = { allowedHosts: toHostSet(options.allowedHosts) }
  const tokens = md.parse(content, env)

  inlineTokens(tokens, env)

  return md.renderer.render(tokens, md.options, env)
}

function collectText(tokens: Token[]): string {
  let text = ''

  for (const token of tokens) {
    switch (token.type) {
      case 'mention':
        text += `@${token.content}`
        break

      case 'text':
      case 'code_inline':
      case 'image':
        text += token.content
        break

      case 'softbreak':
      case 'hardbreak':
        text += ' '
        break

      default:
        if (token.children) text += collectText(token.children)
    }
  }

  return text
}

/**
 * Plain-text preview for thread summaries: markdown syntax is dropped, mention
 * tokens become `@Display Name`.
 */
export function renderPreview(content: string, maxLength = 160): string {
  const tokens = md.parseInline(content, {})
  const text = collectText(tokens).replace(/\s+/g, ' ').trim()

  if (text.length <= maxLength) return text

  return `${text.slice(0, maxLength).trimEnd()}…`
}
