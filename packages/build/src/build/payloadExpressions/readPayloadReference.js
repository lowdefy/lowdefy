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

// The payload path a _payload operator reads: "" for the whole payload (_payload: true or
// { all: true }), or null when the key is computed by another operator.
function readPayloadReference(params) {
  if (params === true) {
    return '';
  }
  if (type.isString(params)) {
    return params;
  }
  if (!type.isObject(params)) {
    return null;
  }
  if (params.all === true) {
    return '';
  }
  if (type.isString(params.key)) {
    return params.key;
  }
  if (type.isString(params.path)) {
    return params.path;
  }
  return null;
}

export default readPayloadReference;
