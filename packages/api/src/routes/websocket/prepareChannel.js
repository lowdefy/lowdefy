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

import { type } from '@lowdefy/helpers';

import authorizeViewWebsocket from './authorizeViewWebsocket.js';
import authorizeWebsocket from './authorizeWebsocket.js';
import checkWebsocketAccess from './checkWebsocketAccess.js';
import checkConnectionRead from '../request/checkConnectionRead.js';
import getConnection from '../connections/getConnection.js';
import getConnectionConfig from '../connections/getConnectionConfig.js';
import getWebsocketConfig from './getWebsocketConfig.js';
import getWebsocketResolver from './getWebsocketResolver.js';
import refusePayloadOperators from '../endpoints/refusePayloadOperators.js';
import resolveTenancy from '../request/resolveTenancy.js';

import createEvaluateOperators from '../../context/createEvaluateOperators.js';

// Shared preparation for subscribe and publish frames: load config, authorize,
// resolve the websocket type, and evaluate server operators per subscription.
// Properties are evaluated with the subscriber's payload and user, so the same
// websocket definition can produce user- or filter-specific channels. The
// evaluated result is the channel identity — subscribers whose evaluation is
// identical share one running source.
//
// After the role check, the websocket's check endpoint runs, before anything is
// evaluated for a caller it refuses. The check is per caller and not part of the channel
// identity, so subscribers that each pass still share a source. A publish is
// checked too, with the same empty payload its properties are evaluated with,
// so a caller the check refuses can not publish into a channel either.
async function prepareChannel(context, { websocketId, payload }) {
  context.evaluateOperators = createEvaluateOperators(context);

  await authorizeViewWebsocket(context, { websocketId });
  const websocketConfig = await getWebsocketConfig(context, { websocketId });
  authorizeWebsocket(context, { websocketConfig });
  // The subscriber's client sent the payload, which properties and the check endpoint read, so
  // it is held to the outside-caller rule even when the websocket has no check endpoint
  // (refusePayloadOperators). A websocket has no payloadOperators.
  refusePayloadOperators({ payload, subject: `Websocket "${websocketId}"` });
  await checkWebsocketAccess(context, { payload, websocketConfig });
  const websocketResolver = getWebsocketResolver(context, { websocketConfig });

  let connectionProperties = null;
  let tenant = null;
  if (!type.isNone(websocketConfig.connectionId)) {
    const connectionConfig = await getConnectionConfig(context, {
      connectionId: websocketConfig.connectionId,
      configKey: websocketConfig['~k'],
    });
    // Validates the connection type exists — resolver lookup is on the
    // websocket type itself, not nested on the connection.
    const connection = getConnection(context, { connectionConfig });
    // A change stream is a read on a separate execution path — the tenant
    // verdict is resolved per subscriber exactly like per request, and joins
    // the channel identity so callers from different orgs never share a
    // running source (see createChannelRegistry getChannelKey).
    // A change stream only reads, so the write guard does not apply.
    ({ tenant } = resolveTenancy(context, {
      connection,
      connectionConfig,
      requestConfig: websocketConfig,
    }));
    connectionProperties = context.evaluateOperators({
      input: connectionConfig.properties ?? {},
      location: connectionConfig.connectionId,
      payload,
      state: {},
      steps: {},
    });
    // A subscription reads the connection, so a connection that refuses reads
    // refuses subscriptions, as it refuses read requests. Unlike a request
    // type, a websocket type is checked unless its meta opts out with
    // checkRead: false - a type that declares nothing still reads.
    checkConnectionRead(context, {
      connectionConfig,
      connectionProperties,
      requestConfig: websocketConfig,
      requestResolver: { meta: { checkRead: websocketResolver.meta?.checkRead !== false } },
    });
  }

  const properties = context.evaluateOperators({
    input: websocketConfig.properties ?? {},
    location: websocketConfig.websocketId,
    payload,
    state: {},
    steps: {},
  });

  return { connectionProperties, properties, tenant, websocketConfig, websocketResolver };
}

export default prepareChannel;
