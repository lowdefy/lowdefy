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

import { expect, test } from 'vitest';

import runTestJourney, { readLog, record } from './tests/runTestJourney.js';

function page({ events = {}, properties = {}, type }) {
  return {
    id: 'home',
    blocks: [
      { id: 'when', type, properties, events: { onChange: [record('onChange')], ...events } },
      { id: 'note', type: 'TextInput', events: { onChange: [record('onChange')] } },
      { id: 'save', type: 'Button', events: { onClick: [record('onClick')] } },
    ],
  };
}

// A fill, then Enter, which submits the date the picker read.
async function fill({ events, i18n, properties, type, value }) {
  return runTestJourney({
    i18n,
    pages: [page({ events, properties, type })],
    steps: [{ fill: { blockId: 'when', value } }, { press: 'Enter' }],
  });
}

test('A MonthSelector fill reads YYYY-MM and stores the start of the month, UTC', async () => {
  const { log, result } = await fill({ type: 'MonthSelector', value: '2099-12' });
  expect(result.failure).toBeUndefined();
  expect(result.passed).toBe(true);
  expect(result.state.when).toBe(new Date(Date.UTC(2099, 11, 1)).toISOString());
  expect(readLog(log)).toEqual([['onChange', { value: new Date(Date.UTC(2099, 11, 1)) }]]);
});

test("A MonthSelector fill reads the block's own format", async () => {
  const { result } = await fill({
    properties: { format: 'MMMM YYYY' },
    type: 'MonthSelector',
    value: 'December 2099',
  });
  expect(result.passed).toBe(true);
  expect(result.state.when).toBe(new Date(Date.UTC(2099, 11, 1)).toISOString());
});

test('A DateSelector fill reads YYYY-MM-DD and stores the start of the day, UTC', async () => {
  const { result } = await fill({ type: 'DateSelector', value: '2099-12-31' });
  expect(result.passed).toBe(true);
  expect(result.state.when).toBe(new Date(Date.UTC(2099, 11, 31)).toISOString());
});

test('A WeekSelector fill reads YYYY-wo and stores the Sunday its week starts on, UTC', async () => {
  const { result } = await fill({ type: 'WeekSelector', value: '2099-5th' });
  expect(result.passed).toBe(true);
  expect(result.state.when).toBe(new Date(Date.UTC(2099, 0, 25)).toISOString());
});

test('A DateTimeSelector fill with needConfirm false stores the local time, to the minute', async () => {
  const { result } = await fill({
    properties: { needConfirm: false },
    type: 'DateTimeSelector',
    value: '2099-12-31 15:30',
  });
  expect(result.passed).toBe(true);
  expect(result.state.when).toBe(new Date(2099, 11, 31, 15, 30).toISOString());
});

test('A DateTimeSelector with selectUTC stores the time typed as UTC, to its timeFormat', async () => {
  const { result } = await fill({
    properties: {
      format: 'YYYY-MM-DD HH:mm:ss',
      needConfirm: false,
      selectUTC: true,
      timeFormat: 'HH:mm:ss',
    },
    type: 'DateTimeSelector',
    value: '2099-12-31 15:30:45',
  });
  expect(result.passed).toBe(true);
  expect(result.state.when).toBe(new Date(Date.UTC(2099, 11, 31, 15, 30, 45)).toISOString());
});

test('A fill the picker cannot read in its format fails the step, naming the format, and stores nothing', async () => {
  const { log, result } = await fill({ type: 'MonthSelector', value: '2099-13' });
  expect(result.passed).toBe(false);
  expect(result.failure).toMatchObject({
    actual: '2099-13',
    expected: 'a date in the format "YYYY-MM"',
    message:
      'Fill of block "when" (MonthSelector) types a date in its format "YYYY-MM", such as "2099-06"; it cannot read "2099-13".',
  });
  expect(result.state.when).toBeNull();
  expect(log).toEqual([]);
});

test('A fill of a date that is no text fails the step, naming the format', async () => {
  const { result } = await fill({
    type: 'DateSelector',
    value: { '~d': '2099-12-31T00:00:00.000Z' },
  });
  expect(result.passed).toBe(false);
  expect(result.failure.expected).toBe('a date in the format "YYYY-MM-DD"');
});

test('A fill of the date the picker shows already changes nothing and fires no onChange', async () => {
  const { log, result } = await runTestJourney({
    pages: [page({ type: 'MonthSelector' })],
    steps: [
      { fill: { blockId: 'when', value: '2099-12' } },
      { press: 'Enter' },
      { fill: { blockId: 'when', value: '2099-12' } },
      { press: 'Enter' },
    ],
  });
  expect(result.passed).toBe(true);
  expect(readLog(log)).toEqual([['onChange', { value: new Date(Date.UTC(2099, 11, 1)) }]]);
});

