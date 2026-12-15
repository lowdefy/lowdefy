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

import { beforeEach, expect, test, vi } from 'vitest';

// startShortcuts runs its launch work once per module load, so each case loads the module afresh
// with the quick action the app was launched with.
async function load(initial) {
  vi.resetModules();
  vi.doMock('expo-quick-actions', () => ({
    initial,
    setItems: async () => undefined,
    addListener: () => ({ remove: () => undefined }),
  }));
  vi.doMock('./openPath.js', () => ({ default: vi.fn() }));
  const { Linking } = await import('react-native');
  vi.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
  const { default: openPath } = await import('./openPath.js');
  const { default: startShortcuts } = await import('./startShortcuts.js');
  return { openPath, startShortcuts };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function createApp() {
  const root = { shortcuts: [{ id: 'new_job', title: 'New job', path: '/jobs/new', icon: null }] };
  return {
    ready: Promise.resolve(),
    session: { getState: () => ({ root }), subscribe: () => () => undefined },
    triggerAppEvent: vi.fn(),
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

test.each([null, undefined])(
  'a launch with no quick action (initial %s) starts the app and runs no shortcut',
  async (initial) => {
    const { openPath, startShortcuts } = await load(initial);
    const app = createApp();
    expect(() => startShortcuts({ app })).not.toThrow();
    await flush();
    expect(openPath).not.toHaveBeenCalled();
    expect(app.triggerAppEvent).not.toHaveBeenCalled();
  }
);
