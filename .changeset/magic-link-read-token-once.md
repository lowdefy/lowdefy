---
'@lowdefy/docs-content': patch
---

docs(auth): Read the magic-link token once when the landing page opens

A magic-link landing page that showed its Sign in button with `_url_hash: token` in `visible` (as the docs suggested) flipped to its "no token" state mid sign-in. `MagicLinkVerify` clears the token from the address bar before it posts, so on the next render after the click, or when the browser restored the page from its back-forward cache, the operator found no token, hid the button and showed the warning.

The `MagicLinkVerify`, `_url_hash`, auth configuration and sign-in docs now read the token once in `onInit`, keep the answer in state, and show the button from state. Update a landing page that reads `_url_hash` or `_url_query` in a block property the same way.
