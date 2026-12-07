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

import crypto from 'crypto';
import path from 'path';

import readFile from './readFile.js';

// A hash of the server's pnpm-lock.yaml, or null when there is none. pnpm
// writes the lockfile on every install, its own included (the install it runs
// before `pnpm run`), so a lockfile that changed since the last install shows
// that something else installed, or that the folder is a fresh checkout.
async function readLockfileHash({ directory }) {
  const lockfileContent = await readFile(path.join(directory, 'pnpm-lock.yaml'));
  if (lockfileContent === null) {
    return null;
  }
  return crypto.createHash('sha1').update(lockfileContent).digest('base64');
}

export default readLockfileHash;
