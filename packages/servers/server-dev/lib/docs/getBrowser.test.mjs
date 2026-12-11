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

import { EventEmitter } from 'node:events';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Hono } from 'hono';
import { vi, afterAll, afterEach, expect, test } from 'vitest';

import getHeadlessUser from '../server/auth/getHeadlessUser.js';

const mockLaunch = vi.fn();
vi.doMock('playwright-core', () => ({
  chromium: { launch: mockLaunch },
  selectors: { register: vi.fn(async () => {}) },
}));

// openPage takes its browser as a parameter, so a fake one covers the cookie
// injection without a real Chromium. lib/build/config.js reads build/config.json
// from process.cwd() at import time — chdir into a fixture that has one before
// getBrowser.js is loaded. Mirrors the pattern in screenshotPage.test.mjs.
const originalCwd = process.cwd();
const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lowdefy-get-browser-test-'));
fs.mkdirSync(path.join(fixtureDir, 'build'), { recursive: true });
fs.writeFileSync(path.join(fixtureDir, 'build', 'config.json'), JSON.stringify({ basePath: '' }));
process.chdir(fixtureDir);

const { getBrowser, openPage, buildPageUrl } = await import('./getBrowser.js');
const { default: isPageReady } = await import('./isPageReady.js');
const { default: proxyLaunchArgs } = await import('./proxyLaunchArgs.js');
const { default: getClientAddress } = await import('../server/getClientAddress.js');
const { default: readRecordingCookie } = await import('../server/recording/readRecordingCookie.js');

afterAll(() => {
  process.chdir(originalCwd);
  fs.rmSync(fixtureDir, { recursive: true, force: true });
});

// Every caller closes the contexts openPage gives it; the tests do too, so the
// module's open-context count starts each test at 0.
const openedContexts = [];

afterEach(async () => {
  await Promise.all(openedContexts.splice(0).map((context) => context.close()));
});

function createBrowser() {
  const addCookies = vi.fn();
  const page = {
    goto: vi.fn().mockResolvedValue(undefined),
    waitForFunction: vi.fn().mockResolvedValue(undefined),
  };
  // Like Playwright's, the context emits close once, when it first closes.
  const context = Object.assign(new EventEmitter(), {
    addCookies,
    newPage: vi.fn().mockResolvedValue(page),
    route: vi.fn().mockResolvedValue(undefined),
  });
  let closed = false;
  context.close = vi.fn(async () => {
    if (closed) return;
    closed = true;
    context.emit('close');
  });
  openedContexts.push(context);
  return {
    browser: { newContext: vi.fn().mockResolvedValue(context) },
    addCookies,
    context,
    page,
  };
}

// openPage takes only a browser getBrowser launched. Each call gives a fresh fake browser for the
// origin: the ones before read as disconnected, so the origin's lifecycle launches again.
const guardedBrowsers = [];

async function launchFor(origin = 'http://localhost:3001') {
  guardedBrowsers.forEach((previous) => {
    previous.isConnected = () => false;
  });
  const mocked = createBrowser();
  mocked.browser.isConnected = () => true;
  mocked.browser.close = vi.fn(async () => {});
  guardedBrowsers.push(mocked.browser);
  mockLaunch.mockResolvedValueOnce(mocked.browser);
  expect(await getBrowser({ origin })).toBe(mocked.browser);
  return mocked;
}

// Reads the cookie back through the dev server's own reader, so these tests
// also check that what the headless browser writes passes signature checks.
function decodeCallerCookie(addCookies) {
  const [[[cookie]]] = addCookies.mock.calls;
  expect(cookie.httpOnly).toBe(true);
  const cookieHeader = `${cookie.name}=${cookie.value}`;
  return getHeadlessUser({
    req: { header: (name) => (name === 'cookie' ? cookieHeader : undefined) },
  });
}

function decodeUserCookie(addCookies) {
  return decodeCallerCookie(addCookies).user;
}

test('openPage opens a 1280x800 light viewport by default', async () => {
  const { browser } = await launchFor();

  await openPage({ browser, origin: 'http://localhost:3001', pageId: 'home' });

  expect(browser.newContext).toHaveBeenCalledWith({
    viewport: { width: 1280, height: 800 },
    colorScheme: 'light',
  });
});

