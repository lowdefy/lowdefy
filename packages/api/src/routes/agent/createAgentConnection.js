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

import getConnection from '../connections/getConnection.js';
import getConnectionConfig from '../connections/getConnectionConfig.js';

// Creates the provider instance (e.g. the Anthropic client) for the connection an agent names.
async function createAgentConnection(context, { agentConfig }) {
  const connectionConfig = await getConnectionConfig(context, {
    connectionId: agentConfig.connectionId,
    configKey: agentConfig['~k'],
  });
  const connection = getConnection(context, { connectionConfig });
  const connectionProperties = context.evaluateOperators({
    input: connectionConfig.properties ?? {},
    location: connectionConfig.connectionId,
    payload: {},
    state: {},
    steps: {},
  });
  return connection.create({ connection: connectionProperties });
}

export default createAgentConnection;
