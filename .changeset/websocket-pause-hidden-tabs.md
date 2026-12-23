---
'@lowdefy/client-core': patch
'@lowdefy/engine': patch
'@lowdefy/build': patch
'@lowdefy/docs-content': patch
---

feat(client-core): Websockets disconnect while a tab is hidden

Every open tab held its websocket all day, including tabs in the background overnight. On Vercel an open connection keeps the function running and billed, so forgotten tabs were a large part of an app's function time.

A page that has been hidden for 3 minutes now closes its connection, and reconnects and resubscribes as soon as it is shown. `onSubscribe` fires then with `_event: resubscribed` set to `true`. Messages sent while the page was hidden are not delivered, so a page that shows live data should refetch in `onSubscribe`, as it already needed to after any reconnect. A publish waiting for its answer is not cut off, and a `Publish` or `Subscribe` action on a hidden page still works.

**Check pages that act on messages while hidden**, such as desktop notifications, sounds or an unread count in the tab title. Set `client.pauseWhenHidden: false` on those subscriptions to keep the page connected.