test('openPage opens the viewport size and colour scheme it is given', async () => {
  const { browser } = await launchFor();

  await openPage({
    browser,
    origin: 'http://localhost:3001',
    pageId: 'home',
    width: 390,
    height: 844,
    colorScheme: 'dark',
  });

  expect(browser.newContext).toHaveBeenCalledWith({
    viewport: { width: 390, height: 844 },
    colorScheme: 'dark',
  });
});

test('openPage injects the default roleless user when no user is given, not marked explicit', async () => {
  const { browser, addCookies } = await launchFor();

  await openPage({ browser, origin: 'http://localhost:3001', pageId: 'home' });

  expect(decodeCallerCookie(addCookies)).toEqual({
    user: { id: 'lowdefy-headless', name: 'Lowdefy Headless', roles: [] },
    explicit: false,
  });
});

test('openPage injects no user for user none, so the app resolves its own sessions', async () => {
  const { browser, addCookies } = await launchFor();

  const opened = await openPage({
    browser,
    origin: 'http://localhost:3001',
    pageId: 'login',
    user: 'none',
  });

  const names = addCookies.mock.calls.map(([[cookie]]) => cookie.name);
  expect(names).toEqual(['lowdefy_recording']);
  expect(opened.ready).toBe(true);
});

function findCookie(addCookies, name) {
  return addCookies.mock.calls.map(([[cookie]]) => cookie).find((cookie) => cookie.name === name);
}

test('openPage marks a context with no recording as off, so screenshots and inspection never record', async () => {
  const { browser, addCookies } = await launchFor();

  await openPage({ browser, origin: 'http://localhost:3001', pageId: 'home' });

  const cookie = findCookie(addCookies, 'lowdefy_recording');
  expect(cookie).toMatchObject({ url: 'http://localhost:3001', httpOnly: true, sameSite: 'Lax' });
  expect(readRecordingCookie(`lowdefy_recording=${cookie.value}`)).toBe('off');
});

test('openPage marks a recording context with a cookie readRecordingCookie verifies', async () => {
  const { browser, addCookies, page } = await launchFor();
  const recording = {
    source: 'journey',
    run: {
      id: '20261003T151200Z-p0d4rm',
      by: 'test',
      journey: 'tests/journeys/tickets.yaml#Assign a ticket',
      actor: 'main',
    },
  };

  await openPage({ browser, origin: 'http://localhost:3001', pageId: 'home', recording });

  const cookie = findCookie(addCookies, 'lowdefy_recording');
  expect(readRecordingCookie(`lowdefy_recording=${cookie.value}`)).toEqual(recording);
  const recordingCall = addCookies.mock.invocationCallOrder[addCookies.mock.calls.length - 1];
  expect(recordingCall).toBeLessThan(page.goto.mock.invocationCallOrder[0]);
});

test('openPage gives the context the client address it is given, which the dev server resolves', async () => {
  const { browser, addCookies } = await launchFor();

  await openPage({
    browser,
    origin: 'http://localhost:3001',
    pageId: 'login',
    user: 'none',
    clientAddress: '203.0.113.7',
  });

  expect(browser.newContext).toHaveBeenCalledWith({
    viewport: { width: 1280, height: 800 },
    colorScheme: 'light',
  });
  const [[[cookie]]] = addCookies.mock.calls;
  expect(cookie).toMatchObject({
    name: 'lowdefy_journey_actor',
    url: 'http://localhost:3001',
    httpOnly: true,
    sameSite: 'Lax',
  });
  const app = new Hono();
  app.get('/', (c) => c.text(getClientAddress(c)));
  const env = { incoming: { socket: { remoteAddress: '127.0.0.1' } } };
  const response = await app.request(
    '/',
    { headers: { cookie: `${cookie.name}=${cookie.value}` } },
    env
  );
  expect(await response.text()).toBe('203.0.113.7');
});

test('openPage injects a per-call user with roles, marked explicit so it beats a mock user', async () => {
  const { browser, addCookies } = await launchFor();

  await openPage({
    browser,
    origin: 'http://localhost:3001',
    pageId: 'home',
    user: { id: 'agent', roles: ['user-admin'] },
  });

  expect(decodeCallerCookie(addCookies)).toEqual({
    user: { id: 'agent', name: 'Lowdefy Headless', roles: ['user-admin'] },
    explicit: true,
  });
});

