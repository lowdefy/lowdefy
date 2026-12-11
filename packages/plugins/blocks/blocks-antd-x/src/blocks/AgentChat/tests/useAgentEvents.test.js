/*
  Copyright 2020-2026 Lowdefy, Inc

  Licensed under the Apache License, Version 2.0 (the "License");
  you may not use this file except in compliance with the License.
  You may obtain a copy of the License at

      http://www.apache.org/licenses/LICENSE-2.0

  Unless required by applicable law or agreed to in writing, software
  distributed under the License is distributed on an "AS IS" BASIS,
  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
  See the License for the specific language governing permissions and
  limitations under the License.
*/

// @vitest-environment jsdom

import { useRef } from 'react';
import { useChat } from '@ai-sdk/react';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import useAgentEvents from '../useAgentEvents.js';

const userMessage = { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Hi' }] };
const reply = { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: 'Hello' }] };
const olderReply = { id: 'a0', role: 'assistant', parts: [{ type: 'text', text: 'Earlier' }] };

function completeEvents(methods) {
  return methods.triggerEvent.mock.calls
    .map(([arg]) => arg)
    .filter((arg) => arg.name === 'onMessageComplete');
}

function renderEvents(initialProps) {
  const methods = { triggerEvent: vi.fn() };
  const finishMetaRef = { current: null };
  const view = renderHook(
    ({ messages, status, conversationId }) =>
      useAgentEvents({ messages, status, methods, finishMetaRef, conversationId }),
    { initialProps: { conversationId: 'c1', ...initialProps } }
  );
  return { ...view, methods, finishMetaRef };
}

test('useAgentEvents fires onMessageComplete when a reply goes from submitted straight to ready', () => {
  // A reply whose whole body arrives in one network chunk: useChat batches the
  // streaming and ready statuses into one render, so `streaming` is never seen.
  const { rerender, methods, finishMetaRef } = renderEvents({ messages: [], status: 'ready' });
  rerender({ messages: [userMessage], status: 'submitted' });
  finishMetaRef.current = {
    messageId: 'a1',
    finishReason: 'stop',
    isAbort: false,
    isDisconnect: false,
  };
  rerender({ messages: [userMessage, reply], status: 'ready' });

  const events = completeEvents(methods);
  expect(events).toHaveLength(1);
  expect(events[0].event).toEqual({
    role: 'assistant',
    content: 'Hello',
    messageId: 'a1',
    parts: reply.parts,
    finishReason: 'stop',
    isAbort: false,
    isDisconnect: false,
    messages: [userMessage, reply],
  });
});

test('useAgentEvents fires onMessageComplete once for a reply that streams, however often it re-renders', () => {
  const { rerender, methods, finishMetaRef } = renderEvents({ messages: [], status: 'ready' });
  rerender({ messages: [userMessage], status: 'submitted' });
  rerender({ messages: [userMessage, reply], status: 'streaming' });
  finishMetaRef.current = {
    messageId: 'a1',
    finishReason: 'stop',
    isAbort: false,
    isDisconnect: false,
  };
  rerender({ messages: [userMessage, reply], status: 'ready' });
  rerender({ messages: [userMessage, { ...reply }], status: 'ready' });
  rerender({ messages: [userMessage, { ...reply }], status: 'ready' });

  const events = completeEvents(methods);
  expect(events).toHaveLength(1);
  expect(events[0].event.messageId).toBe('a1');
  expect(finishMetaRef.current).toBe(null);
});

test('useAgentEvents reports abort metadata for a reply stopped while streaming', () => {
  const { rerender, methods, finishMetaRef } = renderEvents({ messages: [], status: 'ready' });
  rerender({ messages: [userMessage], status: 'submitted' });
  rerender({ messages: [userMessage, reply], status: 'streaming' });
  finishMetaRef.current = {
    messageId: 'a1',
    finishReason: undefined,
    isAbort: true,
    isDisconnect: false,
  };
  rerender({ messages: [userMessage, reply], status: 'ready' });

  const events = completeEvents(methods);
  expect(events).toHaveLength(1);
  expect(events[0].event.isAbort).toBe(true);
  expect(events[0].event.messageId).toBe('a1');
});

