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

import showUploadList from '../../schemas/showUploadList.js';
import uploadPolicyEndpointProperties from '../../schemas/uploadPolicyEndpointProperties.js';
import uploadPolicySourceSchema from '../../schemas/uploadPolicySourceSchema.js';
import uploadTheme from '../../schemas/uploadTheme.js';

export default {
  category: 'input',
  actions: ['Request', 'CallAPI'],
  operators: ['_event'],
  icons: ['camera', 'loading', 'delete', 'download', 'view'],
  valueType: 'object',
  cssKeys: {
    element: 'The outer block wrapper around the upload card and list.',
    trigger: 'The antd upload trigger card (.ant-upload-select) — the dashed upload tile.',
    list: 'The uploaded photos list container.',
    item: 'Each uploaded photo tile in the list.',
    icon: 'The icon shown inside the upload trigger card (camera / loading).',
    title: 'The title text shown below the icon inside the upload trigger card.',
  },
  events: {
    onBeforeUpload: {
      description: 'Triggered before upload starts. If any action throws, the upload is cancelled.',
      event: { file: 'The raw File object selected by the user.' },
    },
    onChange: {
      description:
        'Triggered when the upload state is changing. With emitFileContent, triggered once the file content has been read, with the block value ({ file, fileList }) as the event, where file includes the base64 content.',
    },
    onProgress: {
      description: 'Triggered when the upload state is in progress.',
      event: { file: 'The file being uploaded.', fileList: 'The full list of files.' },
    },
    onSuccess: {
      description: 'Triggered when the upload state is done uploading.',
      event: { file: 'The uploaded file.', fileList: 'The full list of files.' },
    },
    onRemove: {
      description: 'Triggered when the upload has been removed.',
      event: { file: 'The removed file.', fileList: 'The full list of files.' },
    },
    onError: {
      description:
        'Triggered when the upload has failed, or when the uploadPolicyEndpointId endpoint refused the file, which then leaves the list.',
      event: {
        file: 'The file that failed.',
        fileList: 'The full list of files.',
        message:
          "The endpoint's message, when the uploadPolicyEndpointId endpoint refused the file.",
      },
    },
  },
  properties: {
    type: 'object',
    ...uploadPolicySourceSchema,
    properties: {
      title: {
        type: 'string',
        description: "Title of the file input to be displayed instead of 'Upload image'.",
        default: 'Upload image',
      },
      pastable: {
        type: 'boolean',
        default: false,
        description: 'Upload files pasted anywhere on the page.',
      },
      capture: {
        type: 'string',
        enum: ['user', 'environment'],
        description:
          'On mobile devices, open the camera directly: `user` for the front camera, `environment` for the back camera.',
      },
      listType: {
        type: 'string',
        enum: ['picture-card', 'picture-circle'],
        default: 'picture-card',
        description: 'Shape of the photo tiles.',
      },
      disabled: {
        type: 'boolean',
        description: 'Disable the file input.',
      },
      emitFileContent: {
        type: 'boolean',
        default: false,
        description:
          'Instead of uploading, read the file and emit { name, size, type, content } — content a base64 string — as the block value and onChange event. Use with a CallAPI action to store the file with a server-side write request (e.g. AwsS3PutObject). Wins over uploadPolicyEndpointId and uploadPolicyRequestId.',
      },
      maxCount: {
        type: 'number',
        description: 'Maximum number of files that can be uploaded.',
      },
      uploadPolicyRequestId: {
        type: 'string',
        description:
          'Id of an upload-policy request (e.g. AwsS3PresignedPostPolicy, GcsSignedPostPolicy, AzureBlobUploadSas) that defines to which storage bucket and how the file should be uploaded. Set exactly one of uploadPolicyEndpointId, uploadPolicyRequestId or emitFileContent. uploadPolicyEndpointId wins over this.',
        docs: {
          displayType: 'manual',
          block: {
            id: 'block_properties_uploadPolicyRequestId',
            layout: { _global: 'settings_input_layout' },
            type: 'Label',
            properties: {
              title: 'uploadPolicyRequestId',
              span: 8,
              align: 'right',
            },
            blocks: [
              {
                id: 'block_properties_uploadPolicyRequestId_text',
                type: 'Markdown',
                style: {
                  color: '#8c8c8c',
                },
                properties: {
                  content:
                    'Id of an upload-policy request that defines to which storage bucket and how the file should be uploaded.',
                },
              },
            ],
          },
        },
      },
      showUploadList,
      ...uploadPolicyEndpointProperties,
      singleFile: {
        type: 'boolean',
        default: false,
        description:
          'Only allow a single file to be uploaded. Only one file can be selected in the prompt.',
      },
      theme: uploadTheme,
    },
  },
};
