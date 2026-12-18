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
