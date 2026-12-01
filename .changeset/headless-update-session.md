---
'@lowdefy/journey-headless': patch
---

fix(journey-headless): UpdateSession runs headless, re-applying the journey's user

`UpdateSession` no longer makes a journey browser-only. A headless journey's user is injected and fixed by the journey, so a session refresh finds the same user: a headless `UpdateSession` sets the journey's user again and the page goes on. A journey that relies on the server changing the user mid-journey still needs the browser.
