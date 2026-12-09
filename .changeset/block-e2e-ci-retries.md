---
'@lowdefy/block-dev-e2e': patch
---

chore(block-dev-e2e): Retry a failed block e2e test in CI

When `CI` is set, a failed test runs up to two more times, so one test timing out on a slow runner does not fail the run. Locally a test runs once.
