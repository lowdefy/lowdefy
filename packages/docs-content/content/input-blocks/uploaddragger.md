# UploadDragger

Upload files to any storage provider with a drag-and-drop (and paste) area — AWS S3 (and S3-compatible services), Google Cloud Storage, or Azure Blob Storage. The block calls an upload-policy request by id (`uploadPolicyRequestId`), or an API endpoint (`uploadPolicyEndpointId`) whose routine can check the caller and record the file first, and uploads directly from the browser. Set `emitFileContent: true` to instead emit the file as a base64 payload for server-side storage through an API endpoint routine.

> The UploadDragger block requires an upload-policy endpoint referenced by uploadPolicyEndpointId, or an upload-policy request (AwsS3PresignedPostPolicy, GcsSignedPostPolicy, or AzureBlobUploadSas) referenced by uploadPolicyRequestId, unless emitFileContent is true. The examples on this page demonstrate UI configuration only — uploads will not function without a configured storage connection.

## Upload through an endpoint

An upload-policy request makes one connection call, so it can sign an upload but cannot also check who is asking or keep a record of the file. Set `uploadPolicyEndpointId` instead to get the policy from an [API endpoint](/api): its routine can check the caller, write a record of the file and then sign the upload, so every file the app stores has a record the server wrote.

When a file is chosen, the block calls the endpoint with `uploadPolicyPayload` and the file:

```yaml
# The endpoint's payload
recordId: abc123 # from uploadPolicyPayload
file:
  name: report.pdf
  lastModified: 1700000000000
  size: 20480
  type: application/pdf
  uid: rc-upload-1
```

The endpoint's `:return` is the same descriptor an upload-policy request returns, `{ method, url, key, bucket, fields | headers }`, and the block uploads the file to it. `uploadPolicyPayload` is read when the file is chosen, so a value that resolves after the page loads is the one sent, and it is sent as data: nothing in it is evaluated again.

When the endpoint refuses the file, with a `:reject` or an error, nothing is uploaded, the file leaves the list and the endpoint's message shows. The block's `onError` event receives it as `message`.

Set exactly one of `uploadPolicyEndpointId`, `uploadPolicyRequestId` or `emitFileContent`. Set together, `uploadPolicyEndpointId` wins over `uploadPolicyRequestId`, and `emitFileContent` wins over both.

### Worked example

The page sends the record the file belongs to:

```yaml
- id: attachment
  type: Upload
  properties:
    uploadPolicyEndpointId: attachment-upload-policy
    uploadPolicyPayload:
      recordId:
        _state: record._id
```

The endpoint refuses a record the user may not change, writes a record of the file, and signs the upload under that record's id:

```yaml
api:
  - id: attachment-upload-policy
    type: Api
    routine:
      - id: record
        type: MongoDBFindOne
        connectionId: records
        properties:
          query:
            _id:
              _payload: recordId
            editors:
              _user: id
      - :if:
          _eq:
            - _step: record
            - null
        :then:
          :reject: You cannot add files to this record.
      - id: file
        type: MongoDBInsertOne
        connectionId: files
        properties:
          doc:
            _id:
              _uuid: true
            recordId:
              _payload: recordId
            name:
              _payload: file.name
            size:
              _payload: file.size
            type:
              _payload: file.type
            createdBy:
              _user: id
            created:
              _date: now
      - id: policy
        type: AwsS3PresignedPostPolicy
        connectionId: files_bucket
        properties:
          key:
            _string.concat:
              - records/
              - _payload: recordId
              - /
              - _step: file.insertedId
          expires: 300
      - :return:
          _step: policy
```

```yaml
- id: basic_default
  type: UploadDragger
  properties:
    uploadPolicyRequestId: upload_policy_request
- id: basic_custom_title
  type: UploadDragger
  properties:
    uploadPolicyRequestId: upload_policy_request
    title: Drop your files here
```

```yaml
- id: height_number
  type: UploadDragger
  properties:
    uploadPolicyRequestId: upload_policy_request
    height: 200
- id: height_string
  type: UploadDragger
  properties:
    uploadPolicyRequestId: upload_policy_request
    height: 30vh
```

```yaml
- id: dragger_policy_endpoint
  type: UploadDragger
  properties:
    uploadPolicyEndpointId: attachment-upload-policy
    uploadPolicyPayload:
      recordId: abc123
    title: Drop files to attach them to this record
```

```yaml
- id: emit_file_content
  type: UploadDragger
  properties:
    emitFileContent: true
    singleFile: true
```

```yaml
- id: dragger_drop_only
  type: UploadDragger
  properties:
    uploadPolicyRequestId: upload_policy_request
    title: Drop files here, or paste them with Ctrl+V.
    openFileDialogOnClick: false
    listType: picture
```

