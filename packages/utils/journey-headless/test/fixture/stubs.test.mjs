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

import fs from 'node:fs';
import path from 'node:path';

import { afterAll, afterEach, beforeAll, expect, test } from 'vitest';
import YAML from 'yaml';

import { openTestApp } from '@lowdefy/test-utils';

import createBuildHost from '../../src/createBuildHost.js';
import runHeadlessJourney from '../../src/runHeadlessJourney.js';
import journeyFixture from './journeyFixture.mjs';

// A journey's stubs over a production build of apps/journey-fixture: an answer stub for the rate
// service price_run asks, and fail gates that fail a write once, twice and every time, on data set
// "stubs". Each journey runs on a host of its own on the file's one app, so on a fresh session.

const [stubsJourney, pageJourney, nestedJourney, statusJourney] = YAML.parse(
  fs.readFileSync(
    path.join(journeyFixture.configDirectory, 'tests', 'journeys', '_headless', 'stubs.yaml'),
    'utf8'
  )
);

let app;
let host;

beforeAll(async () => {
  app = await openTestApp(journeyFixture);
});

afterAll(async () => {
  await app?.close();
});

async function run({ pageId, steps, stubs }) {
  host = await createBuildHost({ app, data: 'stubs', stubs, user: 'finance' });
  return runHeadlessJourney({ host, journey: { pageId, steps }, stepTimeout: 2000 });
}

afterEach(async () => {
  await host?.close();
  host = undefined;
});

test('the stubs journey answers the rate service, and its forced failures read as their messages', async () => {
  const result = await run(stubsJourney);
  expect(result.failure).toBeUndefined();
  expect(result.passed).toBe(true);
  expect(result.steps.map((step) => step.status)).toEqual(stubsJourney.steps.map(() => 'ok'));
  expect(host.dataSession.failGates.map(({ requestId, fired }) => ({ requestId, fired }))).toEqual([
    { requestId: 'save_price', fired: 1 },
    { requestId: 'claim_run', fired: 2 },
    { requestId: 'insert_activity', fired: 2 },
  ]);
  expect(host.dataSession.stubs.map(({ answered }) => answered)).toEqual([2]);
  // The client sees the generic message; the forced one is the server's record of the call.
  const forced = result.calls.filter((call) => call.success === false);
  expect(forced).toHaveLength(5);
  forced.forEach((call) => {
    expect(call.error.message).not.toContain('on purpose');
  });
});

test('a fail gate narrowed to the endpoint a nested CallApi reaches fires on its request', async () => {
  const result = await run(nestedJourney);
  expect(result.failure).toBeUndefined();
  expect(result.passed).toBe(true);
  expect(result.steps.map((step) => step.status)).toEqual(nestedJourney.steps.map(() => 'ok'));
  expect(host.dataSession.failGates.map(({ endpoint, fired }) => ({ endpoint, fired }))).toEqual([
    { endpoint: 'log_activity', fired: 1 },
  ]);
});

// The acceptance case for a fail with a code and status: rate_status's :catch reads both with
// _error and answers them, as it would an AxiosHttp 404.
test('a forced failure with a status and code reaches the :catch as both', async () => {
  const result = await run(statusJourney);
  expect(result.failure).toBeUndefined();
  expect(result.passed).toBe(true);
  expect(result.steps.map((step) => step.status)).toEqual(statusJourney.steps.map(() => 'ok'));
  expect(host.dataSession.failGates).toMatchObject([
    { requestId: 'fetch_rate', statusCode: 404, code: 'NotFound', fired: 1 },
  ]);
  expect(result.calls).toMatchObject([
    { success: true, response: { found: false, statusCode: 404, code: 'NotFound' } },
  ]);
});

test('an answer stub on a request type the app does not have is refused when the host opens', async () => {
  await expect(
    createBuildHost({
      app,
      data: 'stubs',
      stubs: [{ connectionType: 'AxiosHttp', requestType: 'AxiosPost', answer: { rate: 1.5 } }],
      user: 'finance',
    })
  ).rejects.toThrow(
    'Journey "stubs[0]": Request type "AxiosPost" is not a request of connection type "AxiosHttp".'
  );
});

