
### On the S3 upload blocks

The S3 upload blocks wrap the provider-neutral upload blocks and take the same `uploadPolicyEndpointId` and `uploadPolicyPayload`. On them, set one of `s3PostPolicyRequestId` or `uploadPolicyEndpointId`; `uploadPolicyEndpointId` wins over `s3PostPolicyRequestId`. The example above uses `Upload`, which behaves the same.
