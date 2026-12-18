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

/**
 * @vitest-environment jsdom
 */

import { vi, afterEach, beforeEach, describe, expect, test } from 'vitest';

// The state hooks only use useRef, so they run outside a React render here.
vi.doMock('react', () => ({ useRef: (value) => ({ current: value }) }));

const mockGetUploadPolicy = vi.fn();
const mockUploadFile = vi.fn();
vi.doMock('@lowdefy/blocks-files/utils/getUploadPolicy.js', () => ({
  default: mockGetUploadPolicy,
}));
vi.doMock('@lowdefy/blocks-files/utils/uploadFile.js', () => ({ default: mockUploadFile }));

const { Editor } = await import('@tiptap/core');
const { default: buildExtensions } = await import('./buildExtensions.js');
const { default: useTiptapState } = await import('../TiptapInput/useTiptapState.js');
const { default: useTiptapMentionState } =
  await import('../TiptapMentionInput/useTiptapMentionState.js');

const descriptor = { method: 'PUT', url: '/upload', bucket: 'files', key: 'uploads/photo.png' };
const editors = [];

beforeEach(() => {
  mockGetUploadPolicy.mockReset();
  mockUploadFile.mockReset();
  mockUploadFile.mockResolvedValue(undefined);
  // jsdom implements neither; the imageSrc preview needs them.
  URL.createObjectURL = vi.fn(() => 'blob:http://localhost/preview');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    if (!editor.isDestroyed) editor.destroy();
  });
});

function createEditor() {
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: buildExtensions({
      properties: {},
      getPlaceholder: () => '',
      insertImage: () => {},
      uploadEnabled: false,
    }),
    content: '',
  });
  editors.push(editor);
  return editor;
}

function createMethods() {
  return { setValue: vi.fn(), triggerEvent: vi.fn(async () => ({ success: true })) };
}

function createFile() {
  return { name: 'photo.png', type: 'image/png', size: 4, lastModified: 1, status: 'done' };
}

function deleteImage(editor) {
  let imagePos;
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'image') imagePos = pos;
  });
  editor.chain().setNodeSelection(imagePos).deleteSelection().run();
}

function onUploadCalls(methods) {
  return methods.triggerEvent.mock.calls.filter(([{ name }]) => name === 'onUpload');
}

const imageSrc = vi.fn(({ id, key }) => `/api/endpoints/files/file/${id ?? key}`);