test('a fail gate that never fired fails the journey at its last step, naming the gate', async () => {
  const steps = [
    { call: { endpoint: 'price_run', payload: { id: 'BR-1', currency: 'EUR' } } },
    { expect: { status: 200 } },
  ];
  const result = await run({
    steps,
    stubs: [
      stubsJourney.stubs[0],
      { requestId: 'claim_run', endpoint: 'approve_run', fail: 'Never reached' },
    ],
  });
  expect(result.passed).toBe(false);
  expect(result.failure).toEqual({
    index: 1,
    step: steps[1],
    expected:
      'a request to reach the forced failure on request "claim_run" on endpoint "approve_run"',
    actual: 'no request reached it',
    message:
      'The forced failure on request "claim_run" on endpoint "approve_run" ("Never reached") never fired: no request the journey made matched it, so nothing tested what it fails.',
  });
  expect(result.steps.map((step) => step.status)).toEqual(['ok', 'failed']);
});

test('an answer stub that never answered fails the journey at its last step, naming the stub', async () => {
  const steps = [
    { call: { endpoint: 'price_run', payload: { id: 'BR-1', currency: 'EUR' } } },
    { expect: { status: 200 } },
  ];
  const result = await run({
    steps,
    stubs: [
      stubsJourney.stubs[0],
      {
        connectionType: 'AxiosHttp',
        requestType: 'AxiosHttp',
        endpoint: 'price_run',
        match: { params: { currency: 'USD' } },
        answer: { status: 200, data: { rate: 2 } },
      },
    ],
  });
  expect(host.dataSession.stubs.map(({ answered }) => answered)).toEqual([1, 0]);
  expect(result.passed).toBe(false);
  expect(result.failure).toEqual({
    index: 1,
    step: steps[1],
    expected:
      'a request to be answered by the AxiosHttp/AxiosHttp stub on endpoint "price_run" and match {"params":{"currency":"USD"}}',
    actual: 'no request reached it',
    message:
      'The AxiosHttp/AxiosHttp stub on endpoint "price_run" and match {"params":{"currency":"USD"}} never answered: no request the journey made matched it, or an earlier stub answered first, so nothing used its answer. A stub that names its request (requestId, endpoint, pageId or match) must answer; one keyed only by connectionType and requestType is a fallback and may go unused.',
  });
  expect(result.steps.map((step) => step.status)).toEqual(['ok', 'failed']);
});

// A stub keyed only by its types is a fallback, as a shared stub list or a case table row whose
// branch makes no outside call leaves one: it may go unused.
test('a fallback answer stub no request reached leaves the journey passing', async () => {
  const fallback = {
    connectionType: 'AxiosHttp',
    requestType: 'AxiosHttp',
    answer: { status: 200, data: { rate: 1.5 } },
  };
  const result = await run({
    steps: [{ expect: { db: { collection: 'items', match: { kind: 'price' }, count: 0 } } }],
    stubs: [fallback],
  });
  expect(host.dataSession.stubs.map(({ answered }) => answered)).toEqual([0]);
  expect(result.failure).toBeUndefined();
  expect(result.passed).toBe(true);
});

test('expect.error after a forced failure fails on text the forced message does not hold', async () => {
  const steps = [
    { call: { endpoint: 'price_run', payload: { id: 'BR-1', currency: 'EUR' } } },
    { expect: { error: 'Some other text' } },
  ];
  const result = await run({ steps, stubs: stubsJourney.stubs.slice(0, 2) });
  expect(result.passed).toBe(false);
  expect(result.failure).toMatchObject({
    index: 1,
    message:
      'Expected endpoint "price_run" to answer with an error containing "Some other text" but its error was "Price write failed on purpose".',
  });
});

test('a page request a click fires and a fail gate fails is no app error', async () => {
  const result = await run(pageJourney);
  expect(result.failure).toBeUndefined();
  expect(result.passed).toBe(true);
  expect(result.steps.map((step) => step.status)).toEqual(pageJourney.steps.map(() => 'ok'));
  expect(host.dataSession.failGates).toMatchObject([{ requestId: 'save_item', fired: 1 }]);
  expect(result.calls).toMatchObject([
    { kind: 'request', requestId: 'save_item', status: 500, success: false },
  ]);
});
