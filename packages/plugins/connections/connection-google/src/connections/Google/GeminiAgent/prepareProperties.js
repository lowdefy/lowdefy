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

// Maps GeminiAgent's thinkingConfig and safetySettings into providerOptions.google. The API runs
// this on the properties it evaluated for one caller, for the agent a chat runs and for each sub-
// agent, and the result is a new object, so nothing is written onto the properties it is given.
function prepareProperties({ properties }) {
  const google = {};
  if (properties.thinkingConfig) google.thinkingConfig = properties.thinkingConfig;
  if (properties.safetySettings) google.safetySettings = properties.safetySettings;

  if (Object.keys(google).length === 0) {
    return properties;
  }
  return {
    ...properties,
    providerOptions: {
      ...properties.providerOptions,
      google: { ...properties.providerOptions?.google, ...google },
    },
  };
}

export default prepareProperties;
