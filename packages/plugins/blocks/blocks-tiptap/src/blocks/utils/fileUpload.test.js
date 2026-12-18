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

import { vi, beforeEach, expect, test } from 'vitest';

const mockGetUploadPolicy = vi.fn();
const mockUploadFile = vi.fn();
vi.doMock('@lowdefy/blocks-files/utils/getUploadPolicy.js', () => ({
  default: mockGetUploadPolicy,
}));
vi.doMock('@lowdefy/blocks-files/utils/uploadFile.js', () => ({ default: mockUploadFile }));
vi.doMock('@lowdefy/blocks-files/utils/getLegacyObjectUrl.js', () => ({
  default: ({ descriptor }) => `https://${descriptor.bucket}.s3.amazonaws.com/${descriptor.key}`,
}));

const { default: fileUpload } = await import('./fileUpload.js');

const descriptor = { bucket: 'files', key: 'log-events/2024/x y+z.png' };

function createMethods() {
  return {
    triggerEvent: vi.fn(async () => ({
      success: true,
      responses: { __getDownloadPolicy: { response: ['https://files.test/presigned'] } },
    })),
  };
}

beforeEach(() => {
  mockGetUploadPolicy.mockResolvedValue(descriptor);
  mockUploadFile.mockResolvedValue(undefined);
});

test('imageSrc sets the inserted src and no download request runs', async () => {
  const methods = createMethods();
  const file = { name: 'x y+z.png', type: 'image/png' };
  const imageSrc = vi.fn(({ key }) => `/api/endpoints/files/inline/${key}`);
  const src = await fileUpload({ file, methods, hasDownloadRequest: true, imageSrc });
  expect(src).toBe('/api/endpoints/files/inline/log-events/2024/x y+z.png');
  expect(file.url).toBe(src);
  expect(imageSrc).toHaveBeenCalledWith({
    key: 'log-events/2024/x y+z.png',
    bucket: 'files',
    name: 'x y+z.png',
    type: 'image/png',
  });
  expect(mockUploadFile).toHaveBeenCalled();
  expect(methods.triggerEvent).not.toHaveBeenCalledWith(
    expect.objectContaining({ name: '__getDownloadPolicy' })
  );
});

test('imageSrc that returns no string throws', async () => {
  const file = { name: 'x.png', type: 'image/png' };
  await expect(
    fileUpload({ file, methods: createMethods(), hasDownloadRequest: false, imageSrc: () => null })
  ).rejects.toThrow('Tiptap "imageSrc" must return a non-empty string. Received null.');
});

test('without imageSrc the download request resolves the src', async () => {
  const methods = createMethods();
  const file = { name: 'x.png', type: 'image/png' };
  const src = await fileUpload({ file, methods, hasDownloadRequest: true });
  expect(src).toBe('https://files.test/presigned');
  expect(methods.triggerEvent).toHaveBeenCalledWith({
    name: '__getDownloadPolicy',
    event: {
      file: { bucket: 'files', key: 'log-events/2024/x y+z.png', name: 'x.png', type: 'image/png' },
    },
  });
});

test('with neither imageSrc nor a download request the legacy object URL is used', async () => {
  const methods = createMethods();
  const src = await fileUpload({ file: { name: 'x.png' }, methods, hasDownloadRequest: false });
  expect(src).toBe('https://files.s3.amazonaws.com/log-events/2024/x y+z.png');
  expect(methods.triggerEvent).not.toHaveBeenCalledWith(
    expect.objectContaining({ name: '__getDownloadPolicy' })
  );
});

test('imageSrc that is not a function throws before the upload', async () => {
  mockUploadFile.mockClear();
  const methods = createMethods();
  const file = { name: 'x.png', type: 'image/png' };
  await expect(
    fileUpload({ file, methods, hasDownloadRequest: true, imageSrc: '/api/endpoints/files/x.png' })
  ).rejects.toThrow('Tiptap "imageSrc" must be a function');
  expect(mockUploadFile).not.toHaveBeenCalled();
  expect(methods.triggerEvent).not.toHaveBeenCalled();
});

