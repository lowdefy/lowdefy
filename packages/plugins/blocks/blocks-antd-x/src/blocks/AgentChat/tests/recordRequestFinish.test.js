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

import recordRequestFinish from '../recordRequestFinish.js';

const earlierRecord = {
  messageId: 'a0',
  finishReason: 'tool-calls',
  isAbort: false,
  isDisconnect: false,
};

function finishOptions(overrides) {
  return {
    message: { id: 'a1', role: 'assistant', parts: [] },
    finishReason: 'stop',
    isAbort: false,
    isDisconnect: false,
    isError: false,
    ...overrides,
  };
}

function request(overrides) {
  return { current: { replyReceived: false, left: false, ...overrides } };
}

test('recordRequestFinish records the message a request wrote once some of its reply arrived', () => {
  const finishMetaRef = { current: earlierRecord };
  recordRequestFinish({
    options: finishOptions({ isAbort: true, finishReason: undefined }),
    finishMetaRef,
    requestRef: request({ replyReceived: true }),
  });
  expect(finishMetaRef.current).toEqual({
    messageId: 'a1',
    finishReason: undefined,
    isAbort: true,
    isDisconnect: false,
  });
});

test('recordRequestFinish keeps the earlier record when a request is stopped before any reply arrives', () => {
  const finishMetaRef = { current: earlierRecord };
  recordRequestFinish({
    options: finishOptions({ isAbort: true, finishReason: undefined }),
    finishMetaRef,
    requestRef: request({ replyReceived: false }),
  });
  expect(finishMetaRef.current).toBe(earlierRecord);
});

test('recordRequestFinish keeps no record when nothing has been recorded and a request is stopped before any reply arrives', () => {
  const finishMetaRef = { current: null };
  recordRequestFinish({
    options: finishOptions({ isAbort: true, finishReason: undefined }),
    finishMetaRef,
    requestRef: request({ replyReceived: false }),
  });
  expect(finishMetaRef.current).toBe(null);
});

test('recordRequestFinish drops any record when a request fails', () => {
  const finishMetaRef = { current: earlierRecord };
  recordRequestFinish({
    options: finishOptions({ isError: true, finishReason: undefined }),
    finishMetaRef,
    requestRef: request({ replyReceived: true }),
  });
  expect(finishMetaRef.current).toBe(null);
});

test('recordRequestFinish records nothing for a request from a conversation the block has left', () => {
  const finishMetaRef = { current: null };
  recordRequestFinish({
    options: finishOptions({ isAbort: true, finishReason: undefined }),
    finishMetaRef,
    requestRef: request({ replyReceived: true, left: true }),
  });
  expect(finishMetaRef.current).toBe(null);
});

test('recordRequestFinish keeps the current record when a request from a left conversation fails', () => {
  const finishMetaRef = { current: earlierRecord };
  recordRequestFinish({
    options: finishOptions({ isError: true, finishReason: undefined }),
    finishMetaRef,
    requestRef: request({ replyReceived: true, left: true }),
  });
  expect(finishMetaRef.current).toBe(earlierRecord);
});
