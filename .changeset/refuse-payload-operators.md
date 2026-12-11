---
'@lowdefy/api': minor
'@lowdefy/build': minor
---

feat: Payloads from outside callers refuse keys that start with "$"

A page request, or an endpoint, ran with whatever payload its caller sent. Sending `{ id: { $ne: null } }` where the request reads `_payload: id` into a MongoDB filter matched the first record, and `$regex` or `$gt` walked the collection. URL query values are parsed as JSON, so a crafted link could make a signed-in user's own browser send such a payload.

Now every place a caller's own data becomes `_payload` refuses an object key that starts with `$`, at any depth, before any operator runs, with a 400 and one warning line: page requests, endpoint calls from a page, an API client or an MCP client, agent tool calls, link endpoints, websocket subscriptions and their check endpoints, an agent chat's `urlQuery`, `pathParams` and shared state, and a Dynamic block's `urlQuery`. The message names the request or endpoint and the path of the key, never its value. Payloads the app's own config builds on the server (`CallApi` steps, schedules, agent, MCP and auth hooks) and webhook bodies are not checked; a declared `payloadSchema` is still enforced on all of them.

A request, endpoint or agent that does receive MongoDB syntax opts out on itself with `payloadOperators`: `allow` for the whole payload (a query builder), or `{ allow: [paths] }` for named dot paths it stores and never uses as a query, such as `messages`. A path through an array applies to every element. A webhook endpoint cannot declare it. The page artifact the browser receives no longer carries `payloadOperators` or `payloadSchema`.
