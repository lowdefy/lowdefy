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

import { expect, test, vi } from 'vitest';

import createLocation from './createLocation.js';
import createNodeHistory from './createNodeHistory.js';
import runTestJourney, { readLog, record } from './tests/runTestJourney.js';

function createWindow() {
  const window = { location: createLocation({ path: 'reports', urlQuery: { tab: 'open' } }) };
  const onChange = vi.fn();
  window.history = createNodeHistory({ onChange, window });
  return { onChange, window };
}

test('replaceState changes the location the page reads and tells onChange', () => {
  const { onChange, window } = createWindow();
  window.history.replaceState({ key: 1 }, '', '?tab=closed');
  expect(window.location.href).toBe('http://localhost/reports?tab=closed');
  expect(window.location.search).toBe('?tab=closed');
  expect(window.history.state).toEqual({ key: 1 });
  expect(onChange).toHaveBeenCalledWith({ method: 'replace', url: expect.any(URL) });
  expect(onChange.mock.calls[0][0].url.href).toBe('http://localhost/reports?tab=closed');
});

test('pushState resolves a path against the page URL and tells onChange it pushed', () => {
  const { onChange, window } = createWindow();
  window.history.pushState(null, '', '/archive?year=2099#top');
  expect(window.location.pathname).toBe('/archive');
  expect(window.location.search).toBe('?year=2099');
  expect(window.location.hash).toBe('#top');
  expect(onChange.mock.calls[0][0].method).toBe('push');
});

test('A history change with no URL keeps the page URL and sets the state', () => {
  const { window } = createWindow();
  window.history.replaceState({ scroll: 10 }, '');
  expect(window.location.href).toBe('http://localhost/reports?tab=open');
  expect(window.history.state).toEqual({ scroll: 10 });
});

test('A history change to another origin is refused, as in a browser', () => {
  const { onChange, window } = createWindow();
  expect(() => window.history.pushState(null, '', 'https://example.com/reports')).toThrow(
    'A history entry with URL "https://example.com/reports" cannot be made on a page with origin "http://localhost".'
  );
  expect(window.location.href).toBe('http://localhost/reports?tab=open');
  expect(onChange).not.toHaveBeenCalled();
});

// A list page that keeps its filter in the URL, as a plugin action does with the History API.
const REPORTS = {
  id: 'reports',
  events: { onMount: [record('mount')] },
  blocks: [
    {
      id: 'replace_filter',
      type: 'Button',
      events: {
        onClick: [
          {
            id: 'replace',
            type: 'ReplaceUrl',
            params: '?filter=%7B%22month%22%3A%222099-12%22%7D',
          },
          { id: 'read', type: 'SetState', params: { month: { _url_query: 'filter.month' } } },
        ],
      },
    },
    {
      id: 'push_filter',
      type: 'Button',
      events: {
        onClick: [
          { id: 'push', type: 'PushUrl', params: '?filter=%7B%22month%22%3A%222099-11%22%7D' },
          { id: 'read', type: 'SetState', params: { month: { _url_query: 'filter.month' } } },
        ],
      },
    },
    {
      id: 'to_second',
      type: 'Button',
      events: { onClick: [{ id: 'link', type: 'Link', params: 'second' }] },
    },
  ],
};

const SECOND = { id: 'second', blocks: [] };

test('A plugin replaceState on mount no longer fails the page headless', async () => {
  const { result } = await runTestJourney({
    pages: [
      {
        id: 'reports',
        events: {
          onMount: [
            { id: 'keep_filter', type: 'ReplaceUrl', params: '?tab=open' },
            { id: 'read', type: 'SetState', params: { tab: { _url_query: 'tab' } } },
          ],
        },
      },
    ],
    steps: [
      { expect: { state: { path: 'tab', equals: 'open' } } },
      { expect: { url: { contains: '/reports?tab=open' } } },
    ],
  });
  expect(result.failure).toBeUndefined();
  expect(result.passed).toBe(true);
});

test('replaceState and pushState change _url_query without showing the page again', async () => {
  const { log, result } = await runTestJourney({
    pages: [REPORTS, SECOND],
    steps: [
      { click: 'replace_filter' },
      { expect: { state: { path: 'month', equals: '2099-12' } } },
      { click: 'push_filter' },
      { expect: { state: { path: 'month', equals: '2099-11' } } },
      { expect: { url: { contains: '/reports?filter=' } } },
    ],
  });
  expect(result.failure).toBeUndefined();
  expect(result.passed).toBe(true);
  expect(readLog(log)).toEqual([['mount']]);
});

test('replaceState rewrites the current history entry, which back returns to', async () => {
  const { result } = await runTestJourney({
    pages: [REPORTS, SECOND],
    steps: [
      { click: 'replace_filter' },
      { click: 'to_second' },
      { back: true },
      { expect: { url: { contains: '/reports?filter=%7B%22month%22%3A%222099-12%22%7D' } } },
      { expect: { state: { path: 'month', equals: '2099-12' } } },
    ],
    urlQuery: { tab: 'open' },
  });
  expect(result.failure).toBeUndefined();
  expect(result.passed).toBe(true);
});

test('pushState adds a history entry, which back leaves for the one before', async () => {
  const { result } = await runTestJourney({
    pages: [REPORTS, SECOND],
    steps: [
      { click: 'push_filter' },
      { back: true },
      { expect: { url: { contains: '/reports?tab=open' } } },
    ],
    urlQuery: { tab: 'open' },
  });
  expect(result.failure).toBeUndefined();
  expect(result.passed).toBe(true);
});

test('replaceState alone leaves no earlier entry to go back to', async () => {
  const { result } = await runTestJourney({
    pages: [REPORTS, SECOND],
    steps: [{ click: 'replace_filter' }, { back: true }],
  });
  expect(result.passed).toBe(false);
  expect(result.failure.message).toContain('There is no earlier page to go back to.');
});
