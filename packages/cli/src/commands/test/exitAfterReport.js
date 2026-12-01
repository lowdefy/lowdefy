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

// Ends `lowdefy test` once it has reported, with the exit code the run set. A plugin the app loads
// can hold a socket or a timer the run cannot close (a driver client from the plugin's own copy of
// a connection package, a polling interval), and Node would wait on it after the summary forever.
// stdout and stderr are drained first: written to a pipe they are asynchronous on some platforms,
// and process.exit drops what is still queued.
async function exitAfterReport() {
  await Promise.all(
    [process.stdout, process.stderr].map(
      (stream) => new Promise((resolve) => stream.write('', resolve))
    )
  );
  process.exit();
}

export default exitAfterReport;
