---
'@lowdefy/journey-headless': patch
---

fix(journey-headless): A headless fill on a date picker reads the typed date

A `fill` on a `DateSelector`, `MonthSelector`, `WeekSelector` or `DateTimeSelector` reads the text in the block's `format` (its default in an app with no `i18n`), as the picker reads typed text, and stores the date the block's `onChange` stores, where it stored `null` before. Text the picker cannot read fails the step, naming the format. Text the picker shows already changes nothing. A picker with `onOpenChange` actions or `disabledDates`, a `DateTimeSelector` that waits for its time to be confirmed, a picker with no `format` in an app with `i18n`, and any other block holding a date, are listed browser-only.
