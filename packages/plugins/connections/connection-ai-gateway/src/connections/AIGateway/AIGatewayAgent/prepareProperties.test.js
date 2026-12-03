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

test('AIGatewayAgent prepareProperties maps order and only to providerOptions.gateway', () => {
  const properties = {
    model: 'openai/gpt-5',
    ...{ order: ['vertex', 'anthropic'], only: ['anthropic', 'vertex'] },
  };
  expect(prepareProperties({ properties }).providerOptions).toEqual({
    gateway: { order: ['vertex', 'anthropic'], only: ['anthropic', 'vertex'] },
  });
});

test('AIGatewayAgent prepareProperties maps fallbackModels to providerOptions.gateway.models', () => {
  const properties = { model: 'openai/gpt-5', ...{ fallbackModels: ['openai/gpt-5-mini'] } };
  expect(prepareProperties({ properties }).providerOptions).toEqual({
    gateway: { models: ['openai/gpt-5-mini'] },
  });
});

test('AIGatewayAgent prepareProperties maps user, tags and zeroDataRetention to providerOptions.gateway', () => {
  const properties = {
    model: 'openai/gpt-5',
    ...{ user: 'user-123', tags: ['chat'], zeroDataRetention: false },
  };
  expect(prepareProperties({ properties }).providerOptions).toEqual({
    gateway: { user: 'user-123', tags: ['chat'], zeroDataRetention: false },
  });
});

test('AIGatewayAgent prepareProperties maps providerTimeouts and byok to providerOptions.gateway', () => {
  const properties = {
    model: 'openai/gpt-5',
    ...{ providerTimeouts: { byok: { openai: 5000 } }, byok: { openai: [{ apiKey: 'k' }] } },
  };
  expect(prepareProperties({ properties }).providerOptions).toEqual({
    gateway: { providerTimeouts: { byok: { openai: 5000 } }, byok: { openai: [{ apiKey: 'k' }] } },
  });
});

test('AIGatewayAgent prepareProperties merges with existing providerOptions', () => {
  const properties = {
    model: 'openai/gpt-5',
    ...{ tags: ['demo'] },
    providerOptions: { gateway: { user: 'preexisting-user' }, other: { setting: true } },
  };
  expect(prepareProperties({ properties }).providerOptions).toEqual({
    gateway: { user: 'preexisting-user', tags: ['demo'] },
    other: { setting: true },
  });
});

test('AIGatewayAgent prepareProperties returns the properties as given when no provider properties are set', () => {
  const properties = { model: 'openai/gpt-5', instructions: 'Help.' };
  expect(prepareProperties({ properties })).toBe(properties);
});

test('AIGatewayAgent prepareProperties leaves the properties it is given unchanged', () => {
  const properties = {
    model: 'openai/gpt-5',
    ...{ tags: ['demo'] },
    providerOptions: { gateway: { user: 'preexisting-user' } },
  };
  const original = structuredClone(properties);
  const prepared = prepareProperties({ properties });
  expect(prepared).not.toBe(properties);
  expect(properties).toEqual(original);
});
