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

const MONTH = new Date(Date.UTC(2099, 11, 1));
const OPTIONS = [
  { label: 'Red', value: 'red' },
  { label: 'Green', value: 'green' },
];
const TREE = [
  { label: 'North', value: 'north' },
  { label: 'South', value: 'south' },
];

// A page whose `field` holds `value` from onInit, with a text input and a button beside it.
function page({ properties = {}, type, value }) {
  const events =
    value === undefined
      ? {}
      : { onInit: [{ id: 'seed', type: 'SetState', params: { field: value } }] };
  return {
    id: 'home',
    events,
    blocks: [
      {
        id: 'field',
        type,
        properties,
        events: { onChange: [record('onChange')], onClear: [record('onClear')] },
      },
      { id: 'note', type: 'TextInput', events: { onChange: [record('note.onChange')] } },
      { id: 'save', type: 'Button', events: { onClick: [record('save.onClick')] } },
    ],
  };
}

async function clear({ properties, steps = [], type, value }) {
  return runTestJourney({
    pages: [page({ properties, type, value })],
    steps: [...steps, { clear: 'field' }],
  });
}

const NO_CLEAR_BUTTON = (type) =>
  `Block "field" (${type}) shows no clear button to click: an input shows one while allowClear is on, it holds a value and it is enabled.`;

test.each(['DateSelector', 'DateTimeSelector', 'MonthSelector', 'WeekSelector'])(
  'A clear of a %s that holds a date stores null and fires onChange, then onClear',
  async (type) => {
    const { log, result } = await clear({ type, value: MONTH });
    expect(result.failure).toBeUndefined();
    expect(result.passed).toBe(true);
    expect(result.state.field).toBeNull();
    expect(readLog(log)).toEqual([['onChange', { value: null }], ['onClear']]);
  }
);

test('A clear of a DateRangeSelector fires onChange with null, then onClear, and stores []', async () => {
  const { log, result } = await clear({
    type: 'DateRangeSelector',
    value: [MONTH, new Date(Date.UTC(2099, 11, 31))],
  });
  expect(result.passed).toBe(true);
  expect(result.state.field).toEqual([]);
  expect(readLog(log)).toEqual([['onChange', { value: null }], ['onClear']]);
});

test('A clear of a DateRangeSelector that holds only a start date clears it', async () => {
  const { log, result } = await clear({ type: 'DateRangeSelector', value: [MONTH, null] });
  expect(result.passed).toBe(true);
  expect(result.state.field).toEqual([]);
  expect(readLog(log)).toEqual([['onChange', { value: null }], ['onClear']]);
});

test('A clear of a DateRangeSelector with one date disabled runs in a browser', async () => {
  const { result } = await clear({
    properties: { disabled: [true, false] },
    type: 'DateRangeSelector',
    value: [MONTH, null],
  });
  expect(result.browserOnly.reason).toContain(
    'Block "field" (DateRangeSelector) has one of its dates disabled'
  );
});

test('A clear of a Selector fires onClear, then onChange as the block reads it, and stores null', async () => {
  const { log, result } = await clear({
    properties: { options: OPTIONS },
    type: 'Selector',
    value: 'red',
  });
  expect(result.passed).toBe(true);
  expect(result.state.field).toBeNull();
  expect(readLog(log)).toEqual([['onClear'], ['onChange', { value: undefined }]]);
});

test('A clear of a MultipleSelector fires onClear, then onChange with [], and stores []', async () => {
  const { log, result } = await clear({
    properties: { options: OPTIONS },
    type: 'MultipleSelector',
    value: ['red', 'green'],
  });
  expect(result.passed).toBe(true);
  expect(result.state.field).toEqual([]);
  expect(readLog(log)).toEqual([['onClear'], ['onChange', { value: [] }]]);
});

