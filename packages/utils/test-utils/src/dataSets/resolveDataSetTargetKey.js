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

// The target key of a database a secret's URI names with no database name: the key a
// MongoDBCollection with that databaseUri and no databaseName has, and the key of that address on a
// type that declares { redirect: [...paths] }.
function secretTargetKey(secret) {
  return JSON.stringify([`secret:${secret}`, null]);
}

function listNamedSecrets({ databaseTargets }) {
  return databaseTargets
    .map((key) => JSON.parse(key))
    .filter(([uri, databaseName]) => uri.startsWith('secret:') && databaseName === null)
    .map(([uri]) => uri.slice('secret:'.length));
}

// A data set key of the form <collection>@<SECRET_NAME> loads that collection into the database the
// secret's URI names, for a plugin type that holds its addresses at { redirect: [...paths] } and has
// no MongoDBCollection connection per collection. "@" never appears in a connection id, so the two
// key forms cannot collide. The secret must be one a built connection reads its database from with
// no database name, so a misspelt secret fails here rather than loading a database nothing reads.
// Returns { collection, target }.
function resolveDataSetTargetKey({ dataSetName, key, databaseTargets }) {
  const at = key.lastIndexOf('@');
  const collection = key.slice(0, at);
  const secret = key.slice(at + 1);
  const where = `Data set "${dataSetName}" key "${key}"`;
  if (collection.length === 0 || secret.length === 0) {
    throw new Error(
      `${where} should be <collection>@<secret name>, such as jobs@MONGODB_URI_CLIENT_A.`
    );
  }
  const target = secretTargetKey(secret);
  if (!databaseTargets.includes(target)) {
    const named = listNamedSecrets({ databaseTargets });
    throw new Error(
      `${where} names secret "${secret}", but no connection reads its database from that secret. ${
        named.length === 0
          ? 'No connection reads its database from a secret alone.'
          : `Secrets a key can name: ${named.join(', ')}.`
      }`
    );
  }
  return { collection, target };
}

export default resolveDataSetTargetKey;
