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

import { useRef } from 'react';
import TurndownService from 'turndown';
import { type } from '@lowdefy/helpers';

import fileUpload from '../utils/fileUpload.js';

// Ref-tracked controller for the mention editor's value. Mirrors TiptapInput's
// useTiptapState but also extracts mentions from the document.
function useTiptapMentionState({
  value,
  methods,
  hasDownloadRequest,
  imageSrc,
  uploadPolicyEndpointId,
  uploadPolicyPayload,
}) {
  const valueRef = useRef(value);
  valueRef.current = value;
  // The editor keeps the insertImage of its first render, so the payload is read through a ref:
  // a value that resolved after mount is the one sent when an image is pasted or dropped.
  const uploadPolicyPayloadRef = useRef(uploadPolicyPayload);
  uploadPolicyPayloadRef.current = uploadPolicyPayload;

  const turndownService = new TurndownService();
  turndownService.addRule('encodeImgUrl', {
    filter: 'img',
    replacement: (content, node) => {
      const src = node.getAttribute('src');
      // encodeURI escapes the spaces and brackets markdown cannot hold, but also the % of an
      // escape already in the src (an imageSrc built with __uri.encode), so restore those.
      const markdownSrc = encodeURI(src).replace(/%25([0-9A-Fa-f]{2})/g, '%$1');
      return `![${content}](${markdownSrc})`;
    },
  });

  const emit = (editor, appendFile) => {
    const html = editor.getHTML();
    const markdown = turndownService.turndown(html);
    const json = editor.getJSON();
    const text = editor.getText().trim() === '' ? null : editor.getText();
    const urls = (json.content ?? []).filter((c) => c.type === 'image').map((c) => c.attrs.src);
    const base = valueRef.current?.fileList ?? [];
    const next = appendFile ? [...base, appendFile] : base;
    const fileList = next.filter((f) => urls.includes(f.url));

    const mentionsMap = new Map();
    (json.content ?? [])
      .filter((c) => c.type === 'paragraph')
      .forEach((c) => {
        c.content?.forEach((cc) => {
          // Only freshly picked mentions carry the option object; a node parsed
          // back from saved html has a string id and no `value` to report.
          if (cc.type === 'mention' && cc.attrs.id?.value !== undefined) {
            mentionsMap.set(JSON.stringify(cc.attrs.id.value), cc.attrs.id.value);
          }
        });
      });
    const mentions = Array.from(mentionsMap.values());

    methods.setValue({ fileList, html, mentions, text, markdown });
  };

  const insertImage = async (editor, file, pos) => {
    const url = await fileUpload({
      file,
      methods,
      hasDownloadRequest,
      imageSrc,
      uploadPolicyEndpointId,
      uploadPolicyPayload: uploadPolicyPayloadRef.current,
    });
    // The upload is async: bail if the editor was torn down meanwhile (e.g. the
    // surrounding page navigated away before the upload resolved), otherwise the
    // chained commands run against a destroyed editor and throw.
    if (editor.isDestroyed) return;
    // An imageSrc src can answer only once the content is saved, so show the image from the
    // chosen file until then (see buildExtensions). Download-policy and legacy srcs load at once.
    if (type.isFunction(imageSrc)) {
      editor.storage.image.setPreview(url, file);
    }
    editor
      .chain()
      .insertContentAt(pos, [
        { type: 'image', attrs: { src: url } },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              marks: [{ type: 'link', attrs: { href: url, target: '_blank' } }],
              text: 'Enlarge Image',
            },
          ],
        },
      ])
      .focus()
      .run();
    const fileObj = {
      bucket: file.bucket,
      key: file.key,
      lastModified: file.lastModified,
      name: file.name,
      size: file.size,
      status: file.status,
      type: file.type,
      url,
    };
    emit(editor, fileObj);
  };

  return { emit, insertImage };
}

export default useTiptapMentionState;