```yaml
- id: disabled_default
  type: UploadDragger
  properties:
    uploadPolicyRequestId: upload_policy_request
    disabled: true
```

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `height` | number \| string | - | Height of the dragger area. A number is applied in pixels; a string is passed through as a CSS length (e.g. "300px", "50vh"). Defaults to the antd `controlHeight` theme token. If `style.element.height` is set, it overrides this. |
| `title` | string | - | Title of the file input to be displayed on the draggable area. |
| `accept` | string | - | File types accepted by the input. See html file type input accept property at https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/file#accept. |
| `directory` | boolean | `false` | Select a whole folder instead of files. Every file in the folder is uploaded. |
| `listType` | string | `"text"` | Style of the file list. `picture` shows a thumbnail for each image. Enum: `text`, `picture`. |
| `openFileDialogOnClick` | boolean | `true` | Whether clicking the drop area opens the file dialog. Set to false for a drop or paste only area. |
| `disabled` | boolean | - | Disable the file input. |
| `emitFileContent` | boolean | `false` | Instead of uploading, read the file and emit { name, size, type, content } — content a base64 string — as the block value and onChange event. Use with a CallAPI action to store the file with a server-side write request (e.g. AwsS3PutObject). Wins over uploadPolicyEndpointId and uploadPolicyRequestId. |
| `maxCount` | number | - | Maximum number of files that can be uploaded. |
| `uploadPolicyRequestId` | string | - | Id of an upload-policy request (e.g. AwsS3PresignedPostPolicy, GcsSignedPostPolicy, AzureBlobUploadSas) that defines to which storage bucket and how the file should be uploaded. Set exactly one of uploadPolicyEndpointId, uploadPolicyRequestId or emitFileContent. uploadPolicyEndpointId wins over this. |
| `showUploadList` | boolean \| object | `true` | Whether to show the uploaded file list. Set an object to choose which actions each file shows. |
| `showUploadList.showPreviewIcon` | boolean | `true` | Show the preview action on picture list items. |
| `showUploadList.showRemoveIcon` | boolean | `true` | Show the remove action, so files can be removed from the list. |
| `showUploadList.showDownloadIcon` | boolean | `false` | Show the download action. |
| `uploadPolicyEndpointId` | string | - | Id of an API endpoint that returns the upload policy. When the file is chosen the block calls it with `{ ...uploadPolicyPayload, file: { name, lastModified, size, type, uid } }`, and its `:return` is the same descriptor an upload-policy request returns: `{ method, url, key, bucket, fields \| headers }`. Its routine can check who is asking and write a record of the file before it signs the upload. When the endpoint refuses (a `:reject` or an error), nothing is uploaded, the file leaves the list and onError fires with the endpoint's `message`. Set exactly one of uploadPolicyEndpointId, uploadPolicyRequestId or emitFileContent. uploadPolicyEndpointId wins over uploadPolicyRequestId; emitFileContent wins over both. |
| `uploadPolicyPayload` | object | - | Sent to the uploadPolicyEndpointId endpoint with every file, such as the record the file is for. Read when the file is chosen, so a value that resolves after the page loads is current. The block adds `file` to it. |
| `singleFile` | boolean | `false` | Only allow a single file to be uploaded. Only one file can be selected in the prompt. |
| `theme` | object | - | Antd design token overrides for this block. See [antd design tokens](https://ant.design/components/upload#design-token). See [Ant Design upload tokens](https://ant.design/components/upload#design-token). |
| `theme.actionsColor` | string | - | Color of action icons (download, preview, remove). |
| `theme.pictureCardSize` | number | - | Size of list items in card type (affects both picture-card and picture-circle). |
| `theme.controlItemBgHover` | string | - | Background color of file item on hover. |
| `theme.colorIcon` | string | - | Color of file icons. |
| `theme.fontSize` | number | - | Font size of file name text. |
| `theme.borderRadiusSM` | number | - | Border radius of file list items. |

| Event | Event Data | Description |
| --- | --- | --- |
| `onBeforeUpload` | `{ file }` | Triggered before a file is uploaded. If an action throws, the upload is cancelled. |
| `onChange` | \- | Triggered when the upload state is changing. With emitFileContent, triggered once the file content has been read, with the block value ({ file, fileList }) as the event, where file includes the base64 content. |
| `onProgress` | `{ file, fileList }` | Triggered when the upload state is in progress. |
| `onSuccess` | `{ file, fileList }` | Triggered when the upload state is done uploading. |
| `onRemove` | `{ file, fileList }` | Triggered when the upload has been removed. |
| `onError` | `{ file, fileList, message }` | Triggered when the upload has failed, or when the uploadPolicyEndpointId endpoint refused the file, which then leaves the list. |

| Key | Target |
| --- | --- |
| `/block` | Outer block wrapper (always available). |
| `/element` | The outer dragger box (height container, background, border, shadow). |
| `/hint` | The hint content shown inside the drop area. |
| `/trigger` | The antd drag surface (.ant-upload-drag). Target for hover/drag-hover border and background. |
| `/list` | The uploaded file list container. |
| `/item` | Each uploaded file row in the list. |

No slots defined.
