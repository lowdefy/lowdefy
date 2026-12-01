---
'@lowdefy/client-core': patch
'@lowdefy/journey-headless': patch
---

fix(journey-headless): A headless select of a picked option unticks it on a dropdown multi-select

A `select` of an option a `MultipleSelector` or `TreeMultipleSelector` holds already unticks it headless, as clicking it in the open dropdown does in a browser. On a `CheckboxSelector`, a `select` of a ticked option leaves it ticked and fires no `onChange`, as the browser's select does. `createStepRunner` takes an `unticksOption` hook for this; a host that passes none never unticks.
