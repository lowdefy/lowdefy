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

import { expect, test } from 'vitest';

import createLowdefyChatTransport from '../LowdefyChatTransport.js';

function sse(chunks) {
  const body =
    chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join('') + 'data: [DONE]\n\n';
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
}

async function sendAndRead(chunks) {
  const requestRef = { current: null };
  const transport = createLowdefyChatTransport({
    fetchApi: async () => sse(chunks),
    pageId: 'page',
    agentId: 'agent',
    conversationId: 'c1',
    sharedStateRef: { current: null },
    sharedStateReadOnlyRef: { current: false },
    requestRef,
  });
  const stream = await transport.sendMessages({
    chatId: 'c1',
    messages: [{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Hi' }] }],
    abortSignal: undefined,
    trigger: 'submit-message',
    messageId: undefined,
  });
  const received = [];
  for await (const chunk of stream) received.push(chunk);
  return { request: requestRef.current, received };
}

test('LowdefyChatTransport passes every chunk through unchanged', async () => {
  const chunks = [
    { type: 'start', messageId: 'a1' },
    { type: 'text-start', id: 't1' },
    { type: 'text-delta', id: 't1', delta: 'Hello' },
    { type: 'text-end', id: 't1' },
    { type: 'finish', finishReason: 'stop' },
  ];
  const { received } = await sendAndRead(chunks);
  expect(received).toEqual(chunks);
});

test('LowdefyChatTransport marks a request that received only framing chunks as having received no reply', async () => {
  const { request } = await sendAndRead([
    { type: 'start', messageId: 'a1' },
    { type: 'start-step' },
    { type: 'message-metadata', messageMetadata: { model: 'm' } },
    { type: 'data-progress', data: { step: 1 }, transient: true },
    { type: 'finish-step' },
    { type: 'finish' },
  ]);
  expect(request).toEqual({ replyReceived: false, left: false });
});

test('LowdefyChatTransport marks a request that received text as having received a reply', async () => {
  const { request } = await sendAndRead([
    { type: 'start', messageId: 'a1' },
    { type: 'text-start', id: 't1' },
  ]);
  expect(request.replyReceived).toBe(true);
});

test('LowdefyChatTransport marks a request that received a data part kept in the message as having received a reply', async () => {
  const { request } = await sendAndRead([
    { type: 'start', messageId: 'a1' },
    { type: 'data-chat-title', data: { title: 'Billing' } },
  ]);
  expect(request.replyReceived).toBe(true);
});
