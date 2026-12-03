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

import { mergeObjects, type } from '@lowdefy/helpers';

import createDataSetRefusal from './createDataSetRefusal.js';
import describeTargetKey from '../docs/dataSets/describeTargetKey.js';
import listRedirectTargets from '../docs/dataSets/listRedirectTargets.js';
import readRedirectPaths from '../docs/dataSets/readRedirectPaths.js';
import sessionDatabaseName from '../docs/dataSets/sessionDatabaseName.js';
import uriWithDatabase from '../docs/dataSets/uriWithDatabase.js';

// Module connections are written under their module's folder (connections/<module>/<id>.json), so
// the pattern matches every depth.
const connectionPathPattern = /^connections\/.+\.json$/;

// A top-level key starting with _ is an operator over the whole properties object, so what it
// evaluates to cannot be checked before it runs.
function hasLiteralKeys(properties) {
  return type.isObject(properties) && !Object.keys(properties).some((key) => key.startsWith('_'));
}

// An array path, not the dotted one helpers' set takes: a map key may itself hold a dot.
function setAtPath({ value, path, replacement }) {
  const [key, ...rest] = path;
  if (rest.length === 0) {
    value[key] = replacement;
    return;
  }
  setAtPath({ value: value[key], path: rest, replacement });
}

// A type that names the properties holding its database addresses ({ redirect: [...paths] }):
// each address is replaced with the session's URI naming its own target's session database, so
// the type's client.db() lands there. An address the artifact cannot show refuses, naming it.
function redirectPaths({ artifact, session, paths }) {
  const entries = listRedirectTargets({ properties: artifact.properties, paths });
  const computed = entries.find((entry) => type.isNone(entry.target));
  if (!type.isUndefined(computed)) {
    throw createDataSetRefusal({
      artifact,
      session,
      reason: `its property "${computed.label}" ${computed.reason}, so the redirect cannot be checked`,
    });
  }
  const properties = structuredClone(artifact.properties);
  entries.forEach(({ path, target }) => {
    setAtPath({
      value: properties,
      path,
      replacement: uriWithDatabase({
        uri: session.databaseUri,
        databaseName: sessionDatabaseName({ session, target }),
      }),
    });
  });
  return { ...artifact, properties };
}

// The one gate for connections under a data session, for this request only. It fails closed: a
// connection is either verifiably pointed at a session database or the read throws. A type
// declares how it behaves through meta.dataSet on its plugin, in one of four modes:
// - 'redirect' takes its database from databaseUri and databaseName, so the session's URI and the
//   session database of its own target (its databaseUri secret or literal and databaseName) are
//   merged over its properties whether or not the data set lists it. Connections on different
//   targets read different databases, as they do outside the session; one whose target is computed
//   per request reads the session's first database.
// - { redirect: [...paths] } holds several database addresses (one main database and one per
//   client, say) at the properties the paths name, a `*` segment matching every key of a map. Each
//   address is replaced with the session's URI naming the session database of its own target (its
//   _secret name or literal), so different secrets read different databases. An address computed
//   per request refuses, naming its property.
// - 'walled' holds no database address and reaches MongoDB only through the walled client (the
//   resolver's walled(connectionId) argument), so it passes unchanged: the walled connections it
//   names are read through this same gate and take their session databases as redirect connections.
// - 'external' reaches an outside service and keeps its target.
// Anything else, including no declaration, refuses. The gate cannot verify a walled or external
// declaration, since properties are evaluated later and may read secrets: it is the plugin
// author's promise. Returns a new artifact and never mutates the one it read, so it stays correct if
// reads are ever cached.
function applyDataSetRedirect({ context, session, connections }) {
  const readConfigFile = context.readConfigFile;
  context.readConfigFile = async function readConfigFileForDataSet(filePath) {
    const artifact = await readConfigFile(filePath);
    if (!connectionPathPattern.test(filePath) || type.isNone(artifact)) {
      return artifact;
    }
    // Work that outlived its session's drain fails loudly rather than reach any database.
    if (session.state === 'closed') {
      throw new Error(`Data session ${session.id} has ended.`);
    }
    const mode = connections[artifact.type]?.meta?.dataSet;
    if (mode === 'external' || mode === 'walled') {
      return artifact;
    }
    const paths = readRedirectPaths(mode);
    if (type.isObject(mode) && type.isNone(paths)) {
      throw createDataSetRefusal({
        artifact,
        session,
        reason: `its type's dataSet declaration ${JSON.stringify(
          mode
        )} should list the properties that hold its database addresses, such as { redirect: ['databases.*'] }`,
      });
    }
    if (mode !== 'redirect' && type.isNone(paths)) {
      throw createDataSetRefusal({
        artifact,
        session,
        reason: 'its type does not say how to redirect it',
      });
    }
    if (!hasLiteralKeys(artifact.properties)) {
      throw createDataSetRefusal({
        artifact,
        session,
        reason: 'its properties are an operator, so the redirect cannot be checked',
      });
    }
    if (!type.isNone(paths)) {
      return redirectPaths({ artifact, session, paths });
    }
    const target = describeTargetKey({ properties: artifact.properties });
    return {
      ...artifact,
      properties: mergeObjects([
        artifact.properties,
        {
          databaseUri: session.databaseUri,
          databaseName: sessionDatabaseName({ session, target }),
        },
      ]),
    };
  };
}

export default applyDataSetRedirect;
