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

import prepareProperties from './prepareProperties.js';

test('ClaudeAgent prepareProperties maps thinking to providerOptions.anthropic', () => {
  const properties = {
    model: 'claude-sonnet-4-5',
    ...{ thinking: { type: 'enabled', budgetTokens: 10000 } },
  };
  expect(prepareProperties({ properties }).providerOptions).toEqual({
    anthropic: { thinking: { type: 'enabled', budgetTokens: 10000 } },
  });
});

test('ClaudeAgent prepareProperties maps effort to providerOptions.anthropic', () => {
  const properties = { model: 'claude-sonnet-4-5', ...{ effort: 'high' } };
  expect(prepareProperties({ properties }).providerOptions).toEqual({
    anthropic: { effort: 'high' },
  });
});

test('ClaudeAgent prepareProperties merges with existing providerOptions', () => {
  const properties = {
    model: 'claude-sonnet-4-5',
    ...{ thinking: { type: 'enabled', budgetTokens: 10000 } },
    providerOptions: { anthropic: { effort: 'low' }, other: { setting: true } },
  };
  expect(prepareProperties({ properties }).providerOptions).toEqual({
    anthropic: { effort: 'low', thinking: { type: 'enabled', budgetTokens: 10000 } },
    other: { setting: true },
  });
});

test('ClaudeAgent prepareProperties returns the properties as given when no provider properties are set', () => {
  const properties = { model: 'claude-sonnet-4-5', instructions: 'Help.' };
  expect(prepareProperties({ properties })).toBe(properties);
});

test('ClaudeAgent prepareProperties leaves the properties it is given unchanged', () => {
  const properties = {
    model: 'claude-sonnet-4-5',
    ...{ thinking: { type: 'enabled', budgetTokens: 10000 } },
    providerOptions: { anthropic: { effort: 'low' } },
  };
  const original = structuredClone(properties);
  const prepared = prepareProperties({ properties });
  expect(prepared).not.toBe(properties);
  expect(properties).toEqual(original);
});
