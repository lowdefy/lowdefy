---
'@lowdefy/build': patch
'@lowdefy/docs': patch
'@lowdefy/docs-content': patch
---

fix(build): The html link check reports each link on its own node

The `link-refs` warning for a `data-page-id` link to a page that does not exist was keyed to the whole endpoint or block. `~ignoreBuildChecks` could only silence it on the endpoint, which silenced every html link in it, and an endpoint a module generates had no config of its own to put the key on.

The build now walks the endpoint, and a block's own config, and reports each link on the object or array whose string holds it, with that node's file and line. `~ignoreBuildChecks: [link-refs]` on that node, or on any parent of it, silences that link alone and leaves the rest of the endpoint or block checked. This works in endpoints a module generates, when the key sits in the config the module was given. A link in a routine several endpoints share is one warning at the routine's line. The build takes the key off the config as on any node, so it never reaches a request.
