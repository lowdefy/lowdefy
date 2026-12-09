---
'@lowdefy/api': patch
'@lowdefy/server': patch
'lowdefy': patch
---

fix(api): Stop sign-in response time from revealing which addresses are members

An invite-only app answers a sign-in request for an unknown address with the same "check your email" response and sends nothing, so nobody can probe which addresses have accounts. But a real send waited on the mail server, taking about two seconds, while a refused address answered in a few milliseconds, so response time gave the answer away. The magic-link and one-time-code sends now run in the background, and both cases answer at the same speed. `createApp` takes a `runInBackground` option for the host to keep the process alive for the send, and the Vercel entry passes Vercel's `waitUntil` so the send finishes after the response. A refused address now writes one `auth_email_send_refused` log line carrying a hash of the address and its domain, so a mistyped or wrong-domain address can be found in the logs.
