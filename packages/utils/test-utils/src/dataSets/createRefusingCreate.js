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

// The create of a connection type that reaches an outside service, under a data session. create
// builds an agent's model client (Anthropic, OpenAI, AIGateway, Google) or an MCP server's config
// (Mcp), and the agent then calls the service itself: there is no request to record and answer
// with null, as sinkExternalConnections does for request resolvers, so it refuses.
function createRefusingCreate({ connectionType, session }) {
  return function refusingCreate() {
    throw new ConfigError(
      `Connection type ${connectionType} cannot run under data set "${session.name}": an agent or MCP server built on it would call the real service, and a data set records requests but cannot answer for an agent.`
    );
  };
}

export default createRefusingCreate;
