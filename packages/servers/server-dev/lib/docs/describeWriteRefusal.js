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

function describeWriteRefusal({ requestType, meta }) {
  if (meta.checkWrite === true) {
    return `Request type "${requestType}" performs writes (checkWrite: true) and agent write access is disabled.`;
  }
  if (type.isUndefined(meta.checkRead) && type.isUndefined(meta.checkWrite)) {
    return `Request type "${requestType}" has no declared read/write meta, so it is treated as a write for safety.`;
  }
  return `Request type "${requestType}" does not declare a read (checkRead: true), so it may write or reach an outside service, and agent write access is disabled.`;
}

export default describeWriteRefusal;
