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

import logOtherBuild from './logOtherBuild.js';

function createApp() {
  const info = vi.fn();
  const handler = vi.fn((c) => c.json({ ran: true }));
  const app = new Hono();
  app.use('*', async (c, next) => {
    c.set('lowdefyContext', { logger: { info } });
    await next();
  });
  app.use('/api/request/*', logOtherBuild({ buildId: 'build-2' }));
  app.post('/api/request/home/save', handler);
  app.post('/api/request/home/gone', () => {
    throw Object.assign(new Error('Other build.'), { buildId: 'build-2' });
  });
  app.post('/api/request/home/conflict', (c) => c.json({ conflict: true }, 409));
  app.onError((error, c) => c.json({ buildId: error.buildId }, 409));
  return { app, handler, info };
}

test('logOtherBuild runs a call from another build and logs that it ran', async () => {
  const { app, handler, info } = createApp();
  const res = await app.request('/api/request/home/save', {
    method: 'POST',
    headers: { 'x-lowdefy-build': 'build-1' },
  });
  expect(res.status).toBe(200);
  expect(handler).toHaveBeenCalledTimes(1);
  expect(info).toHaveBeenCalledWith({
    event: 'ran_other_build',
    path: '/api/request/home/save',
    callerBuildId: 'build-1',
    status: 200,
  });
});

test('logOtherBuild logs the 409 refusal for a missing id as refused_other_build', async () => {
  const { app, info } = createApp();
  const res = await app.request('/api/request/home/gone', {
    method: 'POST',
    headers: { 'x-lowdefy-build': 'build-1' },
  });
  expect(res.status).toBe(409);
  expect(info).toHaveBeenCalledWith(expect.objectContaining({ event: 'refused_other_build' }));
});

test('logOtherBuild logs a 409 the endpoint answered itself as ran_other_build', async () => {
  const { app, info } = createApp();
  const res = await app.request('/api/request/home/conflict', {
    method: 'POST',
    headers: { 'x-lowdefy-build': 'build-1' },
  });
  expect(res.status).toBe(409);
  expect(info).toHaveBeenCalledWith(
    expect.objectContaining({ event: 'ran_other_build', status: 409 })
  );
});

test.each([
  ['the same build', { 'x-lowdefy-build': 'build-2' }],
  ['no build', {}],
])('logOtherBuild logs nothing for a call naming %s', async (_, headers) => {
  const { app, handler, info } = createApp();
  const res = await app.request('/api/request/home/save', { method: 'POST', headers });
  expect(res.status).toBe(200);
  expect(handler).toHaveBeenCalledTimes(1);
  expect(info).not.toHaveBeenCalled();
});
