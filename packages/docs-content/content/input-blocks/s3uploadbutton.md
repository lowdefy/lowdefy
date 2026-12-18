# S3UploadButton

__Deprecated__ — use the provider-neutral <a href="/Upload">Upload</a> block with `uploadPolicyRequestId` instead. S3UploadButton remains as an alias so existing apps keep working. Upload files to AWS S3 with a button trigger. Supports file type filtering, upload limits, and custom button styling. Requires an `AwsS3PresignedPostPolicy` request to define the S3 upload policy.

> The S3UploadButton requires an AwsS3Bucket connection and AwsS3PresignedPostPolicy request to upload files. The examples on this page demonstrate UI configuration only — uploads will not function without a configured S3 connection.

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

### On the S3 upload blocks

The S3 upload blocks wrap the provider-neutral upload blocks and take the same `uploadPolicyEndpointId` and `uploadPolicyPayload`. On them, set one of `s3PostPolicyRequestId` or `uploadPolicyEndpointId`; `uploadPolicyEndpointId` wins over `s3PostPolicyRequestId`. The example above uses `Upload`, which behaves the same.

```yaml
- id: basic_default
  type: S3UploadButton
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
- id: basic_custom_title
  type: S3UploadButton
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    button:
      icon: upload
      title: Choose File
      type: default
- id: basic_custom_icon
  type: S3UploadButton
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    button:
      icon: CloudUpload
      title: Upload to Cloud
      type: default
```

```yaml
- id: accept_images
  type: S3UploadButton
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    accept: image/*
    button:
      icon: image
      title: Upload Image
      type: default
- id: accept_pdf
  type: S3UploadButton
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    accept: .pdf
    button:
      icon: FileText
      title: Upload PDF
      type: default
- id: accept_specific
  type: S3UploadButton
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    accept: .jpg,.png,.gif
    button:
      icon: image
      title: Upload JPG, PNG, or GIF
      type: default
```

```yaml
- id: limit_single
  type: S3UploadButton
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    singleFile: true
    button:
      icon: upload
      title: Upload Single File
      type: default
- id: limit_max_three
  type: S3UploadButton
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    maxCount: 3
    button:
      icon: upload
      title: Upload (Max 3)
      type: default
- id: limit_single_images
  type: S3UploadButton
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    singleFile: true
    accept: image/*
    button:
      icon: image
      title: Upload One Image
      type: default
```

```yaml
- id: button_primary
  type: S3UploadButton
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    button:
      icon: upload
      title: Upload
      type: primary
- id: button_large
  type: S3UploadButton
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    button:
      icon: upload
      title: Upload Files
      type: default
      size: large
- id: button_different_icon
  type: S3UploadButton
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    button:
      icon: attach
      title: Attach Files
      type: default
```

```yaml
- id: disabled_default
  type: S3UploadButton
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    disabled: true
- id: disabled_primary
  type: S3UploadButton
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    disabled: true
    button:
      icon: upload
      title: Upload
      type: primary
- id: disabled_hidden_list
  type: S3UploadButton
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    disabled: true
    showUploadList: false
```

```yaml
- id: list_visible
  type: S3UploadButton
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    showUploadList: true
    button:
      icon: upload
      title: Upload (List Visible)
      type: default
- id: list_hidden
  type: S3UploadButton
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    showUploadList: false
    button:
      icon: upload
      title: Upload (No List)
      type: default
- id: list_single_hidden
  type: S3UploadButton
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    singleFile: true
    showUploadList: false
    button:
      icon: upload
      title: Upload Single (No List)
      type: default
```

```yaml
- id: label_default
  type: S3UploadButton
  properties:
    title: Upload Attachment
    s3PostPolicyRequestId: s3_upload_policy_request
- id: label_inline
  type: S3UploadButton
  properties:
    title: Attachment
    s3PostPolicyRequestId: s3_upload_policy_request
    label:
      inline: true
      span: 8
- id: label_extra
  type: S3UploadButton
  properties:
    title: Upload Document
    s3PostPolicyRequestId: s3_upload_policy_request
    label:
      extra: Accepted formats are PDF, DOCX, and PNG. Max size 10MB.
```

```yaml
- id: style_element_bg
  type: S3UploadButton
  style:
    .element:
      background: "#f6ffed"
      border: 1px solid
      borderRadius: 8
      padding: 12
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    button:
      icon: upload
      title: Upload
      type: default
- id: style_label
  type: S3UploadButton
  style:
    .label:
      color: "#722ed1"
      fontWeight: bold
  properties:
    title: Upload Files
    s3PostPolicyRequestId: s3_upload_policy_request
- id: style_tailwind
  type: S3UploadButton
  class: shadow-md rounded-lg
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    button:
      icon: upload
      title: Upload
      type: default
```

