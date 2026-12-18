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

// Registers the hidden __getUploadPolicy event getUploadPolicy triggers: a
// CallAPI to the upload-policy endpoint when one is set (it wins over the
// request), else the upload-policy request. The endpoint payload is read from
// the event rather than written into the params, so it is built when the file
// is chosen and nothing in it is parsed as an operator.
function registerUploadPolicyEvent({ methods, uploadPolicyEndpointId, uploadPolicyRequestId }) {
  if (!type.isNone(uploadPolicyEndpointId)) {
    methods.registerEvent({
      name: '__getUploadPolicy',
      actions: [
        {
          id: '__getUploadPolicy',
          type: 'CallAPI',
          params: { endpointId: uploadPolicyEndpointId, payload: { _event: 'payload' } },
        },
      ],
    });
    return;
  }
  methods.registerEvent({
    name: '__getUploadPolicy',
    actions: [
      {
        id: '__getUploadPolicy',
        type: 'Request',
        params: [uploadPolicyRequestId],
      },
    ],
  });
}

export default registerUploadPolicyEvent;
