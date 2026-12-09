---
'@lowdefy/build': patch
---

fix(build): Resolve a `_var` at the root of `_ref` vars

A `_ref` whose whole `vars` is a `_var` (`vars: { _var: config }`, in string or `{ key, default }` form) now passes the parent's var as the referenced file's vars. Since 4.7.0 the file got a var literally named `_var` instead, so every `_var` it read fell back to its default without an error. Config that passes vars this way had been getting defaults since 4.7.0 and gets the parent's values again once rebuilt. Vars written beside the root `_var` are merged over its value, so `vars: { _var: config, title: Users }` passes `config` with `title` set. A root `_var` that is null or not an object adds no vars.
