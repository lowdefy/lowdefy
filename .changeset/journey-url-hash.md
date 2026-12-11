---
'lowdefy': patch
'@lowdefy/server-dev': patch
'@lowdefy/journey-headless': patch
'@lowdefy/node-utils': patch
'@lowdefy/docs-content': patch
---

feat(journeys): A journey can open a page with a URL fragment

A journey had no way to open a page whose URL carries a fragment, such as a magic-link landing page that reads `#token=` with `_url_hash`. Writing `goto: /magic-link#token=x` failed with "The app has no page", because a string `goto` is a page id, not a URL.

A journey, and a `goto` step's object form, now take `urlHash` beside `urlQuery`: `{ goto: { pageId: magic-link, urlHash: { token: abc } } }`. It is written into the fragment as a query string, which is how `_url_hash` reads it, in headless runs and in the browser. A string `goto`, or a journey's `pageId`, that starts with `/` or contains `?` or `#` is now refused with a message that shows the object form. The `lowdefy_run_journey` tool takes `urlHash` too, and a browser `goto` that changes only the fragment of the page on screen reloads it, so the page reads the new fragment on mount as it does headless.
