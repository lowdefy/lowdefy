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

// The properties a connection type names as holding database addresses, from a
// meta.dataSet of { redirect: ['mainMongoDBUri', 'databases.*'] }: a type that holds several
// addresses (one main database and one per client, say) rather than one databaseUri. Returns the
// paths, or null for any other declaration, a malformed one included, so the gate and the click
// rails refuse what they cannot read.
function readRedirectPaths(dataSet) {
  if (!type.isObject(dataSet) || !type.isArray(dataSet.redirect)) return null;
  if (dataSet.redirect.length === 0) return null;
  const valid = dataSet.redirect.every(
    (path) => type.isString(path) && path.split('.').every((segment) => segment.length > 0)
  );
  if (!valid) return null;
  return dataSet.redirect;
}

export default readRedirectPaths;
