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
