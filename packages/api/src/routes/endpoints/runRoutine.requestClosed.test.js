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

import runTest from './test/runTest.js';

function step(stepId, type, properties) {
  return {
    id: `request:test_endpoint:${stepId}`,
    type,
    stepId,
    connectionId: 'test',
    properties,
  };
}

function timeoutReason() {
  return new DOMException('The request timeout of 30ms was exceeded.', 'TimeoutError');
}

function clientClosedReason() {
  return new DOMException(
    'The client closed the connection before the response was sent.',
    'AbortError'
  );
}

// The routine's request times out while its first step runs. The steps after it stand in for
// the writes and the cleanup a routine needs to finish once it has started.
test('a routine whose request times out mid-way runs every later step, :catch and :finally', async () => {
  const controller = new AbortController();
  setTimeout(() => controller.abort(timeoutReason()), 10);
  const routine = [
    {
      ':try': [
        step('slow_read', 'TestRequestWait', { ms: 50 }),
        step('write', 'TestRequest', { response: 'written' }),
        step('failing_write', 'TestRequestError', { message: 'Write failed.' }),
      ],
      ':catch': [step('undo_write', 'TestRequest', { response: 'undone' })],
      ':finally': [step('release_lock', 'TestRequest', { response: 'released' })],
    },
    step('after_write', 'TestRequest', { response: 'after' }),
  ];
  const { res, routineContext } = await runTest({ routine, signal: controller.signal });
  expect(controller.signal.aborted).toBe(true);
  expect(res.status).toBe('continue');
  expect(Object.keys(routineContext.steps)).toEqual([
    'slow_read',
    'write',
    'undo_write',
    'release_lock',
    'after_write',
  ]);
  expect(routineContext.steps.write).toBe('written');
  expect(routineContext.steps.undo_write).toBe('undone');
  expect(routineContext.steps.release_lock).toBe('released');
  expect(routineContext.steps.after_write).toBe('after');
});

test('a routine whose client left before it started runs every step', async () => {
  const controller = new AbortController();
  controller.abort(clientClosedReason());
  const routine = [
    step('read', 'TestRequest', { response: 'read' }),
    step('write', 'TestRequest', { response: 'written' }),
  ];
  const { res, routineContext } = await runTest({ routine, signal: controller.signal });
  expect(res.status).toBe('continue');
  expect(routineContext.steps).toEqual({ read: 'read', write: 'written' });
});
