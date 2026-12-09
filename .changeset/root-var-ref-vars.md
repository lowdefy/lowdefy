---
'@lowdefy/build': patch
---

fix(build): Resolve a `_var` at the root of `_ref` vars

A `_ref` whose whole `vars` is a `_var` (`vars: { _var: config }`, in string or `{ key, default }` form) now passes the parent's var as the referenced file's vars. Since 4.7.0 the file got a var literally named `_var` instead, so every `_var` it read fell back to its default without an error. Config that passes vars this way had been getting defaults since 4.7.0 and gets the parent's values again once rebuilt. The root `_var` must give an object: a list, string or other value fails the build, and a var that is not set or is null gives a warning and passes no vars. A dev page build now resolves a page's vars the same way as the full build.
