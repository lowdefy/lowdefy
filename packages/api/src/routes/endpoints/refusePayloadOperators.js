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

import { UserError } from '@lowdefy/errors';
import { type } from '@lowdefy/helpers';

// Keys and nesting are the caller's own, so the message carries at most this much of a key,
// and of the path the end that holds the refused key.
const KEY_LIMIT = 64;
const PATH_LIMIT = 256;

function formatKey(key) {
  if (key.length <= KEY_LIMIT) {
    return key;
  }
  return `${key.slice(0, KEY_LIMIT)}...`;
}

// type.isObject also answers true for class instances with no Symbol.toStringTag, such as a
// bson ObjectId or Decimal128, so a plain object is also told by its prototype.
function isPlainObject(value) {
  if (!type.isObject(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

// The serializer's "~e" reviver turns a caller's { "~e": { ... } } into an Error that holds the
// caller's own keys, so an Error is walked as a plain object is. Other class instances (a Date,
// ObjectId or Decimal128) cannot hold keys a caller chose, so they are never entered.
function isWalkedObject(value) {
  return isPlainObject(value) || type.isError(value);
}

// Built only for the refused key, from the end, so a deep payload costs nothing until then.
function formatPath(node) {
  const segments = [];
  let length = 0;
  let current = node;
  while (!type.isNone(current.parent)) {
    if (length > PATH_LIMIT) {
      segments.push('...');
      break;
    }
    const segment = type.isNone(current.key) ? `[${current.index}]` : `.${formatKey(current.key)}`;
    segments.push(segment);
    length += segment.length;
    current = current.parent;
  }
  const path = segments.reverse().join('');
  return path.startsWith('.') ? path.slice(1) : path;
}

// A payload a caller sent from outside the app's own server config (a page request, a CallAPI,
// an API, MCP or agent tool caller, a link, a websocket subscription, an agent chat's page
// values, a Dynamic block's URL query) is refused when an object key starts with "$" at any
// depth. Such a key turns a value read with _payload into a MongoDB operator ({ $ne: null }
// matches every record), and once a payload has crossed the wire the server cannot tell one its
// page built from a crafted one, so it is a UserError: a 400 with one warning line.
//
// Plain objects, Errors (isWalkedObject) and arrays are walked, so a Date, ObjectId or Decimal128
// value is never entered. allow is the target's payloadOperators: 'allow' accepts every key, and
// { allow: [paths] } accepts the named dot paths and everything under them, where a path
// through an array applies to every element. The message names the subject and the path of the
// first refused key, never a value.
//
// The walk keeps its own stack, so a deeply nested payload cannot overflow the call stack.
function refusePayloadOperators({ payload, allow, subject }) {
  if (allow === 'allow') {
    return;
  }
  const allowedPaths = new Set(allow?.allow ?? []);
  // No allowed path is deeper than this many keys, so below it no key path is kept.
  const allowDepth = Math.max(0, ...[...allowedPaths].map((path) => path.split('.').length));
  // Each node is one value with its parent node and the key it sits under (or its index in an
  // array), its depth in keys, and its key path without array indices while that is within
  // allowDepth.
  const stack = [{ parent: null, key: null, value: payload, depth: 0, allowPath: '' }];
  while (stack.length > 0) {
    const node = stack.pop();
    const { key, value, depth, allowPath } = node;
    if (!type.isNone(key)) {
      if (allowedPaths.has(allowPath)) {
        continue;
      }
      if (key.startsWith('$')) {
        throw new UserError(
          `${subject} refuses payload keys that start with "$". Found one at "${formatPath(node)}".`
        );
      }
    }
    // Pushed in reverse, so the first refused key in document order is the one named.
    if (type.isArray(value)) {
      for (let index = value.length - 1; index >= 0; index -= 1) {
        stack.push({ parent: node, key: null, index, value: value[index], depth, allowPath });
      }
    } else if (isWalkedObject(value)) {
      const keys = Object.keys(value);
      for (let index = keys.length - 1; index >= 0; index -= 1) {
        const childKey = keys[index];
        let childAllowPath = null;
        if (depth < allowDepth) {
          childAllowPath = depth === 0 ? childKey : `${allowPath}.${childKey}`;
        }
        stack.push({
          parent: node,
          key: childKey,
          value: value[childKey],
          depth: depth + 1,
          allowPath: childAllowPath,
        });
      }
    }
  }
}

export default refusePayloadOperators;
