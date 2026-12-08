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

import { Storage } from '@google-cloud/storage';

// @google-cloud/storage signs in through google-auth-library, which writes a notice that the
// `credentials` option is deprecated each time a client is created with it. Signed URLs and
// policies still need that option: they read the service account email from it. One client per
// connection config writes the notice once per process instead of on every request, and lets
// requests share the client's access token.
const storageClients = new Map();

function getStorage(config) {
  const key = JSON.stringify(config);
  if (!storageClients.has(key)) {
    storageClients.set(key, new Storage(config));
  }
  return storageClients.get(key);
}

export default getStorage;