test('useAgentEvents does not fire onMessageComplete for an older reply when a send is stopped before any reply arrives', () => {
  const { rerender, methods, finishMetaRef } = renderEvents({
    messages: [olderReply],
    status: 'ready',
  });
  rerender({ messages: [olderReply, userMessage], status: 'submitted' });
  // useChat reports the empty message it was about to fill, which never joined the list.
  finishMetaRef.current = {
    messageId: 'never-shown',
    finishReason: undefined,
    isAbort: true,
    isDisconnect: false,
  };
  rerender({ messages: [olderReply, userMessage], status: 'ready' });

  expect(completeEvents(methods)).toHaveLength(0);
});

test('useAgentEvents does not fire onMessageComplete when a reply fails', () => {
  const { rerender, methods, finishMetaRef } = renderEvents({ messages: [], status: 'ready' });
  rerender({ messages: [userMessage], status: 'submitted' });
  rerender({ messages: [userMessage, reply], status: 'streaming' });
  finishMetaRef.current = {
    messageId: 'a1',
    finishReason: undefined,
    isAbort: false,
    isDisconnect: false,
  };
  rerender({ messages: [userMessage, reply], status: 'error' });
  // clearError moves the chat back to ready without a new reply.
  rerender({ messages: [userMessage, reply], status: 'ready' });

  expect(completeEvents(methods)).toHaveLength(0);
});

test('useAgentEvents does not fire onMessageComplete for the thread being left on a conversation switch', () => {
  const { rerender, methods, finishMetaRef } = renderEvents({ messages: [], status: 'ready' });
  rerender({ messages: [userMessage], status: 'submitted' });
  rerender({ messages: [userMessage, reply], status: 'streaming' });
  // useChat swaps to the new conversation's idle chat; the old one is stopped afterwards.
  rerender({ messages: [], status: 'ready', conversationId: 'c2' });
  finishMetaRef.current = {
    messageId: 'a1',
    finishReason: undefined,
    isAbort: true,
    isDisconnect: false,
  };
  rerender({ messages: [userMessage, reply], status: 'ready', conversationId: 'c2' });

  expect(completeEvents(methods)).toHaveLength(0);
});

// The same path through the real useChat, with a reply that arrives in one network chunk.
const replyChunks = [
  { type: 'start', messageId: 'a1' },
  { type: 'start-step' },
  { type: 'text-start', id: 't1' },
  { type: 'text-delta', id: 't1', delta: 'Hello' },
  { type: 'text-end', id: 't1' },
  { type: 'finish-step' },
  { type: 'finish', finishReason: 'stop' },
];

function createOneChunkTransport() {
  return {
    async sendMessages() {
      // Network latency: React renders `submitted` before the body arrives.
      await new Promise((resolve) => setTimeout(resolve, 20));
      return new ReadableStream({
        start(controller) {
          replyChunks.forEach((chunk) => controller.enqueue(chunk));
          controller.close();
        },
      });
    },
    async reconnectToStream() {
      return null;
    },
  };
}

let actEnvironment;
beforeEach(() => {
  actEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT;
});
afterEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = actEnvironment;
});

test('AgentChat fires onMessageComplete for a reply useChat receives in one chunk', async () => {
  // Let React schedule renders as it does in a browser, not flush them inside act().
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
  const methods = { triggerEvent: vi.fn() };
  const transport = createOneChunkTransport();
  const seenStatuses = [];
  const { result } = renderHook(() => {
    const finishMetaRef = useRef(null);
    const chat = useChat({
      id: 'c1',
      transport,
      throttle: 50,
      onFinish: (options) => {
        finishMetaRef.current = {
          messageId: options.message.id,
          finishReason: options.finishReason,
          isAbort: options.isAbort,
          isDisconnect: options.isDisconnect,
        };
      },
    });
    seenStatuses.push(chat.status);
    useAgentEvents({
      messages: chat.messages,
      status: chat.status,
      methods,
      finishMetaRef,
      conversationId: 'c1',
    });
    return chat;
  });

  result.current.sendMessage({ text: 'Hi' });

  await waitFor(() => expect(result.current.messages).toHaveLength(2));
  await waitFor(() => expect(result.current.status).toBe('ready'));
  // The case this guards: useChat never rendered `streaming` for this reply.
  expect(seenStatuses).not.toContain('streaming');
  await waitFor(() => expect(completeEvents(methods)).toHaveLength(1));
  const [complete] = completeEvents(methods);
  expect(complete.event.messageId).toBe('a1');
  expect(complete.event.content).toBe('Hello');
  expect(complete.event.finishReason).toBe('stop');
});
