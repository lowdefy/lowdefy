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

// Where an upload block gets its upload policy: exactly one of an endpoint, a
// request or reading the file in the browser (emitFileContent).
//
// Two properties set together is reported on the property itself (dependencies),
// so an operator elsewhere in the block does not hide it. None set is a rule on
// the whole object, which the build can only judge when every property is a
// literal. It sits in allOf so its message replaces the errors of the branches
// it tried, and no other errors of the block's properties.
const uploadPolicySourceSchema = {
  allOf: [
    {
      anyOf: [
        { required: ['uploadPolicyEndpointId'] },
        { required: ['uploadPolicyRequestId'] },
        { required: ['emitFileContent'], properties: { emitFileContent: { const: true } } },
      ],
      errorMessage:
        'must set one of uploadPolicyEndpointId, uploadPolicyRequestId or emitFileContent',
    },
  ],
  dependencies: {
    uploadPolicyEndpointId: {
      properties: {
        uploadPolicyRequestId: {
          not: {},
          errorMessage: 'cannot be set with uploadPolicyEndpointId, which wins over it',
        },
        emitFileContent: {
          not: { const: true },
          errorMessage: 'cannot be true with uploadPolicyEndpointId; emitFileContent wins over it',
        },
      },
    },
    uploadPolicyRequestId: {
      properties: {
        emitFileContent: {
          not: { const: true },
          errorMessage: 'cannot be true with uploadPolicyRequestId; emitFileContent wins over it',
        },
      },
    },
  },
};

export default uploadPolicySourceSchema;
