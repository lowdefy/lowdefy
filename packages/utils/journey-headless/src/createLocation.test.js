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

import createLocation from './createLocation.js';
import runTestJourney from './tests/runTestJourney.js';

test('createLocation writes a nested urlQuery value as its JSON, as the browser writes it', () => {
  const location = createLocation({
    path: 'reports',
    urlQuery: { filter: { validation_month: '2099-12' }, page: 2, tab: 'open' },
  });
  expect(location.pathname).toBe('/reports');
  expect(new URLSearchParams(location.search).get('filter')).toBe('{"validation_month":"2099-12"}');
  expect(new URLSearchParams(location.search).get('page')).toBe('2');
  expect(new URLSearchParams(location.search).get('tab')).toBe('open');
});

test('A journey with a nested urlQuery opens a page whose _url_query reads it', async () => {
  const { result } = await runTestJourney({
    pages: [
      {
        id: 'reports',
        events: {
          onMount: [
            {
              id: 'read_filter',
              type: 'SetState',
              params: {
                month: { _url_query: 'filter.validation_month' },
                filter: { _url_query: 'filter' },
              },
            },
          ],
        },
      },
    ],
    steps: [
      { expect: { state: { path: 'month', equals: '2099-12' } } },
      { expect: { state: { path: 'filter', equals: { validation_month: '2099-12' } } } },
    ],
    urlQuery: { filter: { validation_month: '2099-12' } },
  });
  expect(result.failure).toBeUndefined();
  expect(result.passed).toBe(true);
});

test('createLocation writes urlHash into the fragment as it writes urlQuery into the query', () => {
  const location = createLocation({
    path: 'magic-link',
    urlHash: { token: 'link-token', callbackURL: '/home' },
    urlQuery: { tab: 'open' },
  });
  expect(location.pathname).toBe('/magic-link');
  expect(location.search).toBe('?tab=open');
  expect(new URLSearchParams(location.hash.slice(1)).get('token')).toBe('link-token');
  expect(new URLSearchParams(location.hash.slice(1)).get('callbackURL')).toBe('/home');
});

test('createLocation with no urlHash gives a URL with no fragment', () => {
  expect(createLocation({ path: 'reports', urlQuery: { tab: 'open' } }).hash).toBe('');
});

const READ_TOKEN_PAGE = {
  id: 'magic-link',
  events: {
    onMount: [{ id: 'read_token', type: 'SetState', params: { token: { _url_hash: 'token' } } }],
  },
};

test('A journey with a urlHash opens a page whose _url_hash reads it', async () => {
  const { result } = await runTestJourney({
    pages: [READ_TOKEN_PAGE],
    steps: [
      { expect: { state: { path: 'token', equals: 'link-token' } } },
      { expect: { url: { contains: '/magic-link#token=link-token' } } },
    ],
    urlHash: { token: 'link-token' },
  });
  expect(result.failure).toBeUndefined();
  expect(result.passed).toBe(true);
});

test('A goto with a urlHash opens a page whose _url_hash reads it, and back returns to it', async () => {
  const { result } = await runTestJourney({
    pages: [{ id: 'home' }, READ_TOKEN_PAGE],
    steps: [
      { goto: { pageId: 'magic-link', urlHash: { token: 'goto-token' } } },
      { expect: { state: { path: 'token', equals: 'goto-token' } } },
      { goto: 'home' },
      { back: true },
      { expect: { url: { contains: '/magic-link#token=goto-token' } } },
      { expect: { state: { path: 'token', equals: 'goto-token' } } },
    ],
  });
  expect(result.failure).toBeUndefined();
  expect(result.passed).toBe(true);
});
