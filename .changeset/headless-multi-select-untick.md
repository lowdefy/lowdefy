---
'@lowdefy/blocks-antd': patch
'@lowdefy/client-core': patch
'@lowdefy/helpers': patch
'@lowdefy/journey-headless': patch
---

fix(journey-headless): A headless select of a picked option unticks it on a dropdown multi-select

A `select` of an option a `MultipleSelector` holds already unticks it headless, as clicking it in the open dropdown does in a browser. On any other block whose value is a list (a `CheckboxSelector`, `TreeMultipleSelector`, `TagMultipleSelector` or a plugin's block), a headless `select` of a picked option leaves it picked and fires no `onChange`, as the browser's select leaves a ticked checkbox. `createStepRunner` takes an `unticksOption` hook for this; a host that passes none (the phone) sets the list again as it is and fires `onChange`, as before.

The step runner now matches a value to its option as the selectors do, through the new `serializeSelectorValue` helper in `@lowdefy/helpers`, which `blocks-antd` now uses too: an object value matches by its contents, with config location markers and key order aside, or by the block's `primaryKey` field. A value loaded into state by a request or `SetState` matches the option written in config.
