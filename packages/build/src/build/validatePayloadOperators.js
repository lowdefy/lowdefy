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
import { ConfigError } from '@lowdefy/errors';

// The runtime matches an allowed path against object keys only, and an array on the path applies
// to every element, so a path with an index or an empty segment would never match and would
// silently allow nothing.
function validateAllowPaths({ paths, location, configKey }) {
  paths.forEach((path) => {
    const segments = path.split('.');
    const neverMatches = segments.some(
      (segment) => segment === '' || /[[\]]/.test(segment) || /^\d+$/.test(segment)
    );
    if (neverMatches) {
      throw new ConfigError(
        `${location} "payloadOperators" allow path "${path}" should be dot-separated keys with no array index or empty segment. A path through an array applies to every element, so write "messages.input" for every element's input.`,
        { received: path, configKey }
      );
    }
  });
}

// payloadOperators opts a request, endpoint or agent out of the runtime refusal of "$" keys in a
// payload an outside caller sent (@lowdefy/api refusePayloadOperators): "allow" for the whole
// payload, or { allow: [paths] } for named dot paths. The schema only warns, and the runtime
// reads the value as given, so any other shape stops the build.
function validatePayloadOperators({ payloadOperators, location, configKey }) {
  if (type.isUndefined(payloadOperators) || payloadOperators === 'allow') {
    return;
  }
  // Build markers (~k, ~r, ~l) ride on every config object.
  const keys = type.isObject(payloadOperators)
    ? Object.keys(payloadOperators).filter((key) => !key.startsWith('~'))
    : [];
  const isPathList =
    keys.length === 1 &&
    keys[0] === 'allow' &&
    type.isArray(payloadOperators.allow) &&
    payloadOperators.allow.every((path) => type.isString(path));
  if (isPathList) {
    validateAllowPaths({ paths: payloadOperators.allow, location, configKey });
    return;
  }
  throw new ConfigError(
    `${location} "payloadOperators" should be "allow" or an object with an "allow" array of payload paths.`,
    { received: payloadOperators, configKey }
  );
}

export default validatePayloadOperators;
