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

import fs from 'fs';
import os from 'os';
import path from 'path';
import { vi, afterAll, expect, test } from 'vitest';

import { journeyActorToken } from '../server/auth/journeyActor.js';

// A real screenshot needs an installed browser, which jest can't rely on, so
// this only covers the error paths: bad input, and chromium.launch failing
// (the "no browser installed" case). chromium.launch is mocked so the real
// browser flow is untouched everywhere else.
vi.doMock('playwright-core', () => ({
  chromium: { launch: vi.fn().mockRejectedValue(new Error("Executable doesn't exist")) },
  selectors: { register: vi.fn(async () => {}) },
}));
// A missing shell would otherwise start a real download.
vi.doMock('./installHeadlessShell.js', () => ({ default: () => null }));
// A data set caller loads a data set into the dev server's memory store; both
// are mocked so the test checks who the page opens as and on which database.
const mockReadDataSet = vi.fn();
const mockOpenDataSession = vi.fn();
vi.doMock('./dataSets/readDataSet.js', () => ({ default: mockReadDataSet }));
// readDataSet is mocked, so the plugin connection map it would take is never read.
vi.doMock('./readConnectionPlugins.js', () => ({ default: async () => ({}) }));
vi.doMock('./dataSets/getDataStore.js', () => ({ default: async () => ({}) }));
vi.doMock('./dataSets/openDataSession.js', () => ({
  default: mockOpenDataSession,
}));

// lib/build/config.js reads build/config.json from process.cwd() at import
// time — chdir into a fixture that has one before screenshotPage.js (which
// imports it) is loaded. Mirrors the pattern in docs.test.mjs.
const originalCwd = process.cwd();
const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lowdefy-screenshot-test-'));
fs.mkdirSync(path.join(fixtureDir, 'build'), { recursive: true });
fs.writeFileSync(path.join(fixtureDir, 'build', 'config.json'), JSON.stringify({ basePath: '' }));
fs.writeFileSync(
  path.join(fixtureDir, 'build', 'routes.json'),
  JSON.stringify([{ pageId: 'ticket', path: 'tickets/{space}/{ticket_id}' }])
);
process.chdir(fixtureDir);

const { default: screenshotPage } = await import('./screenshotPage.js');

afterAll(() => {
  process.chdir(originalCwd);
  fs.rmSync(fixtureDir, { recursive: true, force: true });
});

test('screenshotPage returns an error when origin is missing', async () => {
  const result = await screenshotPage({ pageId: 'home' });
  expect(result.error).toMatch(/requires an "origin" string/);
});

test('screenshotPage returns an error when pageId is missing', async () => {
  const result = await screenshotPage({ origin: 'http://localhost:3001' });
  expect(result.error).toMatch(/requires a "pageId" string/);
});

test('screenshotPage returns an actionable error when no browser is available', async () => {
  const result = await screenshotPage({ origin: 'http://localhost:3001', pageId: 'home' });
  expect(result.error).toMatch(
    /No Chromium available. Run: npx playwright install chromium-headless-shell/
  );
});

test('screenshotPage returns an error for an invalid viewport before launching a browser', async () => {
  const { chromium } = await import('playwright-core');
  chromium.launch.mockClear();
  const width = await screenshotPage({ origin: 'http://localhost:3001', pageId: 'home', width: 0 });
  expect(width.error).toEqual(
    'Viewport width must be a positive integer of at most 4096 (CSS pixels). Received 0.'
  );
  const scheme = await screenshotPage({
    origin: 'http://localhost:3001',
    pageId: 'home',
    colorScheme: 'sepia',
  });
  expect(scheme.error).toEqual('Color scheme must be "light" or "dark". Received "sepia".');
  expect(chromium.launch).not.toHaveBeenCalled();
});

test('screenshotPage rejects a bad urlQuery or malformed steps before launching a browser', async () => {
  const { chromium } = await import('playwright-core');
  chromium.launch.mockClear();
  const query = await screenshotPage({
    origin: 'http://localhost:3001',
    pageId: 'home',
    urlQuery: 'framework=popia',
  });
  expect(query.error).toMatch(/requires "urlQuery" to be an object/);
  const steps = await screenshotPage({
    origin: 'http://localhost:3001',
    pageId: 'home',
    steps: [{ hover: 'x' }],
  });
  expect(steps.error).toMatch(/Unknown journey step "hover"/);
  expect(chromium.launch).not.toHaveBeenCalled();
});