test('with uploadPolicyEndpointId the image uploads through the endpoint and imageSrc receives its key', async () => {
  const methods = createMethods();
  const file = { name: 'pasted.png', type: 'image/png' };
  const imageSrc = vi.fn(({ key }) => `/api/endpoints/files/inline/${key}`);
  const src = await fileUpload({
    file,
    methods,
    hasDownloadRequest: false,
    imageSrc,
    uploadPolicyEndpointId: 'upload-policy',
    uploadPolicyPayload: { recordId: 'r1' },
  });
  expect(mockGetUploadPolicy).toHaveBeenCalledWith({
    methods,
    file,
    uploadPolicyEndpointId: 'upload-policy',
    uploadPolicyPayload: { recordId: 'r1' },
  });
  expect(mockUploadFile).toHaveBeenCalledWith({ descriptor, file });
  expect(imageSrc).toHaveBeenCalledWith({
    key: 'log-events/2024/x y+z.png',
    bucket: 'files',
    name: 'pasted.png',
    type: 'image/png',
  });
  expect(src).toBe('/api/endpoints/files/inline/log-events/2024/x y+z.png');
});

test('when the upload-policy endpoint refuses, nothing is uploaded and its message is thrown', async () => {
  mockGetUploadPolicy.mockRejectedValueOnce(new Error('You cannot add images here.'));
  const file = { name: 'pasted.png', type: 'image/png' };
  await expect(
    fileUpload({
      file,
      methods: createMethods(),
      hasDownloadRequest: false,
      uploadPolicyEndpointId: 'upload-policy',
    })
  ).rejects.toThrow('You cannot add images here.');
  expect(mockUploadFile).not.toHaveBeenCalled();

test('a descriptor id is passed to imageSrc and onUpload, and set on the file', async () => {
  mockGetUploadPolicy.mockResolvedValue({ ...descriptor, id: 'file-1' });
  const methods = createMethods();
  const file = { name: 'x.png', type: 'image/png', size: 4 };
  const imageSrc = vi.fn(({ id }) => `/api/endpoints/files/file/${id}`);
  const src = await fileUpload({ file, methods, hasDownloadRequest: false, imageSrc });
  expect(src).toBe('/api/endpoints/files/file/file-1');
  expect(file.id).toBe('file-1');
  expect(imageSrc).toHaveBeenCalledWith({
    id: 'file-1',
    key: 'log-events/2024/x y+z.png',
    bucket: 'files',
    name: 'x.png',
    type: 'image/png',
  });
  expect(methods.triggerEvent).toHaveBeenCalledTimes(1);
  expect(methods.triggerEvent).toHaveBeenCalledWith({
    name: 'onUpload',
    event: {
      file: {
        id: 'file-1',
        key: 'log-events/2024/x y+z.png',
        bucket: 'files',
        name: 'x.png',
        type: 'image/png',
        size: 4,
      },
    },
  });
});

test('without a descriptor id, onUpload carries no id and the file gets none', async () => {
  const methods = createMethods();
  const file = { name: 'x.png', type: 'image/png', size: 4 };
  await fileUpload({ file, methods, hasDownloadRequest: false, imageSrc: () => '/x.png' });
  expect(file).not.toHaveProperty('id');
  expect(methods.triggerEvent).toHaveBeenCalledWith({
    name: 'onUpload',
    event: {
      file: {
        key: 'log-events/2024/x y+z.png',
        bucket: 'files',
        name: 'x.png',
        type: 'image/png',
        size: 4,
      },
    },
  });
});

test('onUpload fires after the upload and before the download request', async () => {
  const methods = createMethods();
  const order = [];
  mockUploadFile.mockImplementation(async () => order.push('upload'));
  methods.triggerEvent.mockImplementation(async ({ name }) => {
    order.push(name);
    return {
      success: true,
      responses: { __getDownloadPolicy: { response: ['https://files.test/presigned'] } },
    };
  });
  await fileUpload({ file: { name: 'x.png' }, methods, hasDownloadRequest: true });
  expect(order).toEqual(['upload', 'onUpload', '__getDownloadPolicy']);
});

test('a failed upload throws and does not fire onUpload', async () => {
  mockUploadFile.mockRejectedValue(new Error('Upload failed.'));
  const methods = createMethods();
  await expect(
    fileUpload({ file: { name: 'x.png' }, methods, hasDownloadRequest: false })
  ).rejects.toThrow('Upload failed.');
  expect(methods.triggerEvent).not.toHaveBeenCalled();
});
