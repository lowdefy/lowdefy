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

import collectConfigHtmlLinks from './collectConfigHtmlLinks.js';
import setNonEnumerableProperty from './setNonEnumerableProperty.js';
import { expect, test } from 'vitest';

function keyed(value, key) {
  setNonEnumerableProperty(value, '~k', key);
  return value;
}

const home = { pageId: 'home', pathParams: undefined, pathParamsDynamic: false };
const report = { pageId: 'report', pathParams: undefined, pathParamsDynamic: false };

test('collectConfigHtmlLinks keys each link to the nearest keyed node holding its string', () => {
  const value = keyed(
    {
      title: '<a data-page-id="home">Home</a>',
      routine: keyed(
        [
          keyed({ ':return': '<a data-page-id="report">r</a>' }, 'k3'),
          // An object without a key reports on its keyed parent.
          { html: '<a data-page-id="home">h</a>' },
        ],
        'k2'
      ),
    },
    'k1'
  );
  expect(collectConfigHtmlLinks({ value, configKey: 'k1' })).toEqual([
    { configKey: 'k1', ...home },
    { configKey: 'k3', ...report },
    { configKey: 'k2', ...home },
  ]);
});

test('collectConfigHtmlLinks falls back to configKey for unkeyed config', () => {
  expect(
    collectConfigHtmlLinks({
      value: { a: { b: ['<a data-page-id="home">Home</a>'] } },
      configKey: 'root',
    })
  ).toEqual([{ configKey: 'root', ...home }]);
});

test('collectConfigHtmlLinks lists a link once per node', () => {
  const value = keyed(
    {
      a: '<a data-page-id="home">1</a>',
      b: '<a data-page-id="home">2</a>',
      c: keyed({ d: '<a data-page-id="home">3</a>' }, 'k2'),
    },
    'k1'
  );
  expect(collectConfigHtmlLinks({ value, configKey: 'k1' })).toEqual([
    { configKey: 'k1', ...home },
    { configKey: 'k2', ...home },
  ]);
});

test('collectConfigHtmlLinks skips values that are not strings', () => {
  expect(
    collectConfigHtmlLinks({ value: { a: 1, b: null, c: true, d: undefined }, configKey: 'k1' })
  ).toEqual([]);
});
