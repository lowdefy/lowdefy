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

// npm answers a publish with E404 on PUT when the package has no trusted publisher for this
// workflow, so that version was not published and waiting for it cannot help. Only E404 counts:
// a re-run's E403 "cannot publish over the previously published versions" names a package that
// is on npm, possibly still on its way to being readable.
const REFUSED_PUT = /E404:? Not Found - PUT https:\/\/registry\.npmjs\.org\/(\S+)/g;

// Reads the names of the packages npm refused from the output of `changeset publish`.
function readRefusedPackages({ log }) {
  const names = new Set();
  for (const match of log.matchAll(REFUSED_PUT)) {
    names.add(decodeURIComponent(match[1]));
  }
  return names;
}

export default readRefusedPackages;
