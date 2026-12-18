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

import { ConfigError } from '@lowdefy/errors';
import { ServerParser } from '@lowdefy/operators';
import { _app, _secret } from '@lowdefy/operators-js/operators/server';
import { type } from '@lowdefy/helpers';

import deriveDetachedSigningKey from './deriveDetachedSigningKey.js';

// The key that signs a detached call's caller across the /api/detached hop, or null when the
// deployment has none. CRON_SECRET only gates the route: it is sent whole on every hop and held by
// whatever fires the deployment's crons, so it cannot also prove who the caller is. The key comes
// from the auth secret when the app configures auth, else from LOWDEFY_DETACHED_SECRET. Both are
// the same on every instance of a deployment, and on the deployment before and after a deploy, so
// a hop that lands on another instance still verifies.
function resolveDetachedSigningKey({ appMeta, authJson, env = process.env, secrets }) {
  if (authJson.configured === true) {
    const parser = new ServerParser({
      lowdefyApp: appMeta,
      operators: { _app, _secret },
      secrets,
      user: {},
    });
    const { output, errors } = parser.parse({
      input: authJson.secret,
      location: 'auth',
      payload: {},
    });
    // getBetterAuthConfig fails startup on an auth secret that does not resolve to a string.
    if (errors.length > 0 || !type.isString(output)) {
      return null;
    }
    return deriveDetachedSigningKey({ secret: output });
  }
  if (!type.isString(env.LOWDEFY_DETACHED_SECRET) || env.LOWDEFY_DETACHED_SECRET === '') {
    return null;
  }
  // The label the key is derived with is public, so a key derived from CRON_SECRET's value lets
  // anyone holding CRON_SECRET sign any caller: the hole the signature closes.
  if (env.LOWDEFY_DETACHED_SECRET === env.CRON_SECRET) {
    throw new ConfigError(
      'LOWDEFY_DETACHED_SECRET must not equal CRON_SECRET. Set it to its own random value of 32 or more characters.'
    );
  }
  return deriveDetachedSigningKey({ secret: env.LOWDEFY_DETACHED_SECRET });
}

export default resolveDetachedSigningKey;
