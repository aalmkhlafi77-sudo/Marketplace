export interface DeltaPage<T extends { sequence: number }> {
  messages: T[];
  hasMore?: boolean;
}

export interface CollectedDelta<T extends { sequence: number }> {
  messages: T[];
  lastSequence: number;
  hasMore: boolean;
}

/** Drain bounded REST delta pages without jumping the cursor to the server's head. */
export async function collectMessageDelta<T extends { id: string; sequence: number }>(
  fetchPage: (afterSequence: number, limit: number) => Promise<DeltaPage<T>>,
  afterSequence: number,
  maxPages = 20,
  limit = 100,
): Promise<CollectedDelta<T>> {
  let cursor = afterSequence;
  let hasMore = true;
  let pages = 0;
  const messages: T[] = [];
  const seen = new Set<string>();

  while (hasMore && pages < maxPages) {
    const page = await fetchPage(cursor, limit);
    pages += 1;
    if (page.messages.length === 0) {
      hasMore = false;
      break;
    }

    let nextCursor = cursor;
    for (const message of page.messages) {
      if (message.sequence > cursor && !seen.has(message.id)) {
        seen.add(message.id);
        messages.push(message);
      }
      nextCursor = Math.max(nextCursor, message.sequence);
    }
    if (nextCursor <= cursor) {
      hasMore = false;
      break;
    }
    cursor = nextCursor;
    hasMore = page.hasMore ?? page.messages.length === limit;
  }

  messages.sort((a, b) => a.sequence - b.sequence);
  return { messages, lastSequence: cursor, hasMore };
}

export function otherParticipant<T extends { userId: string; role: string }>(participants: T[], currentUserId: string, currentRole: string): T | undefined {
  const preferredRole = currentRole === 'customer' ? 'vendor' : currentRole === 'vendor' ? 'customer' : 'vendor';
  return participants.find((participant) => participant.userId !== currentUserId && participant.role === preferredRole)
    ?? participants.find((participant) => participant.userId !== currentUserId);
}

export function canMarkMessagesRead(state: {
  documentVisible: boolean;
  documentFocused: boolean;
  conversationSelected: boolean;
  conversationInViewport: boolean;
}): boolean {
  return state.documentVisible && state.documentFocused && state.conversationSelected && state.conversationInViewport;
}