test('openPage gives concurrent calls their own identity', async () => {
  const admin = await launchFor();
  const member = await launchFor();

  await Promise.all([
    openPage({
      browser: admin.browser,
      origin: 'http://localhost:3001',
      pageId: 'home',
      user: { roles: ['user-admin'] },
    }),
    openPage({
      browser: member.browser,
      origin: 'http://localhost:3001',
      pageId: 'home',
      user: { roles: ['member'] },
    }),
  ]);

  expect(decodeUserCookie(admin.addCookies).roles).toEqual(['user-admin']);
  expect(decodeUserCookie(member.addCookies).roles).toEqual(['member']);
});

test('openPage rejects an invalid user before opening a browser context', async () => {
  const { browser } = await launchFor();

  await expect(
    openPage({ browser, origin: 'http://localhost:3001', pageId: 'home', user: 'admin' })
  ).rejects.toThrow('Headless "user" must be an object. Received "admin".');
  expect(browser.newContext).not.toHaveBeenCalled();
});

test('openPage loads the page and waits on isPageReady for the page the app shows', async () => {
  const { browser } = await launchFor();

  const started = Date.now();
  const opened = await openPage({ browser, origin: 'http://localhost:3001', pageId: 'home' });
  const ended = Date.now();

  // Not networkidle: the dev reload event stream keeps the network busy for the
  // life of the page, so that wait only ever ran out its timeout.
  expect(opened.page.goto).toHaveBeenCalledTimes(1);
  expect(opened.page.goto).toHaveBeenCalledWith('http://localhost:3001/home', {
    waitUntil: 'load',
    timeout: 15000,
  });
  // The page shown, so a redirect to the sign-in page settles too. The wait
  // tells isPageReady when it gives up, so an event sleeping in a Wait past
  // that is not waited for.
  expect(opened.page.waitForFunction).toHaveBeenCalledWith(
    isPageReady,
    { deadline: expect.any(Number) },
    { timeout: 15000 }
  );
  const { deadline } = opened.page.waitForFunction.mock.calls[0][1];
  expect(deadline).toBeGreaterThanOrEqual(started + 15000);
  expect(deadline).toBeLessThanOrEqual(ended + 15000);
  expect(opened.ready).toBe(true);
});

test.each([
  ['every image has loaded', [{ complete: true }], true],
  ['an image is still loading', [{ complete: true }, { complete: false, loading: 'eager' }], false],
  // Below the fold a lazy image never loads, so waiting on it would always
  // run out the timeout.
  [
    'the only one loading is lazy',
    [{ complete: true }, { complete: false, loading: 'lazy' }],
    true,
  ],
])('openPage treats the page images as loaded when %s', async (_, images, loaded) => {
  const { browser, page } = await launchFor();

  await openPage({ browser, origin: 'http://localhost:3001', pageId: 'home' });

  const imagesLoaded = page.waitForFunction.mock.calls[1][0];
  global.document = { images };
  try {
    expect(imagesLoaded()).toBe(loaded);
  } finally {
    delete global.document;
  }
});

test('openPage resolves with ready false when the readiness wait times out', async () => {
  const { browser, page } = await launchFor();
  page.waitForFunction.mockRejectedValueOnce(new Error('Timeout 15000ms exceeded.'));

  const opened = await openPage({ browser, origin: 'http://localhost:3001', pageId: 'home' });

  expect(opened.ready).toBe(false);
  expect(opened.page).toBe(page);
});

test('openPage closes the context it created when the navigation fails', async () => {
  const { browser, context, page } = await launchFor();
  page.goto.mockRejectedValue(new Error('Timeout 15000ms exceeded.'));

  await expect(
    openPage({ browser, origin: 'http://localhost:3001', pageId: 'home' })
  ).rejects.toThrow('Timeout 15000ms exceeded.');
  expect(context.close).toHaveBeenCalledTimes(1);
});

test('openPage closes the context it created when opening a page fails', async () => {
  const { browser, context } = await launchFor();
  context.newPage.mockRejectedValue(new Error('Browser crashed.'));

  await expect(
    openPage({ browser, origin: 'http://localhost:3001', pageId: 'home' })
  ).rejects.toThrow('Browser crashed.');
  expect(context.close).toHaveBeenCalledTimes(1);
});

