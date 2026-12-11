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

import { useMemo, useRef } from 'react';
import { useChat } from '@ai-sdk/react';
import {
  lastAssistantMessageIsCompleteWithApprovalResponses,
  lastAssistantMessageIsCompleteWithToolCalls,
} from 'ai';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import createLowdefyChatTransport from '../LowdefyChatTransport.js';
import recordRequestFinish from '../recordRequestFinish.js';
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

// The same paths through the real useChat and the block's chat transport.
const replyChunks = [
  { type: 'start', messageId: 'a1' },
  { type: 'start-step' },
  { type: 'text-start', id: 't1' },
  { type: 'text-delta', id: 't1', delta: 'Hello' },
  { type: 'text-end', id: 't1' },
  { type: 'finish-step' },
  { type: 'finish', finishReason: 'stop' },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// The whole reply body in one network chunk.
function oneChunkReply() {
  const body =
    replyChunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join('') + 'data: [DONE]\n\n';
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
}

// A server that has not answered yet: the request hangs until it is stopped.
function fetchNoReplyUntilStopped(path, init) {
  return new Promise((resolve, reject) => {
    init.signal.addEventListener('abort', () => {
      reject(new DOMException('The request was stopped.', 'AbortError'));
    });
  });
}

// A server that opens the stream at once, as the agent route does, with a `start`
// frame naming the reply being continued, and then writes nothing until the
// request is stopped: the approved tool or the model is still working. The frame's
// metadata shows the test when useChat has taken it.
const startFrame = { type: 'start', messageId: 'a1', messageMetadata: { opened: true } };

async function fetchStartFrameUntilStopped(path, init) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(startFrame)}\n\n`));
      init.signal.addEventListener('abort', () => {
        controller.error(new DOMException('The request was stopped.', 'AbortError'));
      });
    },
  });
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
}

const askedForApproval = {
  id: 'a1',
  role: 'assistant',
  parts: [
    { type: 'step-start' },
    { type: 'text', text: 'Delete it?', state: 'done' },
    {
      type: 'tool-deleteRecord',
      toolCallId: 'call1',
      state: 'approval-requested',
      input: { id: 1 },
      approval: { id: 'approval1' },
    },
  ],
};

function renderChat({ fetchApi, initialMessages, seenStatuses = [] }) {
  const methods = { triggerEvent: vi.fn() };
  const view = renderHook(() => {
    const finishMetaRef = useRef(null);
    const requestRef = useRef({ replyReceived: false, left: false });
    const transport = useMemo(
      () =>
        createLowdefyChatTransport({
          fetchApi,
          pageId: 'page',
          agentId: 'agent',
          conversationId: 'c1',
          sharedStateRef: { current: null },
          sharedStateReadOnlyRef: { current: false },
          requestRef,
        }),
      []
    );
    const chat = useChat({
      id: 'c1',
      messages: initialMessages,
      transport,
      throttle: 50,
      sendAutomaticallyWhen: (args) =>
        lastAssistantMessageIsCompleteWithToolCalls(args) ||
        lastAssistantMessageIsCompleteWithApprovalResponses(args),
      onFinish: (options) => {
        recordRequestFinish({ options, finishMetaRef, requestRef });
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
  return { ...view, methods, seenStatuses };
}

let actEnvironment;
beforeEach(() => {
  actEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT;
  // Let React schedule renders as it does in a browser, not flush them inside act().
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});
afterEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = actEnvironment;
});

test('AgentChat fires onMessageComplete for a reply useChat receives in one chunk', async () => {
  const seenStatuses = [];
  // Answer once React has rendered `submitted`, so the whole reply lands in a later render.
  async function fetchOneChunkReply() {
    await waitFor(() => expect(seenStatuses).toContain('submitted'));
    return oneChunkReply();
  }
  const { result, methods } = renderChat({ fetchApi: fetchOneChunkReply, seenStatuses });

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

test('AgentChat does not report the previous reply again when the send after a tool approval is stopped before any reply arrives', async () => {
  // The send after an approval continues the reply that asked for it, so useChat's
  // onFinish names that reply even though this request wrote nothing to it.
  const fetchApi = vi.fn(fetchNoReplyUntilStopped);
  const { result, methods } = renderChat({
    fetchApi,
    initialMessages: [userMessage, askedForApproval],
  });

  result.current.addToolApprovalResponse({ id: 'approval1', approved: true });
  await waitFor(() => expect(fetchApi).toHaveBeenCalledTimes(1));
  result.current.stop();
  await waitFor(() => expect(result.current.status).toBe('ready'));
  await sleep(100);

  expect(completeEvents(methods)).toHaveLength(0);
});

test('AgentChat does not report the previous reply again when the send after a tool approval is stopped after only the stream start arrived', async () => {
  // The agent route sends `start`, naming the reply being continued, as soon as the
  // stream opens. A stop while the approved tool or the model is still working has
  // received nothing of the reply.
  const fetchApi = vi.fn(fetchStartFrameUntilStopped);
  const { result, methods } = renderChat({
    fetchApi,
    initialMessages: [userMessage, askedForApproval],
  });

  result.current.addToolApprovalResponse({ id: 'approval1', approved: true });
  await waitFor(() => expect(fetchApi).toHaveBeenCalledTimes(1));
  // useChat writes the `start` frame into the reply it continues without leaving `submitted`.
  await waitFor(() => expect(result.current.messages[1].metadata).toEqual({ opened: true }));
  expect(result.current.status).toBe('submitted');
  result.current.stop();
  await waitFor(() => expect(result.current.status).toBe('ready'));
  await sleep(100);

  expect(completeEvents(methods)).toHaveLength(0);
});
