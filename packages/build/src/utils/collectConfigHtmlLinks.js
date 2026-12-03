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

import collectHtmlPageLinks from './collectHtmlPageLinks.js';

// Each in-app HTML link in a config value, keyed to the nearest object or array
// that holds its string, so ~ignoreBuildChecks on that node, or any parent of
// it, silences that link alone. A node without a ~k falls back to the key of
// its nearest keyed parent, ending at configKey. Each link is listed once per
// node.
function collectConfigHtmlLinks({ value, configKey }) {
  const links = new Map();

  function walk(node, nodeKey) {
    if (type.isString(node)) {
      collectHtmlPageLinks({ text: node }).forEach((link) => {
        links.set(`${nodeKey}:${JSON.stringify(link)}`, { configKey: nodeKey, ...link });
      });
      return;
    }
    if (type.isArray(node) || type.isObject(node)) {
      const childKey = node['~k'] ?? nodeKey;
      Object.values(node).forEach((child) => walk(child, childKey));
    }
  }

  walk(value, configKey);
  return [...links.values()];
}

export default collectConfigHtmlLinks;
