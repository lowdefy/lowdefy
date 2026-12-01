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

import { execFile } from 'child_process';
import { promisify } from 'util';

import { expect, test } from 'vitest';
import { type } from '@lowdefy/helpers';

const run = promisify(execFile);

const exitAfterReportUrl = new URL('./exitAfterReport.js', import.meta.url).href;

// A process that holds handles no one closes, as a plugin's driver client does (a connected socket
// and a timer), reports a line and a large block of output to a pipe, sets the exit code given, if
// any, and calls exitAfterReport.
function runHoldingHandle({ exitCode } = {}) {
  const setExitCode = type.isUndefined(exitCode) ? '' : `process.exitCode = ${exitCode};`;
  const script = `
    import net from 'net';
    import exitAfterReport from ${JSON.stringify(exitAfterReportUrl)};
    const server = net.createServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    await new Promise((resolve) => net.connect(server.address().port, '127.0.0.1', resolve));
    setInterval(() => {}, 1000);
    console.log('x'.repeat(1 << 20));
    console.log('1 passed, 0 failed of 1 journeys');
    ${setExitCode}
    await exitAfterReport();
  `;
  return run(process.execPath, ['--input-type=module', '--eval', script], {
    maxBuffer: 4 << 20,
    timeout: 10000,
  }).then(
    ({ stdout }) => ({ code: 0, stdout }),
    (error) => ({ code: error.code, signal: error.signal, stdout: error.stdout })
  );
}

test('exitAfterReport ends a process that holds an open handle, with the exit code the run set', async () => {
  const { code, signal, stdout } = await runHoldingHandle({ exitCode: 1 });
  expect(signal).toBeNull();
  expect(code).toBe(1);
  expect(stdout.endsWith('1 passed, 0 failed of 1 journeys\n')).toBe(true);
});

test('exitAfterReport ends a run that set no exit code with 0', async () => {
  const { code, stdout } = await runHoldingHandle();
  expect(code).toBe(0);
  expect(stdout.length).toBe((1 << 20) + 1 + '1 passed, 0 failed of 1 journeys\n'.length);
});
