---
'@lowdefy/test-utils': minor
'@lowdefy/node-utils': minor
'@lowdefy/server-dev': patch
'lowdefy': patch
'@lowdefy/docs-content': patch
---

feat(test-utils, node-utils): A journey stub's `fail` carries an error code and HTTP status

A routine that branches on what an outside service refused with, such as a 404 link, a 413 file or an S3 `NoSuchKey`, reads `_error: statusCode` or `_error: code` in its `:catch`. A stub's forced failure carried only a message, so a journey could not lead the routine down that branch. `fail` now also takes `{ message?, code?, statusCode? }`, and the forced error carries the code and status as the service's own error would:

```yaml
stubs:
  - requestId: fetch_link
    endpoint: copy_file
    fail: { statusCode: 404, code: NotFound }
```

A plain message still works. A failure given only a code or status fails with a message naming them. `session.fail()` in `@lowdefy/test-utils` takes `code` and `statusCode` too.
