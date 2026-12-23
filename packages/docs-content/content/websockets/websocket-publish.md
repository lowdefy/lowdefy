# Publish and Actions

A `Channel` websocket relays messages between clients: any subscriber can publish, and the server broadcasts to everyone subscribed — including the sender. This powers chat, presence, and collaborative features with no extra services.

## A Minimal Chat

```yaml
lowdefy: 7.4.0

websockets:
  - id: team_chat
    type: Channel
    properties:
      publish: true

pages:
  - id: chat
    type: PageHeaderMenu
    subscriptions:
      - websocketId: team_chat
        client:
          maxMessages: 200
    blocks:
      - id: chat_input
        type: TextInput
        properties:
          placeholder: Say something...
      - id: send
        type: Button
        properties:
          title: Send
        events:
          onClick:
            - id: publish
              type: Publish
              params:
                websocketId: team_chat
                payload:
                  text:
                    _state: chat_input
            - id: clear
              type: SetState
              params:
                chat_input: ''
      - id: messages
        type: Html
        properties:
          html:
            _array.join:
              - _array.map:
                  on:
                    _websocket: team_chat.messages
                  callback:
                    _function:
                      __string.concat:
                        - '<p>'
                        - __args: 0.text
                        - '</p>'
              - ''
```

Publishing requires both the channel type to support it and `properties.publish: true` on the definition — server-push channels reject publishes by default.

## Actions

### `Publish`

Sends a payload to a channel. The action resolves when the server acknowledges the publish, and rejects if the channel does not allow publishing or the connection cannot be established:

```yaml
- id: publish
  type: Publish
  params:
    websocketId: team_chat
    payload:
      text:
        _state: chat_input
```

Payload values keep their types across the wire — dates arrive as dates.

### `Subscribe` and `Unsubscribe`

Page `subscriptions` cover most cases, but the actions give dynamic control — subscribe after an interaction, or re-subscribe with a fresh payload. Both take the id of a subscription declared on the page; a subscription with `client.subscribeOnMount: false` opens only with `Subscribe`:

```yaml
- id: resubscribe
  type: Subscribe
  params: activity_feed # payload re-evaluates from current state
```

`Subscribe` on an already-subscribed channel evaluates the payload again: with a changed payload it replaces the channel (its state starts empty), with the same payload it does nothing. `Unsubscribe` on a channel that is not open does nothing. Channels subscribed with the action are still cleaned up when the page unmounts.

## Deployment

### Vercel

Websockets use Vercel's native WebSocket support for Node.js functions on Fluid compute — deploy the same project, no configuration. Three behaviors to know:

- Connections close when a function reaches its `maxDuration`. The server closes each connection 5 seconds before then (at half the limit when it is under 10 seconds), and the Lowdefy client reconnects and resubscribes at once. Changes a source publishes during the reconnect are not delivered; raise `maxDuration` to reduce reconnect frequency on websocket-heavy apps.
- An open connection keeps its function running and billed. A page that has been hidden for 3 minutes therefore closes its connection until it is shown again. See [Hidden Tabs](/websocket-subscriptions#hidden-tabs).
- Under load, Vercel may run multiple instances of your app. Server-driven sources run per instance, so every subscriber receives every source message regardless of which instance they land on. Client publishes, however, reach subscribers connected to the same instance. For chat-style apps at multi-instance scale, a cross-instance pubsub adapter is on the roadmap.

### Self-Hosted

The Node.js server handles websocket upgrades directly — nothing to configure. A single server process delivers publishes to all subscribers, so `Channel` behavior is complete on one instance. Behind a reverse proxy, forward the upgrade headers and the original `Host` header (`proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade"; proxy_set_header Host $host;` for nginx). The server refuses a websocket upgrade from a page whose origin does not match the `Host` it receives.