test('buildPageUrl returns the bare page route without a urlQuery', () => {
  expect(buildPageUrl({ origin: 'http://localhost:3001', pageId: 'home' })).toEqual(
    'http://localhost:3001/home'
  );
  expect(buildPageUrl({ origin: 'http://localhost:3001', pageId: 'home', urlQuery: {} })).toEqual(
    'http://localhost:3001/home'
  );
});

test('buildPageUrl appends urlQuery the way the engine serializes Link urlQuery', () => {
  expect(
    buildPageUrl({
      origin: 'http://localhost:3001',
      pageId: 'detail',
      urlQuery: { id: 'abc 1', page: 2, filter: { open: true } },
    })
  ).toEqual('http://localhost:3001/detail?id=abc+1&page=2&filter=%7B%22open%22%3Atrue%7D');
});

test('buildPageUrl fills the page pattern with pathParams, encoding each value', () => {
  expect(
    buildPageUrl({
      origin: 'http://localhost:3001',
      pageId: 'ticket',
      path: 'tickets/{space}/{ticket_id}',
      pathParams: { space: 'a b/c', ticket_id: 1 },
      urlQuery: { tab: 'notes' },
    })
  ).toEqual('http://localhost:3001/tickets/a%20b%2Fc/1?tab=notes');
});

test('buildPageUrl writes urlHash into the fragment as it writes urlQuery into the query', () => {
  expect(
    buildPageUrl({
      origin: 'http://localhost:3001',
      pageId: 'magic-link',
      urlQuery: { tab: 'notes' },
      urlHash: { token: 'abc 1', callbackURL: '/home' },
    })
  ).toEqual('http://localhost:3001/magic-link?tab=notes#token=abc+1&callbackURL=%2Fhome');
  expect(
    buildPageUrl({ origin: 'http://localhost:3001', pageId: 'magic-link', urlHash: {} })
  ).toEqual('http://localhost:3001/magic-link');
});

test('buildPageUrl serves a multi-segment page id without a path as is', () => {
  expect(buildPageUrl({ origin: 'http://localhost:3001', pageId: 'support/inbox' })).toEqual(
    'http://localhost:3001/support/inbox'
  );
});

test('openPage opens the page instance its pathParams name', async () => {
  const { browser, page } = await launchFor();

  const opened = await openPage({
    browser,
    origin: 'http://localhost:3001',
    pageId: 'ticket',
    path: 'tickets/{space}/{ticket_id}',
    pathParams: { space: 's', ticket_id: '1' },
  });

  expect(opened.url).toEqual('http://localhost:3001/tickets/s/1');
  expect(page.goto.mock.calls[0][0]).toEqual('http://localhost:3001/tickets/s/1');
});

test('openPage opens the page at the urlQuery it was given', async () => {
  const { browser, page } = await launchFor();

  const opened = await openPage({
    browser,
    origin: 'http://localhost:3001',
    pageId: 'detail',
    urlQuery: { id: '1' },
  });

  expect(opened.url).toEqual('http://localhost:3001/detail?id=1');
  expect(page.goto.mock.calls[0][0]).toEqual('http://localhost:3001/detail?id=1');
});

function emitRequest(context, url) {
  context.emit('request', { url: () => url });
}

test('openPage sets the data cookie with the actor cookie attributes before the first navigation', async () => {
  const { journeyActorToken } = await import('../server/auth/journeyActor.js');
  const { browser, addCookies, page } = await launchFor('http://localhost:4001');
  addCookies.mockImplementation(async () => {
    expect(page.goto).not.toHaveBeenCalled();
  });

  await openPage({
    browser,
    origin: 'http://localhost:4001',
    pageId: 'tickets',
    clientAddress: '203.0.113.7',
    dataCookie: 'session1',
  });

  const cookies = addCookies.mock.calls.map(([[cookie]]) => cookie);
  const actor = cookies.find((cookie) => cookie.name === 'lowdefy_journey_actor');
  const data = cookies.find((cookie) => cookie.name === 'lowdefy_journey_data');
  expect(data).toEqual({
    name: 'lowdefy_journey_data',
    value: `${journeyActorToken}.session1`,
    url: 'http://localhost:4001',
    httpOnly: actor.httpOnly,
    sameSite: actor.sameSite,
  });
});

