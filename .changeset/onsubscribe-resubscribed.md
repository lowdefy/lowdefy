---
'@lowdefy/client-core': patch
'@lowdefy/engine': patch
'@lowdefy/docs-content': patch
---

feat(client-core,engine): `onSubscribe` says whether it is a resubscribe

A page's `onSubscribe` fires for its own subscribe, after every reconnect and when a channel's source is back after an outage, but it could not tell these apart. A page that reloads in `onSubscribe` to catch up on what it missed had to skip the first one itself, with a flag in state that every page reset in `onMount`. `onSubscribe` now gets `_event: resubscribed`: `false` for the page's own subscribe (on mount or a `Subscribe` action, including one with a new payload), and `true` after a reconnect or an outage. Skip the reload when it is `false`, since the page has just loaded its data.