test('screenshotPage opens the page at the urlQuery and captures after the steps ran', async () => {
  const { chromium } = await import('playwright-core');
  const calls = [];
  const page = {
    goto: vi.fn(async (url) => calls.push(`goto ${url}`)),
    waitForFunction: vi.fn(async () => {}),
    waitForTimeout: vi.fn(async () => {}),
    screenshot: vi.fn(async () => {
      calls.push('screenshot');
      return Buffer.from('png');
    }),
  };
  const context = {
    addCookies: vi.fn(async () => {}),
    newPage: vi.fn(async () => page),
    close: vi.fn(async () => {}),
    on: vi.fn(),
  };
  // getBrowser caches the browser while it reports connected; disconnecting
  // it after the test makes the next test's launch take effect.
  let connected = true;
  chromium.launch.mockResolvedValue({
    isConnected: () => connected,
    newContext: async () => context,
  });
  try {
    const result = await screenshotPage({
      origin: 'http://localhost:3001',
      pageId: 'gates',
      urlQuery: { framework: 'popia', filter: { status: 'open' } },
    });
    expect(result.mimeType).toEqual('image/png');
    expect(page.goto).toHaveBeenCalledTimes(1);
    const url = new URL(page.goto.mock.calls[0][0]);
    expect(url.pathname).toEqual('/gates');
    expect(url.search).not.toEqual('');
    expect(decodeURIComponent(url.search)).toContain('popia');
    expect(context.close).toHaveBeenCalled();
  } finally {
    connected = false;
    chromium.launch.mockRejectedValue(new Error("Executable doesn't exist"));
  }
});

test('screenshotPage refuses steps that read email when the dev server captures no mail', async () => {
  const { chromium } = await import('playwright-core');
  chromium.launch.mockClear();
  const result = await screenshotPage({
    origin: 'http://localhost:3001',
    pageId: 'home',
    steps: [{ email: { to: 'a@example.com' } }],
  });
  expect(result.error).toMatch(/captures no mail/);
  expect(chromium.launch).not.toHaveBeenCalled();
});

test('screenshotPage keeps the colour scheme and returns screenshot step captures when steps run', async () => {
  const { chromium } = await import('playwright-core');
  let captures = 0;
  const page = {
    goto: vi.fn(async () => {}),
    waitForFunction: vi.fn(async () => {}),
    waitForTimeout: vi.fn(async () => {}),
    screenshot: vi.fn(async () => {
      captures += 1;
      return Buffer.from(`png-${captures}`);
    }),
  };
  const context = {
    addCookies: vi.fn(async () => {}),
    // A journey's network counter listens for the context's requests.
    on: vi.fn(),
    // Its pages report what they ran through the journey observer binding.
    exposeBinding: vi.fn(async () => {}),
    newPage: vi.fn(async () => page),
    close: vi.fn(async () => {}),
  };
  const newContext = vi.fn(async () => context);
  let connected = true;
  chromium.launch.mockResolvedValue({ isConnected: () => connected, newContext });
  try {
    const result = await screenshotPage({
      origin: 'http://localhost:3001',
      pageId: 'home',
      colorScheme: 'dark',
      steps: [{ screenshot: 'before' }],
    });
    expect(newContext).toHaveBeenCalledWith(expect.objectContaining({ colorScheme: 'dark' }));
    expect(result.screenshots).toEqual([
      { name: 'before', data: Buffer.from('png-1').toString('base64'), mimeType: 'image/png' },
    ]);
    expect(result.data).toEqual(Buffer.from('png-2').toString('base64'));
    expect(context.close).toHaveBeenCalled();
  } finally {
    connected = false;
    chromium.launch.mockRejectedValue(new Error("Executable doesn't exist"));
  }
});

test('screenshotPage returns the error naming a missing placeholder before opening a browser', async () => {
  const result = await screenshotPage({
    origin: 'http://localhost:3001',
    pageId: 'ticket',
    pathParams: { space: 's' },
  });
  expect(result.invalidInput).toBe(true);
  expect(result.error).toMatch(/missing a value for path placeholder "ticket_id"/);
});