test('openPage sets no data cookie without a dataCookie', async () => {
  const { browser, addCookies } = await launchFor();
  await openPage({ browser, origin: 'http://localhost:3001', pageId: 'home', user: 'none' });
  const names = addCookies.mock.calls.map(([[cookie]]) => cookie.name);
  expect(names).not.toContain('lowdefy_journey_data');
});

test('getBrowser launches each origin its own browser with host resolver rules and proxy switches for that origin', async () => {
  mockLaunch.mockClear();
  await launchFor('http://localhost:4002');
  const reused = await getBrowser({ origin: 'http://localhost:4002' });
  await launchFor('http://127.0.0.1:4002');
  expect(reused).toBe(guardedBrowsers.at(-2));
  const proxy = proxyLaunchArgs({ origin: 'http://localhost:4002', env: process.env });
  expect(mockLaunch.mock.calls.map(([{ args }]) => args)).toEqual([
    ['--host-resolver-rules=MAP *:4002 ~NOTFOUND, EXCLUDE localhost', ...proxy],
    ['--host-resolver-rules=MAP *:4002 ~NOTFOUND, EXCLUDE 127.0.0.1', ...proxy],
  ]);
});

test('openPage refuses a data set journey in a browser launched for another origin', async () => {
  const { browser } = await launchFor('http://localhost:4003');
  await expect(
    openPage({
      browser,
      origin: 'http://127.0.0.1:4003',
      pageId: 'tickets',
      dataCookie: 'session1',
    })
  ).rejects.toThrow(
    'A data set journey on http://127.0.0.1:4003 must open in the browser getBrowser({ origin }) gives for that origin.'
  );
  expect(browser.newContext).not.toHaveBeenCalled();
});

test('openPage refuses a browser getBrowser did not launch', async () => {
  const { browser } = createBrowser();
  await expect(
    openPage({ browser, origin: 'http://localhost:3001', pageId: 'home' })
  ).rejects.toThrow('openPage takes a browser from getBrowser({ origin }).');
  expect(browser.newContext).not.toHaveBeenCalled();
});

test('openPage keys the guard on host and port, so http and https on one port share it', async () => {
  const { browser } = await launchFor('http://localhost:4005');
  await openPage({
    browser,
    origin: 'https://localhost:4005',
    pageId: 'tickets',
    dataCookie: 'session1',
  });
  const { browser: secure } = await launchFor('https://localhost');
  await expect(
    openPage({ browser: secure, origin: 'http://localhost', pageId: 'home', dataCookie: 's1' })
  ).rejects.toThrow('A data set journey on http://localhost must open in the browser');
});

