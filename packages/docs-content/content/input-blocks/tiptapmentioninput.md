# TiptapMentionInput

Rich-text editor with @-mention support. Same feature set as TiptapInput, plus a mention dropdown populated from a static options list or a request. Mention options can be marked as groups (roles, teams, queues) to render under their own menu section, as distinctly coloured chips, and with a hover popover listing the group's current members. Set `imageSrc` to save pasted images at a stable app URL such as a [link endpoint](/api#link-endpoints). `onUpload` fires once per uploaded image, and an upload policy that returns a file record's `id` has the editor store `{ file_id, url }`. See the guide below.

## Group mentions

Beyond the flat mention list, `TiptapMentionInput` can treat some mention options as **groups** — an app-defined kind such as a role, a team, a queue, or a saved segment. A group mention:

- sits under its own heading in the suggestion menu (`tag.section`),
- renders as a distinctly coloured chip (`tag.color`), and
- shows the group's current members in a hover popover in the live editor (`mentions.groupMembers`).

The block hardcodes no group. Your app decides which groups exist, what they are called, how they are coloured, and who belongs to them — the block only reflects that data onto the chip and the menu.

### Presentation lives on `tag`, storage lives on `value`

Each mention option is an object of the form `{ label, value, tag }`:

- `label` — the text matched against what the author types (unchanged).
- `value` — the **opaque payload** stored on the mention node and emitted in the block's `mentions` value. Its shape is entirely yours; the block never reads it for presentation.
- `tag` — the presentation fields the block reads to render the chip and menu.

All group behaviour is driven from `tag`, never from `value`. This keeps `value` free to hold whatever your app needs to expand the mention later (a role slug, a queue id, a segment query), while the block stays a pure presentation layer.

The `tag` fields are not listed in the properties table above, because `options` has no per-item schema. They are:

| Field         | Purpose                                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------- |
| `tag.title`   | Chip text — `@Finance` renders from `tag.title: Finance`. Falls back to `label`.                                    |
| `tag.section` | Menu heading this option sits under. Options without a section render flat, with no heading.                        |
| `tag.group`   | Marks this option a **group** chip. An opaque, app-defined string — it becomes the chip class, the `data-mention-group` attribute, and the hover lookup key. |
| `tag.color`   | Chip colour for this option (any CSS colour). Inlined on the chip, so it travels with the saved HTML.                |

An individual-person option simply omits `section`, `group`, and `color`, and renders exactly as before.

Sections and groups are **orthogonal**: a section is a menu heading, a group is a chip identity. You may put several group options under one "Roles" section, give each group its own section, or use sections purely to group people with no group chips at all.

### `mentions.limit`

`limit` (integer, default `5`) caps how many suggestions the menu shows. When at least one visible option declares a `tag.section`, the cap is applied **per section**, so a large "People" section can't crowd every "Roles" option out of the list. When no option declares a section, the same limit caps the flat list, matching the pre-group behaviour.

### Group chip colour

A group chip's colour comes from `tag.color` on the option — any CSS colour string:

```yaml
options:
  - label: Finance
    value: { role: finance-admin }
    tag: { section: Roles, group: finance, color: '#722ed1' }
  - label: Developers
    value: { role: developer }
    tag: { section: Roles, group: devs, color: '#13c2c2' }
```

The colour is written as an inline `style` on the chip, so it travels with the saved HTML — a group chip looks right anywhere the stored content is rendered, with no per-app stylesheet. Because `tag.color` rides on the selected option, it is always current even when options load from a request. If you prefer to control colour from CSS instead, omit `tag.color` and target `.tiptap-mention-group[data-mention-group="finance"]` in your own stylesheet.

### `mentions.groupMembers` — may be async

`groupMembers` is a `{ '<group>': [{ name, email }] }` map. Hovering a group chip in the **live editor** shows a popover listing that group's current members:

```yaml
mentions:
  groupMembers:
    finance:
      - { name: Jane Doe, email: jane@example.com }
    devs:
      - { name: Ada Lovelace, email: ada@example.com }
```

`groupMembers` **may be loaded from a request** — it is read live, at hover time, so it does not need to be present when the block mounts. (This is the one piece of group data read on each hover rather than captured up front.)

