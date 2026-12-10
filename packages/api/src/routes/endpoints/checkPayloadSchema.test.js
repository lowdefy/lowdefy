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

import checkPayloadSchema from './checkPayloadSchema.js';

const payloadSchema = {
  type: 'object',
  properties: { status: { type: ['string', 'null'], enum: ['open', null] } },
  required: ['status'],
};

test('checkPayloadSchema returns null for a payload that matches', () => {
  expect(
    checkPayloadSchema({ payload: { status: 'open' }, payloadSchema, subject: 'request "x"' })
  ).toBe(null);
});

test('checkPayloadSchema returns the message naming the subject and the most specific error', () => {
  const refusal = checkPayloadSchema({
    payload: { status: 1 },
    payloadSchema,
    subject: 'request "set_status"',
  });
  expect(refusal.message).toBe(
    'Payload for request "set_status" does not match its payloadSchema at /status: must be equal to one of the allowed values (open, null).'
  );
  expect(refusal.errors.map((error) => error.keyword)).toEqual(['type', 'enum']);
});

test('checkPayloadSchema compiles a schema object once', () => {
  const schema = { type: 'object' };
  const subject = 'endpoint "e"';
  checkPayloadSchema({ payload: {}, payloadSchema: schema, subject });
  expect(checkPayloadSchema({ payload: [], payloadSchema: schema, subject }).message).toBe(
    'Payload for endpoint "e" does not match its payloadSchema at (root): must be object.'
  );
});
