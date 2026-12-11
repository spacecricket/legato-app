# Legato App

**Status:** in development

Legato App is the Vue 3 single-page client for [Legato](https://github.com/spacecricket/legato),
a focused team chat product. It handles passwordless sign-in, the workspace work view,
thread reading and posting, `@mentions`, and live updates over Phoenix Channels.

The backend is a separate Phoenix application:
[`spacecricket/legato`](https://github.com/spacecricket/legato).

## At a glance

| Concern | Choice |
| --- | --- |
| Framework | Vue 3.5 + TypeScript |
| Build tool | Vite 8 |
| State | Pinia |
| Routing | Vue Router |
| Realtime | `phoenix` JS client over WebSockets |
| Styling | Tailwind CSS v4 + shadcn-vue (new-york) + Lucide icons |
| Forms | VeeValidate + Zod |
| Markdown | markdown-it |
| Tests | Vitest + Vue Test Utils + jsdom |
| Lint/format | oxlint, ESLint, Prettier |
| Deployment | Cloudflare Workers static assets via Wrangler |

## Features

- **Passwordless sign-in** — enter an email, receive a 6-digit code, verify it, and land in
  the workspace. Forms validate with Zod and surface server errors.
- **Workspace route guard** — `/:workspaceSlug` exchanges the session cookie for a signed
  socket token before the route renders.
- **Work view** — active threads (unread or zapped) at the top, with an optional inactive
  section that is paginated by cursor and loaded on scroll. The toggle is persisted in
  `localStorage`.
- **Thread reading** — loads history from REST, then appends live messages from the
  `user:<id>` channel. New messages only auto-scroll when you are already near the bottom.
- **Optimistic sending** — messages appear immediately with a client-generated
  `idempotencyKey`; the POST response and socket echo collapse into one message.
- **Thread invitations** — system messages render from `kind` + `metadata`, and mentioning
  a non-member offers an invite action.
- **Mention autocomplete** — type `@` in the composer to filter workspace users by name or
  handle; arrow keys, Enter/Tab, and Escape are supported.
- **Safe markdown helpers** — raw HTML is never rendered, links are hardened, and images or
  YouTube/Vimeo embeds only render for explicitly allowlisted hosts. Thread summaries use a
  plain-text preview.
- **Caching** — workspace metadata and the user list are cached per workspace for one day.

### Current scope

The main implemented flow is sign-in → workspace → work view → thread messages. Some
toolbar actions (create thread, search, share, and the overflow menu) are visual
placeholders. Message editing/deletion, workspace switching, and an end-to-end test suite
are not implemented yet.

## Requirements

- Node.js `^22.18.0 || >=24.12.0`
- pnpm `12.16.1` (the version pinned by `packageManager`; enable it with Corepack)
- A running [Legato backend](https://github.com/spacecricket/legato)

```sh
corepack enable
node --version
pnpm --version
```

## Getting started

### 1. Install dependencies

```sh
pnpm install
```

### 2. Configure the API and socket URLs

Copy the example environment file and point it at your backend:

```sh
cp .env.example .env
```

```sh
VITE_API_BASE_URL=http://localhost:4000
VITE_PHOENIX_SOCKET_URL=ws://localhost:4000/workspace-socket
```

Both variables are read at build time, so restart the dev server (and rebuild for
production) after changing them.

| Variable | Purpose |
| --- | --- |
| `VITE_API_BASE_URL` | Base URL for every `apiFetch` request. Defaults to the current origin when unset. |
| `VITE_PHOENIX_SOCKET_URL` | Full WebSocket URL of the backend's `/workspace-socket` endpoint. |

The backend must allow the app's origin through CORS. In development the backend already
allows `http://localhost:5173`; see its
[README](https://github.com/spacecricket/legato#configuration) if you use another port.

### 3. Start the backend

The app needs the Phoenix API and socket server. From the backend repository, source its
environment and start the server:

```sh
mix phx.server
```

The backend seeds `jatins@hey.com` and `*@legato.chat` users in development, so you can use
one of those addresses to sign in. See the
[backend README](https://github.com/spacecricket/legato#getting-started) for database and
email setup.

### 4. Start the app

```sh
pnpm dev
```

Open <http://localhost:5173>. Vite's dev server handles hot module replacement; there is no
API proxy configured, which is why `VITE_API_BASE_URL` must point at the backend.

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Start the Vite dev server with HMR. |
| `pnpm build` | Run `type-check` and `build-only` in parallel. |
| `pnpm build-only` | Production build to `dist/` without type-checking. |
| `pnpm preview` | Build, then serve the Worker locally with `wrangler dev`. |
| `pnpm deploy` | Build, then deploy to Cloudflare with `wrangler deploy`. |
| `pnpm type-check` | Type-check the app and configs with `vue-tsc --build`. |
| `pnpm test:unit` | Run Vitest in watch mode. |
| `pnpm test:unit --run` | Run the unit suite once (CI mode). |
| `pnpm lint` | Run oxlint and ESLint. **Both apply `--fix` automatically.** |
| `pnpm format` | Format `src/` with Prettier. |

Prettier is configured with no semicolons, single quotes, and a 100-character print width.

## How it works

### App startup and routing

`src/main.ts` creates the Vue app with Pinia and Vue Router. `App.vue` is a single
`RouterView`; layouts live in the views themselves.

| Route | View | Notes |
| --- | --- | --- |
| `/` | `HomeView` | Marketing/intro page with a sign-in link. |
| `/sign-in` | `SignInView` | Wraps the start and verify forms. |
| `/:workspaceSlug` | `WorkspaceLayoutView` | Workspace toolbar + nested `WorkView` (route name `work`). |

The workspace route has a `beforeEnter` guard that calls
`socketStore.connect(workspaceSlug)`. Connecting fetches a token from
`/api/sign-in/token?workspaceSlug=...`, opens the WebSocket, and records the
`workspaceId`/`userId` returned by the backend. If the socket cannot connect, navigation
is aborted.

### Sign-in flow

```mermaid
sequenceDiagram
    participant SPA
    participant API as Phoenix API
    participant WS as Phoenix Socket

    SPA->>API: POST /api/sign-in/start {email}
    API-->>SPA: 200 {status: "pending-verification"} + session cookie
    SPA->>API: POST /api/sign-in/verify {email, code}
    API-->>SPA: 200 {status: "signed-in", workspaceSlug} + session cookie
    SPA->>API: GET /api/sign-in/token?workspaceSlug=...
    API-->>SPA: {token, workspaceId, userId}
    SPA->>WS: connect with token
    SPA->>WS: join user:<userId>
    WS-->>SPA: thread / message / watermark events
```

The API client always sends `credentials: "include"`, so the browser's session cookie flows
to the backend. All requests and responses are JSON; ISO 8601 strings are revived into
`Date` objects.

### State stores

| Store | Responsibility |
| --- | --- |
| `socket` | Owns the Phoenix `Socket`, connection state, workspace/user ids, and the shared `user:<id>` channel. `onUserEvent` returns an unsubscribe function. |
| `user` | Fetches the workspace user list, caches it for one day per workspace, and exposes `me` and `user(id)`. Assigns DiceBear avatars seeded by handle. |
| `workspace` | Fetches workspace metadata and caches it for one day. |

The socket itself is held in a `shallowRef` on purpose: a deep Vue proxy breaks
`phoenix.js`, which compares connection objects by identity.

### Realtime events

All components share one `user:<userId>` channel. These are the events the app consumes:

| Event | Consumed by | Effect |
| --- | --- | --- |
| `thread` | Work view | Updates a thread's counters and timestamps. |
| `thread-message` | Thread message list | Appends a message to the open thread (other threads are ignored). |
| `latest-thread-message` | Work view | Updates a thread summary's preview and activity time. |
| `thread-member` | Work view | Adds a membership row and the corresponding watermark. |
| `watermark` | Work view | Updates the user's read position. |
| `inbound-zap` | Work view | Marks a thread active via its unacknowledged zap. |

A thread is considered active when it has an inbound zap or when
`watermark.sequenceNumber < thread.messageCount`.

### Sending messages

`ThreadMessageContainer` generates a UUID with `crypto.randomUUID()` and stores a pending
copy keyed by that `idempotencyKey`. It then POSTs `{content, idempotencyKey, inviteUserIds}`
to `/api/workspaces/:workspaceId/threads/:threadId/messages`.

The server response includes every message written by the request (invitations come
first), and the same rows also arrive over the socket. Both paths go through the same map,
and any message carrying the pending key removes the optimistic copy, so the message is
rendered once.

### Mentions and invitations

Mentions use the same inline token as the backend:

```text
@[Display Name](user:<uuid>)
```

`useMentions` detects an `@` query at the caret, filters workspace users by display name or
handle, and inserts a token. `mentionIds` extracts the distinct users from the draft. If a
mentioned user is not already a member, the composer shows an invite chip; only explicitly
invited users are sent in `inviteUserIds`, because the backend rejects invites for users
that were not mentioned.

### Markdown rendering

`src/lib/markdown.ts` configures markdown-it with `html: false`, `linkify: true`, and
`breaks: true`. It adds:

- a mention rule that emits `<span class="md-mention" data-user-id="...">`,
- hardened links (`target="_blank"`, `rel="noopener noreferrer nofollow"`),
- image rendering only for `allowedHosts` (other images degrade to links),
- YouTube and Vimeo embeds only for allowlisted hosts (no hosts are allowed by default),
- `renderPreview` for stripping markdown and truncating thread previews.

`MarkdownContent.vue` renders the HTML and emits `mentionClick` when a chip is clicked.

## Project structure

```text
src/
  api/client.ts          # fetch wrapper, error handling, Date revival
  components/
    sign-in/             # Start and verify sign-in forms
    ui/                  # shadcn-vue primitives (button, card, field, input, ...)
    workspace/           # workspace toolbars, thread cards, composer, markdown
  composables/
    localStorage.ts      # typed, JSON-backed localStorage ref
    useMentions.ts       # @mention query, suggestions, insertion
  lib/
    markdown.ts          # safe markdown renderer + plain-text preview
    mentions.ts          # mention token parsing/building and display names
    utils.ts             # cn() and timestamp formatting
  router/index.ts        # routes and workspace socket guard
  stores/                # Pinia stores: socket, user, workspace
  types/                 # API response and domain types
  views/                 # Home, SignIn, workspace layout, WorkView
  __tests__/             # Vitest specs
```

## Testing

```sh
pnpm test:unit --run
pnpm test:unit --run src/__tests__/markdown.spec.ts
```

Vitest runs in `jsdom` with Vue Test Utils. The suite covers mention parsing and rendering,
markdown safety and previews, the socket store (including join-once and unsubscribe
behavior), the work view's empty state and event bindings, message loading/optimistic
sends, and the composer's mention/invite/keyboard behavior.

`vitest.config.ts` is intentionally separate from `vite.config.ts`: the Cloudflare and Vue
DevTools plugins start their own servers, which makes Vitest fail with
"There is already a server associated with the config". Keep them separate when adding
test configuration.

There is no end-to-end suite yet; `e2e/**` is excluded from Vitest.

## Build and deployment

```sh
pnpm build       # type-check + production bundle in dist/
pnpm preview     # build, then serve the Worker locally
pnpm deploy      # build, then deploy with Wrangler
```

The app deploys as Cloudflare Workers static assets. `wrangler.jsonc` enables
`not_found_handling: "single-page-application"` so client-side routes work on refresh, and
turns on `nodejs_compat`.

`VITE_API_BASE_URL` and `VITE_PHOENIX_SOCKET_URL` are compiled into the bundle. Set them in
the build environment (for example a CI secret or `.env.production`) before running
`pnpm build`/`pnpm deploy`; changing them only in the Cloudflare dashboard will not update
an existing build.

You will need Wrangler authentication (`wrangler login` or a `CLOUDFLARE_API_TOKEN`) before
deploying.

## Troubleshooting

**Sign-in fails with a network or CORS error** — confirm `VITE_API_BASE_URL` points at the
backend and that the app origin is listed in the backend's `:cors_origins`.

**The workspace route bounces or stays blank** — the guard could not connect the socket.
Check `VITE_PHOENIX_SOCKET_URL` (it must use `ws://` or `wss://` and end in
`/workspace-socket`) and that `/api/sign-in/token` returns a token. A missing or
cross-site session cookie also causes this.

**Requests return `401 Not signed in`** — the session cookie is not reaching the API. The
client already uses `credentials: "include"`; check the API origin and cookie settings.

**Mention suggestions are empty** — the user store has not loaded yet, or the socket is
disconnected. Suggestions come from the workspace user list, not a local directory.

**`pnpm build` fails on types but the dev server works** — run `pnpm type-check` for the
full `vue-tsc` output. Vite does not type-check during development.

**Vitest reports an existing server for the config** — use `vitest.config.ts` (the default
for the test script) instead of reusing `vite.config.ts`.

**`wrangler deploy` is unauthorized** — run `wrangler login` or provide
`CLOUDFLARE_API_TOKEN`; the account must own the `legato-app` Worker.

## License

See [LICENSE](LICENSE). The project is source-available under a non-compete restriction;
review the terms before offering it as a hosted service.
