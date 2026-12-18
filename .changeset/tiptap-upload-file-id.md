---
'@lowdefy/blocks-tiptap': minor
'@lowdefy/docs-content': patch
---

feat(blocks-tiptap): Tiptap editors report finished uploads and store files by id

`TiptapInput` and `TiptapMentionInput` had no way to tell an app that a pasted or dropped image had finished uploading, and always stored a copy of the upload widget's state (`bucket`, `key`, `name`, `size`, `type`, `status`, `lastModified`, `url`) in `fileList`. An app that writes a record per file when the upload is signed could not confirm the upload, and the stored copy drifted from its record.

Both editors now fire `onUpload` once per file, after it has uploaded and just before the image is inserted, with `_event.file` as `{ id, key, bucket, name, type, size }`. A failed upload, or an editor closed before the image could be inserted, does not fire it, and if its actions fail the image is not inserted. When the upload policy returns an `id` (the app's file record), `imageSrc` receives it as `{ id, key, bucket, name, type }`, so an app can save a link such as `/api/endpoints/files/file/<id>`, and the `fileList` entry is `{ file_id, url }` instead of the upload's details. Without an `id`, both editors store what they did before.