```yaml
- id: doc_mgmt_card
  type: Card
  properties:
    title: Upload Document
  blocks:
    - id: doc_name
      type: TextInput
      required: true
      properties:
        title: Document Name
        placeholder: Enter document name
        label:
          colon: false
    - id: doc_category
      type: Selector
      properties:
        title: Category
        placeholder: Select category
        label:
          colon: false
        options:
          - label: Contracts
            value: contracts
          - label: Invoices
            value: invoices
          - label: Reports
            value: reports
          - label: Other
            value: other
    - id: doc_upload
      type: S3UploadButton
      properties:
        title: Attachment
        s3PostPolicyRequestId: s3_upload_policy_request
        accept: .pdf,.docx,.xlsx
        button:
          icon: FileText
          title: Choose Document
          type: default
        label:
          colon: false
          extra: Accepted formats are PDF, DOCX, and XLSX.
    - id: doc_save
      type: Button
      layout:
        flex: 0 0 auto
      properties:
        title: Save Document
        color: primary
        variant: solid
        icon: save
      events:
        onClick:
          - id: save_validate
            type: Validate
          - id: save_msg
            type: DisplayMessage
            params:
              content: Document saved successfully!
              status: success
```

```yaml
- id: profile_card
  type: Card
  properties:
    title: Update Profile
  blocks:
    - id: profile_avatar
      type: S3UploadButton
      properties:
        title: Profile Picture
        s3PostPolicyRequestId: s3_upload_policy_request
        singleFile: true
        accept: image/*
        button:
          icon: camera
          title: Choose Photo
          type: default
        label:
          colon: false
          extra: Upload a JPG, PNG, or GIF image.
    - id: profile_display_name
      type: TextInput
      required: true
      properties:
        title: Display Name
        prefixIcon: user
        placeholder: Enter your display name
        label:
          colon: false
    - id: profile_update
      type: Button
      layout:
        flex: 0 0 auto
      properties:
        title: Update Profile
        color: primary
        variant: solid
        icon: check
      events:
        onClick:
          - id: update_validate
            type: Validate
          - id: update_msg
            type: DisplayMessage
            params:
              content: Profile updated successfully!
              status: success
```

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `accept` | string | - | File types accepted by the input. See html file type input accept property at https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/file#accept. |
| `button` | object | `{"icon":"upload","title":"Upload","type":"default"}` | Button block properties. See [Button](/Button) for all properties. |
| `button.title` | string | - | Button title text. |
| `button.icon` | string \| object | - | Button icon name or Icon block properties. |
| `button.type` | string | `"default"` | Button type. Enum: `default`, `primary`, `dashed`, `text`, `link`. |
| `button.danger` | boolean | `false` | Set button style to danger. |
| `button.disabled` | boolean | `false` | Disable the button. |
| `button.size` | string | `"default"` | Button size. Enum: `small`, `default`, `large`. |
| `disabled` | boolean | - | Disable the file input. |
| `maxCount` | number | - | Maximum number of files that can be uploaded. |
| `s3PostPolicyRequestId` | string | - | Id of a request of type AwsS3PresignedPostPolicy that defines to which S3 bucket and how the file should be uploaded. Set exactly one of s3PostPolicyRequestId or uploadPolicyEndpointId. uploadPolicyEndpointId wins over this. |
| `uploadPolicyEndpointId` | string | - | Id of an API endpoint that returns the upload policy, as on the Upload block. Set exactly one of s3PostPolicyRequestId or uploadPolicyEndpointId. uploadPolicyEndpointId wins over s3PostPolicyRequestId. |
| `uploadPolicyPayload` | object | - | Sent to the uploadPolicyEndpointId endpoint with every file, such as the record the file is for. Read when the file is chosen, so a value that resolves after the page loads is current. The block adds `file` to it. |
| `showUploadList` | boolean | `true` | Whether to show default upload list. |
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
| `onChange` | \- | Triggered when the upload state is changing. |
| `onProgress` | `{ file, fileList }` | Triggered when the upload state is in progress. |
| `onSuccess` | `{ file, fileList }` | Triggered when the upload state is done uploading. |
| `onRemove` | `{ file, fileList }` | Triggered when the upload has been removed. |
| `onError` | `{ file, fileList, message }` | Triggered when the upload has failed, or when the uploadPolicyEndpointId endpoint refused the file, which then leaves the list. |
| `onClick` | \- | Triggered when the upload button is clicked. |

| Key | Target |
| --- | --- |
| `/block` | Outer block wrapper (always available). |
| `/element` | The outer block wrapper around the upload button and list. |
| `/trigger` | The antd upload trigger (.ant-upload-select) that wraps the button. |
| `/list` | The uploaded file list container. |
| `/item` | Each uploaded file row in the list. |

No slots defined.
