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

import { MongoClient } from 'mongodb';

// Clients are cached for the lifetime of the process so requests share the driver's
// connection pool instead of paying a full connect (DNS, TLS, auth) per request.
//
// The cache is kept on globalThis, not in this module, because one process can load several
// copies of this package: a server loads its own, and an app plugin that calls these request
// functions loads the copy it resolves itself. With a cache per copy, closeClients from the
// server's copy left the plugin copy's clients open, and their sockets kept the process alive.
//
// Clients are shared per driver: copies that load the same mongodb module share one client per
// URI and options, and so one connection pool. Copies on different mongodb modules keep their own
// clients, since a copy checks driver values against its own classes (instanceof ObjectId when it
// serialises a response, instanceof MongoError when a change stream decides to resume), and a
// client of another driver returns that driver's classes. closeClients closes the clients of every
// copy, whatever its driver.
//
// The key carries the registry's shape version: a release that changes the shape takes a new key,
// so copies of different releases never read each other's entries. A copy from before the registry
// keeps a module-level cache this closeClients cannot reach.
const REGISTRY_KEY = Symbol.for('@lowdefy/connection-mongodb/clients.v1');

globalThis[REGISTRY_KEY] ??= new Map();
const clientPromisesByDriver = globalThis[REGISTRY_KEY];
if (!clientPromisesByDriver.has(MongoClient)) {
  clientPromisesByDriver.set(MongoClient, new Map());
}
const clientPromises = clientPromisesByDriver.get(MongoClient);

function getClient({ databaseUri, options }) {
  const key = `${databaseUri}:${JSON.stringify(options ?? {})}`;
  if (!clientPromises.has(key)) {
    const clientPromise = new MongoClient(databaseUri, options).connect();
    // Evict failed connects so the next request retries instead of replaying the rejection. Only
    // this connect's own entry: a connect that fails after closeClients must not evict the client
    // a later request opened in its place.
    clientPromise.catch(() => {
      if (clientPromises.get(key) === clientPromise) {
        clientPromises.delete(key);
      }
    });
    clientPromises.set(key, clientPromise);
  }
  return clientPromises.get(key);
}

async function closeClients() {
  const promises = [...clientPromisesByDriver.values()].flatMap((driverClientPromises) => {
    const driverPromises = [...driverClientPromises.values()];
    driverClientPromises.clear();
    return driverPromises;
  });
  await Promise.all(
    promises.map(async (clientPromise) => {
      try {
        const client = await clientPromise;
        await client.close();
      } catch (_error) {
        // Clients that failed to connect have nothing to close.
      }
    })
  );
}

export { closeClients };
export default getClient;
