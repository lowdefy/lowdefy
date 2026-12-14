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

// The key of a Lowdefy operator node ({ _if: ... }, { _string.concat: ... }), or null for any
// other object. A MongoDB document can hold "_id" as its only key, so "_id" is never taken for an
// operator. Build markers (~k, ~r, ~l) ride on every config object and are not counted.
function getLowdefyOperatorKey(node) {
  const keys = Object.keys(node).filter((key) => !key.startsWith('~'));
  if (keys.length !== 1) {
    return null;
  }
  const [key] = keys;
  if (key === '_id' || !/^_[A-Za-z]/.test(key)) {
    return null;
  }
  return key;
}

export default getLowdefyOperatorKey;
