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

import { extendOAuthProvider } from '@better-auth/oauth-provider';
import { registerClientMetadataDocument } from '@better-auth/oauth-provider/internal';

// Persisted on every client row this discovery owns. The oauth-provider
// resolves such a row through this discovery only, so a client taken out of
// the app config stops resolving even though its row is still stored.
const REGISTERED_CLIENT_DISCOVERY_ID = 'lowdefy-registered-client';

function isStoredClientCurrent({ client, storedClient }) {
  const storedRedirectUris = storedClient.redirectUris ?? [];
  return (
    storedClient.name === client.name &&
    storedClient.disabled !== true &&
    storedRedirectUris.length === client.redirectUris.length &&
    client.redirectUris.every((uri, index) => storedRedirectUris[index] === uri)
  );
}

// The clients an app names in auth.oauthProvider.clients - MCP clients that
// identify by a fixed client_id the user types into the client, for those
// that cannot serve a CIMD document. The app config is the registry: a client
// is written to the auth database the first time it is looked up and
// rewritten when its config changes, so there is no registration endpoint to
// open. Every one is a public client - no secret, PKCE required.
function buildRegisteredClientsPlugin({ clients }) {
  const clientsById = new Map(clients.map((client) => [client.id, client]));

  const clientDiscovery = {
    id: REGISTERED_CLIENT_DISCOVERY_ID,
    matches: (clientId) => clientsById.has(clientId),
    resolve: async (ctx, clientId, storedClient) => {
      const client = clientsById.get(clientId);
      if (storedClient && isStoredClientCurrent({ client, storedClient })) {
        return storedClient;
      }
      const result = await registerClientMetadataDocument(
        ctx,
        ctx.context.getPlugin('oauth-provider').options,
        {
          clientId,
          clientDiscoveryId: REGISTERED_CLIENT_DISCOVERY_ID,
          metadata: {
            client_id: clientId,
            client_name: client.name,
            redirect_uris: client.redirectUris,
            token_endpoint_auth_method: 'none',
            grant_types: ['authorization_code', 'refresh_token'],
            response_types: ['code'],
          },
          existingClient: storedClient ?? undefined,
        }
      );
      return result.client;
    },
  };

  return {
    id: 'lowdefy-registered-clients',
    init(ctx) {
      extendOAuthProvider(ctx, { clientDiscovery });
    },
  };
}

export default buildRegisteredClientsPlugin;
