---
'@lowdefy/api': patch
'@lowdefy/client': patch
'@lowdefy/client-core': patch
'@lowdefy/server': patch
'@lowdefy/server-dev': patch
'@lowdefy/server-e2e': patch
'@lowdefy/shell': patch
---

fix: calls from a tab on an earlier build run, and the tab moves onto the new build at its next page navigation

Until now a deploy refused every request and endpoint call from a page loaded
before it, and the tab reloaded onto the new build. The reload threw away
everything the page held: a production app lost completed phone interviews
whenever a release went out during working hours.

- A request or endpoint call from an earlier build now runs and returns its
  normal result. Each response names the server's build, and the tab moves onto
  it with a full page load at its next navigation to another page, not in the
  middle of an action.
- In the mobile shell, a newer build named by a response is synced (the root
  and changed pages) when the user next moves to another screen. A page that a
  mounted screen shows keeps its version until that screen is closed, so a
  form under another screen keeps what was entered.
- A call to a request or endpoint the new build no longer has is still refused
  (409, or 401 when signed out on an app with auth), and the tab reloads once
  onto the new build.
- Payload checks belong to the request or endpoint. An endpoint should validate
  the payload fields it relies on, with a `payloadSchema` or a `ValidateSchema`
  step, as it already must for webhooks and other callers that send no build.
  A payload from an earlier build that the `payloadSchema` refuses gets the
  same error as any page call, and the page keeps what the user entered.
- A breaking change to a request or endpoint that open pages call, such as a
  long form's submit, needs a planned release: stop the app, or release when
  nobody has the page open.
