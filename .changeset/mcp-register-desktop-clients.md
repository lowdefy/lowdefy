---
'@lowdefy/api': patch
'@lowdefy/server': patch
'lowdefy': patch
---

fix(api): Let desktop MCP clients register themselves

With `auth.oauthProvider.dynamicClientRegistration` on, a desktop MCP client that registered a loopback redirect URI such as `http://127.0.0.1:43211/callback` without stating an `application_type` was refused with `invalid_redirect_uri`, so it could not sign in. The authorization server now reads the client type from its redirect URIs: a loopback `http` address or a private-use scheme registers as a native client, and anything else registers as a web client, which still needs `https`.
