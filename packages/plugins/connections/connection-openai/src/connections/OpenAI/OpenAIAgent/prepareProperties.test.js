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

test('OpenAIAgent prepareProperties maps reasoningEffort to providerOptions.openai', () => {
  const properties = { model: 'o3', ...{ reasoningEffort: 'high' } };
  expect(prepareProperties({ properties }).providerOptions).toEqual({
    openai: { reasoningEffort: 'high' },
  });
});

test('OpenAIAgent prepareProperties maps reasoningSummary to providerOptions.openai', () => {
  const properties = { model: 'o3', ...{ reasoningSummary: 'auto' } };
  expect(prepareProperties({ properties }).providerOptions).toEqual({
    openai: { reasoningSummary: 'auto' },
  });
});

test('OpenAIAgent prepareProperties merges with existing providerOptions', () => {
  const properties = {
    model: 'o3',
    ...{ reasoningEffort: 'high' },
    providerOptions: { openai: { reasoningSummary: 'detailed' }, other: { setting: true } },
  };
  expect(prepareProperties({ properties }).providerOptions).toEqual({
    openai: { reasoningSummary: 'detailed', reasoningEffort: 'high' },
    other: { setting: true },
  });
});

test('OpenAIAgent prepareProperties returns the properties as given when no provider properties are set', () => {
  const properties = { model: 'o3', instructions: 'Help.' };
  expect(prepareProperties({ properties })).toBe(properties);
});

test('OpenAIAgent prepareProperties leaves the properties it is given unchanged', () => {
  const properties = {
    model: 'o3',
    ...{ reasoningEffort: 'high' },
    providerOptions: { openai: { reasoningSummary: 'detailed' } },
  };
  const original = structuredClone(properties);
  const prepared = prepareProperties({ properties });
  expect(prepared).not.toBe(properties);
  expect(properties).toEqual(original);
});