Hover is scoped to the live editor only. If the group has no entry in `groupMembers`, no popover shows.

### `getHref` — nullish renders a `<span>`

`getHref` is an optional `_function` that receives the selected option and returns an href. Its **return value** decides the element:

- a non-nullish return renders the mention as an `<a>`;
- a nullish return (`null`/`undefined`) renders a plain `<span>`.

Return `null` for group options — a group has no profile page — and a URL for people.

> Return `null` or `undefined`, **not** an empty string. `''` is not nullish, so `getHref` returning `''` still renders `<a href="">`.

### Emitted chip markup

A group chip renders as:

```html
<span class="tiptap-mention tiptap-mention-group" data-mention-group="finance" style="color: #722ed1">@Finance</span>
```

(or an `<a>` with the same classes and attributes when `getHref` returns a link). The colour is inlined via `style`, and the group key is exposed as `data-mention-group`. An app that renders saved comment HTML elsewhere — a comment timeline, a notification email — can style these chips or attach its own hover behaviour by targeting the `data-mention-group` attribute. The block's own hover popover is live-editor-only, so any hover on saved content is the app's to build against the same attribute.

### Worked example

A mixed `options` array — people alongside group options carrying `tag.section`, `tag.group`, and `tag.color` — a `groupMembers` map, and a `getHref` that returns a link for people and nothing for groups:

```yaml
- id: comment
  type: TiptapMentionInput
  properties:
    mentions:
      char: '@'
      limit: 8 # per-section result cap
      # people carry value.href → <a>; groups omit it → nullish → <span>
      getHref:
        _function:
          __args: 0.value.href
      options:
        - label: Jane Doe # person — no tag.group, links to a profile
          value:
            contact_id: c_001
            href: '/contacts?_id=c_001'
          tag:
            section: People
        - label: Ada Lovelace
          value:
            contact_id: c_002
            href: '/contacts?_id=c_002'
          tag:
            section: People
        - label: Finance # group — no href, coloured chip, hover members
          value:
            type: role
            role: finance-admin
          tag:
            section: Roles
            group: finance
            color: '#722ed1'
        - label: Developers
          value:
            type: role
            role: developers
          tag:
            section: Roles
            group: devs
            color: '#13c2c2'
      groupMembers: # shown on chip hover in the live editor; may come from a request
        finance:
          - { name: Jane Doe, email: jane@example.com }
        devs:
          - { name: Ada Lovelace, email: ada@example.com }
```

`options` and `groupMembers` are typically populated from requests (`_request: mention_options`, `_request: group_members`). How that data is built, and how the stored `value` is later expanded to notification recipients, are entirely app-side — the block only records the mention. If a group's colour is itself dynamic, it rides safely on `tag.color` because that value is stored on the selected option.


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


## Keeping a record of each pasted image

An app that keeps a record per file can have the editor store a reference to that record instead of a copy of the upload's details. Three parts work together:

- An upload endpoint (`uploadPolicyEndpointId`) writes a record marked `pending`, signs the upload, and returns the policy with the record's `id`.
- `imageSrc` receives that `id` and saves an app link built from it.
- `onUpload` fires once per file, after it has uploaded and just before the image is inserted. `_event.file` is `{ id, key, bucket, name, type, size }`. Call an endpoint from it to mark the record uploaded. If its actions fail, the image is not inserted.

When the upload policy returns an `id`, the `fileList` entry in the editor's value is `{ file_id, url }`. Without an `id`, `imageSrc` receives `{ key, bucket, name, type }` and the entry keeps the upload's details as before. A failed upload, or an editor closed before the image could be inserted, does not trigger `onUpload` and inserts nothing, so a record left `pending` is one no content refers to.

```yaml
id: notes
type: TiptapInput
properties:
  uploadPolicyEndpointId: files/sign-upload
  uploadPolicyPayload:
    ticket_id:
      _state: ticket._id
  imageSrc:
    _function:
      __string.concat:
        - /api/endpoints/files/file/
        - __args: 0.id
events:
  onUpload:
    - id: confirm_upload
      type: CallAPI
      params:
        endpointId: files/confirm-upload
        payload:
          file_id:
            _event: file.id
```

The upload endpoint receives the payload with the chosen `file` added, and returns the policy with the record's `id`:

