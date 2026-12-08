---
'@lowdefy/journey-headless': patch
---

fix(journey-headless): Headless pages have window.history, and a nested `urlQuery` reaches `_url_query`

A page whose action calls `window.history.replaceState` or `pushState`, such as a plugin that keeps a list's filter in the URL, no longer fails every headless journey on it. The call changes the URL the page reads with `_url_query` and the journey's history entry, without showing the page again, as in a browser. A journey's nested `urlQuery`, such as `filter: { month: 2099-12 }`, is written into the URL as the browser writes it, so `_url_query: filter.month` reads it headless too.
