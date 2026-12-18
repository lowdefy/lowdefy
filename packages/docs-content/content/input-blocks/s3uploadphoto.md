# S3UploadPhoto

__Deprecated__ — use the provider-neutral <a href="/UploadPhoto">UploadPhoto</a> block with `uploadPolicyRequestId` instead. S3UploadPhoto remains as an alias so existing apps keep working. Picture-card style image upload for AWS S3. Displays a camera icon with upload text in a card format. Only accepts image files. Requires an `AwsS3PresignedPostPolicy` request to define the S3 upload policy.

> The S3UploadPhoto requires an AwsS3Bucket connection and AwsS3PresignedPostPolicy request to upload files. The examples on this page demonstrate UI configuration only — uploads will not function without a configured S3 connection.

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
  type: S3UploadPhoto
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
- id: basic_custom_title
  type: S3UploadPhoto
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    title: Add Photo
- id: basic_html_title
  type: S3UploadPhoto
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    title: Upload <b>profile</b> photo
```

```yaml
- id: limit_single
  type: S3UploadPhoto
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    singleFile: true
    title: Single Photo
- id: limit_max_three
  type: S3UploadPhoto
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    maxCount: 3
    title: Max 3 Photos
- id: limit_single_hidden
  type: S3UploadPhoto
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    singleFile: true
    showUploadList: false
    title: Single (No List)
```

```yaml
- id: list_visible
  type: S3UploadPhoto
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    showUploadList: true
    title: List Visible
- id: list_hidden
  type: S3UploadPhoto
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    showUploadList: false
    title: List Hidden
- id: list_multi_hidden
  type: S3UploadPhoto
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    maxCount: 5
    showUploadList: false
    title: Multi (No List)
```

```yaml
- id: disabled_default
  type: S3UploadPhoto
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    disabled: true
- id: disabled_custom_title
  type: S3UploadPhoto
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    disabled: true
    title: Photo Locked
- id: disabled_hidden_list
  type: S3UploadPhoto
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    disabled: true
    showUploadList: false
    title: Disabled (No List)
```

```yaml
- id: style_rounded
  type: S3UploadPhoto
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    title: Rounded
    style:
      borderRadius: 50%
- id: style_large
  type: S3UploadPhoto
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    title: Large Card
    style:
      width: 150
      height: 150
- id: style_colored
  type: S3UploadPhoto
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    title: Tinted
    style:
      backgroundColor: "#f0f5ff"
      color: "#1677ff"
```

```yaml
- id: style_element_bg
  type: S3UploadPhoto
  style:
    .element:
      background: "#f6ffed"
      borderRadius: 8
      padding: 8
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    title: Green Background
- id: style_element_border
  type: S3UploadPhoto
  style:
    .element:
      border: 2px solid
      borderRadius: 12
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    title: Purple Border
- id: style_tailwind
  type: S3UploadPhoto
  class: shadow-md rounded-lg
  properties:
    s3PostPolicyRequestId: s3_upload_policy_request
    title: Tailwind Shadow
```

```yaml
- id: profile_card
  type: Card
  properties:
    title: Edit Profile
  blocks:
    - id: profile_photo
      type: S3UploadPhoto
      properties:
        title: Profile Photo
        s3PostPolicyRequestId: s3_upload_policy_request
        singleFile: true
        style:
          borderRadius: 50%
    - id: profile_name
      type: TextInput
      required: true
      properties:
        title: Full Name
        placeholder: Enter your name
        prefixIcon: user
    - id: profile_email
      type: TextInput
      properties:
        title: Email
        placeholder: you@example.com
        prefixIcon: mail
    - id: profile_save
      type: Button
      properties:
        title: Save Profile
        color: primary
        variant: solid
        icon: save
      events:
        onClick:
          - id: validate_profile
            type: Validate
          - id: save_msg
            type: DisplayMessage
            params:
              content: Profile saved successfully!
              status: success
```

```yaml
- id: product_card
  type: Card
  properties:
    title: Add Product
  blocks:
    - id: product_photos
      type: S3UploadPhoto
      properties:
        title: Product Photos
        s3PostPolicyRequestId: s3_upload_policy_request
        maxCount: 5
      events:
        onChange:
          - id: photo_state
            type: SetState
            params:
              photosUploaded: true
    - id: product_name
      type: TextInput
      required: true
      properties:
        title: Product Name
        placeholder: Enter product name
    - id: product_category
      type: Selector
      properties:
        title: Category
        placeholder: Select category
        options:
          - label: Electronics
            value: electronics
          - label: Clothing
            value: clothing
          - label: Home & Garden
            value: home
          - label: Sports
            value: sports
    - id: product_price
      type: NumberInput
      properties:
        title: Price
        placeholder: 0
        min: 0
        precision: 2
        prefix: $
    - id: product_submit
      type: Button
      properties:
        title: List Product
        color: primary
        variant: solid
        icon: check
        block: true
      events:
        onClick:
          - id: validate_product
            type: Validate
          - id: list_msg
            type: DisplayMessage
            params:
              content: Product listed successfully!
              status: success
```

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | string | `"Upload image"` | Title of the file input to be displayed instead of 'Upload image'. |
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
| `onBeforeUpload` | `{ file }` | Triggered before upload starts. If any action throws, the upload is cancelled. |
| `onChange` | \- | Triggered when the upload state is changing. |
| `onProgress` | `{ file, fileList }` | Triggered when the upload state is in progress. |
| `onSuccess` | `{ file, fileList }` | Triggered when the upload state is done uploading. |
| `onRemove` | `{ file, fileList }` | Triggered when the upload has been removed. |
| `onError` | `{ file, fileList, message }` | Triggered when the upload has failed, or when the uploadPolicyEndpointId endpoint refused the file, which then leaves the list. |

| Key | Target |
| --- | --- |
| `/block` | Outer block wrapper (always available). |
| `/element` | The outer block wrapper around the upload card and list. |
| `/trigger` | The antd upload trigger card (.ant-upload-select) — the dashed upload tile. |
| `/list` | The uploaded photos list container. |
| `/item` | Each uploaded photo tile in the list. |
| `/icon` | The icon shown inside the upload trigger card (camera / loading). |
| `/title` | The title text shown below the icon inside the upload trigger card. |

No slots defined.
