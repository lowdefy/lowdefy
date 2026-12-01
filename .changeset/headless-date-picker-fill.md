---
'@lowdefy/journey-headless': patch
---

fix(journey-headless): A headless fill on a date picker reads the typed date

A `fill` on a `DateSelector`, `MonthSelector`, `WeekSelector` or `DateTimeSelector` reads the text in the block's `format` (its default in an app with no `i18n`), as the picker reads typed text, and stores the date the block's `onChange` stores, where it stored `null` before. As in a browser, the picker holds the typed date until the focus leaves it (a `click`, an `open` that clicks, a `fill` or `select` of another block, or a Modal or Drawer taking the focus) or `press: Enter` submits it, so a step before that sees the value the block held; a second `fill` replaces the typed date, and `press: Escape` drops it. An empty `fill` changes nothing, as the picker reads no date from empty text and keeps the one it holds. Other text the picker cannot read fails the step, naming the format. Text the picker shows already changes nothing. A `Wo` week format reads and writes as `wo`, as the picker's own does. A picker with `onOpenChange` actions or `disabledDates`, a `DateTimeSelector` that waits for its time to be confirmed, a picker with no `format` in an app with `i18n`, and any other block holding a date, are listed browser-only.
