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

import { useState } from 'react';
import { type } from '@lowdefy/helpers';

const useFileList = ({ properties, methods, value = {} }) => {
  const checkedValue = (value) => {
    let file = type.isObject(value?.file) ? value.file : null;
    if (!file && type.isObject(value?.fileList?.[0])) {
      file = value.fileList[0];
    }
    const fileList = type.isArray(value?.fileList) ? value.fileList : [];
    if (properties.singleFile === true) {
      fileList.splice(1);
    }
    if (type.isInt(properties.maxCount)) {
      fileList.splice(properties.maxCount);
    }
    return {
      file,
      fileList,
    };
  };

  const [state, setState] = useState(checkedValue(value));
  const setValue = (stateValue) => {
    setState(() => {
      return checkedValue(stateValue);
    });
  };

  const setFileList = async ({ event, file, percent }) => {
    if (!file) {
      throw new Error('File is undefined in useFileList');
    }
    // destruct the file object to avoid the file object being mutated.
    const { bucket, content, key, lastModified, name, size, status, type, uid } = file;
    const fileObj = {
      bucket,
      content,
      key,
      lastModified,
      name,
      percent: percent ?? file.percent ?? 0,
      size,
      status,
      type,
      uid,
      url: file instanceof Blob || file instanceof File ? URL.createObjectURL(file) : null,
    };
    switch (event) {
      case 'onProgress':
        fileObj.status = 'uploading';
        fileObj.percent = percent ?? fileObj.percent;
        break;
      case 'onSuccess':
        fileObj.status = 'done';
        fileObj.percent = 100;
        break;
      case 'onRemove':
        fileObj.status = 'removed';
        break;
      default: // onError
        fileObj.status = 'error';
        break;
    }
    state.fileList.splice(
      state.fileList.findIndex((f) => f.uid === fileObj.uid),
      1,
      fileObj
    );
    const nextState = checkedValue({
      file: fileObj,
      fileList: state.fileList,
    });
    await methods.triggerEvent({ name: event, event: nextState });
    setValue(nextState);
    methods.setValue(nextState);
    return nextState;
  };
  const loadFileList = async (file, nextFiles) => {
    if (
      properties.singleFile === true &&
      nextFiles.filter((f) => type.isString(f.uid)).length > 1
    ) {
      return false;
    }
    if (
      type.isInt(properties.maxCount) &&
      nextFiles.filter((f) => type.isString(f.uid)).length > properties.maxCount
    ) {
      return false;
    }
    // Extract file properties into a serialization-safe plain object.
    // Raw File/Blob objects are destroyed by serializer.copy() in _event resolution.
    const fileData = {
      name: file.name,
      type: file.type,
      size: file.size,
      lastModified: file.lastModified,
      uid: file.uid,
    };
    if (file instanceof Blob || file instanceof File) {
      fileData.url = URL.createObjectURL(file);
    }
    const result = await methods.triggerEvent({
      name: 'onBeforeUpload',
      event: {
        file: fileData,
      },
    });
    if (result.success === false) {
      return false;
    }
    const nextState = {
      file: fileData,
      fileList: [...nextFiles, ...state.fileList],
    };
    setValue(nextState);
    methods.setValue(nextState);
  };
  // A file the upload-policy endpoint refused: it leaves the list, and onError carries the
  // endpoint's message. It is taken out of the same list setFileList writes in place, since the
  // other files of one selection share it: a copy would bring the refused file back with their
  // next update.
  const rejectFile = async ({ file, message }) => {
    const { lastModified, name, size, type, uid } = file;
    const index = state.fileList.findIndex((f) => f.uid === uid);
    // An index of -1 would make splice drop the last file instead.
    if (index !== -1) {
      state.fileList.splice(index, 1);
    }
    const nextState = checkedValue({ file: null, fileList: state.fileList });
    setValue(nextState);
    methods.setValue(nextState);
    await methods.triggerEvent({
      name: 'onError',
      event: {
        file: { lastModified, name, size, status: 'error', type, uid },
        fileList: nextState.fileList,
        message,
      },
    });
  };
  const removeFile = (file) => {
    state.fileList.splice(
      state.fileList.findIndex((f) => f.uid === file.uid),
      1
    );
    setValue(state);
    methods.setValue(state);
  };
  return [state, loadFileList, setFileList, removeFile, setValue, rejectFile];
};

export default useFileList;
