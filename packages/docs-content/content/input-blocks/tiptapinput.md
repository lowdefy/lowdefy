# TiptapInput

Rich-text editor built on TipTap. Supports bold, italic, strike-through, highlights, headings, lists, tables, links, and drag/drop or paste image uploads via a configurable upload-policy request (`uploadPolicyRequestId`) or API endpoint (`uploadPolicyEndpointId`) — any storage provider (S3, GCS, Azure). Configure `downloadPolicyRequestId` to resolve inserted image URLs through a download request, or `imageSrc` to save a stable app URL such as a [link endpoint](/api#link-endpoints), which lets the bucket stay private.

## Upload images through an endpoint

Set `uploadPolicyEndpointId` to get the upload policy for pasted and dropped images from an [API endpoint](/api) instead of a request. Its routine can check who is asking and write a record of the image before it signs the upload, which a request (one connection call) cannot.

When an image is pasted or dropped, the editor calls the endpoint with `{ ...uploadPolicyPayload, file: { name, lastModified, size, type, uid } }`. The endpoint's `:return` is the same descriptor an upload-policy request returns, `{ method, url, key, bucket, fields | headers }`, and `imageSrc` receives its `key`. `uploadPolicyPayload` is read when the image is pasted, so a value that resolves after the page loads is the one sent. When the endpoint refuses (a `:reject` or an error), nothing is uploaded or inserted, and the endpoint's message shows.

Set at most one of `uploadPolicyEndpointId` or `uploadPolicyRequestId`; `uploadPolicyEndpointId` wins.

```yaml
- id: note_body
  type: TiptapInput
  properties:
    uploadPolicyEndpointId: note-image-upload-policy
    uploadPolicyPayload:
      noteId:
        _state: note._id
    imageSrc:
      _function:
        __string.concat:
          - /api/endpoints/note-image/
          - __args: 0.key
```

```yaml
api:
  - id: note-image-upload-policy
    type: Api
    routine:
      - id: image
        type: MongoDBInsertOne
        connectionId: files
        properties:
          doc:
            _id:
              _uuid: true
            noteId:
              _payload: noteId
            name:
              _payload: file.name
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
              - notes/
              - _payload: noteId
              - /
              - _step: image.insertedId
          expires: 300
      - :return:
          _step: policy
```

```yaml
- id: tiptap_default
  type: TiptapInput
  properties:
    title: Notes
    placeholder: Start typing here. Try **bold**, *italic*, or headings.
```

```yaml
- id: tiptap_prepopulated
  type: TiptapInput
  events:
    onMount:
      - id: tiptap_prepopulated_set
        type: SetState
        params:
          tiptap_prepopulated:
            html: >
              <h2>What's new</h2> <p>Highlights from this release:</p> <ul>
                <li>Rich-text editor built on <a href="https://tiptap.dev">TipTap</a></li>
                <li>Drag-and-drop image uploads</li>
                <li>Inline <strong>bold</strong>, <em>italic</em>, and <mark>highlights</mark></li>
              </ul> <blockquote><p>Pair it with a TextArea when you need a
              simple fallback.</p></blockquote>
  properties:
    title: Release notes
```

```yaml
- id: tiptap_disabled
  type: TiptapInput
  events:
    onMount:
      - id: tiptap_disabled_set
        type: SetState
        params:
          tiptap_disabled:
            html: <p>This editor is disabled and cannot be edited.</p>
  properties:
    title: Read only
    disabled: true
```

```yaml
- id: tiptap_borderless
  type: TiptapInput
  properties:
    title: Borderless editor
    bordered: false
    placeholder: No border, just content.
```

```yaml
- id: tiptap_rows_2
  type: TiptapInput
  properties:
    title: Short note
    placeholder: Exactly 2 rows tall.
    rows: 2
```

```yaml
- id: tiptap_autosize_range
  type: TiptapInput
  properties:
    title: Grows between 2 and 5 rows
    placeholder: Keep typing — scrolls past 5 rows.
    autoSize:
      minRows: 2
      maxRows: 5
```

```yaml
- id: tiptap_validation
  type: TiptapInput
  required: true
  properties:
    title: Release notes (required)
    placeholder: Type at least 10 characters, then click Validate.
    rows: 3
  validate:
    - status: error
      message: Release notes must be at least 10 characters.
      pass:
        _gte:
          - _string.length:
              _state: tiptap_validation.text
          - 10
- id: tiptap_validation_button
  type: Button
  properties:
    title: Validate
  events:
    onClick:
      - id: tiptap_validation_run
        type: Validate
        params:
          - tiptap_validation
```

```yaml
- id: tiptap_autosize_true
  type: TiptapInput
  properties:
    title: Unconstrained
    placeholder: No height cap.
    autoSize: true
```

```yaml
- id: tiptap_minimal
  type: TiptapInput
  properties:
    title: Plain note
    placeholder: Bold/italic/lists only.
    image:
      disabled: true
    table:
      disabled: true
    highlight:
      disabled: true
```

```yaml
- id: tiptap_starterkit
  type: TiptapInput
  properties:
    title: Short-form
    placeholder: No code block or blockquote.
    starterKit:
      codeBlock: false
      blockquote: false
      horizontalRule: false
```

```yaml
- id: tiptap_with_table
  type: TiptapInput
  events:
    onMount:
      - id: tiptap_with_table_set
        type: SetState
        params:
          tiptap_with_table:
            html: |
              <h3>Weekly sync</h3> <p>Schedule for today's meeting:</p> <table>
                <thead>
                  <tr><th>Time</th><th>Topic</th><th>Owner</th></tr>
                </thead>
                <tbody>
                  <tr><td>09:00</td><td>Kickoff</td><td>Alice</td></tr>
                  <tr><td>09:15</td><td>Review last week</td><td>Bob</td></tr>
                  <tr><td>09:45</td><td>This week's plan</td><td>Carol</td></tr>
                  <tr><td>10:00</td><td>Wrap-up</td><td>Alice</td></tr>
                </tbody>
              </table> <p>Notes:</p> <ul>
                <li>Bring the latest metrics</li>
                <li>Send follow-ups within 24h</li>
              </ul>
  properties:
    title: Agenda
```

```yaml
- id: tiptap_links
  type: TiptapInput
  events:
    onMount:
      - id: tiptap_links_set
        type: SetState
        params:
          tiptap_links:
            html: <p>Visit <a href="https://lowdefy.com">lowdefy.com</a> or type a URL and
              press space.</p>
  properties:
    title: Open links in place
    link:
      openOnClick: false
```

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `allowedMimeTypes` | array | - | Mime-types accepted by the drag/drop and paste file handler. Defaults to common image types (jpeg, png, gif, webp). Only used when uploadPolicyRequestId is set. |
| `autoSize` | boolean \| object | - | Either a boolean (true to auto-grow without a cap) or an object with minRows/maxRows. Ignored when `rows` is set. |
| `autoSize.minRows` | integer | - | Minimum visible rows before content overflows. |
| `autoSize.maxRows` | integer | - | Maximum visible rows; beyond this the editor scrolls vertically. |
| `bordered` | boolean | `true` | Whether the editor renders with a border. |
| `disabled` | boolean | `false` | Render the editor as read-only. |
| `highlight` | object | - | Text highlight extension settings. |
| `highlight.disabled` | boolean | `false` | Disable the Highlight extension and its bubble-menu color swatches. |
| `highlight.multicolor` | boolean | `true` | Allow highlights to carry a color value. Disable for single-color. |
| `image` | object | - | Image extension settings. |
| `image.disabled` | boolean | `false` | Disable the Image extension. |
| `image.maxWidth` | string | `"80%"` | Inline CSS max-width applied to inserted images. |
| `image.zoom` | number | `0.5` | Inline CSS zoom factor applied to inserted images. |
| `inputStyle` | object | - | Inline style applied to the editable area of the editor. |
| `label` | object | - | Label configuration forwarded to the Lowdefy Label block. |
| `link` | object | - | Link extension settings. |
| `link.disabled` | boolean | `false` | Disable the Link extension. |
| `link.autolink` | boolean | `true` | Auto-convert URLs typed in the editor to links. |
| `link.linkOnPaste` | boolean | `true` | Convert pasted URLs to links. |
| `link.openOnClick` | boolean | `true` | Open links in a new tab when clicked in view mode. |
| `link.defaultProtocol` | string | `"https"` | Protocol prefixed to URLs that omit one (e.g. "https"). |
| `placeholder` | string | - | Placeholder shown when the editor is empty. |
| `rows` | integer | - | Fix the editor height to exactly this many rows. Takes precedence over autoSize. |
| `imageSrc` | object | - | Optional _function that receives { key, bucket, name, type } of an uploaded image and returns the src saved for it, typically a stable app URL such as a link endpoint (/api/endpoints/&lt;endpointId>/&lt;key>) that redirects the signed-in caller to a fresh presigned URL, so the bucket can stay private. Takes precedence over downloadPolicyRequestId: when set, no download request runs. |
| `downloadPolicyRequestId` | string | - | Id of a download request (e.g. AwsS3PresignedGetObject) used to resolve the inserted image URL after upload. Inline images persist in saved content, so the request should set public: true (and the upload request the provider public-read acl) to return a stable, non-expiring URL. Ignored when imageSrc is set, which takes precedence. When neither is set, a legacy unsigned object URL is constructed from the upload response (S3-shaped, deprecated). |
| `s3PostPolicyRequestId` | string | - | Deprecated — use uploadPolicyRequestId instead. |
| `uploadPolicyRequestId` | string | - | Id of an upload-policy request (e.g. AwsS3PresignedPostPolicy, GcsSignedPostPolicy, AzureBlobUploadSas). When set, images dragged or pasted into the editor are uploaded via that request and inserted as &lt;img> nodes. Leave unset, with uploadPolicyEndpointId, to disable image uploads. uploadPolicyEndpointId wins over this. |
| `uploadPolicyEndpointId` | string | - | Id of an API endpoint that returns the upload policy. When set, images dragged or pasted into the editor are uploaded through it: the editor calls it with `{ ...uploadPolicyPayload, file: { name, lastModified, size, type, uid } }`, and its `:return` is the same descriptor an upload-policy request returns, `{ method, url, key, bucket, fields \| headers }`, whose `key` imageSrc receives. Its routine can check who is asking and write a record of the file before it signs the upload. When the endpoint refuses (a `:reject` or an error), nothing is uploaded or inserted and the endpoint's message shows. Set at most one of uploadPolicyEndpointId or uploadPolicyRequestId; uploadPolicyEndpointId wins. |
| `uploadPolicyPayload` | object | - | Sent to the uploadPolicyEndpointId endpoint with every image, such as the record the content is for. Read when the image is pasted or dropped, so a value that resolves after the page loads is current. The editor adds `file` to it. |
| `size` | string | - | Label size forwarded to the Label block. Enum: `small`, `middle`, `large`. |
| `starterKit` | object | - | Options forwarded to TipTap StarterKit (https://tiptap.dev/docs/editor/extensions/functionality/starterkit). Use this to disable bundled extensions (e.g. {heading: false, codeBlock: false}). |
| `table` | object | - | Table extension settings. |
| `table.disabled` | boolean | `false` | Disable the Table extension and its row/header/cell nodes. |
| `table.resizable` | boolean | `true` | Allow column resizing with a drag handle. |
| `title` | string | - | Label title shown above the editor. |

| Event | Event Data | Description |
| --- | --- | --- |
| `onChange` | \- | Trigger action when the editor content is changed. |

No CSS keys defined.

No slots defined.
