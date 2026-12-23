# WebSockets

Lowdefy websockets add realtime updates to your app — live dashboards, notifications, and chat — without polling and without running a separate socket service. Channels are defined at the root of your Lowdefy configuration, pages subscribe to them, and the same Lowdefy server that serves your pages pushes messages to the browser over a single WebSocket connection.

Websockets work identically on a self-hosted Node.js server and on Vercel, where Fluid compute now accepts WebSocket connections natively — one deployment, no extra infrastructure, no token wiring. Authentication uses your app's existing session: the connection is authorized with the same user roles as [API endpoints](/api-endpoints).

## Quick Start

A channel and a page subscription — this page shows a live tick counter:

```yaml
lowdefy: 7.4.0

websockets:
  - id: ticker
    type: Interval
    properties:
      ms: 1000

pages:
  - id: dashboard
    type: PageHeaderMenu
    subscriptions:
      - websocketId: ticker
    blocks:
      - id: ticks
        type: Html
        properties:
          html:
            _string.concat:
              - 'Ticks: '
              - _websocket: ticker.lastMessage.tick
```

When the page loads, the client opens a websocket connection, subscribes to `ticker`, and the block re-renders as messages arrive. When the user navigates away, the subscription ends and the channel's server source stops.

## How WebSockets Work

