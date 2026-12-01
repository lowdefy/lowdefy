/*
  Copyright 2020-2026 Lowdefy, Inc

  Licensed under the Apache License, Version 2.0 (the "License");
  you may not use this file except in compliance with the License.
  You may obtain a copy of the License at

      http://www.apache.org/licenses/LICENSE-2.0

  Unless required by applicable law or agreed to in writing, software
  distributed under the License is distributed on an "AS IS" BASIS,
  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
  See the License for the specific language governing permissions and
  limitations under the License.
*/

import dayjs from 'dayjs';
import advancedFormat from 'dayjs/plugin/advancedFormat.js';
import customParseFormat from 'dayjs/plugin/customParseFormat.js';
import localeData from 'dayjs/plugin/localeData.js';
import utc from 'dayjs/plugin/utc.js';
import weekday from 'dayjs/plugin/weekday.js';
import weekOfYear from 'dayjs/plugin/weekOfYear.js';
import weekYear from 'dayjs/plugin/weekYear.js';
import { type } from '@lowdefy/helpers';

import collectBlockParents from './collectBlockParents.js';
import hasEventActions from './hasEventActions.js';
import HeadlessStepError from './HeadlessStepError.js';
import listBlockAncestors from './listBlockAncestors.js';
import readStandInState from './readStandInState.js';
import fireEvent from './standIns/fireEvent.js';
import knowsAntdLocale from './standIns/knowsAntdLocale.js';

// The plugins @rc-component/picker's dayjs config extends, so a format reads and writes as there.
dayjs.extend(advancedFormat);
dayjs.extend(customParseFormat);
dayjs.extend(localeData);
dayjs.extend(utc);
dayjs.extend(weekday);
dayjs.extend(weekOfYear);
dayjs.extend(weekYear);

const BROWSER = 'the step runs in a browser';

// The blocks-antd date pickers a person types a date into, with the format each reads typed text
// in when its `format` property is not set: the active locale's (getLocaleDateFormat with
// localeStyle) when the app has one, else defaultFormat. unit is what the block's onChange starts
// the date at; DateTimeSelector's follows its timeFormat (readTimeUnit).
const DATE_PICKERS = {
  DateSelector: { defaultFormat: 'YYYY-MM-DD', localeStyle: 'date', unit: 'day' },
  DateTimeSelector: { defaultFormat: 'YYYY-MM-DD HH:mm', localeStyle: 'datetime', unit: null },
  MonthSelector: { defaultFormat: 'YYYY-MM', localeStyle: 'month', unit: 'month' },
  WeekSelector: { defaultFormat: 'YYYY-wo', localeStyle: null, unit: 'week' },
};

// Tokens whose text depends on the locale's names (month and weekday names, ordinals, AM and PM).
// Text in square brackets is literal.
const LOCALE_TOKENS = /MMM|dd|Do|wo|Wo|A|a/;

// A fixed date, to show the format a picker reads.
const EXAMPLE_DATE = dayjs(new Date(2099, 5, 15, 15, 30));

function isWeekFormat(format) {
  return format.includes('wo') || format.includes('Wo');
}

// A date as the picker writes it in a format: @rc-component/picker's dayjs config swaps the first
// `Wo` in a format for `wo` (the week of the year as an ordinal), since dayjs reads `W` as the ISO
// week, which needs a plugin the picker does not load.
function formatDate({ date, format }) {
  return date.locale('en').format(format.replace('Wo', 'wo'));
}

// Why the block's format cannot be known, or undefined (readFormat).
function checkFormat({ actor, block }) {
  const property = block.eval.properties?.format;
  if (type.isString(property)) {
    return undefined;
  }
  if (!type.isNone(property)) {
    return `Block "${block.blockId}" (${block.type}) has a format that is not text, which a headless run does not model: ${BROWSER}.`;
  }
  // An app with i18n reads dates in the active locale's format: the person's pick or the
  // browser's language, which a headless run does not know.
  if (DATE_PICKERS[block.type].localeStyle !== null && !type.isNone(actor.i18n?.defaultLocale)) {
    return `Block "${block.blockId}" (${block.type}) reads typed dates in the format of the browser's locale, which a headless run does not know: ${BROWSER}.`;
  }
  return undefined;
}

// The format the block hands antd's DatePicker: its own, else the default (checkFormat refuses a
// format the run cannot know).
function readFormat({ block }) {
  return block.eval.properties?.format ?? DATE_PICKERS[block.type].defaultFormat;
}

