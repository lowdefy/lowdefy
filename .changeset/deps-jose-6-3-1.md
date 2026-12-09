---
'@lowdefy/api': patch
'@lowdefy/plugin-better-auth': patch
---

fix(deps): Update jose to 6.3.1

Updates `jose`, used to verify API bearer tokens and MCP access tokens, from 6.2.17 to 6.3.1, which
keeps the key resolver inputs of JWS and JWE verification apart and reports JWKS response timeouts.
