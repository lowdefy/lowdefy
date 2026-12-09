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

// Clients close as a run ends or while its failure is being thrown, so a client that fails to
// close is dropped rather than replacing the run's own result or error.
async function closeMcpClients({ mcpClients }) {
  await Promise.all(mcpClients.map(({ client }) => client.close().catch(() => {})));
}

export default closeMcpClients;
