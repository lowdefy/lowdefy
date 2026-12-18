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

// The hook keeps its list in React state; outside a render, useState hands back the initial value.
vi.doMock('react', () => ({ useState: (initial) => [initial, vi.fn()] }));

const { default: useFileList } = await import('./useFileList.js');

test('rejectFile takes the refused file out of the list and fires onError with the message', async () => {
  const methods = { setValue: vi.fn(), triggerEvent: vi.fn(async () => ({ success: true })) };
  const kept = { uid: 'a', name: 'kept.pdf', status: 'done' };
  const refused = {
    uid: 'b',
    name: 'refused.pdf',
    lastModified: 1700000000000,
    size: 10,
    type: 'application/pdf',
  };
  const [, , , , , rejectFile] = useFileList({
    properties: {},
    methods,
    value: { file: refused, fileList: [refused, kept] },
  });

  await rejectFile({ file: refused, message: 'You cannot add files to this record.' });

  expect(methods.setValue).toHaveBeenCalledWith({ file: kept, fileList: [kept] });
  expect(methods.triggerEvent).toHaveBeenCalledWith({
    name: 'onError',
    event: {
      file: {
        lastModified: 1700000000000,
        name: 'refused.pdf',
        size: 10,
        status: 'error',
        type: 'application/pdf',
        uid: 'b',
      },
      fileList: [kept],
      message: 'You cannot add files to this record.',
    },
  });
});

test('a file refused while another of the same selection uploads stays out of the list', async () => {
  const methods = { setValue: vi.fn(), triggerEvent: vi.fn(async () => ({ success: true })) };
  const refused = { uid: 'a', name: 'refused.pdf' };
  const accepted = { uid: 'b', name: 'accepted.pdf' };
  // Both uploads of one selection run on the handlers of the same render.
  const [, , setFileList, , , rejectFile] = useFileList({
    properties: {},
    methods,
    value: { file: refused, fileList: [refused, accepted] },
  });

  await rejectFile({ file: refused, message: 'You cannot add files to this record.' });
  await setFileList({ event: 'onSuccess', file: accepted });

  const lastValue = methods.setValue.mock.calls.at(-1)[0];
  expect(lastValue.fileList.map((f) => f.uid)).toEqual(['b']);
  expect(lastValue.fileList[0].status).toBe('done');
});
