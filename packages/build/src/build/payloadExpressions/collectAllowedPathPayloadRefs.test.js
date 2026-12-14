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

import collectAllowedPathPayloadRefs from './collectAllowedPathPayloadRefs.js';

test('collectAllowedPathPayloadRefs finds an allowed path read as a filter', () => {
  const properties = { filter: { _payload: 'messages' } };
  expect(collectAllowedPathPayloadRefs({ properties, allow: ['messages'] })).toEqual([
    { path: 'filter', key: 'messages' },
  ]);
});

test('collectAllowedPathPayloadRefs ignores an allowed path read outside a query', () => {
  const properties = { doc: { _payload: 'messages' }, filter: { _id: { _payload: 'id' } } };
  expect(collectAllowedPathPayloadRefs({ properties, allow: ['messages'] })).toEqual([]);
});

test('collectAllowedPathPayloadRefs finds reads under and above an allowed path', () => {
  const properties = {
    query: { content: { _payload: 'messages.0.content' } },
    pipeline: [{ $match: { _if: { then: { _payload: 'context' } } } }],
  };
  expect(
    collectAllowedPathPayloadRefs({ properties, allow: ['messages', 'context.schema'] })
  ).toEqual([
    { path: 'query.content', key: 'messages.0.content' },
    { path: 'pipeline[0].$match._if.then', key: 'context' },
  ]);
});

test('collectAllowedPathPayloadRefs finds a read of the whole payload', () => {
  const properties = { filter: { _payload: true } };
  expect(collectAllowedPathPayloadRefs({ properties, allow: ['messages'] })).toEqual([
    { path: 'filter', key: '' },
  ]);
});

test('collectAllowedPathPayloadRefs ignores a sibling path with a shared prefix', () => {
  const properties = { filter: { name: { _payload: 'messagesCount' } } };
  expect(collectAllowedPathPayloadRefs({ properties, allow: ['messages'] })).toEqual([]);
});