1. A page with `subscriptions` mounts. The client opens one shared WebSocket connection to the Lowdefy server (lazily — apps without websockets never connect).
2. For each subscription, the client evaluates the subscription `payload` (client-side operators like `_state`) and sends a subscribe frame.
3. The server authorizes the subscription against the channel's `auth` config and, when the websocket has a `check`, calls the check endpoint as the subscriber. It then evaluates the websocket `properties` server-side — `_payload` reads the subscription payload and `_user` reads the subscriber's session, so a channel can be user-specific.
4. Subscribers whose evaluated properties are identical share one running source on the server. The first subscriber starts it; the last one to leave stops it.
5. Messages from the source are pushed to all subscribers, update the channel state read by the [`_websocket`](/websocket-subscriptions) operator, and fire the subscription's `onMessage` event.
6. If the source fails, for example during a database outage, the server restarts it for as long as the channel has subscribers, up to once a minute. Subscribers get an `onError` for each failed start, and `onSubscribe` when the source is listening again, so the page can refetch what it missed. See [When the Source Fails](/websocket-subscriptions#when-the-source-fails).

If the connection drops — a deploy, a network blip, or a serverless function reaching its time limit — the client reconnects with backoff and resubscribes automatically. Channel state on the page is preserved across reconnects. On Vercel the server closes each connection 5 seconds before the function's `maxDuration`, so the client reconnects at once instead of noticing the dead connection about 10 seconds late.

### Hidden Tabs

While a tab is open, its connection keeps the server busy: on Vercel the function runs, and is billed, for as long as any tab is connected. So when a page has been hidden for 3 minutes, because its tab is in the background, its window is minimised or fully covered, or a phone app is not in front, the client closes the connection. It reconnects and resubscribes as soon as the page is shown again. Messages sent in between are not delivered, so [refetch in `onSubscribe`](/websocket-subscriptions#hidden-tabs). A page that must hear messages while hidden, to raise a notification for example, sets `client.pauseWhenHidden: false` on that subscription.

## Websocket Definition

Websockets are defined in the top-level `websockets` array:

- `id: string`: __Required__ - A unique identifier for the channel.
- `type: string`: __Required__ - The websocket type. `Channel` and `Interval` ship with Lowdefy; connection plugins provide types like [`MongoDBChangeStream`](/MongoDB).
- `connectionId: string`: The `id` of a [connection](/connections) for connection-backed types.
- `properties: object`: Settings for the type. __Operators are evaluated server-side per subscription__ — `_secret`, `_user`, and `_payload` are available.
- `check: object`: An [API endpoint](/api-endpoints) that decides whether this caller may hear, or publish to, the channel. It runs on every subscribe and publish, and once a minute while a subscription stays open. See [Securing Channels](#securing-channels).
  - `endpointId: string`: __Required__ - The `Api` or `InternalApi` endpoint to call. The build fails when the app has no endpoint with this id.
  - `payload: object`: The payload sent to the endpoint, evaluated server-side with `_payload`, `_user` and `_secret`. Defaults to the subscription payload.

###### A user-specific channel:
```yaml
websockets:
  - id: my_feed
    type: MongoDBChangeStream
    connectionId: mongodb
    properties:
      pipeline:
        - $match:
            fullDocument.owner_id:
              _user: id
            fullDocument.category:
              _payload: category
```

Because `properties` evaluate per subscription, two users subscribing to `my_feed` get two independent server sources — but a thousand subscribers to a channel with static properties share just one.

A [module](/module-authoring) can ship websockets in its manifest's `websockets:` section. Their ids are scoped to the module entry (`support/thread-messages`), module pages subscribe with [`_module.websocketId`](/_module), and `auth.websockets` rules match the scoped ids (for example `support/**`). When the app has auth, a module websocket needs a signed-in caller unless the module's manifest or an app `auth.websockets.public` rule makes it public.

## Core Types

- `Channel` — a pure pub/sub relay. Clients publish messages with the [`Publish`](/websocket-publish) action and the server broadcasts them to all subscribers. Set `properties.publish: true` to allow publishing.
- `Interval` — emits `{ tick, at }` every `properties.ms` milliseconds (default 1000, minimum 100). Useful for examples and testing.

## Securing Channels

Channel access follows the same pattern as [protected API endpoints](/api-endpoints). Configure `auth.websockets` with `public`, `protected`, and `roles` lists:

```yaml
auth:
  websockets:
    roles:
      admin:
        - admin_feed # only users with the admin role may subscribe
    public:
      - ticker # everyone else requires a session
```

Unauthorized subscriptions receive the same response as subscriptions to channels that do not exist.

An open connection follows the session. The server checks the caller again on every subscribe and at least once a minute. When the user signs out, the session ends, the membership is removed, the roles change or the user switches organization, the server closes the connection and the client reconnects straight away as the current caller. Subscriptions the current caller may not hold fail as they would on a freshly loaded page.

### Checking access to a record

Roles decide who may hear a channel at all. A channel whose payload names a record, such as the events on one ticket, also needs to know whether this subscriber may see that ticket. A pipeline filter can not answer that, since it only sees the change event, so give the websocket a `check`: an endpoint that answers from your own data.

```yaml
api:
  - id: can-view-ticket
    type: InternalApi
    routine:
      - id: ticket
        type: MongoDBFindOne
        connectionId: tickets
        properties:
          query:
            _id:
              _payload: ticket_id
            $or:
              - author_id:
                  _user: id
              - subscriber_ids:
                  _user: id
      - :return:
          _ne:
            - _step: ticket
            - null

websockets:
  - id: ticket_events
    type: MongoDBChangeStream
    connectionId: events
    check:
      endpointId: can-view-ticket
      payload:
        ticket_id:
          _payload: ticket_id
    properties:
      pipeline:
        - $match:
            fullDocument.ticket_id:
              _payload: ticket_id
```

- The endpoint runs as the subscriber, with the same `_user`, roles and organization as a request from that session.
- Only a return value of exactly `true` lets the subscription continue. Any other value, an error, or an endpoint the subscriber may not call refuses it with the same response as a channel that does not exist. An error in the check or the endpoint is also logged.
- The check runs on every subscribe: the first one, the resubscribe after a reconnect, and a [`Subscribe`](/websocket-publish) with a new payload. It runs again at least once a minute while a subscription stays open, so revoking access ends a running subscription within a minute: the subscription gets the refusal as an error and no further messages. Each open subscription calls the endpoint once a minute, so keep the check cheap.
- The check is not part of the channel identity. Subscribers whose evaluated `properties` match still share one running source, and each is checked on their own.
- A publish is checked too, with an empty payload, since a publish evaluates the websocket `properties` without one. A check that reads the payload therefore refuses every publish, and a check that does not, such as membership of a group, decides who may publish as well as who may hear.
- A module websocket names its own endpoint with [`_module.endpointId`](/_module).

## What's Next

- [Page Subscriptions](/websocket-subscriptions) — Subscribe pages to channels, handle messages with events, and read channel state with `_websocket`.
- [Publish and Actions](/websocket-publish) — Client publishing, the `Publish`, `Subscribe` and `Unsubscribe` actions, and deployment notes.
