---
'@lowdefy/blocks-files': minor
'@lowdefy/blocks-tiptap': minor
'@lowdefy/plugin-aws': minor
'@lowdefy/ajv': patch
---

feat: Upload blocks and Tiptap editors get their upload policy from an API endpoint

`Upload`, `UploadDragger`, `UploadPhoto`, the deprecated `S3UploadButton`, `S3UploadDragger` and `S3UploadPhoto`, `TiptapInput` and `TiptapMentionInput` take `uploadPolicyEndpointId`: the id of an API endpoint that returns the upload policy. An upload-policy request makes one connection call, so it can sign an upload but cannot also check who is asking or write a record of the file. An endpoint's routine can do all three, so an app can keep a server-written record of every file it stores.

When a file is chosen, or an image pasted, the block calls the endpoint with `{ ...uploadPolicyPayload, file: { name, lastModified, size, type, uid } }`. `uploadPolicyPayload` is read at that moment and sent as data. The endpoint's `:return` is the same descriptor a request returns, `{ method, url, key, bucket, fields | headers }`. When the endpoint refuses, with a `:reject` or an error, nothing is uploaded, the file leaves the list, the endpoint's message shows and `onError` receives it as `message`.

Set exactly one of `uploadPolicyEndpointId`, `uploadPolicyRequestId` or `emitFileContent` on the upload blocks; the build warns otherwise. Each block's meta now declares the `CallAPI` action and `_event` operator it registers, so a page that uses neither itself still loads them. Without `uploadPolicyEndpointId`, every block behaves as before.

A plugin schema's own `errorMessage` about a whole block, action or operator now reads `Block "Upload" must set exactly one of …` instead of naming a property "unknown".
