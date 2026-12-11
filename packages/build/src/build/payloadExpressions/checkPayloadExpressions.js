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

import { type } from '@lowdefy/helpers';
import { ConfigWarning } from '@lowdefy/errors';

import collectAllowedPathPayloadRefs from './collectAllowedPathPayloadRefs.js';
import collectExpressionPayloadRefs from './collectExpressionPayloadRefs.js';
import isPayloadKeyTyped from './isPayloadKeyTyped.js';

const CHECK_SLUG = 'payload-expression';

function describeRef({ path, key }) {
  if (key === '') return `${path} (the whole payload)`;
  if (type.isNone(key)) return `${path} (a computed payload key)`;
  return `${path} (_payload "${key}")`;
}

// Two heuristic warnings over one page request or endpoint step, never build errors (decision
// payload-check-scope): a _payload value where MongoDB likely reads a "$" string as a field
// reference, and a _payload under a payloadOperators allowed path that reaches a query.
// payloadSchema and payloadOperators are the request's own, or for a step its endpoint's.
function checkPayloadExpressions({ config, payloadSchema, payloadOperators, location, context }) {
  const properties = config.properties ?? {};
  const configKey = config['~k'];

  if (type.isString(config.type) && config.type.includes('MongoDB')) {
    const refs = collectExpressionPayloadRefs({ properties }).filter(
      ({ key }) => !isPayloadKeyTyped({ payloadSchema, key })
    );
    if (refs.length > 0) {
      context.handleWarning(
        new ConfigWarning(
          `${location} puts _payload where MongoDB likely reads a "$" string as a field reference: ` +
            `${refs.map(describeRef).join(', ')}. ` +
            'A caller who sends "$password_hash" or "$$ROOT" copies those fields into the result. ' +
            'Wrap the value in $literal, or in payloadSchema type the key as a non-string, give it a pattern or list its values in an enum. ' +
            'This check does not follow _step, _state, _item or operator wrappers.',
          { configKey, checkSlug: CHECK_SLUG }
        )
      );
    }
  }

  if (type.isObject(payloadOperators) && type.isArray(payloadOperators.allow)) {
    const refs = collectAllowedPathPayloadRefs({ properties, allow: payloadOperators.allow });
    if (refs.length > 0) {
      context.handleWarning(
        new ConfigWarning(
          `${location} reads payload paths that payloadOperators allows "$" keys under in a query: ` +
            `${refs.map(describeRef).join(', ')}. ` +
            'A caller can send MongoDB operators there. ' +
            'Allow only paths the request stores, never paths it queries with.',
          { configKey, checkSlug: CHECK_SLUG }
        )
      );
    }
  }
}

export default checkPayloadExpressions;
