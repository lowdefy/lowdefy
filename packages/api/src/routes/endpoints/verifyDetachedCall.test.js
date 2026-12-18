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
import { serializer } from '@lowdefy/helpers';

import signDetachedCall from './signDetachedCall.js';
import verifyDetachedCall from './verifyDetachedCall.js';

const key = Buffer.from('deployment-detached-key');
const now = 1_800_000_000_000;

const systemPrincipal = {
  user: serializer.serialize({ id: 'bot', name: 'Bot' }),
  system: true,
  organizationId: 'org_a',
  agent: null,
  viewSession: null,
};

function signedBody(callOverrides = {}, signingKey = key) {
  return signDetachedCall({
    key: signingKey,
    call: {
      endpointId: 'sync',
      issuedAt: now,
      payload: serializer.serialize({ id: 1 }),
      principal: systemPrincipal,
      credentials: [],
      ...callOverrides,
    },
  });
}

// Re-signs nothing: writes a new call into a body that keeps the signature it was sent with, as
// someone holding CRON_SECRET and one captured body could.
function withEditedCall(body, edit) {
  const call = JSON.parse(body.call);
  edit(call);
  return { ...body, call: JSON.stringify(call) };
}

test('verifyDetachedCall accepts a call this deployment signed and returns it', () => {
  const { call, refusal } = verifyDetachedCall({
    body: signedBody(),
    endpointId: 'sync',
    key,
    now: now + 500,
  });
  expect(refusal).toBeUndefined();
  expect(call.principal).toEqual(systemPrincipal);
  expect(serializer.deserialize(call.payload)).toEqual({ id: 1 });
});

test('verifyDetachedCall refuses a hand-built principal sent without a signature', () => {
  // The old body shape: a principal claimed in the clear.
  const body = { payload: {}, principal: systemPrincipal, credentials: [] };
  expect(verifyDetachedCall({ body, endpointId: 'sync', key, now })).toEqual({
    refusal: 'unsigned',
  });
});

test('verifyDetachedCall refuses a principal signed with another key', () => {
  const body = signedBody({}, Buffer.from('a key from another deployment'));
  expect(verifyDetachedCall({ body, endpointId: 'sync', key, now })).toEqual({
    refusal: 'bad_signature',
  });
});

test('verifyDetachedCall refuses a signed call whose principal was raised to a system run', () => {
  const body = withEditedCall(
    signedBody({ principal: { ...systemPrincipal, system: false, organizationId: null } }),
    (call) => {
      call.principal.system = true;
    }
  );
  expect(verifyDetachedCall({ body, endpointId: 'sync', key, now })).toEqual({
    refusal: 'bad_signature',
  });
});

test('verifyDetachedCall refuses a signed call moved to another organization', () => {
  const body = withEditedCall(signedBody(), (call) => {
    call.principal.organizationId = 'org_b';
  });
  expect(verifyDetachedCall({ body, endpointId: 'sync', key, now })).toEqual({
    refusal: 'bad_signature',
  });
});

test('verifyDetachedCall refuses a signed call whose stand-in caller was swapped', () => {
  const body = withEditedCall(signedBody(), (call) => {
    call.principal.user = serializer.serialize({ id: 'admin', name: 'Admin' });
  });
  expect(verifyDetachedCall({ body, endpointId: 'sync', key, now })).toEqual({
    refusal: 'bad_signature',
  });
});

test('verifyDetachedCall refuses a signed call whose payload was changed', () => {
  const body = withEditedCall(signedBody(), (call) => {
    call.payload = serializer.serialize({ id: 2 });
  });
  expect(verifyDetachedCall({ body, endpointId: 'sync', key, now })).toEqual({
    refusal: 'bad_signature',
  });
});

test('verifyDetachedCall refuses a signed call posted to another endpoint', () => {
  expect(verifyDetachedCall({ body: signedBody(), endpointId: 'delete_all', key, now })).toEqual({
    refusal: 'other_endpoint',
  });
});

test('verifyDetachedCall refuses a signed call replayed after a minute', () => {
  expect(
    verifyDetachedCall({ body: signedBody(), endpointId: 'sync', key, now: now + 60_001 })
  ).toEqual({ refusal: 'expired' });
});

test('verifyDetachedCall takes a call stamped a little ahead of its clock, not far ahead', () => {
  expect(
    verifyDetachedCall({ body: signedBody(), endpointId: 'sync', key, now: now - 5_000 }).refusal
  ).toBeUndefined();
  expect(
    verifyDetachedCall({ body: signedBody(), endpointId: 'sync', key, now: now - 30_001 })
  ).toEqual({ refusal: 'expired' });
});

test('verifyDetachedCall refuses a signed call with no time on it', () => {
  const body = signedBody({ issuedAt: undefined });
  expect(verifyDetachedCall({ body, endpointId: 'sync', key, now })).toEqual({
    refusal: 'expired',
  });
});

test('verifyDetachedCall refuses every call on a deployment with no signing key', () => {
  expect(verifyDetachedCall({ body: signedBody(), endpointId: 'sync', key: null, now })).toEqual({
    refusal: 'no_signing_key',
  });
});
