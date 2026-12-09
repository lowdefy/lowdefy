---
'@lowdefy/api': patch
---

fix(api): A scheduled endpoint run no longer changes the schedule payload later runs receive

A scheduled endpoint's `schedule.payload` belongs to the endpoint config every request on the server process shares. A `payloadSchema` `transform` rewrote it in place, so later cron runs on the same server process received the payload as an earlier run had left it. Each run now gets its own copy, so every run receives the payload as it is written in the config.
