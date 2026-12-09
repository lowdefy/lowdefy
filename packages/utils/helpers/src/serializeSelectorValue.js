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

import get from './get.js';
import serializer from './serializer.js';
import type from './type.js';

// Build-time location markers (`~k`, `~r`, `~l`) record where a value sits in the config, not its
// identity. The same option value carries a different marker depending on where it appears, and a
// value arriving from state or a request carries none, so a marker-sensitive compare would treat
// equal values as different (a config-literal option against the same value pre-populated in
// state). `skipMarkers` drops these markers only when they are non-enumerable; markers loaded from
// the built JSON config are enumerable, so the replacer strips them too. Type markers (`~d` dates,
// `~e` errors) are part of the value and are kept.
const locationMarkers = new Set(['~k', '~r', '~l']);

function dropLocationMarkers(key, value) {
  return locationMarkers.has(key) ? undefined : value;
}

// A selector value's identity, as the selectors match a value to its option and de-duplicate
// their options: its stable serialization, with `primaryKey`'s field projected from an object
// value when the block names one, else the whole value. Two values are the same option when their
// identities are equal. Shared by the blocks and the journey step runner so both agree.
function serializeSelectorValue({ primaryKey, value }) {
  const identity =
    type.isString(primaryKey) && type.isObject(value) ? get(value, primaryKey) : value;
  return serializer.serializeToString(identity, {
    replacer: dropLocationMarkers,
    skipMarkers: true,
    stable: true,
  });
}

export default serializeSelectorValue;
