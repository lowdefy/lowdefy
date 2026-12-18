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

import { beforeEach, expect, test, vi } from 'vitest';

// The upload itself is an XMLHttpRequest; what matters here is which descriptor it is given.
const mockUploadFile = vi.fn();
vi.doMock('../../utils/uploadFile.js', () => ({ default: mockUploadFile }));

const { default: getUploadRequest } = await import('./getUploadRequest.js');

const descriptor = {
  method: 'POST',
  url: 'https://bucket.test',
  key: 'files/1',
  bucket: 'uploads',
  fields: { policy: 'p' },
};

function createFile() {
  return {
    name: 'report.pdf',
    lastModified: 1700000000000,
    size: 2048,
    type: 'application/pdf',
    uid: 'rc-upload-1',
  };
}

function createHandlers() {
  return {
    rejectFile: vi.fn(async () => undefined),
    setFileList: vi.fn(async () => undefined),
    setLoading: vi.fn(),
  };
}

beforeEach(() => {
  mockUploadFile.mockResolvedValue(undefined);
});

test('with uploadPolicyEndpointId, choosing a file calls the endpoint with the file and payload and uploads to its descriptor', async () => {
  const methods = {
    triggerEvent: vi.fn(async () => ({
      success: true,
      responses: { __getUploadPolicy: { type: 'CallAPI', response: { response: descriptor } } },
    })),
  };
  const handlers = createHandlers();
  const file = createFile();
  await getUploadRequest({
    methods,
    properties: {
      uploadPolicyEndpointId: 'upload-policy',
      uploadPolicyPayload: { recordId: 'r1' },
    },
    ...handlers,
  })({ file });

  const fileData = {
    name: 'report.pdf',
    lastModified: 1700000000000,
    size: 2048,
    type: 'application/pdf',
    uid: 'rc-upload-1',
  };
  expect(methods.triggerEvent).toHaveBeenCalledWith({
    name: '__getUploadPolicy',
    event: { file: fileData, payload: { recordId: 'r1', file: fileData } },
  });
  expect(mockUploadFile).toHaveBeenCalledTimes(1);
  expect(mockUploadFile.mock.calls[0][0].descriptor).toEqual(descriptor);
  expect(file.key).toBe('files/1');
  expect(file.bucket).toBe('uploads');
  expect(handlers.setFileList).toHaveBeenLastCalledWith({ event: 'onSuccess', file });
  expect(handlers.rejectFile).not.toHaveBeenCalled();
  expect(handlers.setLoading).toHaveBeenLastCalledWith(false);
});

test('with uploadPolicyRequestId, choosing a file runs the request flow as before', async () => {
  const methods = {
    triggerEvent: vi.fn(async () => ({
      success: true,
      responses: { __getUploadPolicy: { type: 'Request', response: [descriptor] } },
    })),
  };
  const handlers = createHandlers();
  const file = createFile();
  await getUploadRequest({
    methods,
    properties: { uploadPolicyRequestId: 'get_policy' },
    ...handlers,
  })({ file });

  expect(methods.triggerEvent).toHaveBeenCalledWith({
    name: '__getUploadPolicy',
    event: {
      file: {
        name: 'report.pdf',
        lastModified: 1700000000000,
        size: 2048,
        type: 'application/pdf',
        uid: 'rc-upload-1',
      },
    },
  });
  expect(mockUploadFile.mock.calls[0][0].descriptor).toEqual(descriptor);
  expect(handlers.setFileList).toHaveBeenLastCalledWith({ event: 'onSuccess', file });
});

test('when the endpoint refuses, nothing is uploaded and the file is rejected with its message', async () => {
  const refusal = new Error('You cannot add files to this record.');
  const methods = {
    triggerEvent: vi.fn(async () => ({
      success: false,
      error: { error: refusal, action: { id: '__getUploadPolicy' }, index: 0 },
      responses: { __getUploadPolicy: { type: 'CallAPI', error: refusal, index: 0 } },
    })),
  };
  const handlers = createHandlers();
  const file = createFile();
  await getUploadRequest({
    methods,
    properties: { uploadPolicyEndpointId: 'upload-policy' },
    ...handlers,
  })({ file });

  expect(mockUploadFile).not.toHaveBeenCalled();
  expect(handlers.rejectFile).toHaveBeenCalledWith({
    file,
    message: 'You cannot add files to this record.',
  });
  expect(handlers.setFileList).not.toHaveBeenCalled();
  expect(handlers.setLoading).toHaveBeenLastCalledWith(false);
});

test('when the upload-policy request fails, the file is marked as an error and the error is thrown', async () => {
  const methods = { triggerEvent: vi.fn(async () => ({ success: false })) };
  const handlers = createHandlers();
  const file = createFile();
  await expect(
    getUploadRequest({
      methods,
      properties: { uploadPolicyRequestId: 'get_policy' },
      ...handlers,
    })({ file })
  ).rejects.toThrow('Upload policy request error.');
  expect(mockUploadFile).not.toHaveBeenCalled();
  expect(handlers.setFileList).toHaveBeenCalledWith({ event: 'onError', file });
  expect(handlers.rejectFile).not.toHaveBeenCalled();
});

test('when the endpoint returns no upload policy, the file is marked as an error and the error is thrown', async () => {
  const methods = {
    triggerEvent: vi.fn(async () => ({
      success: true,
      responses: { __getUploadPolicy: { type: 'CallAPI', response: { response: null } } },
    })),
  };
  const handlers = createHandlers();
  const file = createFile();
  await expect(
    getUploadRequest({
      methods,
      properties: { uploadPolicyEndpointId: 'upload-policy' },
      ...handlers,
    })({ file })
  ).rejects.toThrow('returned no upload policy');
  expect(mockUploadFile).not.toHaveBeenCalled();
  expect(handlers.setFileList).toHaveBeenCalledWith({ event: 'onError', file });
  expect(handlers.rejectFile).not.toHaveBeenCalled();
});