test('screenshotPage refuses a data set user name without data before launching a browser', async () => {
  const { chromium } = await import('playwright-core');
  chromium.launch.mockClear();
  const result = await screenshotPage({
    origin: 'http://localhost:3001',
    pageId: 'home',
    user: 'member',
  });
  expect(result).toEqual({
    error:
      'The call\'s user "member" names a data set user, but the call has no "data". Add data: <data set name>, or give user as an object.',
    invalidInput: true,
  });
  expect(chromium.launch).not.toHaveBeenCalled();
});

test("screenshotPage renders as a data set user, on the data set's own database", async () => {
  const { chromium } = await import('playwright-core');
  const member = { id: 'u_member', roles: ['member'] };
  mockReadDataSet.mockResolvedValue({ name: 'crm', users: { member } });
  const close = vi.fn(async () => {});
  mockOpenDataSession.mockResolvedValue({ cookie: 'session1', session: { id: 'session1' }, close });
  const page = {
    goto: vi.fn(async () => {}),
    waitForFunction: vi.fn(async () => {}),
    waitForTimeout: vi.fn(async () => {}),
    screenshot: vi.fn(async () => Buffer.from('png')),
  };
  const cookies = [];
  const context = {
    addCookies: vi.fn(async (added) => cookies.push(...added)),
    route: vi.fn(async () => {}),
    newPage: vi.fn(async () => page),
    close: vi.fn(async () => {}),
    on: vi.fn(),
  };
  let connected = true;
  chromium.launch.mockResolvedValue({
    isConnected: () => connected,
    newContext: async () => context,
  });
  try {
    const result = await screenshotPage({
      origin: 'http://localhost:3001',
      pageId: 'home',
      user: 'member',
      data: 'crm',
    });
    expect(result.mimeType).toEqual('image/png');
    expect(mockReadDataSet).toHaveBeenCalledWith(expect.objectContaining({ name: 'crm' }));
    expect(mockOpenDataSession).toHaveBeenCalledWith({
      dataSet: { name: 'crm', users: { member } },
    });
    const headless = cookies.find((cookie) => cookie.name === 'lowdefy_headless_user');
    expect(headless.httpOnly).toBe(true);
    const [token, payload] = headless.value.split('.');
    expect(token).toEqual(journeyActorToken);
    const caller = JSON.parse(Buffer.from(payload, 'base64').toString());
    expect(caller.explicit).toBe(true);
    expect(caller.user).toMatchObject({ id: 'u_member', roles: ['member'] });
    expect(cookies.map((cookie) => cookie.name)).toContain('lowdefy_journey_data');
    expect(close).toHaveBeenCalledTimes(1);
  } finally {
    connected = false;
    chromium.launch.mockRejectedValue(new Error("Executable doesn't exist"));
  }
});

test('screenshotPage opens the page signed out for user "none"', async () => {
  const { chromium } = await import('playwright-core');
  mockOpenDataSession.mockClear();
  const page = {
    goto: vi.fn(async () => {}),
    waitForFunction: vi.fn(async () => {}),
    waitForTimeout: vi.fn(async () => {}),
    screenshot: vi.fn(async () => Buffer.from('png')),
  };
  const cookies = [];
  const context = {
    addCookies: vi.fn(async (added) => cookies.push(...added)),
    newPage: vi.fn(async () => page),
    close: vi.fn(async () => {}),
    on: vi.fn(),
  };
  let connected = true;
  chromium.launch.mockResolvedValue({
    isConnected: () => connected,
    newContext: async () => context,
  });
  try {
    const result = await screenshotPage({
      origin: 'http://localhost:3001',
      pageId: 'home',
      user: 'none',
    });
    expect(result.mimeType).toEqual('image/png');
    expect(cookies.map((cookie) => cookie.name)).not.toContain('lowdefy_headless_user');
    expect(mockOpenDataSession).not.toHaveBeenCalled();
  } finally {
    connected = false;
    chromium.launch.mockRejectedValue(new Error("Executable doesn't exist"));
  }
});
