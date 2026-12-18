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

import { ConfigError } from '@lowdefy/errors';
import { type } from '@lowdefy/helpers';

// Triggers the block's registered __getUploadPolicy event and returns the
// upload-policy descriptor { method, url, key, bucket, fields | headers }.
// With an upload-policy endpoint, the event carries the endpoint payload,
// built here when the file is chosen so a value that resolved after mount is
// current; the registered CallAPI reads it with _event, so it passes through as
// data. Without one, the event carries the file for the upload-policy request.
async function getUploadPolicy({ methods, file, uploadPolicyEndpointId, uploadPolicyPayload }) {
  const { lastModified, name, size, type: fileType, uid } = file;
  const fileData = { name, lastModified, size, type: fileType, uid };
  const usesEndpoint = !type.isNone(uploadPolicyEndpointId);
  const event = { file: fileData };
  if (usesEndpoint) {
    event.payload = { ...(uploadPolicyPayload ?? {}), file: fileData };
  }
  const response = await methods.triggerEvent({ name: '__getUploadPolicy', event });
  if (usesEndpoint) {
    if (response.success !== true) {
      // The endpoint's own message (a :reject, or the error it threw) is what the user sees.
      const refusal = response.error?.error;
      throw new Error(refusal?.message ?? 'Upload policy endpoint error.', { cause: refusal });
    }
    const descriptor = response.responses.__getUploadPolicy.response.response;
    if (!type.isObject(descriptor) || !type.isString(descriptor.url)) {
      throw new ConfigError(
        `Upload policy endpoint "${uploadPolicyEndpointId}" returned no upload policy. Its routine must :return { method, url, key, bucket, fields | headers }. Received ${JSON.stringify(descriptor)}.`
      );
    }
    return descriptor;
  }
  if (response.success !== true) {
    throw new Error('Upload policy request error.');
  }
  return response.responses.__getUploadPolicy.response[0];
}

export default getUploadPolicy;
