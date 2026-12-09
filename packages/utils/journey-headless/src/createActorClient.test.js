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

import { expect, test, vi } from 'vitest';

import createActorClient from './createActorClient.js';

function createClient({ authConfigured = true, resolveUser }) {
  return createActorClient({
    actor: { calls: [], messages: [], user: 'member' },
    host: {
      call: async () => ({}),
      errorSink: { add: () => undefined },
      readArtifact: (name) => (name === 'auth.json' ? { configured: authConfigured } : null),
      resolveUser,
    },
    onBrowserOnly: () => undefined,
    onTrace: () => undefined,
    plugins: {
      actions: {},
      blockMetas: { Box: { category: 'container' } },
      jsMap: {},
      operators: {},
    },
    rootConfig: { home: { configured: false, pageId: 'home' }, menus: [] },
    router: { back: () => undefined, push: () => undefined, replace: () => undefined },
  });
}

test("UpdateSession sets the actor's user again, as the host resolves it", async () => {
  const member = { id: 'u1', roles: ['member'] };
  const resolveUser = vi.fn(() => member);
  const { lowdefy } = createClient({ resolveUser });
  lowdefy.user = { id: 'u1', roles: [] };
  await lowdefy._internal.auth.updateSession();
  expect(lowdefy.user).toEqual(member);
  expect(resolveUser).toHaveBeenCalledWith('member');
});

test('UpdateSession for an actor with no user leaves the page signed out', async () => {
  const { lowdefy } = createClient({ resolveUser: () => null });
  await lowdefy._internal.auth.updateSession();
  expect(lowdefy.user).toBeNull();
});

test('UpdateSession in an app with no auth stack fails as the web client fails it', async () => {
  const { lowdefy } = createClient({ authConfigured: false, resolveUser: () => null });
  await expect(lowdefy._internal.auth.updateSession()).rejects.toThrow(
    'Auth is not configured. Add an "auth" section to lowdefy.yaml to use auth actions.'
  );
});

test('createActorClient freezes the block config of the contexts it builds', () => {
  const { appContext, lowdefy } = createActorClient({
    actor: { calls: [], messages: [], user: null },
    host: { call: async () => ({}), errorSink: { add: () => undefined } },
    onBrowserOnly: () => undefined,
    onTrace: () => undefined,
    plugins: {
      actions: {},
      blockMetas: { Box: { category: 'container' } },
      jsMap: {},
      operators: {},
    },
    rootConfig: {
      events: { onInit: [{ id: 'init', type: 'SetState', params: { ready: true } }] },
      home: { configured: false, pageId: 'home' },
      menus: [],
    },
    router: { back: () => undefined, push: () => undefined, replace: () => undefined },
  });

  expect(lowdefy._internal.freezeConfig).toBe(true);
  const appRoot = appContext._internal.RootSlots.slots.root.blocks[0];
  expect(Object.isFrozen(appRoot.events)).toBe(true);
});
