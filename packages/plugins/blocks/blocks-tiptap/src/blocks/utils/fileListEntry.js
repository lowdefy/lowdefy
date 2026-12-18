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

// The editor's fileList holds a reference to the app's file record when the upload endpoint gave
// an id, so the value never carries a copy of the upload's details that drifts from that record.
// It is stored as file_id because apps find file references by that shape anywhere in a value.
// url stays in both shapes: emit drops an entry once its image is no longer in the document.
function fileListEntry({ file, url }) {
  if (!type.isNone(file.id)) {
    return { file_id: file.id, url };
  }
  return {
    bucket: file.bucket,
    key: file.key,
    lastModified: file.lastModified,
    name: file.name,
    size: file.size,
    status: file.status,
    type: file.type,
    url,
  };
}

export default fileListEntry;
