---
'@lowdefy/plugin-gcp': major
---

fix(deps): Update @google-cloud/storage to 9.0.0

The `GoogleCloudStorageBucket` connection now uses version 9 of the Google Cloud Storage client, up
from 7.21. Connection and request properties, and the results of `GcsGetObject`, `GcsPutObject`,
`GcsSignedGetUrl` and `GcsSignedPostPolicy`, are unchanged.

A request that Google Cloud Storage refuses, such as a missing object or a service account without
access, now fails with a `GaxiosError` instead of an `ApiError`. The error still carries the HTTP
status as `code` and the message Google Cloud Storage sent, like `No such object: my-bucket/report.pdf`.
When Google Cloud Storage sends more than one error, the message is now its main message instead of
`Multiple errors occurred during the request` followed by a numbered list.

With `client_email` and `private_key` set on the connection, the server now logs a notice from
google-auth-library that the `credentials` option is deprecated, once per set of credentials. It needs
no action: signed URLs and upload policies need those credentials. The connection now reuses one
storage client for each set of connection properties instead of creating one for every request.