test('A clear of a TreeSelector fires onClear, then onChange with null', async () => {
  const { log, result } = await clear({
    properties: { treeData: TREE },
    type: 'TreeSelector',
    value: 'north',
  });
  expect(result.passed).toBe(true);
  expect(result.state.field).toBeNull();
  expect(readLog(log)).toEqual([['onClear'], ['onChange', { value: null }]]);
});

test('A clear of a TreeMultipleSelector fires onClear, then onChange with []', async () => {
  const { log, result } = await clear({
    properties: { treeData: TREE },
    type: 'TreeMultipleSelector',
    value: ['north'],
  });
  expect(result.passed).toBe(true);
  expect(result.state.field).toEqual([]);
  expect(readLog(log)).toEqual([['onClear'], ['onChange', { value: [] }]]);
});

test.each(['TextInput', 'TextArea', 'PasswordInput'])(
  "A clear of a %s with allowClear fires onChange with '', then onClear, and stores null",
  async (type) => {
    const { log, result } = await clear({
      properties: { allowClear: true },
      type,
      value: 'Ada',
    });
    expect(result.passed).toBe(true);
    expect(result.state.field).toBeNull();
    expect(readLog(log)).toEqual([['onChange', { value: '' }], ['onClear']]);
  }
);

test.each([
  ['DateSelector', MONTH],
  ['DateTimeSelector', MONTH],
  ['MonthSelector', MONTH],
  ['WeekSelector', MONTH],
  ['DateRangeSelector', [MONTH, MONTH]],
  ['Selector', 'red'],
  ['MultipleSelector', ['red']],
  ['TreeSelector', 'north'],
  ['TreeMultipleSelector', ['north']],
])('A clear of a %s with allowClear false fails, naming the block', async (type, value) => {
  const { log, result } = await clear({
    properties: { allowClear: false, options: OPTIONS, treeData: TREE },
    type,
    value,
  });
  expect(result.passed).toBe(false);
  expect(result.failure).toMatchObject({
    index: 0,
    actual: 'no clear button',
    expected: 'a clear button in block "field"',
    message: NO_CLEAR_BUTTON(type),
  });
  expect(log).toEqual([]);
});

test.each(['TextInput', 'TextArea', 'PasswordInput'])(
  'A clear of a %s shows no clear button unless allowClear is true',
  async (type) => {
    const { result } = await clear({ type, value: 'Ada' });
    expect(result.passed).toBe(false);
    expect(result.failure.message).toBe(NO_CLEAR_BUTTON(type));
  }
);

test('A clear of a MonthSelector that holds no date fails, naming the block', async () => {
  const { log, result } = await clear({ type: 'MonthSelector' });
  expect(result.passed).toBe(false);
  expect(result.failure.message).toBe(NO_CLEAR_BUTTON('MonthSelector'));
  expect(log).toEqual([]);
});

test('A clear of a disabled MonthSelector fails, naming the block', async () => {
  const { result } = await clear({
    properties: { disabled: true },
    type: 'MonthSelector',
    value: MONTH,
  });
  expect(result.passed).toBe(false);
  expect(result.failure.message).toBe(NO_CLEAR_BUTTON('MonthSelector'));
});

test('A clear of an empty MultipleSelector fails, naming the block', async () => {
  const { result } = await clear({
    properties: { options: OPTIONS },
    type: 'MultipleSelector',
    value: [],
  });
  expect(result.passed).toBe(false);
  expect(result.failure.message).toBe(NO_CLEAR_BUTTON('MultipleSelector'));
});

test('A clear drops the date a fill left pending in the picker, and fires onChange only for the date it held', async () => {
  const { log, result } = await runTestJourney({
    pages: [page({ type: 'MonthSelector', value: MONTH })],
    steps: [
      { fill: { blockId: 'field', value: '2099-06' } },
      { clear: 'field' },
      { click: 'save' },
      { expect: { state: { path: 'field', equals: null } } },
    ],
  });
  expect(result.failure).toBeUndefined();
  expect(result.passed).toBe(true);
  expect(readLog(log)).toEqual([['onChange', { value: null }], ['onClear'], ['save.onClick']]);
});

