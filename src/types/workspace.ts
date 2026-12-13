export type Workspace = {
  id: string
  slug: string
  name: string
  logoUrl: string
  isDeleted: boolean
  updatedAt: Date
}

export type User = {
  id: string
  handle: string
  firstName: string
  lastName: string
  avatarUrl: string
  isGuest: boolean
  isDeleted: boolean
  updatedAt: Date
}

export type Thread = {
  id: string
  name: string
  isPrivate: boolean
  messageCount: number
  isDeleted: boolean
  lastMessageAt: Date
  insertedAt: Date
  updatedAt: Date
}

export type ThreadMember = {
  id: string
  workspaceId: string
  threadId: string
  userId: string
  watermark: number
  watermarkUpdatedAt: Date | null
  isDeleted: boolean
  insertedBy: string
  updatedBy: string
  insertedAt: Date
  updatedAt: Date
}

export type Watermark = {
  threadId: string
  sequenceNumber: number
  updatedAt: Date | null
}

export type ThreadMessageKind = 'user_message' | 'thread_invite' | 'thread_member_added'

// `user_message` metadata is always empty. System messages carry the ids needed
// to render them without parsing `content`.
export type ThreadMessageMetadata = {
  invitedUserId?: string
  invitedByUserId?: string
}

export type ThreadMessage = {
  id: string
  workspaceId: string
  version: number
  threadId: string
  userId: string
  content: string
  contentFormatVersion: number
  kind: ThreadMessageKind
  metadata: ThreadMessageMetadata
  idempotencyKey: string | null
  sequenceNumber: number
  isDeleted: boolean
  insertedBy: string | null
  updatedBy: string | null
  insertedAt: Date
  updatedAt: Date
}

// A message the user has sent but the server has not acknowledged yet. Keyed by
// the same idempotency key that was sent, so the response and socket copies can
// replace it.
export type PendingThreadMessage = {
  pending: true
  idempotencyKey: string
  threadId: string
  userId: string
  content: string
  insertedAt: Date
}

export type DisplayMessage = ThreadMessage | PendingThreadMessage

export type PostMessageRequest = {
  content: string
  idempotencyKey: string
  inviteUserIds?: string[]
}

// The post response is the created message plus every message written by the
// request (invitations precede the user message).
export type PostMessageResponse = ThreadMessage & { messages: ThreadMessage[] }

// A page returned by GET thread messages. The sequence numbers let the client
// page in either direction and anchor the first render on the last-read message.
export type GetMessagesResponse = {
  messages: ThreadMessage[]
  lastReadSequenceNumber: number | null
  oldestSequenceNumber: number | null
  newestSequenceNumber: number | null
  hasMoreBefore: boolean
  hasMoreAfter: boolean
}

export type Zap = {
  id: string
  fromUserId: string
  toUserId: string
  threadId: string
  messageId: string
  isDeleted: boolean
  isAcked: boolean
  insertedAt: Date
  updatedAt: Date
}

export class ThreadSummary {
  // 1. Property Declarations with Type Annotations
  thread: Thread | null
  inboundZaps: Map<string, Zap>
  threadMembers: Map<string, ThreadMember>
  watermark: Watermark | null
  latestMessage: ThreadMessage | null

  // 2. The Constructor to Initialize Properties
  constructor() {
    this.thread = null
    this.inboundZaps = new Map()
    this.threadMembers = new Map()
    this.watermark = null
    this.latestMessage = null
  }

  setThread(thread: Thread): void {
    const old = this.thread
    if (!old || old.updatedAt.getTime() < thread.updatedAt.getTime()) {
      this.thread = thread
    }
  }

  setInboundZap(zap: Zap): void {
    const { id } = zap

    const old = this.inboundZaps.get(id)
    if (!old || old.updatedAt.getTime() < zap.updatedAt.getTime()) {
      this.inboundZaps.set(id, zap)
    }
  }

  setThreadMember(threadMember: ThreadMember): void {
    const { id } = threadMember

    const old = this.threadMembers.get(id)
    if (!old || old.updatedAt.getTime() < threadMember.updatedAt.getTime()) {
      this.threadMembers.set(id, threadMember)
    }
  }

  setWatermark(watermark: Watermark): void {
    const old = this.watermark
    const oldTime = old?.updatedAt?.getTime() ?? -Infinity
    const newTime = watermark.updatedAt?.getTime() ?? -Infinity

    if (!old || newTime >= oldTime) {
      this.watermark = watermark
    }
  }

  setLatestMessage(threadMessage: ThreadMessage): void {
    const old = this.latestMessage
    if (!old || old.sequenceNumber < threadMessage.sequenceNumber) {
      this.latestMessage = threadMessage
      if (this.thread && threadMessage.sequenceNumber > this.thread.messageCount) {
        this.thread.messageCount = threadMessage.sequenceNumber
        this.thread.lastMessageAt = threadMessage.updatedAt
      }
    }
  }
}

// Raw payload returned by the thread-summaries endpoints; collections are arrays
// rather than the Maps used by ThreadSummary.
export type ThreadSummaryResponse = {
  thread: Thread | null
  inboundZaps?: Zap[]
  threadMembers: ThreadMember[]
  watermark: Watermark | null
  latestMessage: ThreadMessage | null
}
