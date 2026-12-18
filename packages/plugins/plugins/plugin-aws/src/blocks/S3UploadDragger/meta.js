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

import uploadPolicyEndpointProperties from '@lowdefy/blocks-files/schemas/uploadPolicyEndpointProperties.js';

import uploadTheme from '../../schemas/uploadTheme.js';

export default {
  category: 'input',
  actions: ['Request', 'CallAPI'],
  operators: ['_event'],
  icons: [],
  valueType: 'object',
  cssKeys: {
    element: 'The outer dragger box (height container, background, border, shadow).',
    hint: 'The hint content shown inside the drop area.',
    trigger:
      'The antd drag surface (.ant-upload-drag). Target for hover/drag-hover border and background.',
    list: 'The uploaded file list container.',
    item: 'Each uploaded file row in the list.',
  },
  events: {
    onBeforeUpload: {
      description:
        'Triggered before a file is uploaded. If an action throws, the upload is cancelled.',
      event: {
        file: 'The file metadata (name, type, size, lastModified, uid, url).',
      },
    },
    onChange: 'Triggered when the upload state is changing.',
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
    // None set can only be judged when every property is a literal; both set is reported on
    // the property, so an operator elsewhere in the block does not hide it.
    allOf: [
      {
        anyOf: [{ required: ['s3PostPolicyRequestId'] }, { required: ['uploadPolicyEndpointId'] }],
        errorMessage: 'must set one of s3PostPolicyRequestId or uploadPolicyEndpointId',
      },
    ],
    dependencies: {
      uploadPolicyEndpointId: {
        properties: {
          s3PostPolicyRequestId: {
            not: {},
            errorMessage: 'cannot be set with uploadPolicyEndpointId, which wins over it',
          },
        },
      },
    },
    properties: {
      height: {
        type: ['number', 'string'],
        description:
          'Height of the dragger area. A number is applied in pixels; a string is passed through as a CSS length (e.g. "300px", "50vh"). Defaults to the antd `controlHeight` theme token. If `style.element.height` is set, it overrides this.',
      },
      title: {
        type: 'string',
        description: 'Title of the file input to be displayed on the draggable area.',
      },
      accept: {
        type: 'string',
        description:
          'File types accepted by the input. See html file type input accept property at https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/file#accept.',
      },
      disabled: {
        type: 'boolean',
        description: 'Disable the file input.',
      },
      maxCount: {
        type: 'number',
        description: 'Maximum number of files that can be uploaded.',
      },
      s3PostPolicyRequestId: {
        type: 'string',
        description:
          'Id of a request of type AwsS3PresignedPostPolicy that defines to which S3 bucket and how the file should be uploaded. Set exactly one of s3PostPolicyRequestId or uploadPolicyEndpointId. uploadPolicyEndpointId wins over this.',
        docs: {
          displayType: 'manual',
          block: {
            id: 'block_properties_s3PostPolicyRequestId',
            layout: { _global: 'settings_input_layout' },
            type: 'Label',
            properties: {
              title: 's3PostPolicyRequestId',
              span: 8,
              align: 'right',
            },
            blocks: [
              {
                id: 'block_properties_s3PostPolicyRequestId_text',
                type: 'Markdown',
                style: {
                  color: '#8c8c8c',
                },
                properties: {
                  content:
                    'Id of a request of type AwsS3PresignedPostPolicy that defines to which S3 bucket and how the file should be uploaded.',
                },
              },
            ],
          },
        },
      },
      uploadPolicyEndpointId: {
        ...uploadPolicyEndpointProperties.uploadPolicyEndpointId,
        description:
          'Id of an API endpoint that returns the upload policy, as on the Upload block. Set exactly one of s3PostPolicyRequestId or uploadPolicyEndpointId. uploadPolicyEndpointId wins over s3PostPolicyRequestId.',
      },
      uploadPolicyPayload: uploadPolicyEndpointProperties.uploadPolicyPayload,
      showUploadList: {
        type: 'boolean',
        default: true,
        description: 'Whether to show default upload list.',
      },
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