// Why the locale the picker reads names and weeks in is unknown, or undefined. The run knows
// antd's en_US (knowsAntdLocale), whose dayjs locale (en) numbers weeks from the Sunday of the week
// of 1 January.
function checkLocale({ actor, block, format }) {
  const named = LOCALE_TOKENS.test(format.replace(/\[[^\]]*\]/g, ''));
  if (!named && block.type !== 'WeekSelector') {
    return undefined;
  }
  const { parents } = collectBlockParents({ context: actor.page.context });
  if (knowsAntdLocale({ ancestors: listBlockAncestors({ block, parents }), i18n: actor.i18n })) {
    return undefined;
  }
  return `Block "${block.blockId}" (${block.type}) reads typed ${
    block.type === 'WeekSelector' ? 'weeks' : 'dates'
  } in antd's locale, which a headless run knows only as en_US: ${BROWSER}.`;
}

// The date the text holds, as antd's DatePicker reads typed text (@rc-component/picker's dayjs
// parse, in the en locale), or null. A week format reads the year before the first '-' and the
// ordinal week after it ('2099-5th'); any other format is read strictly.
function parseText({ format, text }) {
  if (isWeekFormat(format)) {
    const [year, week] = text.split('-');
    const firstWeek = dayjs(year, 'YYYY').startOf('year').locale('en');
    for (let index = 0; index <= 52; index += 1) {
      const nextWeek = firstWeek.add(index, 'week');
      if (nextWeek.format('wo') === week) {
        return nextWeek;
      }
    }
    return null;
  }
  const date = dayjs(text, format, 'en', true);
  return date.isValid() ? date : null;
}

// DateTimeSelector's unit: its timeFormat's smallest part.
function readTimeUnit(timeFormat) {
  if (timeFormat === 'HH:mm:ss') {
    return 'second';
  }
  if (timeFormat === 'HH') {
    return 'hour';
  }
  return 'minute';
}

// The value the block's onChange stores for the date the picker read. A DateTimeSelector keeps the
// instant, local time, unless selectUTC reads the wall clock as UTC; the other pickers store the
// wall clock as UTC, at the start of their unit.
function toValue({ block, date }) {
  const properties = block.eval.properties ?? {};
  if (block.type === 'DateTimeSelector') {
    return dayjs
      .utc(date.add(properties.selectUTC ? date.utcOffset() : 0, 'minutes'))
      .startOf(readTimeUnit(properties.timeFormat))
      .toDate();
  }
  return dayjs
    .utc(date.add(date.utcOffset(), 'minutes'))
    .startOf(DATE_PICKERS[block.type].unit)
    .toDate();
}

// The text the picker's input shows for the block's value, as the block hands antd its value: the
// start of the unit read as UTC, a DateTimeSelector's time in local time unless selectUTC. Empty
// while the block holds no date.
function readShownText({ block, format }) {
  if (!type.isDate(block.value)) {
    return '';
  }
  const properties = block.eval.properties ?? {};
  if (block.type === 'DateTimeSelector') {
    const shown = properties.selectUTC ? dayjs.utc(block.value) : dayjs(block.value);
    return formatDate({ date: shown, format });
  }
  return formatDate({
    date: dayjs.utc(block.value).startOf(DATE_PICKERS[block.type].unit),
    format,
  });
}

// Why the fill needs a browser, or undefined.
function checkDatePicker({ actor, block }) {
  if (!Object.hasOwn(DATE_PICKERS, block.type)) {
    return `Block "${block.blockId}" (${block.type}) holds a date, which a headless fill sets only on the date pickers it models (${Object.keys(
      DATE_PICKERS
    ).join(', ')}): ${BROWSER}.`;
  }
  // Typing focuses the picker, which opens its panel and fires onOpenChange, which a headless run
  // does not fire.
  if (hasEventActions({ block, name: 'onOpenChange' })) {
    return `Block "${block.blockId}" (${block.type}) has onOpenChange actions, which a browser fires as the fill opens its panel and a headless run does not model: ${BROWSER}.`;
  }
  const properties = block.eval.properties ?? {};
  // A picker that shows a time keeps typed text until Enter or its OK button confirms it, and
  // drops it as the focus leaves otherwise.
  if (block.type === 'DateTimeSelector' && properties.needConfirm !== false) {
    return `Block "${block.blockId}" (DateTimeSelector) keeps typed text until Enter or its OK button confirms it (needConfirm), which a headless run does not model: ${BROWSER}.`;
  }
  // A typed date its disabledDates rule out is not taken, which a headless run does not check.
  if (!type.isNone(properties.disabledDates)) {
    return `Block "${block.blockId}" (${block.type}) has disabledDates, which a headless fill does not check: ${BROWSER}.`;
  }
  const formatReason = checkFormat({ actor, block });
  if (!type.isUndefined(formatReason)) {
    return formatReason;
  }
  return checkLocale({ actor, block, format: readFormat({ block }) });
}

