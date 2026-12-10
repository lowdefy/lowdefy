---
'@lowdefy/build': patch
---

fix(build): `_ref` and `_var` must be the only key in their object

`_ref` and `_var` replace the whole object they are in, and any other key beside them was dropped without a word. An object with `_ref` or `_var` and another key now fails the build, with the file and line. The usual mistake is writing `vars` beside `_ref` instead of inside it: write `_ref: { path, vars }`. A `default` beside `_var` goes inside its arguments: `_var: { key, default }`. Config with this mistake was already being built without those keys, so it was not doing what it says.
