---
'@lowdefy/api': minor
'@lowdefy/build': minor
'@lowdefy/docs-content': patch
---

feat(api): Register MCP clients by a fixed client ID with `auth.oauthProvider.clients`

An MCP client had two ways to identify itself to an app's authorization server: publish a client ID metadata document at an `https` URL, or register itself through `dynamicClientRegistration`, which opens registration to any caller. A client that does neither, such as a desktop app that asks the user for a client ID, could not sign in to an app that keeps dynamic registration off.

`auth.oauthProvider.clients` names such clients in the app config:

```yaml
auth:
  oauthProvider:
    consentPage: /oauth-consent
    clients:
      - id: desktop-client
        name: Desktop Client
        redirectUris:
          - http://127.0.0.1/callback
```

The user enters the `id` as the client ID in the MCP client. Each client is a public client: it has no secret and must use PKCE. A redirect URI is an `https` URI, or an `http` URI on a loopback address, where any port is accepted so a client that listens on a new port at every sign-in needs one entry. The build checks the ids are unique and the redirect URIs are allowed. A client taken out of the list can start no new authorization and refresh no token.
