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

import { type } from '@lowdefy/helpers';

// data-page-id attribute values inside an HTML string or JS source: any case,
// optional whitespace around =, quoted or unquoted. The value must end at a
// quote, whitespace or >, so a templated value ("tasks-{{ id }}") is skipped.
const dataPageIdRegex = /data-page-id\s*=\s*["']?([A-Za-z0-9\-_/:]+)(?=["']|[\s>]|$)/gi;

// data-path-params holds a JSON object. Single-quoted, it uses double quotes
// as JSON does; double-quoted, its double quotes are written as &quot;.
const dataPathParamsRegex = /data-path-params\s*=\s*(?:'([^']*)'|"([^"]*)")/i;
const dataPathParamsNameRegex = /data-path-params\s*=/i;

function decodeEntities(text) {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

// The attribute text of the element a data-page-id match sits in, and whether
// the element is whole in this string. An element cut off at either end is
// put together at runtime, for example from _string.concat pieces.
function elementText({ text, index }) {
  let start = text.lastIndexOf('<', index);
  let whole = true;
  // No "<" before the match, or a ">" after the last one, means the element
  // starts in another piece.
  if (start === -1 || text.indexOf('>', start) < index) {
    start = index;
    whole = false;
  }
  const end = text.indexOf('>', index);
  if (end === -1) {
    whole = false;
  }
  return { element: text.slice(start, end === -1 ? text.length : end), whole };
}

// The element's data-path-params: absent (undefined), a JSON object written in
// the markup, or dynamic when it is built at runtime (templated, not JSON, its
// value cut off, or absent from an element this string holds only part of).
function readPathParams({ element, whole }) {
  const match = element.match(dataPathParamsRegex);
  if (match === null) {
    if (whole && !dataPathParamsNameRegex.test(element)) {
      return { pathParams: undefined, pathParamsDynamic: false };
    }
    return { pathParams: undefined, pathParamsDynamic: true };
  }
  try {
    const pathParams = JSON.parse(decodeEntities(match[1] ?? match[2]));
    if (type.isObject(pathParams)) {
      return { pathParams, pathParamsDynamic: false };
    }
  } catch {
    // A value that is not JSON in the config is written when the HTML renders.
  }
  return { pathParams: undefined, pathParamsDynamic: true };
}

// Each distinct in-app HTML link in one config string (HTML or JS source): the
// data-page-id and the data-path-params of the same element.
function collectHtmlPageLinks({ text }) {
  const links = new Map();
  for (const match of text.matchAll(dataPageIdRegex)) {
    const link = {
      pageId: match[1],
      ...readPathParams(elementText({ text, index: match.index })),
    };
    links.set(JSON.stringify(link), link);
  }
  return [...links.values()];
}

export default collectHtmlPageLinks;
