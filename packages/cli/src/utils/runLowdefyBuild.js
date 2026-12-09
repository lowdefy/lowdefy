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

import { spawnProcess } from '@lowdefy/node-utils';
import { createStdOutLineHandler } from '@lowdefy/logger/cli';

async function runLowdefyBuild({ context, directory, pluginInstallFollows = false }) {
  context.logger.info({ spin: 'start' }, 'Running Lowdefy build.');
  const env = {
    ...process.env,
    LOWDEFY_BUILD_REF_RESOLVER: context.options.refResolver,
    LOWDEFY_DIRECTORY_CONFIG: context.directories.config,
    LOWDEFY_LOG_LEVEL: context.options.logLevel,
  };
  if (context.options.skipPluginChecks) env.LOWDEFY_BUILD_SKIP_PLUGIN_CHECKS = 'true';
  if (pluginInstallFollows) env.LOWDEFY_BUILD_PLUGIN_INSTALL_FOLLOWS = 'true';
  try {
    await spawnProcess({
      // installServer keeps the server's installs in step. Its skip leaves
      // package.json a subset of what is installed, which pnpm's check before
      // `pnpm run` reads as an outdated lockfile: in CI it fails, elsewhere it
      // installs and removes the app's plugins.
      args: ['--config.verify-deps-before-run=false', 'run', 'build:lowdefy'],
      command: context.pnpmCmd,
      stdOutLineHandler: createStdOutLineHandler({ context }),
      processOptions: {
        cwd: directory,
        // https://nodejs.org/en/blog/vulnerability/april-2024-security-releases-2#command-injection-via-args-parameter-of-child_processspawn-without-shell-option-enabled-on-windows-cve-2024-27980---high
        shell: process.platform === 'win32',
        env,
      },
    });
  } catch (error) {
    context.logger.info({ spin: 'fail' }, 'Running Lowdefy build.');
    throw new Error('Lowdefy build failed.', { cause: error });
  }
  context.logger.info('Lowdefy build successful.');
}

export default runLowdefyBuild;
