---
'@lowdefy/node-utils': minor
'@lowdefy/journey-headless': minor
'@lowdefy/server-dev': minor
'lowdefy': patch
'@lowdefy/docs': patch
---

feat: A `clear` journey step clears an input by its clear (x) button

`clear: <blockId>` (or a target object with a `blockId`) clicks the clear button of a date picker, selector or text input with `allowClear`, as a person empties it. A `fill` of `''` cannot do this on a date picker: the picker reads no date from empty text and keeps the one it holds, in a browser and headless alike. The browser runner hovers the block and clicks its `.ant-picker-clear`, `.ant-select-clear` or `.ant-input-clear-icon`. The headless runner stores what the block's own clear stores and fires `onChange` and `onClear` in the component's order, on `DateSelector`, `MonthSelector`, `WeekSelector`, `DateTimeSelector`, `DateRangeSelector`, `Selector`, `MultipleSelector`, `TreeSelector`, `TreeMultipleSelector`, `TextInput`, `TextArea` and `PasswordInput`, and drops a date a `fill` left pending in a picker. Both runners fail the step with the same message, naming the block, when it shows no clear button: `allowClear` is off, it holds no value, or it is disabled. The target is a `blockId`, with `row` and `column` for an input in a grid row. The step is checked by the data-set rails as a `fill` is, `lowdefy test` lint rule L2 treats it as an input step, and the journey variant generators count it as an interaction.
