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

import { vi, beforeEach, expect, test } from 'vitest';

vi.doMock('./runRoutine.js', () => ({
  default: vi.fn(async () => ({ status: 'return', response: 'ok' })),
}));

const { default: runScheduledEndpoint } = await import('./runScheduledEndpoint.js');
const { default: runRoutine } = await import('./runRoutine.js');
const { default: testContext } = await import('../../test/testContext.js');

const logger = {
  debug: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
});

function makeContext(endpoint, { user } = {}) {
  const readConfigFile = vi.fn((path) =>
    path === `api/${endpoint.endpointId}.json` ? endpoint : null
  );
  return testContext({ logger, readConfigFile, user });
}

test('runs a scheduled endpoint and injects the matching schedule payload', async () => {
  const context = makeContext({
    endpointId: 'purge',
    type: 'Api',
    schedules: [
      { cron: '0 6 * * *', payload: { mode: 'full' } },
      { cron: '*/15 * * * *', payload: { mode: 'incremental' } },
    ],
    routine: [],
  });
  const result = await runScheduledEndpoint(context, {
    endpointId: 'purge',
    cron: '*/15 * * * *',
  });
  expect(result.success).toBe(true);
  const [, routineContext] = runRoutine.mock.calls[0];
  expect(routineContext.payload).toEqual({ mode: 'incremental' });
});

// A scheduled run answering its cron trigger is nobody's request: the trigger timing out
// or hanging up does not stop it part-way.
test('runs a synchronous scheduled endpoint with no request signal', async () => {
  const context = makeContext({
    endpointId: 'purge',
    type: 'Api',
    schedules: [{ cron: '0 6 * * *' }],
    routine: [],
  });
  context.signal = new AbortController().signal;
  await runScheduledEndpoint(context, { endpointId: 'purge', cron: '0 6 * * *' });
  const [routineRunContext] = runRoutine.mock.calls[0];
  expect(routineRunContext.signal).toBeUndefined();
});

test('forces a system context (no user) even if a user is present', async () => {
  const context = makeContext(
    { endpointId: 'purge', type: 'Api', schedules: [{ cron: '0 6 * * *' }], routine: [] },
    { user: { id: 'user_1', roles: ['admin'] } }
  );
  await runScheduledEndpoint(context, { endpointId: 'purge', cron: '0 6 * * *' });
  expect(context.user).toBe(null);
});

test('allows an InternalApi endpoint to be scheduled', async () => {
  const context = makeContext({
    endpointId: 'internal',
    type: 'InternalApi',
    schedules: [{ cron: '0 6 * * *' }],
    routine: [],
  });
  const result = await runScheduledEndpoint(context, {
    endpointId: 'internal',
    cron: '0 6 * * *',
  });
  expect(result.success).toBe(true);
});

test('throws when the endpoint declares no schedules', async () => {
  const context = makeContext({ endpointId: 'plain', type: 'Api', routine: [] });
  await expect(
    runScheduledEndpoint(context, { endpointId: 'plain', cron: '0 6 * * *' })
  ).rejects.toThrow('API Endpoint "plain" is not scheduled.');
});

test('throws when no schedule matches the fired cron', async () => {
  const context = makeContext({
    endpointId: 'purge',
    type: 'Api',
    schedules: [{ cron: '0 6 * * *' }],
    routine: [],
  });
  await expect(
    runScheduledEndpoint(context, { endpointId: 'purge', cron: '0 0 * * *' })
  ).rejects.toThrow('No schedule matching cron "0 0 * * *" for API Endpoint "purge".');
});

test('falls back to the single schedule when no cron is provided', async () => {
  const context = makeContext({
    endpointId: 'purge',
    type: 'Api',
    schedules: [{ cron: '0 6 * * *', payload: { mode: 'full' } }],
    routine: [],
  });
  const result = await runScheduledEndpoint(context, { endpointId: 'purge' });
  expect(result.success).toBe(true);
  const [, routineContext] = runRoutine.mock.calls[0];
  expect(routineContext.payload).toEqual({ mode: 'full' });
});

const cronConfig = {
  environment: 'production',
  environments: {
    production: { url: 'https://example.com' },
    staging: { url: 'https://staging.example.com', cron: { secret: 'STAGING_CRON_SECRET' } },
  },
};

function makeEnvironmentContext(endpoint, { config = cronConfig } = {}) {
  const readConfigFile = vi.fn((path) =>
    path === `api/${endpoint.endpointId}.json` ? endpoint : null
  );
  return testContext({ logger, readConfigFile, config });
}

