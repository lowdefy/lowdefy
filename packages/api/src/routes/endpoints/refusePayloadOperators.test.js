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
import { Decimal128, ObjectId } from 'mongodb';
import { UserError } from '@lowdefy/errors';

import refusePayloadOperators from './refusePayloadOperators.js';

const subject = 'Request "get_invitation"';

function refusal(payload, allow) {
  try {
    refusePayloadOperators({ payload, allow, subject });
  } catch (error) {
    return error;
  }
  return null;
}

test('refusePayloadOperators refuses a top-level operator object with a UserError', () => {
  const error = refusal({ id: { $ne: null } });
  expect(error).toBeInstanceOf(UserError);
  expect(error.message).toEqual(
    'Request "get_invitation" refuses payload keys that start with "$". Found one at "id.$ne".'
  );
});

test('refusePayloadOperators refuses a "$" key at the root of the payload', () => {
  expect(refusal({ $where: 'sleep(1000)' }).message).toContain('Found one at "$where".');
});

test('refusePayloadOperators refuses a "$" key nested three deep', () => {
  expect(refusal({ a: { b: { c: { $gt: '' } } } }).message).toContain('Found one at "a.b.c.$gt".');
});

test('refusePayloadOperators refuses a "$" key inside an array element', () => {
  expect(refusal({ ids: ['a', { $regex: '.*' }] }).message).toContain(
    'Found one at "ids[1].$regex".'
  );
  expect(refusal([{ $ne: null }]).message).toContain('Found one at "[0].$ne".');
});

test('refusePayloadOperators names the first refused key in document order', () => {
  expect(refusal({ a: { deep: { $gt: 1 } }, $or: [] }).message).toContain(
    'Found one at "a.deep.$gt".'
  );
});

test('refusePayloadOperators passes a payload with no "$" keys and leaves "$" strings alone', () => {
  expect(refusal({ id: 'abc', nested: [{ name: '$price' }], count: 0, empty: null })).toBe(null);
  expect(refusal(undefined)).toBe(null);
  expect(refusal('$ne')).toBe(null);
});

test('refusePayloadOperators does not walk into a Date, an ObjectId or a Decimal128', () => {
  // Each carries a "$" property of its own, which a walk into it would refuse.
  const payload = {
    at: Object.assign(new Date('2026-01-01T00:00:00.000Z'), { $x: 1 }),
    id: Object.assign(new ObjectId(), { $x: 1 }),
    amount: Object.assign(Decimal128.fromString('1.5'), { $x: 1 }),
  };
  expect(refusal(payload)).toBe(null);
});

test('refusePayloadOperators walks an Error, since a deserialized "~e" holds the caller keys', () => {
  expect(refusal({ id: Object.assign(new Error('x'), { $ne: null }) }).message).toContain(
    'Found one at "id.$ne".'
  );
  const error = Object.assign(new Error('x'), { received: { a: { $gt: 1 } } });
  expect(refusal({ error }).message).toContain('Found one at "error.received.a.$gt".');
  expect(refusal({ error }, { allow: ['error.received'] })).toBe(null);
  const cause = Object.assign(new Error('cause'), { $where: 'x' });
  expect(refusal({ error: Object.assign(new Error('x'), { cause }) }).message).toContain(
    'Found one at "error.cause.$where".'
  );
});

test('refusePayloadOperators passes an Error with no "$" keys', () => {
  const error = Object.assign(new Error('x'), { received: { a: 1 }, configKey: 'k' });
  expect(refusal({ error })).toBe(null);
});

test('refusePayloadOperators with payloadOperators allow passes every key', () => {
  expect(refusal({ query: { $or: [{ a: { $gt: 1 } }] } }, 'allow')).toBe(null);
});

test('refusePayloadOperators with allow paths passes keys under the paths through arrays and refuses the rest', () => {
  const allow = { allow: ['messages', 'context.schema'] };
  expect(
    refusal(
      {
        messages: [{ input: { $gt: 1 } }, { parts: [{ $type: 'text' }] }],
        context: { schema: { $ref: '#/a' } },
      },
      allow
    )
  ).toBe(null);
  expect(
    refusal({ messages: [{ input: { $gt: 1 } }], conversationId: { $ne: null } }, allow).message
  ).toContain('Found one at "conversationId.$ne".');
  expect(refusal({ context: { other: { $ne: null } } }, allow).message).toContain(
    'Found one at "context.other.$ne".'
  );
});

test('refusePayloadOperators allow paths apply to every element of an array on the path', () => {
  const allow = { allow: ['rows.data'] };
  expect(refusal({ rows: [{ data: { $a: 1 } }, { data: { $b: 2 } }] }, allow)).toBe(null);
  expect(refusal({ rows: [{ data: {}, id: { $ne: null } }] }, allow).message).toContain(
    'Found one at "rows[0].id.$ne".'
  );
});

test('refusePayloadOperators allow paths do not allow their parent or a key that only shares a prefix', () => {
  const allow = { allow: ['messages', 'context.schema'] };
  expect(refusal({ context: { $ne: null } }, allow).message).toContain(
    'Found one at "context.$ne".'
  );
  expect(refusal({ messagesOld: { $ne: null } }, allow).message).toContain(
    'Found one at "messagesOld.$ne".'
  );
  expect(refusal({ context: { schemaX: { $gt: '' } } }, allow).message).toContain(
    'Found one at "context.schemaX.$gt".'
  );
  expect(refusal({ $where: '1', messages: [] }, allow).message).toContain('Found one at "$where".');
});

test('refusePayloadOperators never puts a value in the message', () => {
  const error = refusal({ email: { $regex: 'secret-value@example.com' } });
  expect(error.message).not.toContain('secret-value');
});

test('refusePayloadOperators cuts a long key in the message', () => {
  const key = `$${'x'.repeat(499)}`;
  const error = refusal({ id: { [key]: 1 } });
  expect(error.message).toContain(`Found one at "id.${key.slice(0, 64)}...".`);
  expect(error.message).not.toContain(key);
});

test('refusePayloadOperators walks a deeply nested payload without overflowing the stack', () => {
  let payload = { $ne: null };
  for (let depth = 0; depth < 20000; depth += 1) {
    payload = { a: payload };
  }
  const error = refusal(payload);
  expect(error).toBeInstanceOf(UserError);
  expect(error.message).toContain('Found one at "...');
  expect(error.message).toContain('.a.$ne".');
  expect(error.message.length).toBeLessThan(400);
});
