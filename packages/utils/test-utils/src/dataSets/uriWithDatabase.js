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

// scheme://hosts, the optional /database path, the optional ?options.
const uriPattern = /^(mongodb(?:\+srv)?:\/\/[^/?]+)(\/[^?]*)?(\?.*)?$/;

// The data store's URI with databaseName as its default database, so a client opened with it and
// client.db() with no name lands in that database. The store's own options are kept.
function uriWithDatabase({ uri, databaseName }) {
  const match = uriPattern.exec(uri);
  if (match === null) {
    throw new Error(`The journey data store URI ${JSON.stringify(uri)} is not a MongoDB URI.`);
  }
  const [, base, , options] = match;
  return `${base}/${databaseName}${options ?? ''}`;
}

export default uriWithDatabase;
