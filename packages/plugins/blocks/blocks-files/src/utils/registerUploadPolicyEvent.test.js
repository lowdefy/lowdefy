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

import { expect, test, vi } from 'vitest';

import registerUploadPolicyEvent from './registerUploadPolicyEvent.js';

test('registerUploadPolicyEvent with an endpoint registers a CallAPI that reads the payload from the event', () => {
  const methods = { registerEvent: vi.fn() };
  registerUploadPolicyEvent({
    methods,
    uploadPolicyEndpointId: 'upload-policy',
    uploadPolicyRequestId: 'get_policy',
  });
  expect(methods.registerEvent).toHaveBeenCalledWith({
    name: '__getUploadPolicy',
    actions: [
      {
        id: '__getUploadPolicy',
        type: 'CallAPI',
        params: { endpointId: 'upload-policy', payload: { _event: 'payload' } },
      },
    ],
  });
});

test('registerUploadPolicyEvent without an endpoint registers the upload-policy request', () => {
  const methods = { registerEvent: vi.fn() };
  registerUploadPolicyEvent({ methods, uploadPolicyRequestId: 'get_policy' });
  expect(methods.registerEvent).toHaveBeenCalledWith({
    name: '__getUploadPolicy',
    actions: [{ id: '__getUploadPolicy', type: 'Request', params: ['get_policy'] }],
  });
});
