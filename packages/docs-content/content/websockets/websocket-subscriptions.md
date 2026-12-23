# Page Subscriptions

Pages subscribe to websocket channels with the `subscriptions` key. The engine subscribes when the page mounts (unless the subscription sets `client.subscribeOnMount: false`) and unsubscribes when the user navigates away — no cleanup wiring needed.

## Subscription Definition

- `websocketId: string`: __Required__ - The id of a websocket defined in the top-level `websockets` array.
- `payload: object`: Client-side operators (`_state`, `_url_query`, `_global`) evaluated at subscribe time. The server reads these values with `_payload` in the websocket `properties`.
- `events: object`: Actions for `onMessage`, `onSubscribe` and `onError`.
- `client.maxMessages: number`: How many messages to retain in `messages` (default 100, oldest dropped first).
- `client.throttleRender: number`: Minimum milliseconds between renders while messages stream in (default 250, minimum 100).
- `client.pauseWhenHidden: boolean`: Close the connection when the page has been hidden for 3 minutes, and resubscribe when it is shown again (default `true`). Set `false` for a channel that must be heard while hidden. See [Hidden Tabs](#hidden-tabs).
- `client.subscribeOnMount: boolean`: Subscribe when the page mounts (default `true`). Set `false` to open the channel only with the [`Subscribe`](/websocket-publish) action.

## Reacting to Messages

The most common realtime pattern is prompting a data refresh — a source signals that something changed, and the page refetches its request:

```yaml
pages:
  - id: orders
    type: PageHeaderMenu
    requests:
      - id: get_orders
        type: MongoDBFind
        connectionId: mongodb
        properties:
          query: {}
    subscriptions:
      - websocketId: order_updates
        events:
          onMessage:
            - id: refetch
              type: Request
              params: get_orders
    blocks:
      - id: orders_table
        type: AgGridAlpine
        properties:
          rowData:
            _request: get_orders
```

`onMessage` fires once per render batch, not once per message — on a busy channel the batch holds every message since the last flush. The batch is available on the event:

```yaml
events:
  onMessage:
    - id: use_batch
      type: SetState
      params:
        latest_batch:
          _event: messages # array of message payloads in this batch
```

`onSubscribe` fires when the server acknowledges the subscription, again after an automatic reconnect (including the one when a [hidden tab](#hidden-tabs) is shown again), and again when the channel's source is back after an outage. `_event: resubscribed` says which: `false` when it answers the page's own subscribe (on mount, or a `Subscribe` action, including one with a new payload), and `true` after a reconnect or an outage, when the page was subscribed before the gap. A first subscribe that timed out on a dying connection and is acknowledged after the reconnect is `true`. `onError` fires with `_event: message` when the channel errors.

## When the Source Fails

A channel's source can fail while pages are subscribed, for example when the database is unreachable. The page stays subscribed and the server restarts the source for as long as anyone is subscribed: 1 second after the failure, then doubling up to once a minute.

- During the outage, each failed start sends the page an error: `onError` fires and `_websocket: <id>.error` holds the message. No messages arrive, and the source misses whatever changes in the meantime.
- When the source is listening again, `onSubscribe` fires, `error` returns to `null` and messages flow again.

So a page that refetches in `onSubscribe` as well as in `onMessage` also catches up after an outage and after a reconnect. Skip the refetch when `resubscribed` is `false`: the page has just loaded its data itself.

```yaml
subscriptions:
  - websocketId: order_updates
    events:
      onSubscribe:
        - id: refetch
          type: Request
          skip:
            _not:
              _event: resubscribed
          params: get_orders
      onMessage:
        - id: refetch
          type: Request
          params: get_orders
```

The server reports the outage's first failure as an error, to the log and Sentry, and each further failed restart as a warning.

## Hidden Tabs

A page that has been hidden for 3 minutes closes its connection, since an open connection keeps a serverless function running. Hidden means the tab is in the background, the window is minimised or fully covered, or a phone app is not in front. A window that is still on screen but has lost focus is not hidden.

- While paused, no messages arrive and `_websocket: <id>.connected` is `false`. `onError` does not fire. The messages already received stay on the page.
- When the page is shown again, the client reconnects at once and resubscribes every channel. `onSubscribe` fires with `_event: resubscribed` set to `true`. Messages sent while the page was paused are not delivered, so refetch there, as in the [example above](#when-the-source-fails).
- A [`Publish`](/websocket-publish) or `Subscribe` action that runs while the page is paused reconnects first, so it works as usual. The page pauses again 3 minutes later. A publish that is waiting for its answer is never cut off by a pause.

If the page already refetches in its `onVisible` event, a page that was paused refetches twice when it is shown, once for each event. Keep the `onSubscribe` refetch: it runs after the channel is listening, so nothing falls in the gap.

Set `client.pauseWhenHidden: false` when `onMessage` must run while nobody is looking at the page, for example to raise a desktop notification, play a sound or count unread messages in the tab title:

```yaml
subscriptions:
  - websocketId: my_notifications
    client:
      pauseWhenHidden: false
```

All channels on a page share one connection, so one subscription with `pauseWhenHidden: false` keeps every channel on that page connected, for as long as the tab is open. On Vercel that is function time for every hidden tab, so set it only where it is needed.

## Reading Channel State with `_websocket`

The `_websocket` operator reads the channel's client state anywhere on the page:

```yaml
_websocket: ticker.connected # boolean — subscription is live
_websocket: ticker.messages # array — retained payloads, newest last
_websocket: ticker.lastMessage # the most recent message payload
_websocket: ticker.lastMessage.tick # dot paths into the payload
_websocket: ticker.messageCount # total received this page visit (not capped)
_websocket: ticker.error # last error, null when healthy
```

Unlike `_request`, there is no invocation history — a subscription is continuous. State resets when the page unmounts.

## Subscription Payloads

The subscription `payload` parameterizes the channel per subscriber. Client operators are evaluated when the subscription starts:

```yaml
pages:
  - id: activity
    type: PageHeaderMenu
    subscriptions:
      - websocketId: activity_feed
        payload:
          project_id:
            _url_query: project_id
```

```yaml
websockets:
  - id: activity_feed
    type: MongoDBChangeStream
    connectionId: mongodb
    properties:
      pipeline:
        - $match:
            fullDocument.project_id:
              _payload: project_id
            fullDocument.owner_id:
              _user: id
```

The payload is evaluated once, at subscribe time. To subscribe with new values — say a changed filter — run [`Subscribe`](/websocket-publish) again: with a changed payload it replaces the open channel, and the channel state starts empty.

## Subscribing on Demand

A subscription with `client.subscribeOnMount: false` is declared on the page but opens only when a [`Subscribe`](/websocket-publish) action runs, and [`Unsubscribe`](/websocket-publish) closes it. Use it for a channel the page needs only some of the time, such as a chat panel that holds a change stream only while it is open:

```yaml
subscriptions:
  - websocketId: thread_messages
    payload:
      ticket_id:
        _state: ticket_id
    client:
      subscribeOnMount: false
blocks:
  - id: open_thread
    type: Button
    events:
      onClick:
        - id: set_ticket
          type: SetState
          params:
            ticket_id: T-1
        - id: subscribe
          type: Subscribe
          params: thread_messages # payload evaluates now, with ticket_id T-1
  - id: close_thread
    type: Button
    events:
      onClick:
        - id: unsubscribe
          type: Unsubscribe
          params: thread_messages
```

Until it is subscribed, the channel's `_websocket` state reads as not connected with no messages. The page still closes it when it unmounts.
