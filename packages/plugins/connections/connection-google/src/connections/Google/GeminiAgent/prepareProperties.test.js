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

test('GeminiAgent prepareProperties maps thinkingConfig to providerOptions.google', () => {
  const properties = { model: 'gemini-2.5-flash', ...{ thinkingConfig: { thinkingBudget: 1024 } } };
  expect(prepareProperties({ properties }).providerOptions).toEqual({
    google: { thinkingConfig: { thinkingBudget: 1024 } },
  });
});

test('GeminiAgent prepareProperties maps safetySettings to providerOptions.google', () => {
  const properties = {
    model: 'gemini-2.5-flash',
    ...{ safetySettings: [{ category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' }] },
  };
  expect(prepareProperties({ properties }).providerOptions).toEqual({
    google: { safetySettings: [{ category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' }] },
  });
});

test('GeminiAgent prepareProperties merges with existing providerOptions', () => {
  const properties = {
    model: 'gemini-2.5-flash',
    ...{ thinkingConfig: { thinkingBudget: 1024 } },
    providerOptions: { google: { cachedContent: 'cache-1' }, other: { setting: true } },
  };
  expect(prepareProperties({ properties }).providerOptions).toEqual({
    google: { cachedContent: 'cache-1', thinkingConfig: { thinkingBudget: 1024 } },
    other: { setting: true },
  });
});

test('GeminiAgent prepareProperties returns the properties as given when no provider properties are set', () => {
  const properties = { model: 'gemini-2.5-flash', instructions: 'Help.' };
  expect(prepareProperties({ properties })).toBe(properties);
});

test('GeminiAgent prepareProperties leaves the properties it is given unchanged', () => {
  const properties = {
    model: 'gemini-2.5-flash',
    ...{ thinkingConfig: { thinkingBudget: 1024 } },
    providerOptions: { google: { cachedContent: 'cache-1' } },
  };
  const original = structuredClone(properties);
  const prepared = prepareProperties({ properties });
  expect(prepared).not.toBe(properties);
  expect(properties).toEqual(original);
});
