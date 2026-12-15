---
'@lowdefy/shell': patch
---

fix(shell): A phone app opened from its icon no longer stops on "This app could not be opened"

Every cold start of a phone app that was not launched from an icon quick action ended on the error screen "This app could not be opened" with `Cannot read property 'id' of null`, until the person tapped Try again. On such a launch `expo-quick-actions` gives `initial` as `null`, and the shell only checked for `undefined`. The shell now runs the launching quick action only when there is one, and a launch from a quick action still opens its page and fires `onShortcut`.
