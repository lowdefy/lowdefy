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

import describeTargetKey from './describeTargetKey.js';

// The markers the build writes on artifact objects; they are not map keys. Only these are skipped,
// so any other key, one starting with ~ included, is an address the gate must redirect or refuse.
const buildMarkers = new Set(['~k', '~r', '~l', '~arr']);

function mapKeys(value) {
  return Object.keys(value).filter((key) => !buildMarkers.has(key));
}

function isOperator(value) {
  return type.isObject(value) && mapKeys(value).some((key) => key.startsWith('_'));
}

function expand({ value, segments, path, entries }) {
  const label = path.join('.');
  if (segments.length === 0) {
    // An address that is not set has nothing to redirect.
    if (type.isUndefined(value)) return;
    if (!type.isString(value) && !type.isObject(value)) {
      entries.push({ path, label, target: null, reason: 'is not a database address' });
      return;
    }
    // The address alone is the target: the type opens it with client.db() and no name, so the
    // replacement names the run's database in its path, and the key matches a databaseUri with no
    // databaseName on any other connection.
    const target = describeTargetKey({ properties: { databaseUri: value } });
    if (type.isNone(target)) {
      entries.push({ path, label, target: null, reason: 'is computed by an operator' });
      return;
    }
    entries.push({ path, label, target });
    return;
  }
  if (type.isUndefined(value)) return;
  if (isOperator(value)) {
    entries.push({ path, label, target: null, reason: 'is computed by an operator' });
    return;
  }
  if (!type.isObject(value)) {
    entries.push({ path, label, target: null, reason: 'is not a map of database addresses' });
    return;
  }
  const [segment, ...rest] = segments;
  const keys = segment === '*' ? mapKeys(value) : [segment];
  keys.forEach((key) => {
    expand({ value: value[key], segments: rest, path: [...path, key], entries });
  });
}

// Every database address a connection holds at the paths its type names (readRedirectPaths), as
// { path, label, target }: path the keys to the address, label them joined with dots, and target
// the address's target key (describeTargetKey). A `*` segment matches every key of a map. An
// address, or a map on the way to one, that the built artifact cannot show (an operator, or not a
// map) comes with target null and a reason, so the gate can refuse naming it. A path that leads to
// nothing is left out.
function listRedirectTargets({ properties, paths }) {
  const entries = [];
  paths.forEach((path) => {
    expand({ value: properties, segments: path.split('.'), path: [], entries });
  });
  return entries;
}

export default listRedirectTargets;
