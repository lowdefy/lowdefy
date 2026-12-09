---
'@lowdefy/server-dev': patch
'@lowdefy/docs-content': patch
---

fix(server-dev): Agent run tools run on a data set without the write opt-in, and no longer treat HTTP and mail requests as read-only

`lowdefy_run_endpoint` refused every call unless `cli.agentTools.allowWriteRequests` was set, even a call on a data set, which runs on its own throwaway database with outside services recorded rather than called. A run on a data set (`data`) now needs no opt-in, for `lowdefy_run_endpoint` and `lowdefy_run_request` alike.

`lowdefy_run_request` treated any request type declaring `checkWrite: false` as read-only. HTTP calls, mail sends and other requests to outside services declare that too, because their connection has no write switch to check, so an agent could send real requests without any opt-in. A request now counts as read-only only when it declares `checkRead: true` and not `checkWrite: true`, the rule the API already uses for read-only sessions. Other requests run on a data set or with the opt-in.
