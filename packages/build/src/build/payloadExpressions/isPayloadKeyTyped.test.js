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

import isPayloadKeyTyped from './isPayloadKeyTyped.js';

const payloadSchema = {
  type: 'object',
  properties: {
    count: { type: 'number' },
    active: { type: 'boolean' },
    filter: { type: 'object' },
    code: { type: 'string', pattern: '^[a-z]+$' },
    name: { type: 'string' },
    loose: {},
    either: { type: ['string', 'number'] },
    ids: { type: 'array', items: { type: 'integer' } },
    user: { type: 'object', properties: { age: { type: 'integer' } } },
    point: {
      type: 'object',
      additionalProperties: false,
      properties: { x: { type: 'number' }, y: { type: 'number' } },
    },
    tags: { type: 'array', items: { type: 'string' } },
  },
};

test.each([
  ['count', true],
  ['active', true],
  ['filter', false],
  ['ids', true],
  ['point', true],
  ['tags', false],
  ['user', false],
  ['code', true],
  ['ids.0', true],
  ['ids[1]', true],
  ['user.age', true],
  ['name', false],
  ['loose', false],
  ['either', false],
  ['missing', false],
  ['user.missing', false],
])('isPayloadKeyTyped %s is %s', (key, expected) => {
  expect(isPayloadKeyTyped({ payloadSchema, key })).toBe(expected);
});

test('isPayloadKeyTyped is false with no schema or a computed key', () => {
  expect(isPayloadKeyTyped({ payloadSchema: undefined, key: 'count' })).toBe(false);
  expect(isPayloadKeyTyped({ payloadSchema, key: null })).toBe(false);
});

test('isPayloadKeyTyped reads the root schema for the whole payload', () => {
  expect(isPayloadKeyTyped({ payloadSchema, key: '' })).toBe(false);
  expect(
    isPayloadKeyTyped({
      payloadSchema: {
        type: 'object',
        additionalProperties: false,
        properties: { count: { type: 'number' } },
      },
      key: '',
    })
  ).toBe(true);
});

test.each([
  ['an enum of plain strings', { type: 'string', enum: ['open', 'closed'] }, true],
  ['an enum with no type', { enum: ['name', 'email', 3, null] }, true],
  ['a const string', { const: 'status' }, true],
  ['a const object holding no "$" string', { const: { field: 'name' } }, true],
  ['an enum listing a "$" string', { type: 'string', enum: ['open', '$password_hash'] }, false],
  ['an enum listing a "$$" variable', { enum: ['$$ROOT'] }, false],
  ['a const "$" string', { const: '$status' }, false],
  ['a const object holding a "$" string', { const: { field: '$name' } }, false],
])('isPayloadKeyTyped counts %s as %s', (_, schema, expected) => {
  expect(
    isPayloadKeyTyped({
      payloadSchema: { type: 'object', properties: { field: schema } },
      key: 'field',
    })
  ).toBe(expected);
});
