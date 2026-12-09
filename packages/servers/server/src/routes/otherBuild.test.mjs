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

import { Hono } from 'hono';
import { vi, expect, test } from 'vitest';

import createErrorHandler from '../middleware/errorHandler.js';
import endpointsHandler from './endpoints.js';
import logOtherBuild from '../middleware/logOtherBuild.js';
import requestHandler from './request.js';
import stampBuildId from '../middleware/stampBuildId.js';

// The request and endpoint routes as app.js wires them, over the real
// @lowdefy/api: a call from another build to an id this build does not have is
// refused with 409 where its config is looked up, after the auth fork.
function createApp({ authEnforcement = null, user = { id: 'user_1' } } = {}) {
  const logger = { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() };
  const app = new Hono();
  app.use('*', async (c, next) => {
    c.set('lowdefyContext', {
      appMeta: { buildId: 'build-2' },
      authEnforcement,
      handleError: vi.fn(),
      headers: c.req.header(),
      logger,
      readConfigFile: async () => null,
      user,
    });
    await next();
  });
  ['/api/request/*', '/api/endpoints/*'].forEach((route) => {
    app.use(route, stampBuildId({ buildId: 'build-2' }));
    app.use(route, logOtherBuild({ buildId: 'build-2' }));
  });
  app.all('/api/request/*', requestHandler);
  app.all('/api/endpoints/*', endpointsHandler);
  app.onError(createErrorHandler({ logger }));
  return { app, logger };
}

const refusal = {
  name: 'UserError',
  message: 'This page is from an earlier version of the app. Reload the page to continue.',
  buildId: 'build-2',
};

test.each(['/api/request/home/gone', '/api/endpoints/gone'])(
  'a call from another build to %s, which this build lacks, is refused with 409',
  async (path) => {
    const { app, logger } = createApp();
    const res = await app.request(path, {
      method: 'POST',
      headers: { 'x-lowdefy-build': 'build-1' },
      body: JSON.stringify({ payload: {} }),
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual(refusal);
    expect(res.headers.get('x-lowdefy-build')).toBe('build-2');
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'refused_other_build', callerBuildId: 'build-1' })
    );
  }
);

test.each([
  ['no build', {}],
  ['the server build', { 'x-lowdefy-build': 'build-2' }],
])('a call naming %s to a missing request gets "does not exist"', async (_, headers) => {
  const { app } = createApp();
  const res = await app.request('/api/request/home/gone', {
    method: 'POST',
    headers,
    body: JSON.stringify({ payload: {} }),
  });
  expect(res.status).toBe(500);
  expect(JSON.stringify(await res.json())).not.toContain('earlier version');
  expect(res.headers.get('x-lowdefy-build')).toBe('build-2');
});

test("an anonymous call from another build to a missing id on an auth'd app is told to authenticate", async () => {
  const { app } = createApp({ authEnforcement: { public: false }, user: null });
  const res = await app.request('/api/request/home/gone', {
    method: 'POST',
    headers: { 'x-lowdefy-build': 'build-1' },
    body: JSON.stringify({ payload: {} }),
  });
  expect(res.status).toBe(401);
  expect((await res.json()).name).toBe('AuthenticationError');
});
