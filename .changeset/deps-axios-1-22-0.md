---
'@lowdefy/connection-axios-http': patch
---

fix(deps): Update axios to 1.22.0

Updates `axios` from 1.21.1 to 1.22.0, which moves `follow-redirects` to 1.16.3, fails a negative
`timeout` as a timeout instead of crashing the request, and cancels a response stream that goes
over `maxContentLength`. An `AxiosHttp` request with no `url` and no `baseURL` now fails with
`ERR_INVALID_URL` before anything is sent.