test('A fill holds the typed date until the focus leaves the picker, which submits it before the click', async () => {
  const { log, result } = await runTestJourney({
    pages: [page({ type: 'DateSelector' })],
    steps: [
      { fill: { blockId: 'when', value: '2099-12-31' } },
      { expect: { state: { path: 'when', equals: null } } },
      { click: 'save' },
      { expect: { state: { path: 'when', equals: '2099-12-31T00:00:00.000Z' } } },
    ],
  });
  expect(result.failure).toBeUndefined();
  expect(result.passed).toBe(true);
  expect(readLog(log)).toEqual([
    ['onChange', { value: new Date(Date.UTC(2099, 11, 31)) }],
    ['onClick'],
  ]);
});

test('A fill of another input moves the focus off the picker, which submits the typed date', async () => {
  const { log, result } = await runTestJourney({
    pages: [page({ type: 'DateSelector' })],
    steps: [
      { fill: { blockId: 'when', value: '2099-12-31' } },
      { fill: { blockId: 'note', value: 'Due' } },
    ],
  });
  expect(result.passed).toBe(true);
  expect(result.state.when).toBe(new Date(Date.UTC(2099, 11, 31)).toISOString());
  expect(readLog(log).map(([name, event]) => [name, event.value])).toEqual([
    ['onChange', new Date(Date.UTC(2099, 11, 31))],
    ['onChange', 'Due'],
  ]);
});

test('A second fill of the picker replaces the typed date, and the blur submits the last one', async () => {
  const { log, result } = await runTestJourney({
    pages: [page({ type: 'DateSelector' })],
    steps: [
      { fill: { blockId: 'when', value: '2099-12-30' } },
      { fill: { blockId: 'when', value: '2099-12-31' } },
      { click: 'save' },
    ],
  });
  expect(result.passed).toBe(true);
  expect(result.state.when).toBe(new Date(Date.UTC(2099, 11, 31)).toISOString());
  expect(readLog(log)).toEqual([
    ['onChange', { value: new Date(Date.UTC(2099, 11, 31)) }],
    ['onClick'],
  ]);
});

test('Escape in the picker drops the typed date: the blur after it submits nothing', async () => {
  const { log, result } = await runTestJourney({
    pages: [page({ type: 'DateSelector' })],
    steps: [
      { fill: { blockId: 'when', value: '2099-12-31' } },
      { press: 'Escape' },
      { click: 'save' },
    ],
  });
  expect(result.failure).toBeUndefined();
  expect(result.browserOnly).toBeUndefined();
  expect(result.passed).toBe(true);
  expect(result.state.when).toBeNull();
  expect(readLog(log)).toEqual([['onClick']]);
});

test('A fill that types a date back to the one the picker holds submits no change', async () => {
  const { log, result } = await runTestJourney({
    pages: [page({ type: 'DateSelector' })],
    steps: [
      { fill: { blockId: 'when', value: '2099-12-31' } },
      { press: 'Enter' },
      { fill: { blockId: 'when', value: '2099-12-30' } },
      { fill: { blockId: 'when', value: '2099-12-31' } },
      { click: 'save' },
    ],
  });
  expect(result.passed).toBe(true);
  expect(readLog(log)).toEqual([
    ['onChange', { value: new Date(Date.UTC(2099, 11, 31)) }],
    ['onClick'],
  ]);
});

test('A WeekSelector reads and writes a Wo format as the picker does, as wo', async () => {
  const { log, result } = await runTestJourney({
    pages: [page({ properties: { format: 'YYYY-Wo' }, type: 'WeekSelector' })],
    steps: [
      { fill: { blockId: 'when', value: '2099-5th' } },
      { press: 'Enter' },
      { fill: { blockId: 'when', value: '2099-5th' } },
      { fill: { blockId: 'when', value: '2099-6th' } },
      { press: 'Enter' },
    ],
  });
  expect(result.failure).toBeUndefined();
  expect(result.passed).toBe(true);
  expect(readLog(log)).toEqual([
    ['onChange', { value: new Date(Date.UTC(2099, 0, 25)) }],
    ['onChange', { value: new Date(Date.UTC(2099, 1, 1)) }],
  ]);
});

test('A fill a Wo format cannot read names the format with an example in wo', async () => {
  const { result } = await fill({
    properties: { format: 'YYYY-Wo' },
    type: 'WeekSelector',
    value: 'week five',
  });
  expect(result.passed).toBe(false);
  expect(result.failure.message).toBe(
    'Fill of block "when" (WeekSelector) types a date in its format "YYYY-Wo", such as "2099-25th"; it cannot read "week five".'
  );
});

test('A WeekSelector fill reads a format with its week year', async () => {
  const { result } = await fill({
    properties: { format: 'gggg-wo' },
    type: 'WeekSelector',
    value: '2099-5th',
  });
  expect(result.passed).toBe(true);
  expect(result.state.when).toBe(new Date(Date.UTC(2099, 0, 25)).toISOString());
});