test('openPage counts a context on the lifecycle of the browser it opens in', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  try {
    const { browser } = await launchFor('http://localhost:4006');
    // A screenshot on another host, in the browser launched for this one: its context keeps this
    // browser open past the idle timeout.
    const { context } = await openPage({
      browser,
      origin: 'http://127.0.0.1:4006',
      pageId: 'home',
    });
    vi.advanceTimersByTime(45_000);
    await Promise.resolve();
    expect(browser.close).not.toHaveBeenCalled();
    await context.close();
    vi.advanceTimersByTime(45_000);
    for (let i = 0; i < 5; i += 1) {
      await Promise.resolve();
    }
    expect(browser.close).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

test('openPage retires a browser whose newPage answers Target crashed, and says so', async () => {
  const origin = 'http://localhost:4007';
  const { browser, context } = await launchFor(origin);
  const crash = new Error('browserContext.newPage: Target crashed ');
  context.newPage.mockRejectedValue(crash);

  const error = await openPage({ browser, origin, pageId: 'home' }).catch((e) => e);

  expect(error.message).toBe(
    'The headless browser crashed (browserContext.newPage: Target crashed); it is relaunched for the next call.'
  );
  expect(error.cause).toBe(crash);
  expect(context.close).toHaveBeenCalled();
  // Still connected, yet the next call gets a new browser.
  expect(browser.isConnected()).toBe(true);
  for (let i = 0; i < 5; i += 1) {
    await Promise.resolve();
  }
  expect(browser.close).toHaveBeenCalledTimes(1);
  const { browser: fresh } = createBrowser();
  fresh.isConnected = () => true;
  mockLaunch.mockResolvedValueOnce(fresh);
  expect(await getBrowser({ origin })).toBe(fresh);
});

test('openPage retires a browser whose newContext answers Target crashed', async () => {
  const origin = 'http://localhost:4008';
  const { browser } = await launchFor(origin);
  browser.newContext.mockRejectedValue(new Error('browser.newContext: Target crashed'));

  await expect(openPage({ browser, origin, pageId: 'home' })).rejects.toThrow(
    'The headless browser crashed (browser.newContext: Target crashed); it is relaunched for the next call.'
  );
  const { browser: fresh } = createBrowser();
  fresh.isConnected = () => true;
  mockLaunch.mockResolvedValueOnce(fresh);
  expect(await getBrowser({ origin })).toBe(fresh);
});

test('openPage keeps the browser on a newPage error that is no crash', async () => {
  const origin = 'http://localhost:4009';
  const { browser, context } = await launchFor(origin);
  context.newPage.mockRejectedValue(new Error('Something else'));

  await expect(openPage({ browser, origin, pageId: 'home' })).rejects.toThrow('Something else');
  expect(browser.close).not.toHaveBeenCalled();
  expect(await getBrowser({ origin })).toBe(browser);
});

test('openPage records, without routing, each data set journey request to the dev server port on another host', async () => {
  const { browser, context } = await launchFor('http://localhost:4004');
  const opened = await openPage({
    browser,
    origin: 'http://localhost:4004',
    pageId: 'tickets',
    dataCookie: 'session1',
  });
  // Any route turns the context's HTTP cache off.
  expect(context.route).not.toHaveBeenCalled();
  for (const url of [
    'http://127.0.0.1:4004/api/page/tickets',
    'http://[::1]:4004/tickets',
    'http://192.168.1.20:4004/tickets',
    'https://127.0.0.1:4004/tickets',
    'http://localhost:4004/api/page/tickets',
    'http://127.0.0.1:9000/assets/app.js',
    'https://example.com/logo.png',
    'http://127.0.0.1/tickets',
    'data:text/html,<p>email</p>',
  ]) {
    emitRequest(context, url);
  }
  expect(opened.leftOrigin).toEqual([
    'http://127.0.0.1:4004/api/page/tickets',
    'http://[::1]:4004/tickets',
    'http://192.168.1.20:4004/tickets',
    'https://127.0.0.1:4004/tickets',
  ]);
});

test('openPage matches the default port of an origin that names none', async () => {
  const { browser, context } = await launchFor('http://localhost');
  const opened = await openPage({
    browser,
    origin: 'http://localhost',
    pageId: 'home',
    dataCookie: 'session1',
  });
  for (const url of [
    'http://127.0.0.1/home',
    'http://127.0.0.1:80/home',
    'http://127.0.0.1:3001/home',
  ]) {
    emitRequest(context, url);
  }
  expect(opened.leftOrigin).toEqual(['http://127.0.0.1/home', 'http://127.0.0.1:80/home']);
});

test('openPage routes nothing and records no departures without a dataCookie', async () => {
  const { browser, context } = await launchFor();
  const opened = await openPage({ browser, origin: 'http://localhost:3001', pageId: 'home' });
  emitRequest(context, 'http://127.0.0.1:3001/home');
  expect(context.route).not.toHaveBeenCalled();
  expect(opened.leftOrigin).toEqual([]);
});

test('a failed openPage closes its context, so the idle browser still closes', async () => {
  vi.useFakeTimers({
    toFake: [
      'Date',
      'hrtime',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
    ],
  });
  try {
    const { browser, page } = createBrowser();
    browser.isConnected = () => true;
    browser.close = vi.fn(async () => {});
    mockLaunch.mockResolvedValue(browser);
    page.goto.mockRejectedValue(new Error('net::ERR_CONNECTION_REFUSED'));

    const launched = await getBrowser({ origin: 'http://localhost:3999' });
    await expect(
      openPage({ browser: launched, origin: 'http://localhost:3999', pageId: 'home' })
    ).rejects.toThrow('net::ERR_CONNECTION_REFUSED');
    vi.advanceTimersByTime(45_000);
    for (let i = 0; i < 5; i += 1) {
      await Promise.resolve();
    }

    expect(browser.close).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});