function deferred() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe.each([
  ['TiptapInput', useTiptapState],
  ['TiptapMentionInput', useTiptapMentionState],
])('%s upload by file id', (name, useState) => {
  test('a descriptor id goes to imageSrc and onUpload, and fileList stores { file_id, url }', async () => {
    mockGetUploadPolicy.mockResolvedValue({ ...descriptor, id: 'file-1' });
    imageSrc.mockClear();
    const editor = createEditor();
    const methods = createMethods();
    const { insertImage } = useState({ value: null, methods, hasDownloadRequest: false, imageSrc });

    await insertImage(editor, createFile(), 0);

    expect(imageSrc).toHaveBeenCalledWith(expect.objectContaining({ id: 'file-1' }));
    expect(onUploadCalls(methods)).toEqual([
      [
        {
          name: 'onUpload',
          event: {
            file: {
              id: 'file-1',
              key: 'uploads/photo.png',
              bucket: 'files',
              name: 'photo.png',
              type: 'image/png',
              size: 4,
            },
          },
        },
      ],
    ]);
    const saved = methods.setValue.mock.calls.at(-1)[0];
    expect(saved.fileList).toEqual([
      { file_id: 'file-1', url: '/api/endpoints/files/file/file-1' },
    ]);
    expect(saved.html).toContain('src="/api/endpoints/files/file/file-1"');
  });

  test('onUpload fires before the image is inserted', async () => {
    mockGetUploadPolicy.mockResolvedValue({ ...descriptor, id: 'file-1' });
    const editor = createEditor();
    const methods = createMethods();
    let htmlAtUpload;
    methods.triggerEvent.mockImplementation(async () => {
      htmlAtUpload = editor.getHTML();
      return { success: true };
    });
    const { insertImage } = useState({ value: null, methods, hasDownloadRequest: false, imageSrc });

    await insertImage(editor, createFile(), 0);

    expect(htmlAtUpload).not.toContain('<img');
    expect(editor.getHTML()).toContain('<img');
  });

  test('removing the image from the document removes its { file_id, url } entry', async () => {
    mockGetUploadPolicy.mockResolvedValue({ ...descriptor, id: 'file-1' });
    const editor = createEditor();
    const methods = createMethods();
    const { insertImage } = useState({ value: null, methods, hasDownloadRequest: false, imageSrc });
    await insertImage(editor, createFile(), 0);
    const saved = methods.setValue.mock.calls.at(-1)[0];
    expect(saved.fileList).toHaveLength(1);

    // The next render passes the saved value back in, as Lowdefy does.
    const { emit } = useState({ value: saved, methods, hasDownloadRequest: false, imageSrc });
    deleteImage(editor);
    emit(editor);

    expect(editor.getHTML()).not.toContain('<img');
    expect(methods.setValue.mock.calls.at(-1)[0].fileList).toEqual([]);
  });

  test('without a descriptor id the stored entry and src are as before', async () => {
    mockGetUploadPolicy.mockResolvedValue(descriptor);
    imageSrc.mockClear();
    const editor = createEditor();
    const methods = createMethods();
    const { insertImage } = useState({ value: null, methods, hasDownloadRequest: false, imageSrc });

    await insertImage(editor, createFile(), 0);

    expect(imageSrc).toHaveBeenCalledWith({
      key: 'uploads/photo.png',
      bucket: 'files',
      name: 'photo.png',
      type: 'image/png',
    });
    expect(methods.setValue.mock.calls.at(-1)[0].fileList).toEqual([
      {
        bucket: 'files',
        key: 'uploads/photo.png',
        lastModified: 1,
        name: 'photo.png',
        size: 4,
        status: 'done',
        type: 'image/png',
        url: '/api/endpoints/files/file/uploads/photo.png',
      },
    ]);
  });

  test('a failed upload fires no onUpload and stores nothing', async () => {
    mockGetUploadPolicy.mockResolvedValue({ ...descriptor, id: 'file-1' });
    mockUploadFile.mockRejectedValue(new Error('Upload failed.'));
    const editor = createEditor();
    const methods = createMethods();
    const { insertImage } = useState({ value: null, methods, hasDownloadRequest: false, imageSrc });

    await expect(insertImage(editor, createFile(), 0)).rejects.toThrow('Upload failed.');

    expect(onUploadCalls(methods)).toEqual([]);
    expect(methods.setValue).not.toHaveBeenCalled();
    expect(editor.getHTML()).not.toContain('<img');
  });
  test('an editor closed during the upload fires no onUpload and stores nothing', async () => {
    mockGetUploadPolicy.mockResolvedValue({ ...descriptor, id: 'file-1' });
    const upload = deferred();
    mockUploadFile.mockReturnValue(upload.promise);
    const editor = createEditor();
    const methods = createMethods();
    const { insertImage } = useState({ value: null, methods, hasDownloadRequest: false, imageSrc });

    const inserting = insertImage(editor, createFile(), 0);
    editor.destroy();
    upload.resolve();
    await inserting;

    expect(onUploadCalls(methods)).toEqual([]);
    expect(methods.setValue).not.toHaveBeenCalled();
  });

  test('an imageSrc that fails fires no onUpload', async () => {
    mockGetUploadPolicy.mockResolvedValue({ ...descriptor, id: 'file-1' });
    const editor = createEditor();
    const methods = createMethods();
    const { insertImage } = useState({
      value: null,
      methods,
      hasDownloadRequest: false,
      imageSrc: () => null,
    });

    await expect(insertImage(editor, createFile(), 0)).rejects.toThrow(
      'Tiptap "imageSrc" must return a non-empty string.'
    );

    expect(onUploadCalls(methods)).toEqual([]);
    expect(methods.setValue).not.toHaveBeenCalled();
  });

  test('a failed onUpload inserts and stores nothing', async () => {
    mockGetUploadPolicy.mockResolvedValue({ ...descriptor, id: 'file-1' });
    const editor = createEditor();
    const methods = createMethods();
    methods.triggerEvent.mockResolvedValue({ success: false });
    const { insertImage } = useState({ value: null, methods, hasDownloadRequest: false, imageSrc });

    await expect(insertImage(editor, createFile(), 0)).rejects.toThrow('Tiptap onUpload failed');

    expect(onUploadCalls(methods)).toHaveLength(1);
    expect(methods.setValue).not.toHaveBeenCalled();
    expect(editor.getHTML()).not.toContain('<img');
  });
});
