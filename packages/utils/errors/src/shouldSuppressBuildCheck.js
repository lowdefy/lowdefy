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

import readKeyEntryFields from './readKeyEntryFields.js';
import readKeyMapEntry from './readKeyMapEntry.js';

/**
 * Valid check slugs for ~ignoreBuildChecks.
 * Keys are the slug names, values are descriptions for error messages.
 * These suppress BUILD-TIME validation only - runtime errors still occur.
 */
export const VALID_CHECK_SLUGS = {
  'state-refs': 'Undefined _state reference warnings',
  'payload-refs': 'Undefined _payload reference warnings',
  'payload-schema': 'Public page requests and endpoints that read _payload with no payloadSchema',
  'payload-expression':
    'Payload values in MongoDB aggregation expressions, and allowed payload paths read in a query',
  'step-refs': 'Undefined _step reference warnings',
  'link-refs': 'Invalid Link action page reference warnings',
  'request-refs': 'Invalid Request action reference warnings',
  'connection-refs': 'Nonexistent connection ID references',
  'callapi-refs': 'Invalid CallAPI action endpoint reference warnings',
  'callapi-internal-refs': 'CallAPI actions targeting InternalApi endpoints',
  'dynamic-endpoint-refs': 'Invalid Dynamic block endpoint reference warnings',
  'websocket-refs': 'Invalid websocket action reference warnings',
  'callmethod-refs': 'CallMethod actions targeting blocks not defined on the page',
  icons: 'Unresolvable icon name warnings',
  'native-ignored': 'Properties set on a mobile page that the native block ignores',
  types: 'All type validation (blocks, operators, actions, requests, connections)',
  schema: 'JSON schema validation errors',
  secrets: 'Environment variable names that are not set in the build environment',
  'plugin-schema':
    'Block properties, action params and operator params that break their plugin schema',
};

/**
 * Group slug for every plugin build check rule. Errors raised by plugin rules
 * carry it as checkGroup beside the rule's own checkSlug.
 */
export const PLUGIN_CHECKS_SLUG = 'plugin-checks';

/**
 * Slug of the plugin schema check. Its findings also carry PLUGIN_CHECKS_SLUG
 * as checkGroup, so `plugin-checks` silences them with the plugin rules.
 */
export const PLUGIN_SCHEMA_SLUG = 'plugin-schema';

/**
 * Checks if a build check should be suppressed based on ~ignoreBuildChecks.
 * Walks up the parent chain looking for suppressions that cover this check.
 * This walk happens ONLY when an error/warning is about to be logged.
 *
 * A listed slug matches the error's checkSlug or its checkGroup, so
 * `plugin-checks` silences every plugin rule.
 *
 * @param {Object} error - Error/warning object with configKey and optional checkSlug and checkGroup
 * @param {Object} keyMap - The keyMap from build context, entries in either shape
 * @returns {boolean} True if the check should be suppressed
 */
function shouldSuppressBuildCheck(error, keyMap) {
  const { configKey, checkSlug, checkGroup } = error;
  if (!configKey || !keyMap) return false;

  let currentKey = configKey;
  let depth = 0;
  const MAX_DEPTH = 100;

  while (currentKey && depth < MAX_DEPTH) {
    const entry = readKeyMapEntry({ keyMap, id: currentKey });
    if (!entry) break;

    // Only the parent id and the ignore value are needed at each ancestor, so
    // the entry's own fields are read without resolving its full path.
    const { parentId, ignoreBuildChecks: ignoredChecks } = readKeyEntryFields(entry);

    if (ignoredChecks === true) {
      return true;
    }

    if (Array.isArray(ignoredChecks)) {
      if (checkSlug && ignoredChecks.includes(checkSlug)) return true;
      if (checkGroup && ignoredChecks.includes(checkGroup)) return true;
    }

    currentKey = parentId;
    depth++;
  }

  return false;
}

export default shouldSuppressBuildCheck;
