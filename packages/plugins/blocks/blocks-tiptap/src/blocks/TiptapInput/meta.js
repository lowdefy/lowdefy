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

export default {
  category: 'input',
  actions: ['Request', 'CallAPI'],
  operators: ['_event'],
  icons: ['bold', 'italic', 'strikethrough', 'highlight'],
  valueType: 'object',
  initValue: {
    html: null,
    text: null,
    markdown: null,
    fileList: [],
  },
  events: {
    onChange: 'Trigger action when the editor content is changed.',
    onUpload:
      'Trigger action when a pasted or dropped image has uploaded, once per file, just before the image is inserted. _event.file is { id, key, bucket, name, type, size }, with id only when the upload policy returned one. A failed upload, or an editor closed before the image could be inserted, does not trigger it. If its actions fail, the image is not inserted. Use it to confirm the upload, such as calling an endpoint that marks the file record no longer pending.',
  },
  properties: {
    type: 'object',
    // Reported on the property, so an operator elsewhere in the block does not hide it.
    dependencies: {
      uploadPolicyEndpointId: {
        properties: {
          uploadPolicyRequestId: {
            not: {},
            errorMessage: 'cannot be set with uploadPolicyEndpointId, which wins over it',
          },
          s3PostPolicyRequestId: {
            not: {},
            errorMessage: 'cannot be set with uploadPolicyEndpointId, which wins over it',
          },
        },
      },
    },
    additionalProperties: false,
    properties: {
      allowedMimeTypes: {
        type: 'array',
        items: { type: 'string' },
        description:
          'Mime-types accepted by the drag/drop and paste file handler. Defaults to common image types (jpeg, png, gif, webp). Only used when uploadPolicyRequestId is set.',
      },
      autoSize: {
        oneOf: [
          {
            type: 'boolean',
            default: false,
            description: 'When true the editor grows with its content and has no max height.',
          },
          {
            type: 'object',
            description: 'Constrain the editor height with a minimum and/or maximum row count.',
            properties: {
              minRows: {
                type: 'integer',
                minimum: 1,
                description: 'Minimum visible rows before content overflows.',
              },
              maxRows: {
                type: 'integer',
                minimum: 1,
                description: 'Maximum visible rows; beyond this the editor scrolls vertically.',
              },
            },
          },
        ],
        description:
          'Either a boolean (true to auto-grow without a cap) or an object with minRows/maxRows. Ignored when `rows` is set.',
      },
      bordered: {
        type: 'boolean',
        default: true,
        description: 'Whether the editor renders with a border.',
      },
      disabled: {
        type: 'boolean',
        default: false,
        description: 'Render the editor as read-only.',
      },
      highlight: {
        type: 'object',
        description: 'Text highlight extension settings.',
        additionalProperties: false,
        properties: {
          disabled: {
            type: 'boolean',
            default: false,
            description: 'Disable the Highlight extension and its bubble-menu color swatches.',
          },
          multicolor: {
            type: 'boolean',
            default: true,
            description: 'Allow highlights to carry a color value. Disable for single-color.',
          },
        },
      },
      image: {
        type: 'object',
        urlKind: false,
        description: 'Image extension settings.',
        additionalProperties: false,
        properties: {
          disabled: {
            type: 'boolean',
            default: false,
            description: 'Disable the Image extension.',
          },
          maxWidth: {
            type: 'string',
            default: '80%',
            description: 'Inline CSS max-width applied to inserted images.',
          },
          zoom: {
            type: 'number',
            default: 0.5,
            description: 'Inline CSS zoom factor applied to inserted images.',
          },
        },
      },
      inputStyle: {
        type: 'object',
        description: 'Inline style applied to the editable area of the editor.',
        docs: { displayType: 'yaml' },
      },
      label: {
        type: 'object',
        description: 'Label configuration forwarded to the Lowdefy Label block.',
        docs: { displayType: 'yaml' },
      },
      link: {
        type: 'object',
        description: 'Link extension settings.',
        additionalProperties: false,
        properties: {
          disabled: {
            type: 'boolean',
            default: false,
            description: 'Disable the Link extension.',
          },
          autolink: {
            type: 'boolean',
            default: true,
            description: 'Auto-convert URLs typed in the editor to links.',
          },
          linkOnPaste: {
            type: 'boolean',
            default: true,
            description: 'Convert pasted URLs to links.',
          },
          openOnClick: {
            type: 'boolean',
            default: true,
            description: 'Open links in a new tab when clicked in view mode.',
          },
          defaultProtocol: {
            type: 'string',
            default: 'https',
            description: 'Protocol prefixed to URLs that omit one (e.g. "https").',
          },
        },
      },
      placeholder: {
        type: 'string',
        description: 'Placeholder shown when the editor is empty.',
      },
      rows: {
        type: 'integer',
        minimum: 1,
        description:
          'Fix the editor height to exactly this many rows. Takes precedence over autoSize.',
      },
      imageSrc: {
        type: 'object',
        description:
          "Optional _function that receives { id, key, bucket, name, type } of an uploaded image and returns the src saved for it, typically a stable app URL such as a link endpoint (/api/endpoints/<endpointId>/<key>, or /api/endpoints/<endpointId>/<id> when the upload policy returns the id of the app's file record) that redirects the signed-in caller to a fresh presigned URL, so the bucket can stay private. id is set only when the upload policy returned one; the fileList entry is then { file_id, url }. Takes precedence over downloadPolicyRequestId: when set, no download request runs.",
        docs: { displayType: 'yaml' },
      },
      downloadPolicyRequestId: {
        type: 'string',
        description:
          'Id of a download request (e.g. AwsS3PresignedGetObject) used to resolve the inserted image URL after upload. Inline images persist in saved content, so the request should set public: true (and the upload request the provider public-read acl) to return a stable, non-expiring URL. Ignored when imageSrc is set, which takes precedence. When neither is set, a legacy unsigned object URL is constructed from the upload response (S3-shaped, deprecated).',
      },
      s3PostPolicyRequestId: {
        type: 'string',
        description: 'Deprecated — use uploadPolicyRequestId instead.',
      },
      uploadPolicyRequestId: {
        type: 'string',
        description:
          'Id of an upload-policy request (e.g. AwsS3PresignedPostPolicy, GcsSignedPostPolicy, AzureBlobUploadSas). When set, images dragged or pasted into the editor are uploaded via that request and inserted as <img> nodes. Leave unset, with uploadPolicyEndpointId, to disable image uploads. uploadPolicyEndpointId wins over this.',
      },
      uploadPolicyEndpointId: {
        type: 'string',
        description:
          "Id of an API endpoint that returns the upload policy. When set, images dragged or pasted into the editor are uploaded through it: the editor calls it with `{ ...uploadPolicyPayload, file: { name, lastModified, size, type, uid } }`, and its `:return` is the same descriptor an upload-policy request returns, `{ method, url, key, bucket, fields | headers }`, whose `key` imageSrc receives. Its routine can check who is asking and write a record of the file before it signs the upload. When the endpoint refuses (a `:reject` or an error), nothing is uploaded or inserted and the endpoint's message shows. Set at most one of uploadPolicyEndpointId or uploadPolicyRequestId; uploadPolicyEndpointId wins.",
      },
      uploadPolicyPayload: {
        type: 'object',
        description:
          'Sent to the uploadPolicyEndpointId endpoint with every image, such as the record the content is for. Read when the image is pasted or dropped, so a value that resolves after the page loads is current. The editor adds `file` to it.',
        docs: { displayType: 'yaml' },
      },
      size: {
        type: 'string',
        enum: ['small', 'middle', 'large'],
        description: 'Label size forwarded to the Label block.',
      },
      starterKit: {
        type: 'object',
        description:
          'Options forwarded to TipTap StarterKit (https://tiptap.dev/docs/editor/extensions/functionality/starterkit). Use this to disable bundled extensions (e.g. {heading: false, codeBlock: false}).',
        docs: { displayType: 'yaml' },
      },
      table: {
        type: 'object',
        description: 'Table extension settings.',
        additionalProperties: false,
        properties: {
          disabled: {
            type: 'boolean',
            default: false,
            description: 'Disable the Table extension and its row/header/cell nodes.',
          },
          resizable: {
            type: 'boolean',
            default: true,
            description: 'Allow column resizing with a drag handle.',
          },
        },
      },
      title: {
        type: 'string',
        description: 'Label title shown above the editor.',
      },
    },
  },
};