// A fill of a date picker, as antd's DatePicker (@rc-component/picker) reads the text Playwright
// types: in the block's format (its `format` property, else the block's default when the app has
// no locale). The picker holds the date it read until the focus leaves the picker or Enter is
// pressed, and only then does the block's onChange store it (toValue), as a Date, never the text,
// and fire onChange with { value }. So the fill keeps it pending in the block's headless state
// (state.pendingDate, with the text the input now shows), and commitDatePicker stores it when the
// next step moves the focus off the picker or presses Enter in it (runHeadlessStep); a step that
// moves no focus, as an expect or a wait, still sees the value the block held. A second fill of the
// picker replaces the pending date, and Escape drops it (dropPendingDate). Empty text changes
// nothing, as the picker reads no date from it. Other text the picker cannot read in its format
// fails the step, naming the format: a browser keeps the value as it was. Text
// the input shows already, the pending text included, changes nothing, as in a browser. A
// read-only input (inputReadOnly) cannot be typed into. A picker whose format the run cannot know,
// whose time needs confirming, that rules out dates, or with onOpenChange actions, needs a browser
// (checkDatePicker), as does a block holding a date that is no picker modelled here. The fill's
// own checks have passed (checkFillTarget).
async function fillDatePicker({ actor, block, step }) {
  const browserOnly = checkDatePicker({ actor, block });
  if (!type.isUndefined(browserOnly)) {
    actor.browserOnly.push(browserOnly);
    return;
  }
  const description = `block "${block.blockId}" (${block.type})`;
  if (block.eval.properties?.inputReadOnly === true) {
    throw new HeadlessStepError(
      `The input in ${description} is read-only (inputReadOnly is true), so fill cannot type into it.`,
      { actual: 'read-only', expected: `an editable input in ${description}` }
    );
  }
  const format = readFormat({ block });
  const text = String(step.fill.value);
  const state = readStandInState({ actor, block });
  actor.stepRunner.setLastInputBlockId(block.blockId);
  // Text the input shows already changes nothing: React fires no input change for it.
  if (text === (state.pendingDate?.text ?? readShownText({ block, format }))) {
    return;
  }
  // Empty text reads as no date, and the picker counts it neither invalid nor a change
  // (useInputProps): it keeps the date it holds, a typed one still pending included, which the
  // blur then submits. Clearing the text does not clear the value.
  if (text === '') {
    if (!type.isUndefined(state.pendingDate)) {
      state.pendingDate = { ...state.pendingDate, text };
    }
    return;
  }
  const date = parseText({ format, text });
  if (date === null) {
    const example = formatDate({ date: EXAMPLE_DATE, format });
    throw new HeadlessStepError(
      `Fill of ${description} types a date in its format "${format}", such as "${example}"; it cannot read ${JSON.stringify(
        step.fill.value
      )}.`,
      { actual: step.fill.value, expected: `a date in the format "${format}"` }
    );
  }
  state.pendingDate = { text, value: toValue({ block, date }) };
}

// The date a fill left pending in the block's headless state, or undefined. Reads the state the
// page keeps without making one, so a block no fill typed into is left without.
function readPendingDate({ actor, block }) {
  return actor.page.standIns.get(block.id)?.state.pendingDate;
}

// Whether a fill left a date pending in the picker (fillDatePicker).
function hasPendingDate({ actor, block }) {
  return !type.isUndefined(readPendingDate({ actor, block }));
}

// Stores the date a fill left pending in the picker (fillDatePicker), as the picker submits it
// when the focus leaves it or Enter is pressed: the block's onChange sets it and fires onChange
// with { value }, unless the block holds that date already, as the picker fires no change for the
// date it shows. Does nothing for a block with no pending date. The event is fired without waiting
// for it (fireEvent): the step that moved the focus settles the page.
function commitDatePicker({ actor, block }) {
  const pending = readPendingDate({ actor, block });
  if (type.isUndefined(pending)) {
    return;
  }
  delete readStandInState({ actor, block }).pendingDate;
  if (type.isDate(block.value) && block.value.getTime() === pending.value.getTime()) {
    return;
  }
  block.setValue(pending.value);
  fireEvent({ actor, block, name: 'onChange', event: { value: pending.value } });
}

// Escape in a picker holding a pending date (fillDatePicker): the picker drops the date and closes
// its panel, which takes the Escape, and the input shows the block's value again. Returns whether
// there was a pending date to drop.
function dropPendingDate({ actor, block }) {
  if (!hasPendingDate({ actor, block })) {
    return false;
  }
  delete readStandInState({ actor, block }).pendingDate;
  return true;
}

export default fillDatePicker;
export { commitDatePicker, dropPendingDate, hasPendingDate };
