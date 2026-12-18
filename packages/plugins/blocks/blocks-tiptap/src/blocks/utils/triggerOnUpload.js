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

// Fired once the image is uploaded and its src resolved, and only while the editor is still open,
// just before the image is inserted: an app confirms the upload here (such as marking its file
// record no longer pending), so a confirmed file is always one the content refers to. A failed
// onUpload throws, like a failed upload, so the image is not inserted and nothing is stored that
// the app did not confirm.
async function triggerOnUpload({ methods, file }) {
  const uploaded = {
    key: file.key,
    bucket: file.bucket,
    name: file.name,
    type: file.type,
    size: file.size,
  };
  if (!type.isNone(file.id)) {
    uploaded.id = file.id;
  }
  const response = await methods.triggerEvent({ name: 'onUpload', event: { file: uploaded } });
  if (response.success !== true) {
    throw new Error('Tiptap onUpload failed, so the uploaded image was not inserted.');
  }
}

export default triggerOnUpload;