test('A clear of a picker that holds only a typed date drops it with onClear alone', async () => {
  const { log, result } = await runTestJourney({
    pages: [page({ type: 'MonthSelector' })],
    steps: [
      { fill: { blockId: 'field', value: '2099-06' } },
      { clear: 'field' },
      { click: 'save' },
      { expect: { state: { path: 'field', equals: null } } },
    ],
  });
  expect(result.passed).toBe(true);
  expect(readLog(log)).toEqual([['onClear'], ['save.onClick']]);
});

test('A clear of another input submits the date a fill left pending in the picker first', async () => {
  const { log, result } = await runTestJourney({
    pages: [
      {
        id: 'home',
        blocks: [
          { id: 'when', type: 'MonthSelector', events: { onChange: [record('when.onChange')] } },
          {
            id: 'field',
            type: 'TextInput',
            properties: { allowClear: true },
            events: { onChange: [record('onChange')], onClear: [record('onClear')] },
          },
        ],
        events: { onInit: [{ id: 'seed', type: 'SetState', params: { field: 'Ada' } }] },
      },
    ],
    steps: [{ fill: { blockId: 'when', value: '2099-12' } }, { clear: 'field' }],
  });
  expect(result.passed).toBe(true);
  expect(result.state.when).toBe(MONTH.toISOString());
  expect(readLog(log)).toEqual([
    ['when.onChange', { value: MONTH }],
    ['onChange', { value: '' }],
    ['onClear'],
  ]);
});

test('A clear of a Selector that holds search text runs in a browser', async () => {
  const { result } = await clear({
    properties: { options: OPTIONS },
    steps: [{ fill: { blockId: 'field', value: 'gr' } }],
    type: 'Selector',
    value: 'red',
  });
  expect(result.browserOnly.reason).toContain(
    'Block "field" (Selector) has its dropdown open or holds search text'
  );
});

test('A clear of an input whose clear button the run does not model runs in a browser', async () => {
  const { result } = await clear({ type: 'NumberInput', value: 3 });
  expect(result.browserOnly.reason).toContain(
    'Block "field" (NumberInput) has no clear button a headless run models'
  );
});

test('A clear of a block that is not on the page fails as not visible', async () => {
  const { result } = await runTestJourney({
    pages: [page({ type: 'MonthSelector', value: MONTH })],
    steps: [{ clear: 'missing' }],
  });
  expect(result.passed).toBe(false);
  expect(result.failure.index).toBe(0);
});

test('A clear of a DateRangeSelector leaves the focus in the picker a fill typed into, whose date it keeps pending', async () => {
  const { log, result } = await runTestJourney({
    pages: [
      {
        id: 'home',
        blocks: [
          { id: 'when', type: 'MonthSelector', events: { onChange: [record('when.onChange')] } },
          {
            id: 'field',
            type: 'DateRangeSelector',
            events: { onChange: [record('onChange')], onClear: [record('onClear')] },
          },
          { id: 'save', type: 'Button', events: { onClick: [record('save.onClick')] } },
        ],
        events: { onInit: [{ id: 'seed', type: 'SetState', params: { field: [MONTH, MONTH] } }] },
      },
    ],
    steps: [
      { fill: { blockId: 'when', value: '2099-12' } },
      { clear: 'field' },
      { expect: { state: { path: 'when', equals: null } } },
      { click: 'save' },
      { expect: { state: { path: 'when', equals: MONTH.toISOString() } } },
    ],
  });
  expect(result.failure).toBeUndefined();
  expect(result.passed).toBe(true);
  expect(readLog(log)).toEqual([
    ['onChange', { value: null }],
    ['onClear'],
    ['when.onChange', { value: MONTH }],
    ['save.onClick'],
  ]);
});
