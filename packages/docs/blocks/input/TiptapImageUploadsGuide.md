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
