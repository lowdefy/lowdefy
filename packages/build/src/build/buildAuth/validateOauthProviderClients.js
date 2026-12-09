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

const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', '[::1]', 'localhost']);

function parseRedirectUri({ redirectUri }) {
  try {
    return new URL(redirectUri);
  } catch {
    return null;
  }
}

// A redirect URI is where the authorization code is sent, so the build only
// lets through the two forms a public client can receive it on safely: https,
// or http on the user's own machine (RFC 8252 - a native client listens on a
// loopback address, on a port it picks per sign-in).
function isAllowedRedirectUri({ redirectUri }) {
  const url = parseRedirectUri({ redirectUri });
  if (url === null) return false;
  if (redirectUri.includes('#') || url.username !== '' || url.password !== '') return false;
  if (url.protocol === 'https:') return true;
  return url.protocol === 'http:' && LOOPBACK_HOSTNAMES.has(url.hostname);
}

function validateOauthProviderClients({ components }) {
  const oauthProvider = components.auth.oauthProvider;
  const clientIds = new Set();
  (oauthProvider.clients ?? []).forEach((client) => {
    const configKey = client['~k'] ?? oauthProvider['~k'];
    if (clientIds.has(client.id)) {
      throw new ConfigError(`Duplicate auth "oauthProvider.clients" id "${client.id}".`, {
        configKey,
      });
    }
    clientIds.add(client.id);
    client.redirectUris.forEach((redirectUri) => {
      if (!isAllowedRedirectUri({ redirectUri })) {
        throw new ConfigError(
          `Auth "oauthProvider.clients" redirect URI "${redirectUri}" of client "${client.id}" is not allowed. Use an https URI, or an http URI on a loopback address ("127.0.0.1", "[::1]" or "localhost"), with no fragment or credentials.`,
          { configKey }
        );
      }
    });
  });
  return components;
}

export default validateOauthProviderClients;
