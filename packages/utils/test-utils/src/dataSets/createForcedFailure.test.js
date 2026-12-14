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

test('createForcedFailure carries the code and status a :catch reads with _error', () => {
  const error = createForcedFailure({
    code: 'NotFound',
    message: 'Forced failure with status 404 and code NotFound.',
    statusCode: 404,
  });
  expect(isForcedFailure(error)).toBe(true);
  const caught = projectCaughtError(error);
  expect(caught.name).toBe('ServiceError');
  expect(caught.code).toBe('NotFound');
  expect(caught.statusCode).toBe(404);
  expect(caught.message).toBe('Forced failure with status 404 and code NotFound.');
});
