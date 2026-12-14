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

import readPayloadReference from './readPayloadReference.js';

const QUERY_PROPERTIES = ['filter', 'query', 'pipeline'];

// Array indexes are dropped: an allowed path through an array applies to every element.
function splitPayloadPath(key) {
  return key.split(/[.[\]]/).filter((segment) => segment !== '' && !/^\d+$/.test(segment));
}

// A read overlaps an allowed path when either lies under the other: reading "messages.0.content"
// or the whole "context" both hand on what allow: [messages, context.schema] let through.
function overlapsAllowedPath({ key, allowedPath }) {
  const keySegments = splitPayloadPath(key);
  const allowedSegments = splitPayloadPath(allowedPath);
  const length = Math.min(keySegments.length, allowedSegments.length);
  for (let index = 0; index < length; index += 1) {
    if (keySegments[index] !== allowedSegments[index]) return false;
  }
  return true;
}

function walk({ value, path, allow, refs }) {
  if (type.isArray(value)) {
    value.forEach((item, index) => walk({ value: item, path: `${path}[${index}]`, allow, refs }));
    return;
  }
  if (!type.isObject(value)) {
    return;
  }
  if (!type.isUndefined(value._payload)) {
    const key = readPayloadReference(value._payload);
    if (
      type.isString(key) &&
      allow.some((allowedPath) => overlapsAllowedPath({ key, allowedPath }))
    ) {
      refs.push({ path, key });
    }
  }
  Object.keys(value).forEach((key) => {
    if (key.startsWith('~')) return;
    walk({ value: value[key], path: `${path}.${key}`, allow, refs });
  });
}

// Returns [{ path, key }]: each _payload in a filter, query or pipeline property that reads a
// payload path payloadOperators lets "$" keys through on. Operator wrappers are followed, since
// the value read still lands in the query.
function collectAllowedPathPayloadRefs({ properties, allow }) {
  const refs = [];
  QUERY_PROPERTIES.forEach((property) => {
    walk({ value: properties[property], path: property, allow, refs });
  });
  return refs;
}

export default collectAllowedPathPayloadRefs;
