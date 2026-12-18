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

import { createHmac } from 'node:crypto';
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';

// The dev server's copy of the production route: the same two gates, with the dev server's key.
const { default: detachedHandler } = await import('./detached.js');

const detachedSigningKey = Buffer.from('deployment-detached-key');
const logger = { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() };
let waitUntil;

function createApp() {
  const app = new Hono();
  app.use('*', async (c, next) => {
    c.set('lowdefyContext', {
      detachedSigningKey,
      handleError: vi.fn(),
      logger,
      readConfigFile: vi.fn(() => null),
      waitUntil,
    });
    await next();
  });
  app.post('/api/detached/*', detachedHandler);
  return app;
}

// The wire format sendDetachedRequest posts: the call as the exact JSON text that was signed, and
// a base64url HMAC-SHA256 of that text under the deployment's detached signing key.
function sign(call, key = detachedSigningKey) {
  const text = JSON.stringify(call);
  return { call: text, signature: createHmac('sha256', key).update(text).digest('base64url') };
}

function systemCall(overrides = {}) {
  return {
    endpointId: 'sync',
    issuedAt: Date.now(),
    payload: {},
    principal: {
      user: null,
      system: true,
      organizationId: 'org_a',
      agent: null,
      viewSession: null,
    },
    credentials: [],
    ...overrides,
  };
}

function post(body, { authorization = 'Bearer cron-secret' } = {}) {
  return createApp().request('/api/detached/sync', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { authorization, 'content-type': 'application/json' },
  });
}

const originalCronSecret = process.env.CRON_SECRET;
beforeAll(() => {
  process.env.CRON_SECRET = 'cron-secret';
});
afterAll(() => {
  if (originalCronSecret === undefined) {
    delete process.env.CRON_SECRET;
  } else {
    process.env.CRON_SECRET = originalCronSecret;
  }
});
beforeEach(() => {
  vi.clearAllMocks();
  waitUntil = vi.fn();
});

test('POST /api/detached accepts a call signed with the deployment key', async () => {
  const res = await post(sign(systemCall()));
  expect(res.status).toBe(202);
  expect(await res.json()).toEqual({ accepted: true });
  expect(waitUntil).toHaveBeenCalledTimes(1);
});

test('POST /api/detached refuses a valid CRON_SECRET with a hand-built principal', async () => {
  const { payload, principal, credentials } = systemCall();
  const res = await post({ payload, principal, credentials });
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ error: 'Unauthorized' });
  expect(logger.warn).toHaveBeenCalledWith({
    event: 'detached_unauthorized',
    endpointId: 'sync',
    reason: 'unsigned',
  });
  expect(waitUntil).not.toHaveBeenCalled();
});

test('POST /api/detached refuses a signed call moved to another organization', async () => {
  const signed = sign(systemCall());
  const call = JSON.parse(signed.call);
  call.principal.organizationId = 'org_b';
  const res = await post({ ...signed, call: JSON.stringify(call) });
  expect(res.status).toBe(401);
  expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({ reason: 'bad_signature' }));
  expect(waitUntil).not.toHaveBeenCalled();
});

test('POST /api/detached refuses a call signed with a key the deployment does not hold', async () => {
  // Such as one made from CRON_SECRET, which is all a holder of CRON_SECRET could sign with.
  const res = await post(sign(systemCall(), Buffer.from('cron-secret')));
  expect(res.status).toBe(401);
  expect(waitUntil).not.toHaveBeenCalled();
});

test('POST /api/detached refuses a signed call posted to another endpoint', async () => {
  const res = await post(sign(systemCall({ endpointId: 'harmless' })));
  expect(res.status).toBe(401);
  expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({ reason: 'other_endpoint' }));
  expect(waitUntil).not.toHaveBeenCalled();
});

test('POST /api/detached refuses a signed call replayed after it expired', async () => {
  const res = await post(sign(systemCall({ issuedAt: Date.now() - 120_000 })));
  expect(res.status).toBe(401);
  expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({ reason: 'expired' }));
  expect(waitUntil).not.toHaveBeenCalled();
});

test('POST /api/detached refuses a signed call without CRON_SECRET', async () => {
  const res = await post(sign(systemCall()), { authorization: 'Bearer wrong' });
  expect(res.status).toBe(401);
  expect(logger.warn).toHaveBeenCalledWith({ event: 'detached_unauthorized' });
  expect(waitUntil).not.toHaveBeenCalled();
});
