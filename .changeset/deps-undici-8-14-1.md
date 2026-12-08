---
'@lowdefy/ai-utils': patch
'@lowdefy/node-utils': patch
'@lowdefy/plugin-aws': patch
---

fix(deps): Update undici to 8.14.1

Updates `undici`, which downloads files for AI file inputs and `AwsS3PutObject` copies from a URL
while refusing private addresses, from 8.12.4 to 8.14.1, a security release.
