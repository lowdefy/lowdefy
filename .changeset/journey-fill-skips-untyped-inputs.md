---
'@lowdefy/server-dev': patch
'@lowdefy/docs-content': patch
---

fix(server-dev): A journey `fill` types past inputs a person cannot type into

A browser journey's `fill` step typed into the first `input` or `textarea` in the block, so a block that draws a hidden input before its text box could not be filled: an `AgentChat` with attachments turned on draws a hidden file input before its composer, and the step failed with "Fill found no input". The step now skips inputs whose `type` is `hidden`, `file`, `checkbox`, `radio` or a button type and types into the first text input or textarea. Text inputs, textareas, colour pickers and `nth` targets fill as before.
