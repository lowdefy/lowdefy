---
'@lowdefy/server-dev': patch
'@lowdefy/docs-content': patch
'@lowdefy/test-utils': patch
---

fix(server-dev): Agent run tools run on a data set without the write opt-in, and no longer treat HTTP and mail requests as read-only

`lowdefy_run_endpoint` refused every call unless `cli.agentTools.allowWriteRequests` was set, even a call on a data set, which runs on its own throwaway database with outside services recorded rather than called. A run on a data set (`data`) now needs no opt-in, for `lowdefy_run_endpoint` and `lowdefy_run_request` alike.

An agent no longer reaches its real model provider or MCP servers under a data set. Its requests were already recorded, but building the agent's model client or MCP config went straight to the service, so a routine with a `CallAgent` step made real LLM and MCP calls on a data set, in a journey or through `lowdefy_run_endpoint`. Building one from an outside-service connection now fails with an error naming the connection type and data set.

`lowdefy_run_request` treated any request type declaring `checkWrite: false` as read-only. HTTP calls, mail sends and other requests to outside services declare that too, because their connection has no write switch to check, so an agent could send real requests without any opt-in. A request now counts as read-only only when it declares `checkRead: true` and not `checkWrite: true`, the rule the API already uses for read-only sessions. Other requests run on a data set or with the opt-in.
