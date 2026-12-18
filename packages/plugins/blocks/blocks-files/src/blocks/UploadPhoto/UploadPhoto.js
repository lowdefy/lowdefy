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

import React, { useEffect, useState } from 'react';
import { cn, renderHtml, withBlockDefaults } from '@lowdefy/block-utils';

import { Upload as AntdUpload } from 'antd';

import useFileList from '../utils/useFileList.js';
import getEmitFileContent from '../utils/getEmitFileContent.js';
import getShowUploadList from '../utils/getShowUploadList.js';
import getUploadRequest from '../utils/getUploadRequest.js';
import registerUploadPolicyEvent from '../../utils/registerUploadPolicyEvent.js';
import withTheme from '../../withTheme.js';

const UploadPhoto = ({
  blockId,
  classNames = {},
  components: { Icon },
  events,
  methods,
  properties,
  styles = {},
  value,
}) => {
  const [state, loadFileList, setFileList, removeFile, setValue, rejectFile] = useFileList({
    properties,
    methods,
    value,
  });
  const [loading, setLoading] = useState(false);
  const emitFileContent = properties.emitFileContent === true;
  const uploadRequest = emitFileContent
    ? getEmitFileContent({ methods, setFileList, setLoading })
    : getUploadRequest({ methods, properties, rejectFile, setFileList, setLoading });

  useEffect(() => {
    methods.setValue({ file: null, fileList: [] });
  }, []);
  // Registered again when the endpoint or request id changes, so an id that resolves after
  // mount is the one getUploadRequest calls.
  useEffect(() => {
    if (!emitFileContent) {
      registerUploadPolicyEvent({
        methods,
        uploadPolicyEndpointId: properties.uploadPolicyEndpointId,
        uploadPolicyRequestId: properties.uploadPolicyRequestId,
      });
    }
  }, [emitFileContent, properties.uploadPolicyEndpointId, properties.uploadPolicyRequestId]);
  useEffect(() => {
    if (JSON.stringify(value) !== JSON.stringify(state)) {
      setValue(value);
    }
  }, [value]);
  return (
    <div id={blockId} className={cn('lf-upload-photo', classNames.element)} style={styles.element}>
      <AntdUpload
        accept="image/*"
        beforeUpload={loadFileList}
        classNames={{
          trigger: classNames.trigger,
          list: classNames.list,
          item: classNames.item,
        }}
        styles={{
          trigger: styles.trigger,
          list: styles.list,
          item: styles.item,
        }}
        capture={properties.capture}
        customRequest={uploadRequest}
        disabled={properties.disabled}
        fileList={state.fileList}
        listType={properties.listType ?? 'picture-card'}
        maxCount={properties.maxCount}
        multiple={!properties.singleFile}
        onRemove={removeFile}
        pastable={properties.pastable}
        showUploadList={getShowUploadList({
          blockId,
          Icon,
          showUploadList: properties.showUploadList,
        })}
        onChange={() => {
          // emitFileContent triggers onChange itself once the content is read,
          // so the file object in the event payload carries the base64 content.
          if (!emitFileContent) {
            methods.triggerEvent({ name: 'onChange' });
          }
        }}
      >
        <div className="lf-upload-photo-content">
          <Icon
            blockId={`${blockId}_icon`}
            classNames={{ element: cn('lf-upload-photo-icon', classNames.icon) }}
            events={events}
            properties={{
              name: loading ? 'loading' : 'camera',
              spin: loading,
              title: '',
              size: 24,
            }}
            styles={{ element: styles.icon }}
          />
          <div
            className={cn('lf-upload-photo-title', classNames.title)}
            style={{ marginTop: 8, ...styles.title }}
          >
            {renderHtml({
              html: properties.title ?? 'Upload image',
              methods,
            })}
          </div>
        </div>
      </AntdUpload>
    </div>
  );
};

export default withBlockDefaults(withTheme('Upload', UploadPhoto));