```yaml
id: files/sign-upload
type: Api
routine:
  - :set_state:
      file_id:
        _uuid: true
  - id: record
    type: MongoDBInsertOne
    connectionId: files
    properties:
      doc:
        _id:
          _state: file_id
        ticket_id:
          _payload: ticket_id
        name:
          _payload: file.name
        type:
          _payload: file.type
        size:
          _payload: file.size
        status: pending
        created_by:
          _user: id
  - id: policy
    type: AwsS3PresignedPostPolicy
    connectionId: files_bucket
    properties:
      key:
        _string.concat:
          - files/
          - _state: file_id
      expires: 300
  - :return:
      _object.assign:
        - _step: policy
        - id:
            _state: file_id
```

The confirm endpoint marks the record uploaded, only for the person who signed it:

```yaml
id: files/confirm-upload
type: Api
routine:
  - id: confirm
    type: MongoDBUpdateOne
    connectionId: files
    properties:
      filter:
        _id:
          _payload: file_id
        created_by:
          _user: id
        status: pending
      update:
        $set:
          status: uploaded
```

`files/file` is a [link endpoint](/api#link-endpoints) that reads the record by the `id` in its path, checks the caller may see it, and redirects to a presigned URL for its key. The editor shows a pasted image from the chosen file until the content is saved, so the link may answer only once the record is attached.

```yaml
- id: tiptap_mention_default
  type: TiptapMentionInput
  properties:
    title: Ticket note
    placeholder: Type @ to mention someone.
    mentions:
      options:
        - label: Alice
          value:
            _id: user_1
            name: Alice
        - label: Bob
          value:
            _id: user_2
            name: Bob
        - label: Carol
          value:
            _id: user_3
            name: Carol
```

```yaml
- id: tiptap_mention_prepopulated
  type: TiptapMentionInput
  events:
    onMount:
      - id: tiptap_mention_prepopulated_set
        type: SetState
        params:
          tiptap_mention_prepopulated:
            html: >
              <p>Thanks <span class="tiptap-mention">@Alice</span> for the
              review. Assigning follow-up to <span
              class="tiptap-mention">@Bob</span>.</p>
  properties:
    title: Ticket summary
    mentions:
      options:
        - label: Alice
          value:
            _id: user_1
        - label: Bob
          value:
            _id: user_2
```

```yaml
- id: tiptap_mention_hashtags
  type: TiptapMentionInput
  properties:
    title: Tag the ticket
    placeholder: "Type # to add a tag."
    mentions:
      char: "#"
      allowSpaces: false
      options:
        - label: bug
          value:
            _id: tag_bug
        - label: feature
          value:
            _id: tag_feature
        - label: needs-triage
          value:
            _id: tag_triage
```

```yaml
- id: tiptap_mention_links
  type: TiptapMentionInput
  properties:
    title: Link mentions to profile pages
    placeholder: Type @ — selections render as <a>.
    mentions:
      options:
        - label: Alice
          value:
            _id: user_1
        - label: Bob
          value:
            _id: user_2
      getHref:
        _function:
          __string.concat:
            - /users/
            - __args: 0.value._id
```

```yaml
- id: tiptap_mention_autosize
  type: TiptapMentionInput
  properties:
    title: Grows between 2 and 5 rows
    placeholder: Type @ to mention. Scrolls past 5 rows.
    autoSize:
      minRows: 2
      maxRows: 5
    mentions:
      options:
        - label: Alice
          value:
            _id: user_1
        - label: Bob
          value:
            _id: user_2
```

```yaml
- id: tiptap_mention_validation
  type: TiptapMentionInput
  required: true
  properties:
    title: Mention a teammate (required)
    placeholder: Type @ and pick someone, then click Validate.
    rows: 3
    mentions:
      options:
        - label: Alice
          value:
            _id: user_1
        - label: Bob
          value:
            _id: user_2
  validate:
    - status: error
      message: Please mention at least one teammate.
      pass:
        _gt:
          - _string.length:
              _state: tiptap_mention_validation.text
          - 0
- id: tiptap_mention_validation_button
  type: Button
  properties:
    title: Validate
  events:
    onClick:
      - id: tiptap_mention_validation_run
        type: Validate
        params:
          - tiptap_mention_validation
```

```yaml
- id: tiptap_mention_disabled
  type: TiptapMentionInput
  events:
    onMount:
      - id: tiptap_mention_disabled_set
        type: SetState
        params:
          tiptap_mention_disabled:
            html: '<p>Mentions render inline: <span
              class="tiptap-mention">@Alice</span>.</p>'
  properties:
    title: Read only
    disabled: true
```

```yaml
- id: tiptap_mention_sectioned
  type: TiptapMentionInput
  properties:
    title: Mention people or roles
    placeholder: Type @ — options are grouped, each section capped at 3.
    mentions:
      limit: 3
      options:
        - label: Alice
          value:
            _id: user_1
          tag:
            section: People
        - label: Bob
          value:
            _id: user_2
          tag:
            section: People
        - label: Carol
          value:
            _id: user_3
          tag:
            section: People
        - label: Dave
          value:
            _id: user_4
          tag:
            section: People
        - label: Finance
          value:
            _id: role_finance
          tag:
            section: Roles
        - label: Developers
          value:
            _id: role_devs
          tag:
            section: Roles
```

```yaml
- id: tiptap_mention_groups
  type: TiptapMentionInput
  properties:
    title: Mention people or groups
    placeholder: Type @ — groups render as coloured chips, people as links.
    mentions:
      groupMembers:
        finance:
          - name: Jane Doe
            email: jane@example.com
          - name: John Smith
            email: john@example.com
        devs:
          - name: Ada Lovelace
            email: ada@example.com
          - name: Alan Turing
            email: alan@example.com
      getHref:
        _function:
          __args: 0.value.href
      options:
        - label: Alice
          value:
            name: Alice
            href: /contacts?_id=user_1
          tag:
            section: People
        - label: Bob
          value:
            name: Bob
            href: /contacts?_id=user_2
          tag:
            section: People
        - label: Finance
          value:
            role: finance-admin
          tag:
            section: Roles
            group: finance
            color: "#722ed1"
        - label: Developers
          value:
            role: developer
          tag:
            section: Roles
            group: devs
            color: "#13c2c2"
```

```yaml
- id: tiptap_mention_minimal
  type: TiptapMentionInput
  properties:
    title: Chat-style
    placeholder: Type @ to mention.
    image:
      disabled: true
    table:
      disabled: true
    highlight:
      disabled: true
    mentions:
      options:
        - label: Alice
          value:
            _id: user_1
        - label: Bob
          value:
            _id: user_2
```

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `allowedMimeTypes` | array | - | Mime-types accepted by the drag/drop and paste file handler. Defaults to common image types. Only used when uploadPolicyRequestId is set. |
| `autoSize` | boolean \| object | - | Either a boolean (true to auto-grow without a cap) or an object with minRows/maxRows. Ignored when `rows` is set. |
| `autoSize.minRows` | integer | - |  |
| `autoSize.maxRows` | integer | - |  |
| `bordered` | boolean | `true` | Whether the editor renders with a border. |
| `disabled` | boolean | `false` | Render the editor as read-only. |
| `highlight` | object | - | Text highlight extension settings. |
| `highlight.disabled` | boolean | `false` |  |
| `highlight.multicolor` | boolean | `true` |  |
| `image` | object | - | Image extension settings. |
| `image.disabled` | boolean | `false` |  |
| `image.maxWidth` | string | `"80%"` |  |
| `image.zoom` | number | `0.6` |  |
| `inputStyle` | object | - | Inline style applied to the editable area of the editor. |
| `label` | object | - | Label configuration forwarded to the Lowdefy Label block. |
| `link` | object | - | Link extension settings. |
| `link.disabled` | boolean | `false` |  |
| `link.autolink` | boolean | `true` |  |
| `link.linkOnPaste` | boolean | `true` |  |
| `link.openOnClick` | boolean | `true` |  |
| `link.defaultProtocol` | string | `"https"` |  |
| `mentions` | object | - | Configure the set of mention targets and how they render. |
| `mentions.char` | string | `"@"` | Trigger character that opens the mention dropdown. Change to "#" for hashtags, etc. |
| `mentions.allowSpaces` | boolean | `true` | Allow spaces inside a mention query before it is committed. |
| `mentions.options` | array | - | Array of mention items. Each item may be a string, or an object with a "label" (matched against user input) and a "value" (stored on the node). |
| `mentions.getHref` | object | - | Optional _function that receives the selected mention option and returns an href. A non-nullish return renders the mention as an &lt;a>; a nullish return renders a plain &lt;span> (use this for options with no link, e.g. group mentions). |
| `mentions.limit` | integer | `5` | Maximum suggestions shown — per section when options declare sections, otherwise across the flat list. |
| `mentions.groupMembers` | object | - | Map of group key → array of { name, email } shown in a hover popover on that group's chips (live editor only). |
| `mentionsRequestId` | string | - | Id of a request used to populate mention options. When set, the block registers a __getTipTapMentions event that calls that request. |
| `placeholder` | string | - | Placeholder shown when the editor is empty. |
| `rows` | integer | - | Fix the editor height to exactly this many rows. Takes precedence over autoSize. |
| `imageSrc` | object | - | Optional _function that receives { id, key, bucket, name, type } of an uploaded image and returns the src saved for it, typically a stable app URL such as a link endpoint (/api/endpoints/&lt;endpointId>/&lt;key>, or /api/endpoints/&lt;endpointId>/&lt;id> when the upload policy returns the id of the app's file record) that redirects the signed-in caller to a fresh presigned URL, so the bucket can stay private. id is set only when the upload policy returned one; the fileList entry is then { file_id, url }. Takes precedence over downloadPolicyRequestId: when set, no download request runs. |
| `downloadPolicyRequestId` | string | - | Id of a download request (e.g. AwsS3PresignedGetObject) used to resolve the inserted image URL after upload. Inline images persist in saved content, so the request should set public: true (and the upload request the provider public-read acl) to return a stable, non-expiring URL. Ignored when imageSrc is set, which takes precedence. When neither is set, a legacy unsigned object URL is constructed from the upload response (S3-shaped, deprecated). |
| `s3PostPolicyRequestId` | string | - | Deprecated — use uploadPolicyRequestId instead. |
| `uploadPolicyRequestId` | string | - | Id of an upload-policy request (e.g. AwsS3PresignedPostPolicy, GcsSignedPostPolicy, AzureBlobUploadSas). When set, images dragged or pasted into the editor are uploaded via that request. uploadPolicyEndpointId wins over this. |
| `uploadPolicyEndpointId` | string | - | Id of an API endpoint that returns the upload policy. When set, images dragged or pasted into the editor are uploaded through it: the editor calls it with `{ ...uploadPolicyPayload, file: { name, lastModified, size, type, uid } }`, and its `:return` is the same descriptor an upload-policy request returns, `{ method, url, key, bucket, fields \| headers }`, whose `key` imageSrc receives. Its routine can check who is asking and write a record of the file before it signs the upload. When the endpoint refuses (a `:reject` or an error), nothing is uploaded or inserted and the endpoint's message shows. Set at most one of uploadPolicyEndpointId or uploadPolicyRequestId; uploadPolicyEndpointId wins. |
| `uploadPolicyPayload` | object | - | Sent to the uploadPolicyEndpointId endpoint with every image, such as the record the content is for. Read when the image is pasted or dropped, so a value that resolves after the page loads is current. The editor adds `file` to it. |
| `size` | string | - | Label size forwarded to the Label block. Enum: `small`, `middle`, `large`. |
| `starterKit` | object | - | Options forwarded to TipTap StarterKit. Use to disable bundled extensions (e.g. {heading: false}). |
| `table` | object | - | Table extension settings. |
| `table.disabled` | boolean | `false` |  |
| `table.resizable` | boolean | `true` |  |
| `title` | string | - | Label title shown above the editor. |

| Event | Event Data | Description |
| --- | --- | --- |
| `onChange` | \- | Trigger action when the editor content is changed. |
| `onUpload` | \- | Trigger action when a pasted or dropped image has uploaded, once per file, just before the image is inserted. _event.file is { id, key, bucket, name, type, size }, with id only when the upload policy returned one. A failed upload, or an editor closed before the image could be inserted, does not trigger it. If its actions fail, the image is not inserted. Use it to confirm the upload, such as calling an endpoint that marks the file record no longer pending. |

No CSS keys defined.

No slots defined.
