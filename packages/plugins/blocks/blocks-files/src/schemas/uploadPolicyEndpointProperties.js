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

// The upload-policy endpoint properties every upload block takes: an API
// endpoint whose routine can check the caller and write a record of the file
// before it returns the policy, which a request (one connection call) cannot.

const uploadPolicyEndpointProperties = {
  uploadPolicyEndpointId: {
    type: 'string',
    description:
      "Id of an API endpoint that returns the upload policy. When the file is chosen the block calls it with `{ ...uploadPolicyPayload, file: { name, lastModified, size, type, uid } }`, and its `:return` is the same descriptor an upload-policy request returns: `{ method, url, key, bucket, fields | headers }`. Its routine can check who is asking and write a record of the file before it signs the upload. When the endpoint refuses (a `:reject` or an error), nothing is uploaded, the file leaves the list and onError fires with the endpoint's `message`. Set exactly one of uploadPolicyEndpointId, uploadPolicyRequestId or emitFileContent. uploadPolicyEndpointId wins over uploadPolicyRequestId; emitFileContent wins over both.",
  },
  uploadPolicyPayload: {
    type: 'object',
    description:
      'Sent to the uploadPolicyEndpointId endpoint with every file, such as the record the file is for. Read when the file is chosen, so a value that resolves after the page loads is current. The block adds `file` to it.',
    docs: {
      displayType: 'yaml',
    },
  },
};

export default uploadPolicyEndpointProperties;