test('A read-only picker input fails the fill', async () => {
  const { result } = await fill({
    properties: { inputReadOnly: true },
    type: 'DateSelector',
    value: '2099-12-31',
  });
  expect(result.passed).toBe(false);
  expect(result.failure.message).toBe(
    'The input in block "when" (DateSelector) is read-only (inputReadOnly is true), so fill cannot type into it.'
  );
});

test.each([
  [
    'a DateTimeSelector that needs its time confirmed',
    { type: 'DateTimeSelector', value: '2099-12-31 15:30' },
    'Block "when" (DateTimeSelector) keeps typed text until Enter or its OK button confirms it (needConfirm), which a headless run does not model: the step runs in a browser.',
  ],
  [
    'a picker with disabledDates',
    {
      properties: { disabledDates: { min: '2000-01-01' } },
      type: 'MonthSelector',
      value: '2099-12',
    },
    'Block "when" (MonthSelector) has disabledDates, which a headless fill does not check: the step runs in a browser.',
  ],
  [
    'a picker in an app with i18n and no format of its own',
    { i18n: { defaultLocale: 'en' }, type: 'MonthSelector', value: '2099-12' },
    `Block "when" (MonthSelector) reads typed dates in the format of the browser's locale, which a headless run does not know: the step runs in a browser.`,
  ],
  [
    'a WeekSelector in an app with i18n locales',
    {
      i18n: { defaultLocale: 'en', locales: ['en', 'fr'] },
      type: 'WeekSelector',
      value: '2099-5th',
    },
    `Block "when" (WeekSelector) reads typed weeks in antd's locale, which a headless run knows only as en_US: the step runs in a browser.`,
  ],
  [
    'a picker with onOpenChange actions',
    {
      properties: {},
      type: 'MonthSelector',
      value: '2099-12',
      events: { onOpenChange: [record('onOpenChange')] },
    },
    'Block "when" (MonthSelector) has onOpenChange actions, which a browser fires as the fill opens its panel and a headless run does not model: the step runs in a browser.',
  ],
  [
    'a block holding a date that is no picker',
    { type: 'Calendar', value: '2099-12-31' },
    'Block "when" (Calendar) holds a date, which a headless fill sets only on the date pickers it models (DateSelector, DateTimeSelector, MonthSelector, WeekSelector): the step runs in a browser.',
  ],
])('A fill on %s runs in a browser', async (_, args, reason) => {
  const { log, result } = await fill(args);
  expect(result.failure).toBeUndefined();
  expect(result.browserOnly).toEqual({
    index: 0,
    step: { fill: { blockId: 'when', value: args.value } },
    reason,
  });
  expect(log).toEqual([]);
});

test('A picker with its own format runs headless in an app with i18n', async () => {
  const { result } = await fill({
    i18n: { defaultLocale: 'en' },
    properties: { format: 'YYYY-MM' },
    type: 'MonthSelector',
    value: '2099-12',
  });
  expect(result.passed).toBe(true);
  expect(result.state.when).toBe(new Date(Date.UTC(2099, 11, 1)).toISOString());
});

test.each([
  ['DateSelector', {}, '2099-12-31', new Date(Date.UTC(2099, 11, 31))],
  ['MonthSelector', {}, '2099-12', new Date(Date.UTC(2099, 11, 1))],
  ['WeekSelector', {}, '2099-5th', new Date(Date.UTC(2099, 0, 25))],
  ['DateTimeSelector', { needConfirm: false }, '2099-12-31 15:30', new Date(2099, 11, 31, 15, 30)],
])(
  'An empty fill of a %s keeps its date, as the picker reads no date from empty text',
  async (type, properties, typed, stored) => {
    const { log, result } = await runTestJourney({
      pages: [page({ properties, type })],
      steps: [
        { fill: { blockId: 'when', value: typed } },
        { press: 'Enter' },
        { fill: { blockId: 'when', value: '' } },
        { click: 'save' },
      ],
    });
    expect(result.failure).toBeUndefined();
    expect(result.browserOnly).toBeUndefined();
    expect(result.passed).toBe(true);
    expect(result.state.when).toBe(stored.toISOString());
    expect(readLog(log)).toEqual([['onChange', { value: stored }], ['onClick']]);
  }
);

test('An empty fill after a typed date leaves that date pending, and the blur submits it', async () => {
  const { log, result } = await runTestJourney({
    pages: [page({ type: 'MonthSelector' })],
    steps: [
      { fill: { blockId: 'when', value: '2099-12' } },
      { fill: { blockId: 'when', value: '' } },
      { click: 'save' },
    ],
  });
  expect(result.passed).toBe(true);
  expect(readLog(log)).toEqual([
    ['onChange', { value: new Date(Date.UTC(2099, 11, 1)) }],
    ['onClick'],
  ]);
});
