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

import collectHtmlPageLinks from './collectHtmlPageLinks.js';
import { expect, test } from 'vitest';

function collectPageIds(text) {
  return collectHtmlPageLinks({ text }).map((link) => link.pageId);
}

test('collectHtmlPageLinks finds a double-quoted data-page-id', () => {
  expect(collectPageIds('<a data-page-id="contacts">Contacts</a>')).toEqual(['contacts']);
});

test('collectHtmlPageLinks finds single-quoted, unquoted, spaced and upper-case attributes', () => {
  expect(
    collectPageIds(
      `<a data-page-id='one'>1</a> <a data-page-id=two>2</a> <a data-page-id = "three">3</a> <a DATA-PAGE-ID="four">4</a>`
    )
  ).toEqual(['one', 'two', 'three', 'four']);
});

test('collectHtmlPageLinks keeps module-scoped page ids', () => {
  expect(collectPageIds('<a data-page-id="users/view">x</a>')).toEqual(['users/view']);
});

test('collectHtmlPageLinks skips templated values', () => {
  expect(
    collectPageIds(
      '<a data-page-id="{{ page }}">x</a> <a data-page-id="tasks-{{ kind }}">x</a> <a data-page-id="${pageId}">x</a>'
    )
  ).toEqual([]);
});

test('collectHtmlPageLinks finds values in JS source', () => {
  expect(collectPageIds('return `<a data-page-id="report">${name}</a>`;')).toEqual(['report']);
});

test('collectHtmlPageLinks finds a value that ends the string or a line', () => {
  expect(collectPageIds('<a data-page-id=home\n>x</a> data-page-id=end')).toEqual(['home', 'end']);
});

test('collectHtmlPageLinks reads a single-quoted data-path-params JSON object', () => {
  expect(
    collectHtmlPageLinks({
      text: `<a data-page-id="ticket" data-path-params='{"space":"s","ticket_id":"1"}'>t</a>`,
    })
  ).toEqual([
    { pageId: 'ticket', pathParams: { space: 's', ticket_id: '1' }, pathParamsDynamic: false },
  ]);
});

test('collectHtmlPageLinks reads a double-quoted data-path-params written with &quot;', () => {
  expect(
    collectHtmlPageLinks({
      text: '<a data-path-params="{&quot;ticket_id&quot;:&quot;1&quot;}" data-page-id="ticket">t</a>',
    })
  ).toEqual([{ pageId: 'ticket', pathParams: { ticket_id: '1' }, pathParamsDynamic: false }]);
});

test('collectHtmlPageLinks reads data-path-params whose values hold quotes and backslashes', () => {
  expect(
    collectHtmlPageLinks({
      text: `<a data-page-id="file" data-path-params='{"path":"a\\\\b","name":"&apos;x&apos;"}'>f</a>`,
    })
  ).toEqual([
    { pageId: 'file', pathParams: { path: 'a\\b', name: "'x'" }, pathParamsDynamic: false },
  ]);
});

test('collectHtmlPageLinks gives a link without data-path-params no path params', () => {
  expect(collectHtmlPageLinks({ text: '<a data-page-id="home">Home</a>' })).toEqual([
    { pageId: 'home', pathParams: undefined, pathParamsDynamic: false },
  ]);
});

test('collectHtmlPageLinks marks data-path-params built at runtime as dynamic', () => {
  expect(
    collectHtmlPageLinks({
      text: 'return `<a data-page-id="ticket" data-path-params=\'${JSON.stringify(params)}\'>t</a>`;',
    })
  ).toEqual([{ pageId: 'ticket', pathParams: undefined, pathParamsDynamic: true }]);
});

test('collectHtmlPageLinks pairs each data-page-id with the data-path-params of its own element', () => {
  expect(
    collectHtmlPageLinks({
      text: `<a data-page-id="ticket" data-path-params='{"ticket_id":"1"}'>1</a> <a data-page-id="home">home</a> <a data-page-id="ticket" data-path-params='{"ticket_id":"1"}'>again</a>`,
    })
  ).toEqual([
    { pageId: 'ticket', pathParams: { ticket_id: '1' }, pathParamsDynamic: false },
    { pageId: 'home', pathParams: undefined, pathParamsDynamic: false },
  ]);
});

test('collectHtmlPageLinks marks data-path-params cut off by the end of the string as dynamic', () => {
  expect(
    collectHtmlPageLinks({
      text: `<a data-page-id="ticket" data-path-params='{"ticket_id":"`,
    })
  ).toEqual([{ pageId: 'ticket', pathParams: undefined, pathParamsDynamic: true }]);
  expect(collectHtmlPageLinks({ text: '<a data-page-id="ticket" data-path-params="' })).toEqual([
    { pageId: 'ticket', pathParams: undefined, pathParamsDynamic: true },
  ]);
});

test('collectHtmlPageLinks marks a link in an element another string ends or starts as dynamic', () => {
  expect(collectHtmlPageLinks({ text: '<a data-page-id="ticket"' })).toEqual([
    { pageId: 'ticket', pathParams: undefined, pathParamsDynamic: true },
  ]);
  expect(collectHtmlPageLinks({ text: ' data-page-id="ticket">Ticket</a>' })).toEqual([
    { pageId: 'ticket', pathParams: undefined, pathParamsDynamic: true },
  ]);
});
