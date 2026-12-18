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

import getUploadPolicy from './getUploadPolicy.js';

const file = {
  name: 'report.pdf',
  lastModified: 1700000000000,
  size: 2048,
  type: 'application/pdf',
  uid: 'rc-upload-1',
  bucket: 'not-sent',
};
const fileData = {
  name: 'report.pdf',
  lastModified: 1700000000000,
  size: 2048,
  type: 'application/pdf',
  uid: 'rc-upload-1',
};
const descriptor = { method: 'POST', url: 'https://bucket.test', key: 'files/1', bucket: 'b' };

test('getUploadPolicy with an endpoint sends the payload with the file and returns the endpoint return', async () => {
  const methods = {
    triggerEvent: vi.fn(async () => ({
      success: true,
      responses: { __getUploadPolicy: { type: 'CallAPI', response: { response: descriptor } } },
    })),
  };
  const result = await getUploadPolicy({
    methods,
    file,
    uploadPolicyEndpointId: 'upload-policy',
    uploadPolicyPayload: { recordId: 'r1', file: 'overwritten' },
  });
  expect(result).toEqual(descriptor);
  expect(methods.triggerEvent).toHaveBeenCalledWith({
    name: '__getUploadPolicy',
    event: { file: fileData, payload: { recordId: 'r1', file: fileData } },
  });
});

test('getUploadPolicy with an endpoint and no payload sends only the file', async () => {
  const methods = {
    triggerEvent: vi.fn(async () => ({
      success: true,
      responses: { __getUploadPolicy: { type: 'CallAPI', response: { response: descriptor } } },
    })),
  };
  await getUploadPolicy({ methods, file, uploadPolicyEndpointId: 'upload-policy' });
  expect(methods.triggerEvent.mock.calls[0][0].event.payload).toEqual({ file: fileData });
});

test('getUploadPolicy throws the endpoint message when the endpoint refuses', async () => {
  const refusal = new Error('You cannot add files to this record.');
  const methods = {
    triggerEvent: vi.fn(async () => ({
      success: false,
      error: { error: refusal, action: { id: '__getUploadPolicy' }, index: 0 },
      responses: { __getUploadPolicy: { type: 'CallAPI', error: refusal, index: 0 } },
    })),
  };
  const error = await getUploadPolicy({
    methods,
    file,
    uploadPolicyEndpointId: 'upload-policy',
  }).catch((e) => e);
  expect(error.message).toBe('You cannot add files to this record.');
  expect(error.cause).toBe(refusal);
});

test('getUploadPolicy without an endpoint sends the file to the request and returns its first response', async () => {
  const methods = {
    triggerEvent: vi.fn(async () => ({
      success: true,
      responses: { __getUploadPolicy: { type: 'Request', response: [descriptor] } },
    })),
  };
  const result = await getUploadPolicy({ methods, file, uploadPolicyPayload: { recordId: 'r1' } });
  expect(result).toEqual(descriptor);
  expect(methods.triggerEvent).toHaveBeenCalledWith({
    name: '__getUploadPolicy',
    event: { file: fileData },
  });
});

test('getUploadPolicy without an endpoint throws the request error when the request fails', async () => {
  const methods = { triggerEvent: vi.fn(async () => ({ success: false })) };
  await expect(getUploadPolicy({ methods, file })).rejects.toThrow('Upload policy request error.');
});

test('getUploadPolicy throws a config error when the endpoint returns no upload policy', async () => {
  const methods = {
    triggerEvent: vi.fn(async () => ({
      success: true,
      responses: { __getUploadPolicy: { type: 'CallAPI', response: { response: null } } },
    })),
  };
  const error = await getUploadPolicy({
    methods,
    file,
    uploadPolicyEndpointId: 'upload-policy',
  }).catch((e) => e);
  expect(error.name).toBe('ConfigError');
  expect(error.message).toBe(
    'Upload policy endpoint "upload-policy" returned no upload policy. Its routine must :return { method, url, key, bucket, fields | headers }. Received null.'
  );
});
