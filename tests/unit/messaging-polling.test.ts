import { describe, expect, it } from 'vitest';
import { canMarkMessagesRead, collectMessageDelta, otherParticipant } from '../../web/src/lib/message-polling.js';

type TestMessage = { id: string; sequence: number };

function page(messages: TestMessage[], hasMore: boolean) { return { messages, hasMore }; }

describe('M07 adaptive message polling', () => {
  it('drains all pages past the 100-message REST limit without advancing past a missing page', async () => {
    const all = Array.from({ length: 251 }, (_, index) => ({ id: `m-${index + 1}`, sequence: index + 1 }));
    const cursors: number[] = [];
    const result = await collectMessageDelta(async (cursor) => {
      cursors.push(cursor);
      const batch = all.filter((message) => message.sequence > cursor).slice(0, 100);
      return page(batch, batch.length === 100);
    }, 0);

    expect(result.messages).toHaveLength(251);
    expect(result.messages[0]?.sequence).toBe(1);
    expect(result.messages.at(-1)?.sequence).toBe(251);
    expect(result.lastSequence).toBe(251);
    expect(result.hasMore).toBe(false);
    expect(cursors).toEqual([0, 100, 200]);
  });

  it('keeps the cursor at the last delivered message and resumes remaining pages next poll', async () => {
    const firstTick = await collectMessageDelta(async (cursor) => {
      const batch = Array.from({ length: 2 }, (_, index) => cursor + index + 1).map((sequence) => ({ id: `m-${sequence}`, sequence }));
      return page(batch, true);
    }, 10, 2);
    expect(firstTick.lastSequence).toBe(14);
    expect(firstTick.messages.map((message) => message.sequence)).toEqual([11, 12, 13, 14]);
    expect(firstTick.hasMore).toBe(true);
  });

  it('stops safely if a server page cannot advance the sequence cursor', async () => {
    const result = await collectMessageDelta(async () => page([{ id: 'duplicate', sequence: 8 }], true), 8);
    expect(result.messages).toEqual([]);
    expect(result.lastSequence).toBe(8);
    expect(result.hasMore).toBe(false);
  });
});

describe('M07 conversation participant labels', () => {
  const participants = [
    { userId: 'customer-id', role: 'customer', displayName: 'ليلى العميلة' },
    { userId: 'vendor-id', role: 'vendor', displayName: 'متجر النخيل' },
  ];
  it('chooses the vendor label for the customer and customer label for the vendor, not array position', () => {
    expect(otherParticipant(participants, 'customer-id', 'customer')?.displayName).toBe('متجر النخيل');
    expect(otherParticipant(participants, 'vendor-id', 'vendor')?.displayName).toBe('ليلى العميلة');
    expect(otherParticipant(participants, 'customer-id', 'customer')?.userId).not.toBe('customer-id');
  });
});

describe('M07 read-state visibility guard', () => {
  const visible = { documentVisible: true, documentFocused: true, conversationSelected: true, conversationInViewport: true };
  it('marks read only while the active conversation is visible, focused, selected, and in the viewport', () => {
    expect(canMarkMessagesRead(visible)).toBe(true);
    expect(canMarkMessagesRead({ ...visible, documentVisible: false })).toBe(false);
    expect(canMarkMessagesRead({ ...visible, documentFocused: false })).toBe(false);
    expect(canMarkMessagesRead({ ...visible, conversationSelected: false })).toBe(false);
    expect(canMarkMessagesRead({ ...visible, conversationInViewport: false })).toBe(false);
  });
});