const environmentEndpoint = {
  endpointId: 'purge',
  type: 'Api',
  schedules: {
    production: [{ cron: '*/5 * * * *', payload: { mode: 'production' } }],
    staging: [{ cron: '0 * * * *', payload: { mode: 'staging' } }],
  },
  routine: [],
};

test('uses the schedules of the environment named in the request', async () => {
  const context = makeEnvironmentContext(environmentEndpoint);
  const result = await runScheduledEndpoint(context, {
    endpointId: 'purge',
    cron: '0 * * * *',
    environment: 'staging',
  });
  expect(result.success).toBe(true);
  const [, routineContext] = runRoutine.mock.calls[0];
  expect(routineContext.payload).toEqual({ mode: 'staging' });
});

test('uses the current environment schedules when the request names no environment', async () => {
  const context = makeEnvironmentContext(environmentEndpoint);
  const result = await runScheduledEndpoint(context, { endpointId: 'purge', cron: '*/5 * * * *' });
  expect(result.success).toBe(true);
  const [, routineContext] = runRoutine.mock.calls[0];
  expect(routineContext.payload).toEqual({ mode: 'production' });
});

test('throws when the fired cron is not scheduled for the environment', async () => {
  const context = makeEnvironmentContext(environmentEndpoint);
  await expect(
    runScheduledEndpoint(context, {
      endpointId: 'purge',
      cron: '*/5 * * * *',
      environment: 'staging',
    })
  ).rejects.toThrow(
    'No schedule matching cron "*/5 * * * *" for API Endpoint "purge" for environment "staging".'
  );
});

test('throws when the endpoint has no schedules for the environment', async () => {
  const context = makeEnvironmentContext({
    ...environmentEndpoint,
    schedules: { production: [{ cron: '*/5 * * * *' }], staging: [] },
  });
  await expect(
    runScheduledEndpoint(context, {
      endpointId: 'purge',
      cron: '0 * * * *',
      environment: 'staging',
    })
  ).rejects.toThrow('API Endpoint "purge" is not scheduled for environment "staging".');
});

test('throws when the request names an undeclared environment', async () => {
  const context = makeEnvironmentContext(environmentEndpoint);
  await expect(
    runScheduledEndpoint(context, {
      endpointId: 'purge',
      cron: '0 * * * *',
      environment: 'develop',
    })
  ).rejects.toThrow('Cron environment "develop" is not declared in config.environments.');
});

test('throws when the request names an environment but config.cron is not defined', async () => {
  const context = makeEnvironmentContext(environmentEndpoint, { config: {} });
  await expect(
    runScheduledEndpoint(context, {
      endpointId: 'purge',
      cron: '0 * * * *',
      environment: 'staging',
    })
  ).rejects.toThrow(
    'Cron environment "staging" is not configured: config.environments is not defined.'
  );
});

test('rejects a schedule payload that violates the endpoint payloadSchema before running the routine', async () => {
  const context = makeContext({
    endpointId: 'purge',
    type: 'Api',
    payloadSchema: { type: 'object', properties: { mode: { enum: ['full', 'incremental'] } } },
    schedules: [{ cron: '0 6 * * *', payload: { mode: 'everything' } }],
    routine: [],
  });
  await expect(
    runScheduledEndpoint(context, { endpointId: 'purge', cron: '0 6 * * *' })
  ).rejects.toThrow(
    'Payload for endpoint "purge" does not match its payloadSchema at /mode: must be equal to one of the allowed values (full, incremental).'
  );
  expect(runRoutine).not.toHaveBeenCalled();
});

test('leaves the cached endpoint schedule payload unchanged when the payloadSchema transforms it', async () => {
  const endpoint = {
    endpointId: 'purge',
    type: 'Api',
    payloadSchema: {
      type: 'object',
      properties: { mode: { type: 'string', transform: ['trim'] } },
    },
    schedules: [{ cron: '0 6 * * *', payload: { mode: '  full  ' } }],
    routine: [],
  };
  const context = makeContext(endpoint);

  await runScheduledEndpoint(context, { endpointId: 'purge', cron: '0 6 * * *' });

  const [, routineContext] = runRoutine.mock.calls[0];
  expect(routineContext.payload).toEqual({ mode: 'full' });
  expect(endpoint.schedules[0].payload).toEqual({ mode: '  full  ' });
});
