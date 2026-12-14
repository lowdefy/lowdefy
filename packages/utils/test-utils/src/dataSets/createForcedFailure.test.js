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

import { isForcedFailure } from '@lowdefy/errors';
import { projectCaughtError } from '@lowdefy/helpers';

import createForcedFailure from './createForcedFailure.js';

test('createForcedFailure throws a forced ServiceError with the message alone', () => {
  const error = createForcedFailure({ message: 'Down' });
  expect(error.name).toBe('ServiceError');
  expect(error.message).toBe('Down');
  expect(error.code).toBeUndefined();
  expect(error.statusCode).toBeUndefined();
  expect(isForcedFailure(error)).toBe(true);
});

test('createForcedFailure throws a forced RequestError for a refusal, with the code and status a :catch reads', () => {
  const error = createForcedFailure({
    code: 'NotFound',
    message: 'Forced failure with status 404 and code NotFound.',
    statusCode: 404,
  });
  expect(isForcedFailure(error)).toBe(true);
  expect(error.isLowdefyError).toBe(true);
  const caught = projectCaughtError(error);
  expect(caught.name).toBe('RequestError');
  expect(caught.code).toBe('NotFound');
  expect(caught.statusCode).toBe(404);
  expect(caught.message).toBe('Forced failure with status 404 and code NotFound.');
});

test('createForcedFailure throws a forced RequestError for a code with no status, as a duplicate key', () => {
  const error = createForcedFailure({ code: 11000, message: 'Duplicate key' });
  expect(isForcedFailure(error)).toBe(true);
  expect(error.name).toBe('RequestError');
  expect(error.code).toBe(11000);
  expect(error.statusCode).toBeUndefined();
});

test('createForcedFailure throws a forced ServiceError for a 5xx, a 429 or a network code', () => {
  [
    { statusCode: 503 },
    { statusCode: 429, code: 'Throttled' },
    { code: 'ECONNREFUSED' },
    { code: 'ETIMEDOUT' },
  ].forEach((fields) => {
    const error = createForcedFailure({ ...fields, message: 'Down' });
    expect(isForcedFailure(error)).toBe(true);
    expect(error.name).toBe('ServiceError');
    expect(error.message).toBe('Down');
    expect(error.code).toBe(fields.code);
    expect(error.statusCode).toBe(fields.statusCode);
  });
});
