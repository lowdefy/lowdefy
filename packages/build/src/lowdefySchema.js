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

// Plugin rule ids are check slugs too, so the schema accepts any kebab-case
// slug; addKeys checks built-in slugs and records the rest for the rules runner.
const ignoreBuildChecksSchema = {
  oneOf: [
    { const: true },
    {
      type: 'array',
      items: {
        type: 'string',
        pattern: '^[a-z0-9]+(-[a-z0-9]+)*$',
      },
    },
  ],
};

const apiScheduleSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['cron'],
  properties: {
    '~k': {},
    '~r': {},
    '~l': {},
    cron: {
      type: 'string',
      errorMessage: {
        type: 'Api endpoint "schedules[].cron" should be a cron expression string.',
      },
    },
    payload: {
      type: 'object',
      errorMessage: {
        type: 'Api endpoint "schedules[].payload" should be an object.',
      },
    },
  },
  errorMessage: {
    type: 'Api endpoint "schedules[]" should be an object.',
    required: {
      cron: 'Api endpoint schedule should have required property "cron".',
    },
  },
};

// Runtime operators in class are evaluated by the client before the value
// reaches the block, so an operator is accepted wherever a string is. Inlined
// rather than $ref'd so the class errorMessages replace the branch errors.
const operator = {
  type: 'object',
  minProperties: 1,
  maxProperties: 1,
  patternProperties: { '^_': {} },
  additionalProperties: false,
};

const classValue = {
  anyOf: [
    { type: 'string' },
    operator,
    {
      type: 'array',
      items: { anyOf: [{ type: 'string' }, operator] },
    },
  ],
};

export default {
  $schema: 'http://json-schema.org/draft-07/schema#',
  $id: 'http://lowdefy.com/appSchema.json',
  type: 'object',
  title: 'Lowdefy App Schema',
  definitions: {
    action: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'type'],
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        async: {
          type: 'boolean',
          errorMessage: {
            type: 'Action "async" should be a boolean.',
          },
        },
        id: {
          type: 'string',
          errorMessage: {
            type: 'Action "id" should be a string.',
          },
        },
        messages: {},
        params: {},
        skip: {},
        type: {
          type: 'string',
          errorMessage: {
            type: 'Action "type" should be a string.',
          },
        },
      },
      errorMessage: {
        type: 'Action should be an object.',
        required: {
          id: 'Action should have required property "id".',
          type: 'Action should have required property "type".',
        },
      },
    },
    actionOrControl: {
      anyOf: [
        { $ref: '#/definitions/action' },
        { $ref: '#/definitions/controlIf' },
        { $ref: '#/definitions/controlSwitch' },
        { $ref: '#/definitions/controlReturn' },
      ],
    },
    controlIf: {
      type: 'object',
      additionalProperties: false,
      required: [':if', ':then'],
      properties: {
        '~r': {},
        '~l': {},
        ':if': {},
        ':then': {
          type: 'array',
          items: {
            $ref: '#/definitions/actionOrControl',
          },
          errorMessage: {
            type: 'Control ":then" should be an array of actions.',
          },
        },
        ':else': {
          type: 'array',
          items: {
            $ref: '#/definitions/actionOrControl',
          },
          errorMessage: {
            type: 'Control ":else" should be an array of actions.',
          },
        },
      },
      errorMessage: {
        type: 'Control ":if" should be an object.',
        required: {
          ':then': 'Control ":if" should have required property ":then".',
        },
      },
    },
    controlReturn: {
      type: 'object',
      additionalProperties: false,
      required: [':return'],
      properties: {
        '~r': {},
        '~l': {},
        ':return': {},
      },
      errorMessage: {
        type: 'Control ":return" should be an object.',
      },
    },
    controlSwitch: {
      type: 'object',
      additionalProperties: false,
      required: [':switch'],
      properties: {
        '~r': {},
        '~l': {},
        ':switch': {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: [':case', ':then'],
            properties: {
              '~r': {},
              '~l': {},
              ':case': {},
              ':then': {
                type: 'array',
                items: {
                  $ref: '#/definitions/actionOrControl',
                },
                errorMessage: {
                  type: 'Control ":then" should be an array of actions.',
                },
              },
            },
            errorMessage: {
              type: 'Control ":switch" cases should be objects.',
              required: {
                ':case': 'Control ":switch" case should have required property ":case".',
                ':then': 'Control ":switch" case should have required property ":then".',
              },
            },
          },
          errorMessage: {
            type: 'Control ":switch" should be an array of case objects.',
          },
        },
        ':default': {
          type: 'array',
          items: {
            $ref: '#/definitions/actionOrControl',
          },
          errorMessage: {
            type: 'Control ":default" should be an array of actions.',
          },
        },
      },
      errorMessage: {
        type: 'Control ":switch" should be an object.',
      },
    },
    agent: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'type', 'connectionId'],
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        id: {
          type: 'string',
          errorMessage: {
            type: 'Agent "id" should be a string.',
          },
        },
        type: {
          type: 'string',
          errorMessage: {
            type: 'Agent "type" should be a string.',
          },
        },
        connectionId: {
          type: 'string',
          errorMessage: {
            type: 'Agent "connectionId" should be a string.',
          },
        },
        properties: {
          type: 'object',
          errorMessage: {
            type: 'Agent "properties" should be an object.',
          },
        },
        tools: {
          type: 'array',
          items: {
            anyOf: [
              { type: 'string' },
              {
                type: 'object',
                required: ['endpointId'],
                properties: {
                  endpointId: { type: 'string' },
                  name: { type: 'string' },
                  confirm: {
                    const: true,
                  },
                },
                additionalProperties: false,
              },
            ],
          },
          errorMessage: {
            type: 'Agent "tools" should be an array.',
          },
        },
        mcp: {
          type: 'array',
          items: {
            anyOf: [
              { type: 'string' },
              {
                type: 'object',
                properties: {
                  connectionId: { type: 'string' },
                  url: { type: 'string' },
                  transport: {
                    type: 'string',
                    enum: ['http', 'sse', 'stdio'],
                    default: 'http',
                  },
                  headers: { type: 'object' },
                  command: { type: 'string' },
                  args: { type: 'array', items: { type: 'string' } },
                  env: { type: 'object' },
                  confirm: { const: true },
                },
                additionalProperties: false,
              },
            ],
          },
          errorMessage: {
            type: 'Agent "mcp" should be an array.',
          },
        },
        hooks: {
          type: 'object',
          properties: {
            onStart: { type: 'array', items: { type: 'string' } },
            onStepStart: { type: 'array', items: { type: 'string' } },
            onToolCallStart: { type: 'array', items: { type: 'string' } },
            onToolCallFinish: { type: 'array', items: { type: 'string' } },
            onStepFinish: { type: 'array', items: { type: 'string' } },
            onFinish: { type: 'array', items: { type: 'string' } },
          },
          errorMessage: {
            type: 'Agent "hooks" should be an object.',
          },
        },
        redact: {
          type: 'object',
          errorMessage: {
            type: 'Agent "redact" should be an object.',
          },
        },
        agents: {
          type: 'array',
          items: {
            anyOf: [
              { type: 'string' },
              {
                type: 'object',
                required: ['agentId'],
                properties: {
                  agentId: { type: 'string' },
                  name: { type: 'string' },
                  description: { type: 'string' },
                  inputSchema: { type: 'object' },
                },
                additionalProperties: false,
              },
            ],
          },
          errorMessage: {
            type: 'Agent "agents" should be an array.',
          },
        },
      },
      errorMessage: {
        type: 'Agent should be an object.',
        required: {
          id: 'Agent should have required property "id".',
          type: 'Agent should have required property "type".',
          connectionId: 'Agent should have required property "connectionId".',
        },
      },
    },
    app: {
      type: 'object',
      additionalProperties: false,
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        email: {
          type: 'object',
          errorMessage: {
            type: 'App "app.email" should be an object.',
          },
          properties: {
            logo: {
              type: 'string',
              errorMessage: {
                type: 'App "app.email.logo" should be a string.',
              },
            },
            companyName: {
              type: 'string',
              errorMessage: {
                type: 'App "app.email.companyName" should be a string.',
              },
            },
            primaryColor: {
              type: 'string',
              errorMessage: {
                type: 'App "app.email.primaryColor" should be a string.',
              },
            },
            signature: {
              type: 'string',
              errorMessage: {
                type: 'App "app.email.signature" should be a string.',
              },
            },
            footer: {
              type: 'string',
              errorMessage: {
                type: 'App "app.email.footer" should be a string.',
              },
            },
          },
        },
        html: {
          type: 'object',
          errorMessage: {
            type: 'App "app.html" should be an object.',
          },
          properties: {
            appendBody: {
              type: 'string',
              errorMessage: {
                type: 'App "app.html.appendBody" should be a string.',
              },
            },
            appendHead: {
              type: 'string',
              errorMessage: {
                type: 'App "app.html.appendHead" should be a string.',
              },
            },
          },
        },
      },
    },
    authConfig: {
      type: 'object',
      additionalProperties: false,
      errorMessage: {
        type: 'App "auth" should be an object.',
        additionalProperties:
          'App "auth" contains an unknown property. Auth keys are registered explicitly; check for typos.',
      },
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        database: {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'type'],
          properties: {
            '~ignoreBuildChecks': {},
            '~r': {},
            '~l': {},
            id: {
              type: 'string',
              errorMessage: {
                type: 'Auth "database.id" should be a string.',
              },
            },
            type: {
              type: 'string',
              errorMessage: {
                type: 'Auth "database.type" should be a string.',
              },
            },
            properties: {
              type: 'object',
              errorMessage: {
                type: 'Auth "database.properties" should be an object.',
              },
            },
          },
          errorMessage: {
            type: 'Auth "database" should be an object.',
            required: {
              id: 'Auth "database" should have required property "id".',
              type: 'Auth "database" should have required property "type".',
            },
          },
        },
        secret: {
          type: 'object',
          errorMessage: {
            type: 'Auth "secret" should be a _secret operator reference.',
          },
        },
        emailAndPassword: {
          type: 'object',
          additionalProperties: false,
          required: ['enabled'],
          properties: {
            '~ignoreBuildChecks': {},
            '~r': {},
            '~l': {},
            enabled: {
              type: 'boolean',
              errorMessage: {
                type: 'Auth "emailAndPassword.enabled" should be a boolean.',
              },
            },
            requireEmailVerification: {
              type: 'boolean',
              errorMessage: {
                type: 'Auth "emailAndPassword.requireEmailVerification" should be a boolean.',
              },
            },
            minPasswordLength: {
              type: 'integer',
              errorMessage: {
                type: 'Auth "emailAndPassword.minPasswordLength" should be an integer.',
              },
            },
            disableSignUp: {
              type: 'boolean',
              errorMessage: {
                type: 'Auth "emailAndPassword.disableSignUp" should be a boolean.',
              },
            },
          },
          errorMessage: {
            type: 'Auth "emailAndPassword" should be an object.',
            required: {
              enabled: 'Auth "emailAndPassword" should have required property "enabled".',
            },
          },
        },
        magicLink: {
          type: 'object',
          additionalProperties: false,
          required: ['enabled'],
          properties: {
            '~ignoreBuildChecks': {},
            '~r': {},
            '~l': {},
            enabled: {
              type: 'boolean',
              errorMessage: {
                type: 'Auth "magicLink.enabled" should be a boolean.',
              },
            },
            expiresIn: {
              type: 'integer',
              errorMessage: {
                type: 'Auth "magicLink.expiresIn" should be an integer (seconds).',
              },
            },
            disableSignUp: {
              type: 'boolean',
              errorMessage: {
                type: 'Auth "magicLink.disableSignUp" should be a boolean.',
              },
            },
          },
          errorMessage: {
            type: 'Auth "magicLink" should be an object.',
            required: {
              enabled: 'Auth "magicLink" should have required property "enabled".',
            },
          },
        },
        emailOTP: {
          type: 'object',
          additionalProperties: false,
          required: ['enabled'],
          properties: {
            '~ignoreBuildChecks': {},
            '~r': {},
            '~l': {},
            enabled: {
              type: 'boolean',
              errorMessage: {
                type: 'Auth "emailOTP.enabled" should be a boolean.',
              },
            },
            otpLength: {
              type: 'integer',
              errorMessage: {
                type: 'Auth "emailOTP.otpLength" should be an integer.',
              },
            },
            expiresIn: {
              type: 'integer',
              errorMessage: {
                type: 'Auth "emailOTP.expiresIn" should be an integer (seconds).',
              },
            },
            allowedAttempts: {
              type: 'integer',
              errorMessage: {
                type: 'Auth "emailOTP.allowedAttempts" should be an integer.',
              },
            },
            disableSignUp: {
              type: 'boolean',
              errorMessage: {
                type: 'Auth "emailOTP.disableSignUp" should be a boolean.',
              },
            },
          },
          errorMessage: {
            type: 'Auth "emailOTP" should be an object.',
            additionalProperties:
              'Auth "emailOTP" contains an unknown property. The known properties are "enabled", "otpLength", "expiresIn", "allowedAttempts" and "disableSignUp".',
            required: {
              enabled: 'Auth "emailOTP" should have required property "enabled".',
            },
          },
        },
        // Auth email references an SMTP connection by id — the connection owns
        // "from", "replyTo", the transport, and the delivery filter. There is
        // no inline transport shape; the runtime reads only connectionId and
        // templates (createSendEmail / renderAuthEmail).
        email: {
          type: 'object',
          additionalProperties: false,
          required: ['connectionId'],
          properties: {
            '~ignoreBuildChecks': {},
            '~r': {},
            '~l': {},
            connectionId: {
              type: 'string',
              errorMessage: {
                type: 'Auth "email.connectionId" should be a string — the id of an SMTP connection in "connections".',
              },
            },
            templates: {
              type: 'object',
              additionalProperties: false,
              properties: {
                '~ignoreBuildChecks': {},
                '~r': {},
                '~l': {},
                verifyEmail: {
                  type: 'string',
                  errorMessage: {
                    type: 'Auth "email.templates.verifyEmail" should be a string — a notification id from "notifications".',
                  },
                },
                resetPassword: {
                  type: 'string',
                  errorMessage: {
                    type: 'Auth "email.templates.resetPassword" should be a string — a notification id from "notifications".',
                  },
                },
                magicLink: {
                  type: 'string',
                  errorMessage: {
                    type: 'Auth "email.templates.magicLink" should be a string — a notification id from "notifications".',
                  },
                },
                invitation: {
                  type: 'string',
                  errorMessage: {
                    type: 'Auth "email.templates.invitation" should be a string — a notification id from "notifications".',
                  },
                },
                emailOTP: {
                  type: 'string',
                  errorMessage: {
                    type: 'Auth "email.templates.emailOTP" should be a string — a notification id from "notifications".',
                  },
                },
              },
              errorMessage: {
                type: 'Auth "email.templates" should be an object mapping auth email flows (verifyEmail, resetPassword, magicLink, invitation, emailOTP) to notification ids.',
              },
            },
          },
          errorMessage: {
            type: 'Auth "email" should be an object.',
            required: {
              connectionId:
                'Auth "email" should have required property "connectionId" — the id of an SMTP connection in "connections". The old inline "from"/"provider" transport shape moved onto the SMTP connection.',
            },
            additionalProperties:
              'Auth "email" should only have properties "connectionId" and "templates". The old inline "from"/"provider" transport shape moved onto the SMTP connection referenced by "connectionId".',
          },
        },
        providers: {
          type: 'array',
          errorMessage: {
            type: 'Auth "providers" should be an array.',
          },
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['id', 'type'],
            properties: {
              '~ignoreBuildChecks': {},
              '~r': {},
              '~l': {},
              id: {
                type: 'string',
                errorMessage: {
                  type: 'Auth provider "id" should be a string.',
                },
              },
              type: {
                type: 'string',
                errorMessage: {
                  type: 'Auth provider "type" should be a string.',
                },
              },
              properties: {
                type: 'object',
                errorMessage: {
                  type: 'Auth provider "properties" should be an object.',
                },
              },
              twoFactorTrusted: {
                type: 'boolean',
                description:
                  'Skip the engine two-factor challenge for sign-ins through this provider, because the IdP is trusted to have enforced MFA itself. Declared, not verified - the engine cannot confirm what the IdP enforced and checks nothing. Unrelated to account.accountLinking.trustedProviders, which is about trusting the provider email claim.',
                errorMessage: {
                  type: 'Auth provider "twoFactorTrusted" should be a boolean.',
                },
              },
            },
            errorMessage: {
              type: 'Auth provider should be an object.',
              required: {
                id: 'Auth provider should have required property "id".',
                type: 'Auth provider should have required property "type".',
              },
            },
          },
        },
        roles: {
          type: 'array',
          errorMessage: {
            type: 'Auth "roles" should be an array.',
          },
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['id'],
            properties: {
              '~ignoreBuildChecks': {},
              '~r': {},
              '~l': {},
              id: {
                type: 'string',
                errorMessage: {
                  type: 'Auth "roles[].id" should be a string.',
                },
              },
              label: {
                type: 'string',
                errorMessage: {
                  type: 'Auth "roles[].label" should be a string.',
                },
              },
              description: {
                type: 'string',
                errorMessage: {
                  type: 'Auth "roles[].description" should be a string.',
                },
              },
            },
            errorMessage: {
              type: 'Auth role entry should be an object.',
              additionalProperties:
                'Auth role entry has an unknown property. Allowed: "id", "label", "description".',
              required: {
                id: 'Auth role entries should have required property "id".',
              },
            },
          },
        },
        session: {
          type: 'object',
          additionalProperties: false,
          properties: {
            '~ignoreBuildChecks': {},
            '~r': {},
            '~l': {},
            expiresIn: {
              type: 'integer',
              errorMessage: {
                type: 'Auth "session.expiresIn" should be an integer (seconds).',
              },
            },
            updateAge: {
              type: 'integer',
              errorMessage: {
                type: 'Auth "session.updateAge" should be an integer (seconds).',
              },
            },
            cookieCache: {
              type: 'object',
              additionalProperties: false,
              properties: {
                '~ignoreBuildChecks': {},
                '~r': {},
                '~l': {},
                enabled: {
                  type: 'boolean',
                  errorMessage: {
                    type: 'Auth "session.cookieCache.enabled" should be a boolean.',
                  },
                },
                maxAge: {
                  type: 'integer',
                  errorMessage: {
                    type: 'Auth "session.cookieCache.maxAge" should be an integer (seconds).',
                  },
                },
              },
              errorMessage: {
                type: 'Auth "session.cookieCache" should be an object.',
              },
            },
            crossSubDomainCookies: {
              type: 'object',
              additionalProperties: false,
              properties: {
                '~ignoreBuildChecks': {},
                '~r': {},
                '~l': {},
                enabled: {
                  type: 'boolean',
                  errorMessage: {
                    type: 'Auth "session.crossSubDomainCookies.enabled" should be a boolean.',
                  },
                },
                domain: {
                  type: 'string',
                  errorMessage: {
                    type: 'Auth "session.crossSubDomainCookies.domain" should be a string.',
                  },
                },
              },
              errorMessage: {
                type: 'Auth "session.crossSubDomainCookies" should be an object.',
              },
            },
          },
          errorMessage: {
            type: 'Auth "session" should be an object.',
          },
        },
        account: {
          type: 'object',
          additionalProperties: false,
          properties: {
            '~ignoreBuildChecks': {},
            '~r': {},
            '~l': {},
            accountLinking: {
              type: 'object',
              additionalProperties: false,
              properties: {
                '~ignoreBuildChecks': {},
                '~r': {},
                '~l': {},
                enabled: {
                  type: 'boolean',
                  errorMessage: {
                    type: 'Auth "account.accountLinking.enabled" should be a boolean.',
                  },
                },
                trustedProviders: {
                  type: 'array',
                  items: {
                    type: 'string',
                    errorMessage: {
                      type: 'Auth "account.accountLinking.trustedProviders" should be an array of provider ids.',
                    },
                  },
                  errorMessage: {
                    type: 'Auth "account.accountLinking.trustedProviders" should be an array of provider ids.',
                  },
                },
              },
              errorMessage: {
                type: 'Auth "account.accountLinking" should be an object.',
              },
            },
          },
          errorMessage: {
            type: 'Auth "account" should be an object.',
          },
        },
        rateLimit: {
          type: 'object',
          additionalProperties: false,
          properties: {
            '~ignoreBuildChecks': {},
            '~r': {},
            '~l': {},
            enabled: {
              type: 'boolean',
              errorMessage: {
                type: 'Auth "rateLimit.enabled" should be a boolean.',
              },
            },
            window: {
              type: 'integer',
              errorMessage: {
                type: 'Auth "rateLimit.window" should be an integer (seconds).',
              },
            },
            max: {
              type: 'integer',
              errorMessage: {
                type: 'Auth "rateLimit.max" should be an integer.',
              },
            },
          },
          errorMessage: {
            type: 'Auth "rateLimit" should be an object.',
          },
        },
        twoFactor: {
          type: 'object',
          additionalProperties: false,
          properties: {
            '~ignoreBuildChecks': {},
            '~r': {},
            '~l': {},
            enabled: {
              type: 'boolean',
              errorMessage: {
                type: 'Auth "twoFactor.enabled" should be a boolean.',
              },
            },
            required: {
              type: 'boolean',
              errorMessage: {
                type: 'Auth "twoFactor.required" should be a boolean.',
              },
            },
            trustDevice: {
              type: 'boolean',
              errorMessage: {
                type: 'Auth "twoFactor.trustDevice" should be a boolean.',
              },
            },
          },
          errorMessage: {
            type: 'Auth "twoFactor" should be an object.',
          },
        },
        oauthProvider: {
          type: 'object',
          additionalProperties: false,
          required: ['consentPage'],
          properties: {
            '~ignoreBuildChecks': {},
            '~r': {},
            '~l': {},
            clients: {
              type: 'array',
              description:
                'MCP clients registered by the app. Each identifies by its fixed "id", set as the client ID in the MCP client. For clients that cannot serve a client ID metadata document.',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['id', 'name', 'redirectUris'],
                properties: {
                  '~r': {},
                  '~l': {},
                  id: {
                    type: 'string',
                    pattern: '^[A-Za-z0-9._-]+$',
                    description: 'The client ID the MCP client presents.',
                    errorMessage: {
                      type: 'Auth "oauthProvider.clients.id" should be a string.',
                      pattern:
                        'Auth "oauthProvider.clients.id" should contain only letters, numbers, ".", "_" and "-".',
                    },
                  },
                  name: {
                    type: 'string',
                    description: 'The client name shown to the user on the consent page.',
                    errorMessage: {
                      type: 'Auth "oauthProvider.clients.name" should be a string.',
                    },
                  },
                  redirectUris: {
                    type: 'array',
                    minItems: 1,
                    description:
                      'The redirect URIs the client may return to. An https URI, or an http URI on a loopback address, where any port is accepted.',
                    items: {
                      type: 'string',
                      errorMessage: {
                        type: 'Auth "oauthProvider.clients.redirectUris" should be an array of strings.',
                      },
                    },
                    errorMessage: {
                      type: 'Auth "oauthProvider.clients.redirectUris" should be an array.',
                      minItems:
                        'Auth "oauthProvider.clients.redirectUris" should have at least one redirect URI.',
                    },
                  },
                },
                errorMessage: {
                  type: 'Auth "oauthProvider.clients" should be an array of objects.',
                  required: {
                    id: 'Auth "oauthProvider.clients" should have required property "id".',
                    name: 'Auth "oauthProvider.clients" should have required property "name".',
                    redirectUris:
                      'Auth "oauthProvider.clients" should have required property "redirectUris".',
                  },
                  additionalProperties:
                    'Auth "oauthProvider.clients" contains an unknown property. The known properties are "id", "name" and "redirectUris".',
                },
              },
              errorMessage: {
                type: 'Auth "oauthProvider.clients" should be an array.',
              },
            },
            consentPage: {
              type: 'string',
              description:
                'Lowdefy page id of the OAuth consent page the authorization flow redirects to.',
              errorMessage: {
                type: 'Auth "oauthProvider.consentPage" should be a string.',
              },
            },
            dynamicClientRegistration: {
              type: 'boolean',
              description:
                'Allow unregistered MCP clients to self-register (RFC 7591). Off by default; clients identify by a client ID metadata document or are named in "clients".',
              errorMessage: {
                type: 'Auth "oauthProvider.dynamicClientRegistration" should be a boolean.',
              },
            },
            postLoginPage: {
              type: 'string',
              description:
                'Lowdefy page id of the page where a signed-in user chooses the organization an MCP authorization acts in. Shown after login and before consent; required under the "tenant" organizations policy.',
              errorMessage: {
                type: 'Auth "oauthProvider.postLoginPage" should be a string.',
              },
            },
          },
          errorMessage: {
            type: 'Auth "oauthProvider" should be an object.',
            required: {
              consentPage: 'Auth "oauthProvider" should have required property "consentPage".',
            },
            additionalProperties:
              'Auth "oauthProvider" contains an unknown property. The known properties are "clients", "consentPage", "postLoginPage" and "dynamicClientRegistration".',
          },
        },
        passkey: {
          type: 'object',
          additionalProperties: false,
          properties: {
            '~ignoreBuildChecks': {},
            '~r': {},
            '~l': {},
            enabled: {
              type: 'boolean',
              errorMessage: {
                type: 'Auth "passkey.enabled" should be a boolean.',
              },
            },
            rpId: {
              type: 'string',
              errorMessage: {
                type: 'Auth "passkey.rpId" should be a string.',
              },
            },
            rpName: {
              type: 'string',
              errorMessage: {
                type: 'Auth "passkey.rpName" should be a string.',
              },
            },
          },
          errorMessage: {
            type: 'Auth "passkey" should be an object.',
          },
        },
        phoneNumber: {
          type: 'object',
          additionalProperties: false,
          required: ['enabled'],
          properties: {
            '~ignoreBuildChecks': {},
            '~r': {},
            '~l': {},
            enabled: {
              type: 'boolean',
              errorMessage: {
                type: 'Auth "phoneNumber.enabled" should be a boolean.',
              },
            },
            otpLength: {
              type: 'integer',
              errorMessage: {
                type: 'Auth "phoneNumber.otpLength" should be an integer.',
              },
            },
            expiresIn: {
              type: 'integer',
              errorMessage: {
                type: 'Auth "phoneNumber.expiresIn" should be an integer (seconds).',
              },
            },
            allowedAttempts: {
              type: 'integer',
              errorMessage: {
                type: 'Auth "phoneNumber.allowedAttempts" should be an integer.',
              },
            },
            requireVerification: {
              type: 'boolean',
              errorMessage: {
                type: 'Auth "phoneNumber.requireVerification" should be a boolean.',
              },
            },
            signUpOnVerification: {
              type: 'object',
              additionalProperties: false,
              required: ['tempEmailDomain'],
              properties: {
                '~ignoreBuildChecks': {},
                '~r': {},
                '~l': {},
                tempEmailDomain: {
                  type: 'string',
                  errorMessage: {
                    type: 'Auth "phoneNumber.signUpOnVerification.tempEmailDomain" should be a string.',
                  },
                },
              },
              errorMessage: {
                type: 'Auth "phoneNumber.signUpOnVerification" should be an object.',
                required: {
                  tempEmailDomain:
                    'Auth "phoneNumber.signUpOnVerification" should have required property "tempEmailDomain". Temp emails land in "user.email", so name a domain the app controls (or a reserved non-routable one) - there is no default.',
                },
              },
            },
          },
          errorMessage: {
            type: 'Auth "phoneNumber" should be an object.',
            additionalProperties:
              'Auth "phoneNumber" contains an unknown property. The known properties are "enabled", "otpLength", "expiresIn", "allowedAttempts", "requireVerification" and "signUpOnVerification".',
            required: {
              enabled: 'Auth "phoneNumber" should have required property "enabled".',
            },
          },
        },
        captcha: {
          type: 'object',
          additionalProperties: false,
          required: ['enabled', 'provider', 'siteKey', 'secretKey'],
          properties: {
            '~ignoreBuildChecks': {},
            '~r': {},
            '~l': {},
            enabled: {
              type: 'boolean',
              errorMessage: {
                type: 'Auth "captcha.enabled" should be a boolean.',
              },
            },
            provider: {
              type: 'string',
              enum: ['cloudflare-turnstile'],
              errorMessage: {
                type: 'Auth "captcha.provider" should be a string.',
                enum: 'Auth "captcha.provider" should be "cloudflare-turnstile".',
              },
            },
            siteKey: {
              type: 'string',
              errorMessage: {
                type: 'Auth "captcha.siteKey" should be a plain string. The site key is public - every browser reads it from the page - and must not be a _secret operator reference, so the build can project it to Captcha blocks.',
              },
            },
            secretKey: {
              type: 'object',
              errorMessage: {
                type: 'Auth "captcha.secretKey" should be a _secret operator reference.',
              },
            },
            endpoints: {
              type: 'array',
              // An empty array would silently fall back to BetterAuth's
              // static default set inside the plugin - refuse the middle:
              // name the endpoints or omit the key for the computed set.
              minItems: 1,
              errorMessage: {
                type: 'Auth "captcha.endpoints" should be an array of strings.',
                minItems:
                  'Auth "captcha.endpoints" should have at least one endpoint. Omit the key to protect the computed default set, or set "enabled: false" to disable captcha.',
              },
              items: {
                type: 'string',
                errorMessage: {
                  type: 'Auth "captcha.endpoints.$" should be a string.',
                },
              },
            },
          },
          errorMessage: {
            type: 'Auth "captcha" should be an object.',
            additionalProperties:
              'Auth "captcha" contains an unknown property. The known properties are "enabled", "provider", "siteKey", "secretKey" and "endpoints".',
            required: {
              enabled: 'Auth "captcha" should have required property "enabled".',
              provider: 'Auth "captcha" should have required property "provider".',
              siteKey: 'Auth "captcha" should have required property "siteKey".',
              secretKey: 'Auth "captcha" should have required property "secretKey".',
            },
          },
        },
        pages: {
          type: 'object',
          additionalProperties: false,
          errorMessage: {
            type: 'App "config.auth.pages" should be an object.',
          },
          properties: {
            '~ignoreBuildChecks': ignoreBuildChecksSchema,
            '~r': {},
            '~l': {},
            protected: {
              type: ['array', 'boolean'],
              errorMessage: {
                type: 'App "auth.pages.protected.$" should be an array of strings.',
              },
              items: {
                type: 'string',
                description:
                  'Page ids for which authentication is required. When specified, all unspecified pages will be public.',
                errorMessage: {
                  type: 'App "auth.pages.protected.$" should be an array of strings.',
                },
              },
            },
            public: {
              type: ['array', 'boolean'],
              errorMessage: {
                type: 'App "auth.pages.public.$" should be an array of strings.',
              },
              items: {
                type: 'string',
                description:
                  'Page ids for which authentication is not required. When specified, all unspecified pages will be protected.',
                errorMessage: {
                  type: 'App "auth.pages.public.$" should be an array of strings.',
                },
              },
            },
            roles: {
              type: 'object',
              description:
                'Role names mapped to the page id patterns (picomatch) they gate. Matched against the app role names on "_user.roles". A module contributes no role gates of its own: the app gates a whole module entry with one pattern per instance, matching the entry id prefix the build scopes its page ids with (user-admin: ["user-admin/**"]).',
              patternProperties: {
                '^.*$': {
                  type: 'array',
                  items: {
                    type: 'string',
                  },
                  errorMessage: {
                    type: 'App "auth.pages.roles.[role]" should be an array of strings.',
                  },
                },
              },
              errorMessage: {
                type: 'App "auth.pages.roles" should be an object.',
              },
            },
          },
        },
        api: {
          type: 'object',
          additionalProperties: false,
          errorMessage: {
            type: 'App "config.auth.api" should be an object.',
          },
          properties: {
            '~ignoreBuildChecks': ignoreBuildChecksSchema,
            '~r': {},
            '~l': {},
            protected: {
              type: ['array', 'boolean'],
              errorMessage: {
                type: 'App "auth.api.protected.$" should be an array of strings.',
              },
              items: {
                type: 'string',
                description:
                  'Api endpoint ids for which authentication is required. When specified, all unspecified api endpoints will be public.',
                errorMessage: {
                  type: 'App "auth.api.protected.$" should be an array of strings.',
                },
              },
            },
            public: {
              type: ['array', 'boolean'],
              errorMessage: {
                type: 'App "auth.api.public.$" should be an array of strings.',
              },
              items: {
                type: 'string',
                description:
                  'Api endpoint ids for which authentication is not required. When specified, all unspecified api endpoints will be protected.',
                errorMessage: {
                  type: 'App "auth.api.public.$" should be an array of strings.',
                },
              },
            },
            roles: {
              type: 'object',
              description:
                'Role names mapped to the api endpoint id patterns (picomatch) they gate. Matched against the app role names on "_user.roles". A module contributes no role gates of its own: the app gates a whole module entry with one pattern per instance, matching the entry id prefix the build scopes its endpoint ids with (user-admin: ["user-admin/**"]).',
              patternProperties: {
                '^.*$': {
                  type: 'array',
                  items: {
                    type: 'string',
                  },
                  errorMessage: {
                    type: 'App "auth.api.roles.[role]" should be an array of strings.',
                  },
                },
              },
              errorMessage: {
                type: 'App "auth.api.roles" should be an object.',
              },
            },
          },
        },
        websockets: {
          type: 'object',
          additionalProperties: false,
          errorMessage: {
            type: 'App "config.auth.websockets" should be an object.',
          },
          properties: {
            '~ignoreBuildChecks': ignoreBuildChecksSchema,
            '~r': {},
            '~l': {},
            protected: {
              type: ['array', 'boolean'],
              errorMessage: {
                type: 'App "auth.websockets.protected.$" should be an array of strings.',
              },
              items: {
                type: 'string',
                description:
                  'Websocket ids for which authentication is required. When specified, all unspecified websockets will be public.',
                errorMessage: {
                  type: 'App "auth.websockets.protected.$" should be an array of strings.',
                },
              },
            },
            public: {
              type: ['array', 'boolean'],
              errorMessage: {
                type: 'App "auth.websockets.public.$" should be an array of strings.',
              },
              items: {
                type: 'string',
                description:
                  'Websocket ids for which authentication is not required. When specified, all unspecified websockets will be protected.',
                errorMessage: {
                  type: 'App "auth.websockets.public.$" should be an array of strings.',
                },
              },
            },
            roles: {
              type: 'object',
              patternProperties: {
                '^.*$': {
                  type: 'array',
                  items: {
                    type: 'string',
                  },
                  errorMessage: {
                    type: 'App "auth.websockets.roles.[role]" should be an array of strings.',
                  },
                },
              },
              errorMessage: {
                type: 'App "auth.websockets.roles" should be an object.',
              },
            },
          },
        },
        authPages: {
          type: 'object',
          additionalProperties: false,
          properties: {
            '~ignoreBuildChecks': {},
            '~r': {},
            '~l': {},
            signIn: {
              type: 'string',
              errorMessage: {
                type: 'Auth "authPages.signIn" should be a string.',
              },
            },
            signUp: {
              type: 'string',
              errorMessage: {
                type: 'Auth "authPages.signUp" should be a string.',
              },
            },
            error: {
              type: 'string',
              description: 'Error code passed in query string as ?error=',
              errorMessage: {
                type: 'Auth "authPages.error" should be a string.',
              },
            },
            forgotPassword: {
              type: 'string',
              errorMessage: {
                type: 'Auth "authPages.forgotPassword" should be a string.',
              },
            },
            resetPassword: {
              type: 'string',
              errorMessage: {
                type: 'Auth "authPages.resetPassword" should be a string.',
              },
            },
            verifyEmail: {
              type: 'string',
              errorMessage: {
                type: 'Auth "authPages.verifyEmail" should be a string.',
              },
            },
            twoFactor: {
              type: 'string',
              errorMessage: {
                type: 'Auth "authPages.twoFactor" should be a string.',
              },
            },
            twoFactorEnrol: {
              type: 'string',
              description:
                'Protected page where an unenrolled user registers a second factor. Unlike every other authPages role, this one does NOT imply public - the user arriving here holds a valid session.',
              errorMessage: {
                type: 'Auth "authPages.twoFactorEnrol" should be a string.',
              },
            },
            acceptInvitation: {
              type: 'string',
              errorMessage: {
                type: 'Auth "authPages.acceptInvitation" should be a string.',
              },
            },
            magicLink: {
              type: 'string',
              description:
                'Public landing page the sign-in email links to instead of the verify endpoint, carrying the ?token= and callback queries forward. A MagicLinkVerify action on the page spends the token on a real click, so link-scanning mail security cannot consume it at delivery time.',
              errorMessage: {
                type: 'Auth "authPages.magicLink" should be a string.',
              },
            },
          },
          errorMessage: {
            type: 'Auth "authPages" should be an object.',
          },
        },
        hooks: {
          type: 'array',
          errorMessage: {
            type: 'Auth "hooks" should be an array.',
          },
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['id', 'point', 'endpointId'],
            properties: {
              '~ignoreBuildChecks': {},
              '~r': {},
              '~l': {},
              id: {
                type: 'string',
                errorMessage: {
                  type: 'Auth hook "id" should be a string.',
                },
              },
              point: {
                type: 'string',
                errorMessage: {
                  type: 'Auth hook "point" should be a string.',
                },
              },
              endpointId: {
                type: 'string',
                errorMessage: {
                  type: 'Auth hook "endpointId" should be a string.',
                },
              },
            },
            errorMessage: {
              type: 'Auth hook should be an object.',
              required: {
                id: 'Auth hook should have required property "id".',
                point: 'Auth hook should have required property "point".',
                endpointId: 'Auth hook should have required property "endpointId".',
              },
            },
          },
        },
        strategies: {
          type: 'array',
          errorMessage: {
            type: 'Auth "strategies" should be an array.',
          },
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['id', 'type'],
            properties: {
              '~ignoreBuildChecks': {},
              '~r': {},
              '~l': {},
              id: {
                type: 'string',
                errorMessage: {
                  type: 'Auth strategy "id" should be a string.',
                },
              },
              type: {
                type: 'string',
                errorMessage: {
                  type: 'Auth strategy "type" should be a string.',
                },
              },
              properties: {
                type: 'object',
                errorMessage: {
                  type: 'Auth strategy "properties" should be an object.',
                },
              },
              roles: {
                type: 'array',
                items: {
                  type: 'string',
                  errorMessage: {
                    type: 'Auth strategy "roles" should be an array of role names.',
                  },
                },
                errorMessage: {
                  type: 'Auth strategy "roles" should be an array of role names.',
                },
              },
              attributes: {
                type: 'object',
                errorMessage: {
                  type: 'Auth strategy "attributes" should be an object.',
                },
              },
            },
            errorMessage: {
              type: 'Auth strategy should be an object.',
              required: {
                id: 'Auth strategy should have required property "id".',
                type: 'Auth strategy should have required property "type".',
              },
            },
          },
        },
        organizations: {
          type: 'object',
          additionalProperties: false,
          properties: {
            '~ignoreBuildChecks': {},
            '~r': {},
            '~l': {},
            policy: {
              type: 'string',
              enum: ['pinned', 'tenant'],
              errorMessage: {
                type: 'Auth "organizations.policy" should be a string.',
                enum: 'Auth "organizations.policy" should be "pinned" or "tenant".',
              },
            },
            org: {
              type: 'string',
              description:
                'Organization slug the deployment pins as the active organization. Under the "pinned" policy the slug is the organization\'s id. Renaming it strands the existing membership: the startup ensure is by slug, so a rename mints a fresh organization rather than renaming one, and every member row still points at the old id.',
              errorMessage: {
                type: 'Auth "organizations.org" should be a string.',
              },
            },
            signup: {
              type: 'string',
              description:
                'Whether the deployment admits uninvited sign-ups. Valid under both policies: "invite-only" refuses sign-ups without an invitation; "open" admits everyone.',
              enum: ['invite-only', 'open'],
              errorMessage: {
                type: 'Auth "organizations.signup" should be a string.',
                enum: 'Auth "organizations.signup" should be "invite-only" or "open".',
              },
            },
            create: {
              type: 'string',
              enum: ['auto', 'operator'],
              errorMessage: {
                type: 'Auth "organizations.create" should be a string.',
                enum: 'Auth "organizations.create" should be "auto" or "operator".',
              },
            },
            invitationExpiresIn: {
              type: 'integer',
              minimum: 60,
              description:
                'How long an organization invitation stays acceptable, in seconds. Defaults to 48 hours (172800). Re-sending an invitation refreshes its expiry.',
              errorMessage: {
                type: 'Auth "organizations.invitationExpiresIn" should be an integer number of seconds.',
                minimum: 'Auth "organizations.invitationExpiresIn" should be at least 60 seconds.',
              },
            },
            membershipLimit: {
              type: 'integer',
              minimum: 1,
              description:
                'The most members an organization may have. Defaults to 1000000, effectively open. Accepting an invitation or adding a member is refused once an organization has this many members.',
              errorMessage: {
                type: 'Auth "organizations.membershipLimit" should be an integer.',
                minimum: 'Auth "organizations.membershipLimit" should be at least 1.',
              },
            },
            invitationLimit: {
              type: 'integer',
              minimum: 1,
              description:
                'The most open invitations an organization may have. Defaults to 1000000, effectively open. Creating an invitation is refused once an organization has this many pending, unexpired invitations.',
              errorMessage: {
                type: 'Auth "organizations.invitationLimit" should be an integer.',
                minimum: 'Auth "organizations.invitationLimit" should be at least 1.',
              },
            },
            creatorAppRoles: {
              type: 'array',
              description:
                'App roles, declared in auth.roles, that the owner of a new organization gets on their member row. Applies where Lowdefy creates an organization and makes someone its owner: the tenant signup mint under "create: auto" and the CreateOrganization step with a creator. Defaults to [], an owner with no app roles.',
              items: {
                type: 'string',
                errorMessage: {
                  type: 'Auth "organizations.creatorAppRoles" should be an array of role ids.',
                },
              },
              uniqueItems: true,
              errorMessage: {
                type: 'Auth "organizations.creatorAppRoles" should be an array of role ids.',
                uniqueItems:
                  'Auth "organizations.creatorAppRoles" should not list a role id more than once.',
              },
            },
          },
          errorMessage: {
            type: 'Auth "organizations" should be an object.',
            additionalProperties:
              'Auth "organizations" contains an unknown property. The known properties are "policy", "org", "signup", "create", "invitationExpiresIn", "membershipLimit", "invitationLimit" and "creatorAppRoles".',
          },
        },
        dev: {
          type: 'object',
          additionalProperties: false,
          properties: {
            '~ignoreBuildChecks': {},
            '~r': {},
            '~l': {},
            mockUser: {
              type: 'object',
              description:
                'Mock user injected as a pre-resolved caller in the dev server. Roles are authoritative.',
            },
          },
          errorMessage: {
            type: 'Auth "dev" should be an object.',
          },
        },
      },
    },
    mcp: {
      type: 'object',
      additionalProperties: false,
      properties: {
        '~ignoreBuildChecks': {},
        '~r': {},
        '~l': {},
        name: {
          type: 'string',
          errorMessage: {
            type: 'MCP "name" should be a string.',
          },
        },
        version: {
          type: 'string',
          errorMessage: {
            type: 'MCP "version" should be a string.',
          },
        },
        // Server branding advertised in the initialize result's serverInfo
        // (MCP Implementation: title, websiteUrl, icons). Clients that render
        // a connector card prefer these over guessing from the host's favicon.
        title: {
          type: 'string',
          errorMessage: {
            type: 'MCP "title" should be a string.',
          },
        },
        websiteUrl: {
          type: 'string',
          errorMessage: {
            type: 'MCP "websiteUrl" should be a string.',
          },
        },
        // Sent as the initialize result's instructions; clients such as
        // Claude Code place it in the model's system prompt.
        instructions: {
          type: 'string',
          errorMessage: {
            type: 'MCP "instructions" should be a string.',
          },
        },
        // An api endpoint run after every tool call that reached its endpoint,
        // with the call and its outcome as payload. It cannot change the reply.
        afterToolCall: {
          type: 'string',
          errorMessage: {
            type: 'MCP "afterToolCall" should be a string.',
          },
        },
        icons: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['src'],
            properties: {
              '~ignoreBuildChecks': {},
              '~r': {},
              '~l': {},
              src: {
                type: 'string',
                errorMessage: {
                  type: 'MCP icon "src" should be a string.',
                },
              },
              mimeType: {
                type: 'string',
                errorMessage: {
                  type: 'MCP icon "mimeType" should be a string.',
                },
              },
              sizes: {
                type: 'array',
                items: { type: 'string' },
                errorMessage: {
                  type: 'MCP icon "sizes" should be an array of strings like "512x512".',
                },
              },
              theme: {
                type: 'string',
                enum: ['light', 'dark'],
                errorMessage: {
                  type: 'MCP icon "theme" should be a string.',
                  enum: 'MCP icon "theme" should be "light" or "dark".',
                },
              },
            },
            errorMessage: {
              type: 'MCP "icons" items should be objects with a "src" property.',
              required: {
                src: 'MCP icon should have required property "src".',
              },
              additionalProperties:
                'MCP icon contains an unknown property. The known properties are "src", "mimeType", "sizes" and "theme".',
            },
          },
          errorMessage: {
            type: 'MCP "icons" should be an array.',
          },
        },
        endpoints: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['id', 'scope'],
            properties: {
              '~ignoreBuildChecks': {},
              '~r': {},
              '~l': {},
              id: {
                type: 'string',
                errorMessage: {
                  type: 'MCP endpoint "id" should be a string.',
                },
              },
              scope: {
                type: 'string',
                // Closed vocabulary - apps cannot mint their own scopes.
                enum: ['mcp:read', 'mcp:write'],
                errorMessage: {
                  type: 'MCP endpoint "scope" should be a string.',
                  enum: 'MCP endpoint "scope" should be "mcp:read" or "mcp:write".',
                },
              },
              // MCP ToolAnnotations - hints clients use to label a tool and
              // decide whether to ask before calling it. Declared, never
              // derived from scope: an mcp:read tool may still write.
              annotations: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  '~ignoreBuildChecks': {},
                  '~r': {},
                  '~l': {},
                  title: {
                    type: 'string',
                    errorMessage: {
                      type: 'MCP endpoint annotation "title" should be a string.',
                    },
                  },
                  readOnlyHint: {
                    type: 'boolean',
                    errorMessage: {
                      type: 'MCP endpoint annotation "readOnlyHint" should be a boolean.',
                    },
                  },
                  destructiveHint: {
                    type: 'boolean',
                    errorMessage: {
                      type: 'MCP endpoint annotation "destructiveHint" should be a boolean.',
                    },
                  },
                  idempotentHint: {
                    type: 'boolean',
                    errorMessage: {
                      type: 'MCP endpoint annotation "idempotentHint" should be a boolean.',
                    },
                  },
                  openWorldHint: {
                    type: 'boolean',
                    errorMessage: {
                      type: 'MCP endpoint annotation "openWorldHint" should be a boolean.',
                    },
                  },
                },
                errorMessage: {
                  type: 'MCP endpoint "annotations" should be an object.',
                  additionalProperties:
                    'MCP endpoint "annotations" contains an unknown property. The known properties are "title", "readOnlyHint", "destructiveHint", "idempotentHint" and "openWorldHint".',
                },
              },
              // The page that renders this tool as an MCP App view, addressed
              // the way the Link action addresses a page. pathParams and
              // urlQuery are evaluated on the server after each call.
              view: {
                type: 'object',
                additionalProperties: false,
                required: ['pageId'],
                properties: {
                  '~ignoreBuildChecks': {},
                  '~r': {},
                  '~l': {},
                  pageId: {
                    type: 'string',
                    errorMessage: {
                      type: 'MCP endpoint view "pageId" should be a string.',
                    },
                  },
                  pathParams: {
                    type: 'object',
                    errorMessage: {
                      type: 'MCP endpoint view "pathParams" should be an object.',
                    },
                  },
                  urlQuery: {
                    type: 'object',
                    errorMessage: {
                      type: 'MCP endpoint view "urlQuery" should be an object.',
                    },
                  },
                  entrypoint: {
                    type: 'boolean',
                    errorMessage: {
                      type: 'MCP endpoint view "entrypoint" should be a boolean.',
                    },
                  },
                },
                errorMessage: {
                  type: 'MCP endpoint "view" should be an object with a "pageId" property.',
                  required: {
                    pageId: 'MCP endpoint view should have required property "pageId".',
                  },
                  additionalProperties:
                    'MCP endpoint "view" contains an unknown property. The known properties are "pageId", "pathParams", "urlQuery" and "entrypoint".',
                },
              },
            },
            errorMessage: {
              type: 'MCP "endpoints" items should be objects with "id" and "scope" properties.',
              required: {
                id: 'MCP endpoint should have required property "id".',
                scope:
                  'MCP endpoint should have required property "scope". Set "mcp:read" or "mcp:write".',
              },
              additionalProperties:
                'MCP endpoint contains an unknown property. The known properties are "id", "scope", "annotations" and "view".',
            },
          },
          errorMessage: {
            type: 'MCP "endpoints" should be an array.',
          },
        },
        // Pages a view may show without a tool of their own, for pages reached
        // by a link from a view.
        viewPages: {
          type: 'array',
          items: {
            type: 'string',
            errorMessage: {
              type: 'MCP "viewPages" items should be page ids.',
            },
          },
          errorMessage: {
            type: 'MCP "viewPages" should be an array of page ids.',
          },
        },
        // Other origins a view page loads from or calls. An entry may be an
        // operator: _build is resolved by the build, _secret at server start.
        viewSources: {
          type: 'array',
          items: {
            type: ['string', 'object'],
            errorMessage: {
              type: 'MCP "viewSources" items should be origin strings, or a _build or _secret operator.',
            },
          },
          errorMessage: {
            type: 'MCP "viewSources" should be an array.',
          },
        },
        // Scopes for the endpoints a view page calls that are not tools.
        viewEndpoints: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['id', 'scope'],
            properties: {
              '~ignoreBuildChecks': {},
              '~r': {},
              '~l': {},
              id: {
                type: 'string',
                errorMessage: {
                  type: 'MCP view endpoint "id" should be a string.',
                },
              },
              scope: {
                type: 'string',
                enum: ['mcp:read', 'mcp:write'],
                errorMessage: {
                  type: 'MCP view endpoint "scope" should be a string.',
                  enum: 'MCP view endpoint "scope" should be "mcp:read" or "mcp:write".',
                },
              },
            },
            errorMessage: {
              type: 'MCP "viewEndpoints" items should be objects with "id" and "scope" properties.',
              required: {
                id: 'MCP view endpoint should have required property "id".',
                scope:
                  'MCP view endpoint should have required property "scope". Set "mcp:read" or "mcp:write".',
              },
              additionalProperties:
                'MCP view endpoint contains an unknown property. The known properties are "id" and "scope".',
            },
          },
          errorMessage: {
            type: 'MCP "viewEndpoints" should be an array.',
          },
        },
      },
      errorMessage: {
        type: 'App "mcp" should be an object.',
        additionalProperties:
          'App "mcp" contains an unknown property. The known properties are "name", "version", "title", "websiteUrl", "icons", "instructions", "endpoints", "afterToolCall", "viewPages", "viewSources" and "viewEndpoints".',
      },
    },
    block: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'type'],
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        id: {
          type: 'string',
          errorMessage: {
            type: 'Block "id" should be a string.',
          },
        },
        path: {
          type: 'string',
          errorMessage: {
            type: 'Page "path" should be a string. A path that starts with a placeholder must be quoted in YAML, like path: \'{space}/tickets/{ticket_id}\'.',
          },
        },
        type: {
          type: 'string',
          errorMessage: {
            type: 'Block "type" should be a string.',
          },
        },
        field: {
          type: 'string',
          errorMessage: {
            type: 'Block "field" should be a string.',
          },
        },
        properties: {
          type: 'object',
        },
        layout: {
          type: 'object',
          errorMessage: {
            type: 'Block "layout" should be an object.',
          },
        },
        skeleton: {
          type: 'object',
          errorMessage: {
            type: 'Block "skeleton" should be an object.',
          },
        },
        style: {
          type: 'object',
          errorMessage: {
            type: 'Block "style" should be an object.',
          },
        },
        class: {
          anyOf: [
            classValue,
            {
              type: 'object',
              additionalProperties: {
                ...classValue,
                errorMessage:
                  'Block "class" slot values should be a string, array of strings, or operator.',
              },
            },
          ],
          errorMessage: 'Block "class" should be a string, array of strings, object, or operator.',
        },
        visible: {},
        loading: {},
        blocks: {
          type: 'array',
          items: {
            $ref: '#/definitions/block',
          },
          errorMessage: {
            type: 'Block "blocks" should be an array.',
          },
        },
        requests: {
          type: 'array',
          items: {
            $ref: '#/definitions/request',
          },
          errorMessage: {
            type: 'Block "requests" should be an array.',
          },
        },
        subscriptions: {
          type: 'array',
          items: {
            $ref: '#/definitions/subscription',
          },
          errorMessage: {
            type: 'Page "subscriptions" should be an array.',
          },
        },
        required: {},
        validate: {
          type: 'array',
          items: {
            type: 'object',
            errorMessage: {
              type: 'Block "validate" should be an array of objects.',
            },
          },
          errorMessage: {
            type: 'Block "validate" should be an array.',
          },
        },
        events: {
          type: 'object',
          patternProperties: {
            '^.*$': {
              anyOf: [
                {
                  type: 'array',
                  items: {
                    $ref: '#/definitions/actionOrControl',
                  },
                },
                {
                  type: 'object',
                  additionalProperties: false,
                  properties: {
                    '~ignoreBuildChecks': ignoreBuildChecksSchema,
                    '~r': {},
                    '~l': {},
                    try: {
                      type: 'array',
                      items: {
                        $ref: '#/definitions/actionOrControl',
                      },
                    },
                    catch: {
                      type: 'array',
                      items: {
                        $ref: '#/definitions/actionOrControl',
                      },
                    },
                    bubble: {
                      type: 'boolean',
                      errorMessage: {
                        type: 'Event "bubble" should be a boolean.',
                      },
                    },
                    debounce: {
                      type: 'object',
                      additionalProperties: false,
                      properties: {
                        '~ignoreBuildChecks': ignoreBuildChecksSchema,
                        '~r': {},
                        '~l': {},
                        immediate: {
                          type: 'boolean',
                          errorMessage: {
                            type: 'Event "debounce.immediate" should be an boolean.',
                          },
                        },
                        ms: {
                          type: 'number',
                          errorMessage: {
                            type: 'Event "debounce.ms" should be a number.',
                          },
                        },
                      },
                    },
                    shortcut: {
                      anyOf: [
                        {
                          type: 'string',
                          errorMessage: {
                            type: 'Event "shortcut" should be a string.',
                          },
                        },
                        {
                          type: 'array',
                          items: { type: 'string' },
                          errorMessage: {
                            type: 'Event "shortcut" should be a string or array of strings.',
                          },
                        },
                      ],
                    },
                  },
                },
              ],
            },
          },
          errorMessage: {
            type: 'Block "events" should be an object.',
          },
        },
        slots: {
          type: 'object',
          patternProperties: {
            '^.*$': {
              type: 'object',
              properties: {
                blocks: {
                  type: 'array',
                  items: {
                    $ref: '#/definitions/block',
                  },
                  errorMessage: {
                    type: 'Block "slots.{slotKey}.blocks" should be an array.',
                  },
                },
              },
              errorMessage: {
                type: 'Block "slots.{slotKey}" should be an object.',
              },
            },
          },
          errorMessage: {
            type: 'Block "slots" should be an object.',
          },
        },
        areas: {
          type: 'object',
          patternProperties: {
            '^.*$': {
              type: 'object',
              properties: {
                blocks: {
                  type: 'array',
                  items: {
                    $ref: '#/definitions/block',
                  },
                  errorMessage: {
                    type: 'Block "areas.{areaKey}.blocks" should be an array.',
                  },
                },
              },
              errorMessage: {
                type: 'Block "areas.{areaKey}" should be an object.',
              },
            },
          },
          errorMessage: {
            type: 'Block "areas" should be an object.',
          },
        },
      },
      errorMessage: {
        type: 'Block should be an object.',
        required: {
          id: 'Block should have required property "id".',
          type: 'Block should have required property "type".',
        },
      },
    },
    endpoint: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'type'],
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        id: {
          type: 'string',
          errorMessage: {
            type: 'Api endpoint "id" should be a string.',
          },
        },
        type: {
          type: 'string',
          errorMessage: {
            type: 'Api endpoint "type" should be a string.',
          },
        },
        description: {
          type: 'string',
          errorMessage: {
            type: 'Api endpoint "description" should be a string.',
          },
        },
        payloadSchema: {
          type: 'object',
          description:
            'JSON Schema the request payload must satisfy. A payload that does not match is rejected before the routine runs, on every caller. Cannot be combined with "webhook", which receives the raw { body, query, headers } envelope instead.',
          errorMessage: {
            type: 'Api endpoint "payloadSchema" should be an object.',
          },
        },
        routine: {
          anyOf: [
            {
              type: 'array',
              errorMessage: {
                type: 'Api endpoint "routine" should be an array or object.',
              },
            },
            {
              type: 'object',
              errorMessage: {
                type: 'Api endpoint "routine" should be an array or object.',
              },
            },
          ],
        },
        async: {
          type: 'boolean',
          description:
            'Run the endpoint routine in the background. The endpoint returns { accepted: true } immediately and the routine runs after the response (kept alive via the platform request context on Vercel fluid compute, still bounded by the function maxDuration); the outcome is observable only through logs and whatever the routine writes.',
          errorMessage: {
            type: 'Api endpoint "async" should be a boolean.',
          },
        },
        webhook: {
          anyOf: [
            { type: 'boolean' },
            {
              type: 'object',
              properties: {
                // The verify request plugin runs as a gate against the raw
                // request before the routine; on success the run earns trust
                // (context.system). Its concrete config surface (connectionId,
                // type, properties) is request-plugin scope, so it is not
                // constrained further here.
                verify: { type: 'object' },
              },
            },
          ],
          description:
            'Make this endpoint a third-party webhook receiver (SNS, Event Grid, Stripe, ...). It stays on the standard POST /api/endpoints/<endpointId> route but takes the request RAW: the routine receives { body, query, headers } as payload (no { payload } envelope) and its return value is sent back verbatim as the response body — webhook handshakes require exact response shapes. The transport is public, so the run starts untrusted; set webhook to { verify: <request plugin> } to earn trust (a system context) when the verifier passes the provider signature/secret check before the routine runs. The verifier receives { body, rawBody, query, headers }, where rawBody is the request body exactly as received, for checking a signature over the bytes the sender posted. A bare `true` runs untrusted throughout, so any nested protected CallApi fails closed. The route answers 200 with the return value (as text/plain when the :return sets :content_type: text/plain), the :status (400 to 499, default 400) and :body of a :reject (also one raised in a called endpoint), 400 for a failed ValidateSchema step, 401 for a failed verifier and 500 for any other error.',
          errorMessage: {
            _: 'Api endpoint "webhook" should be a boolean or an object with a "verify" request plugin.',
          },
        },
        link: {
          type: 'boolean',
          description:
            'Serve this endpoint at a stable link: a GET on /api/endpoints/<endpointId>/<path...> runs the routine as the signed-in caller, with { path, query } as payload, and answers 302 to the URL its :return gives (an absolute http(s) URL or a path starting with /). Use it to serve a private file at a URL that does not expire, such as an inline image. Only on type Api, and not with "webhook" or "async". The auth config applies as for any endpoint. A GET can be triggered by any page that embeds the URL, so the routine must have no side effects.',
          errorMessage: {
            type: 'Api endpoint "link" should be a boolean.',
          },
        },
        schedules: {
          description:
            'Cron schedules that run the routine on a timer: an array (the same in every environment), or with config.environments declared an object keyed by environment name with an optional "default" key that every other environment inherits ("staging: []" turns crons off for staging).',
          anyOf: [
            {
              type: 'array',
              items: apiScheduleSchema,
              errorMessage: {
                type: 'Api endpoint "schedules" should be an array or an object keyed by environment.',
              },
            },
            {
              type: 'object',
              properties: {
                '~k': {},
                '~r': {},
                '~l': {},
              },
              additionalProperties: {
                type: 'array',
                items: apiScheduleSchema,
                errorMessage: {
                  type: 'Api endpoint "schedules.<environment>" should be an array.',
                },
              },
              errorMessage: {
                type: 'Api endpoint "schedules" should be an array or an object keyed by environment.',
              },
            },
          ],
        },
      },
    },
    websocket: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'type'],
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        id: {
          type: 'string',
          errorMessage: {
            type: 'Websocket "id" should be a string.',
          },
        },
        type: {
          type: 'string',
          errorMessage: {
            type: 'Websocket "type" should be a string.',
          },
        },
        connectionId: {
          type: 'string',
          errorMessage: {
            type: 'Websocket "connectionId" should be a string.',
          },
        },
        properties: {
          type: 'object',
          errorMessage: {
            type: 'Websocket "properties" should be an object.',
          },
        },
        tenant: {
          const: 'none',
          errorMessage: {
            const:
              'Websocket "tenant" only accepts "none" — the tenant wall is declared on the connection, and "none" is the explicit opt-out at the point of use. ("authored" is aggregation-only; change streams are always scoped mechanically.)',
          },
        },
        check: {
          type: 'object',
          additionalProperties: false,
          required: ['endpointId'],
          description:
            'An API endpoint that runs as the subscriber on every subscribe. The subscription continues only when it returns true.',
          properties: {
            '~ignoreBuildChecks': ignoreBuildChecksSchema,
            '~r': {},
            '~l': {},
            endpointId: {
              type: 'string',
              description: 'The Api or InternalApi endpoint to call.',
              errorMessage: {
                type: 'Websocket "check.endpointId" should be a string.',
              },
            },
            payload: {
              description:
                'The payload sent to the endpoint, evaluated on the server with _payload, _user and _secret. Defaults to the subscription payload.',
            },
          },
          errorMessage: {
            type: 'Websocket "check" should be an object.',
            additionalProperties: 'Websocket "check" should only have "endpointId" and "payload".',
            required: {
              endpointId: 'Websocket "check" should have required property "endpointId".',
            },
          },
        },
      },
      errorMessage: {
        type: 'Websocket should be an object.',
        required: {
          id: 'Websocket should have required property "id".',
          type: 'Websocket should have required property "type".',
        },
      },
    },
    notification: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'type'],
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        id: {
          type: 'string',
          errorMessage: {
            type: 'Notification "id" should be a string.',
          },
        },
        type: {
          type: 'string',
          errorMessage: {
            type: 'Notification "type" should be a string.',
          },
        },
        theme: {
          type: 'object',
          errorMessage: {
            type: 'Notification "theme" should be an object.',
          },
        },
        testData: {
          type: 'object',
          errorMessage: {
            type: 'Notification "testData" should be an object.',
          },
        },
        properties: {
          type: 'object',
          errorMessage: {
            type: 'Notification "properties" should be an object.',
          },
        },
      },
      errorMessage: {
        type: 'Notification should be an object.',
        required: {
          id: 'Notification should have required property "id".',
          type: 'Notification should have required property "type".',
        },
      },
    },
    subscription: {
      type: 'object',
      additionalProperties: false,
      required: ['websocketId'],
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        websocketId: {
          type: 'string',
          errorMessage: {
            type: 'Subscription "websocketId" should be a string.',
          },
        },
        payload: {
          type: 'object',
          errorMessage: {
            type: 'Subscription "payload" should be an object.',
          },
        },
        events: {
          type: 'object',
          errorMessage: {
            type: 'Subscription "events" should be an object.',
          },
        },
        client: {
          type: 'object',
          additionalProperties: false,
          properties: {
            '~r': {},
            '~l': {},
            maxMessages: {
              type: 'integer',
              minimum: 1,
              errorMessage: {
                type: 'Subscription "client.maxMessages" should be a positive integer.',
              },
            },
            throttleRender: {
              type: 'number',
              errorMessage: {
                type: 'Subscription "client.throttleRender" should be a number.',
              },
            },
            subscribeOnMount: {
              type: 'boolean',
              errorMessage: {
                type: 'Subscription "client.subscribeOnMount" should be a boolean.',
              },
            },
          },
          errorMessage: {
            type: 'Subscription "client" should be an object.',
          },
        },
      },
      errorMessage: {
        type: 'Subscription should be an object.',
        required: {
          websocketId: 'Subscription should have required property "websocketId".',
        },
      },
    },
    dynamicPolicy: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'blocks'],
      properties: {
        '~k': {},
        '~r': {},
        '~l': {},
        id: {
          type: 'string',
          errorMessage: {
            type: 'Dynamic blocks policy "id" should be a string.',
          },
        },
        blocks: {
          type: 'array',
          items: {
            type: 'string',
            errorMessage: {
              type: 'Dynamic blocks policy "blocks" should only contain strings.',
            },
          },
          errorMessage: {
            type: 'Dynamic blocks policy "blocks" should be an array.',
          },
        },
        actions: {
          type: 'array',
          items: {
            type: 'string',
            errorMessage: {
              type: 'Dynamic blocks policy "actions" should only contain strings.',
            },
          },
          errorMessage: {
            type: 'Dynamic blocks policy "actions" should be an array.',
          },
        },
        operators: {
          type: 'array',
          items: {
            type: 'string',
            errorMessage: {
              type: 'Dynamic blocks policy "operators" should only contain strings.',
            },
          },
          errorMessage: {
            type: 'Dynamic blocks policy "operators" should be an array.',
          },
        },
        endpoints: {
          type: 'array',
          items: {
            type: 'string',
            errorMessage: {
              type: 'Dynamic blocks policy "endpoints" should only contain strings.',
            },
          },
          errorMessage: {
            type: 'Dynamic blocks policy "endpoints" should be an array.',
          },
        },
        requests: {
          type: 'array',
          items: {
            type: 'string',
            errorMessage: {
              type: 'Dynamic blocks policy "requests" should only contain strings.',
            },
          },
          errorMessage: {
            type: 'Dynamic blocks policy "requests" should be an array.',
          },
        },
        links: {
          type: 'object',
          additionalProperties: false,
          properties: {
            '~k': {},
            '~r': {},
            '~l': {},
            pages: {
              type: 'array',
              items: {
                type: 'string',
                errorMessage: {
                  type: 'Dynamic blocks policy "links.pages" should only contain strings.',
                },
              },
              errorMessage: {
                type: 'Dynamic blocks policy "links.pages" should be an array.',
              },
            },
            origins: {
              type: 'array',
              items: {
                type: 'string',
                errorMessage: {
                  type: 'Dynamic blocks policy "links.origins" should only contain strings.',
                },
              },
              errorMessage: {
                type: 'Dynamic blocks policy "links.origins" should be an array.',
              },
            },
          },
          errorMessage: {
            type: 'Dynamic blocks policy "links" should be an object.',
            additionalProperties:
              'Dynamic blocks policy "links" should only have "pages" and "origins".',
          },
        },
        state: {
          type: 'string',
          description: 'State path every content blockId and SetState key must sit under.',
          errorMessage: {
            type: 'Dynamic blocks policy "state" should be a string.',
          },
        },
        html: {
          type: 'boolean',
          description: 'Allow HTML tag syntax in content strings. Defaults to false.',
          errorMessage: {
            type: 'Dynamic blocks policy "html" should be a boolean.',
          },
        },
        limits: {
          type: 'object',
          additionalProperties: false,
          properties: {
            '~k': {},
            '~r': {},
            '~l': {},
            depth: {
              type: 'integer',
              minimum: 1,
              description: 'Maximum block nesting depth. Defaults to 10.',
              errorMessage: {
                type: 'Dynamic blocks policy "limits.depth" should be an integer.',
                minimum: 'Dynamic blocks policy "limits.depth" should be at least 1.',
              },
            },
            blocks: {
              type: 'integer',
              minimum: 1,
              description: 'Maximum total block count. Defaults to 500.',
              errorMessage: {
                type: 'Dynamic blocks policy "limits.blocks" should be an integer.',
                minimum: 'Dynamic blocks policy "limits.blocks" should be at least 1.',
              },
            },
            bytes: {
              type: 'integer',
              minimum: 1,
              description: 'Maximum JSON size of the content in bytes. Defaults to 262144.',
              errorMessage: {
                type: 'Dynamic blocks policy "limits.bytes" should be an integer.',
                minimum: 'Dynamic blocks policy "limits.bytes" should be at least 1.',
              },
            },
            actionsPerEvent: {
              type: 'integer',
              minimum: 1,
              description: 'Maximum actions in one event. Defaults to 20.',
              errorMessage: {
                type: 'Dynamic blocks policy "limits.actionsPerEvent" should be an integer.',
                minimum: 'Dynamic blocks policy "limits.actionsPerEvent" should be at least 1.',
              },
            },
          },
          errorMessage: {
            type: 'Dynamic blocks policy "limits" should be an object.',
            additionalProperties:
              'Dynamic blocks policy "limits" should only have "depth", "blocks", "bytes" and "actionsPerEvent".',
          },
        },
      },
      errorMessage: {
        type: 'Dynamic blocks policy should be an object.',
        required: {
          id: 'Dynamic blocks policy should have required property "id".',
          blocks: 'Dynamic blocks policy should have required property "blocks".',
        },
      },
    },
    connection: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'type'],
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        id: {
          type: 'string',
          errorMessage: {
            type: 'Connection "id" should be a string.',
          },
        },
        type: {
          type: 'string',
          errorMessage: {
            type: 'Connection "type" should be a string.',
          },
        },
        properties: {
          type: 'object',
          errorMessage: {
            type: 'Connection "properties" should be an object.',
          },
        },
        tenant: {
          oneOf: [
            { const: 'shared' },
            {
              type: 'object',
              additionalProperties: false,
              required: ['field'],
              properties: {
                field: {
                  type: 'string',
                  minLength: 1,
                  pattern: '^[^.]+$',
                },
              },
            },
          ],
          errorMessage: {
            oneOf:
              'Connection "tenant" should be "shared" or an object with a "field" top-level field name (non-empty, no dots), eg. { field: "organization_id" } — under auth.organizations.policy: tenant a scoping-capable connection is scoped by default, and declares only its exception.',
          },
        },
      },
      errorMessage: {
        type: 'Connection should be an object.',
        required: {
          id: 'Connection should have required property "id".',
          type: 'Connection should have required property "type".',
        },
      },
    },
    menu: {
      type: 'object',
      additionalProperties: false,
      required: ['id'],
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        id: {
          type: 'string',
          errorMessage: {
            type: 'Menu "id" should be a string.',
          },
        },
        properties: {
          type: 'object',
          errorMessage: {
            type: 'Menu "properties" should be an object.',
          },
        },
        links: {
          type: 'array',
          items: {
            $ref: '#/definitions/menuItem',
          },
          errorMessage: {
            type: 'Menu "links" should be an array.',
          },
        },
      },
      errorMessage: {
        type: 'Menu should be an object.',
        required: {
          id: 'Menu should have required property "id".',
        },
      },
    },
    menuGroup: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'type'],
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        id: {
          type: 'string',
          errorMessage: {
            type: 'MenuGroup "id" should be a string.',
          },
        },
        type: {
          type: 'string',
          errorMessage: {
            type: 'MenuGroup "type" should be a string.',
          },
        },
        style: {
          errorMessage: {
            type: 'MenuGroup "style" should be an object, string, or array.',
          },
        },
        class: {
          errorMessage: {
            type: 'MenuGroup "class" should be a string, array, or object.',
          },
        },
        properties: {
          type: 'object',
          errorMessage: {
            type: 'MenuGroup "properties" should be an object.',
          },
        },
        links: {
          type: 'array',
          items: {
            $ref: '#/definitions/menuItem',
          },
          errorMessage: {
            type: 'MenuGroup "links" should be an array.',
          },
        },
      },
      errorMessage: {
        type: 'MenuGroup should be an object.',
        required: {
          id: 'MenuGroup should have required property "id".',
          type: 'MenuGroup should have required property "type".',
        },
      },
    },
    menuDivider: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'type'],
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        id: {
          type: 'string',
          errorMessage: {
            type: 'MenuDivider "id" should be a string.',
          },
        },
        type: {
          type: 'string',
          errorMessage: {
            type: 'MenuDivider "type" should be a string.',
          },
        },
        style: {
          errorMessage: {
            type: 'MenuDivider "style" should be an object, string, or array.',
          },
        },
        class: {
          errorMessage: {
            type: 'MenuDivider "class" should be a string, array, or object.',
          },
        },
        properties: {
          type: 'object',
          errorMessage: {
            type: 'MenuDivider "properties" should be an object.',
          },
        },
      },
      errorMessage: {
        type: 'MenuDivider should be an object.',
        required: {
          id: 'MenuDivider should have required property "id".',
          type: 'MenuDivider should have required property "type".',
        },
      },
    },
    menuItem: {
      anyOf: [
        {
          $ref: '#/definitions/menuDivider',
        },
        {
          $ref: '#/definitions/menuGroup',
        },
        {
          $ref: '#/definitions/menuLink',
        },
      ],
    },
    menuLink: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'type'],
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        id: {
          type: 'string',
          errorMessage: {
            type: 'MenuLink "id" should be a string.',
          },
        },
        type: {
          type: 'string',
          errorMessage: {
            type: 'MenuLink "type" should be a string.',
          },
        },
        pageId: {
          type: 'string',
          errorMessage: {
            type: 'MenuLink "pageId" should be a string.',
          },
        },
        url: {
          type: 'string',
          errorMessage: {
            type: 'MenuLink "url" should be a string.',
          },
        },
        urlQuery: {
          type: 'object',
          errorMessage: {
            type: 'MenuLink "urlQuery" should be an object.',
          },
        },
        pathParams: {
          type: 'object',
          additionalProperties: {
            type: 'string',
            errorMessage: {
              type: 'MenuLink "pathParams" values should be strings.',
            },
          },
          errorMessage: {
            type: 'MenuLink "pathParams" should be an object.',
          },
        },
        input: {
          type: 'object',
          errorMessage: {
            type: 'MenuLink "input" should be an object.',
          },
        },
        style: {
          errorMessage: {
            type: 'MenuLink "style" should be an object, string, or array.',
          },
        },
        class: {
          errorMessage: {
            type: 'MenuLink "class" should be a string, array, or object.',
          },
        },
        properties: {
          type: 'object',
          errorMessage: {
            type: 'MenuLink "properties" should be an object.',
          },
        },
      },
      errorMessage: {
        type: 'MenuLink should be an object.',
        required: {
          id: 'MenuLink should have required property "id".',
          type: 'MenuLink should have required property "type".',
        },
      },
    },
    plugin: {
      type: 'object',
      additionalProperties: false,
      required: ['name', 'version'],
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        name: {
          type: 'string',
          errorMessage: {
            type: 'Plugin "name" should be a string.',
          },
        },
        version: {
          type: 'string',
          errorMessage: {
            type: 'Plugin "version" should be a string.',
          },
        },
        typePrefix: {
          type: 'string',
          errorMessage: {
            type: 'Plugin "typePrefix" should be a string.',
          },
        },
      },
      errorMessage: {
        type: 'Plugin should be an object.',
        required: {
          name: 'Plugin should have required property "name".',
          version: 'Plugin should have required property "version".',
        },
      },
    },
    request: {
      type: 'object',
      additionalProperties: false,
      required: ['id', 'type', 'connectionId'],
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        id: {
          type: 'string',
          errorMessage: {
            type: 'Request "id" should be a string.',
          },
        },
        type: {
          type: 'string',
          errorMessage: {
            type: 'Request "type" should be a string.',
          },
        },
        connectionId: {
          type: 'string',
          errorMessage: {
            type: 'Request "connectionId" should be a string.',
          },
        },
        payload: {
          type: 'object',
          errorMessage: {
            type: 'Request "payload" should be an object.',
          },
        },
        properties: {
          type: 'object',
          errorMessage: {
            type: 'Request "properties" should be an object.',
          },
        },
        offline: {
          enum: ['queue'],
          description:
            'Experimental, needs "config.experimental.mobile: true". On a mobile shell, keep the request while the phone has no signal and send it when it comes back (the request queue). The payload is evaluated once, when queued; the action resolves { queued: true, id }. Ignored on the web.',
          errorMessage: {
            enum: 'Request "offline" only accepts "queue".',
          },
        },
        tenant: {
          enum: ['none', 'authored'],
          errorMessage: {
            enum: 'Request "tenant" only accepts "none" or "authored" — the tenant wall is declared on the connection; "none" is the explicit request-level opt-out and "authored" declares the request authors its own tenant clause (audited at runtime).',
          },
        },
      },
      errorMessage: {
        type: 'Request should be an object.',
        required: {
          id: 'Request should have required property "id".',
          type: 'Request should have required property "type".',
          connectionId: 'Request should have required property "connectionId".',
        },
      },
    },
    mobileMenuItem: {
      type: 'object',
      additionalProperties: false,
      required: ['pageId'],
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        pageId: {
          type: 'string',
          description: 'Id of the mobile page the item opens.',
          errorMessage: {
            type: 'Mobile menu item "pageId" should be a string.',
          },
        },
        icon: {
          type: 'string',
          description:
            'Icon name, as in web menus and blocks. A tab bar draws it as its SF Symbol on iOS (Inbox as tray, edit as pencil) and as the icon elsewhere.',
          errorMessage: {
            type: 'Mobile menu item "icon" should be a string.',
          },
        },
        sfSymbol: {
          type: 'string',
          description:
            'The SF Symbol an iOS tab bar draws for the item, such as "tray.full". Defaults to the symbol mapped from icon.',
          errorMessage: {
            type: 'Mobile menu item "sfSymbol" should be a string.',
          },
        },
        title: {
          type: 'string',
          description: 'Item label.',
          errorMessage: {
            type: 'Mobile menu item "title" should be a string.',
          },
        },
        role: {
          type: 'string',
          enum: ['search'],
          description:
            'A tab\'s role. "search" makes it the iOS 26 search tab, set apart at the right of the tab bar with a magnifier; elsewhere it is a tab with the search icon. Its page is a Screen with headerSearch (autoFocus). One tab at most.',
          errorMessage: {
            type: 'Mobile menu item "role" should be a string.',
            enum: 'Mobile menu item "role" should be "search".',
          },
        },
      },
      errorMessage: {
        type: 'Mobile menu item should be an object.',
        required: {
          pageId: 'Mobile menu item should have required property "pageId".',
        },
      },
    },
    mobileShell: {
      type: 'object',
      additionalProperties: false,
      required: ['id'],
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        id: {
          type: 'string',
          description: 'Shell id.',
          errorMessage: {
            type: 'Mobile shell "id" should be a string.',
          },
        },
        name: {
          type: 'string',
          description: 'The name the phone shows under the app icon and in the stores.',
          errorMessage: {
            type: 'Mobile shell "name" should be a string.',
          },
        },
        icon: {
          type: 'string',
          description:
            'Path to the app icon, relative to the config directory: a 1024×1024 PNG with no alpha channel.',
          errorMessage: {
            type: 'Mobile shell "icon" should be a string.',
          },
        },
        color: {
          type: 'string',
          pattern: '^#[0-9A-Fa-f]{6}$',
          description:
            'Splash screen background and Android adaptive icon background, as "#RRGGBB".',
          errorMessage: {
            type: 'Mobile shell "color" should be a string.',
            pattern: 'Mobile shell "color" should be a colour like "#0B5FFF".',
          },
        },
        profile: {
          type: 'string',
          enum: ['basic', 'field', 'field-nfc', 'field-tracking'],
          description: 'Capability profile: the fixed set of native modules the shell carries.',
          errorMessage: {
            type: 'Mobile shell "profile" should be a string.',
            enum: 'Mobile shell "profile" should be one of "basic", "field", "field-nfc" or "field-tracking".',
          },
        },
        version: {
          type: 'string',
          pattern: '^\\d+\\.\\d+$',
          description:
            'Store version as "major.minor", like "1.4". Each native build raises the patch.',
          errorMessage: {
            type: 'Mobile shell "version" should be a string.',
            pattern: 'Mobile shell "version" should be "major.minor", like "1.4".',
          },
        },
        distribution: {
          type: 'string',
          enum: ['private', 'store', 'internal'],
          default: 'private',
          description:
            'How the shell reaches phones: "private" (a Custom App and a Managed Google Play private app), "store" (a public listing) or "internal" (TestFlight and Play testing only).',
          errorMessage: {
            type: 'Mobile shell "distribution" should be a string.',
            enum: 'Mobile shell "distribution" should be one of "private", "store" or "internal".',
          },
        },
        eas: {
          type: 'object',
          additionalProperties: false,
          description: 'The Expo account and EAS project the shell builds in.',
          properties: {
            '~r': {},
            '~l': {},
            owner: {
              type: 'string',
              description: 'Expo account or organisation that owns the EAS project.',
              errorMessage: {
                type: 'Mobile shell "eas.owner" should be a string.',
              },
            },
            projectId: {
              type: 'string',
              description: 'EAS project id.',
              errorMessage: {
                type: 'Mobile shell "eas.projectId" should be a string.',
              },
            },
          },
          errorMessage: {
            type: 'Mobile shell "eas" should be an object.',
          },
        },
        scheme: {
          type: 'string',
          description: 'URL scheme the shell opens links with.',
          errorMessage: {
            type: 'Mobile shell "scheme" should be a string.',
          },
        },
        ios: {
          type: 'object',
          additionalProperties: false,
          properties: {
            '~r': {},
            '~l': {},
            bundleId: {
              type: 'string',
              description: 'iOS bundle id, for example "com.example.app".',
              errorMessage: {
                type: 'Mobile shell "ios.bundleId" should be a string.',
              },
            },
            teamId: {
              type: 'string',
              description: 'Apple developer team id.',
              errorMessage: {
                type: 'Mobile shell "ios.teamId" should be a string.',
              },
            },
            ascAppId: {
              type: 'string',
              pattern: '^[0-9]+$',
              description:
                "The app's App Store Connect id (App Information, Apple ID), which a non-interactive submit uploads to.",
              errorMessage: {
                type: 'Mobile shell "ios.ascAppId" should be a string.',
                pattern: 'Mobile shell "ios.ascAppId" should be digits only, like "6825509768".',
              },
            },
          },
          errorMessage: {
            type: 'Mobile shell "ios" should be an object.',
          },
        },
        android: {
          type: 'object',
          additionalProperties: false,
          properties: {
            '~r': {},
            '~l': {},
            package: {
              type: 'string',
              description: 'Android package name, for example "com.example.app".',
              errorMessage: {
                type: 'Mobile shell "android.package" should be a string.',
              },
            },
            sha256: {
              type: ['string', 'array'],
              items: {
                type: 'string',
              },
              description: 'SHA-256 fingerprint of the app signing certificate, or a list of them.',
            },
          },
          errorMessage: {
            type: 'Mobile shell "android" should be an object.',
          },
        },
        extensions: {
          type: 'array',
          description:
            'Opt-in native extensions on top of the profile: share (receive shared items), widgets (Home Screen and Lock Screen widgets), contacts and calendar. Each is part of the runtime version.',
          items: {
            type: 'string',
            enum: ['share', 'widgets', 'contacts', 'calendar'],
          },
          errorMessage: {
            type: 'Mobile shell "extensions" should be an array.',
          },
        },
        plugins: {
          type: 'array',
          description:
            'Shell plugins: npm packages that add native code to this shell on top of its profile. A shell with plugins gets its own runtime version.',
          items: {
            $ref: '#/definitions/mobileShellPlugin',
          },
          errorMessage: {
            type: 'Mobile shell "plugins" should be an array.',
          },
        },
      },
      errorMessage: {
        type: 'Mobile shell should be an object.',
        required: {
          id: 'Mobile shell should have required property "id".',
        },
      },
    },
    mobileShellPlugin: {
      type: 'object',
      additionalProperties: false,
      required: ['name', 'version'],
      properties: {
        '~r': {},
        '~l': {},
        name: {
          type: 'string',
          description: 'npm package name of the Lowdefy shell plugin.',
          errorMessage: {
            type: 'Mobile shell plugin "name" should be a string.',
          },
        },
        version: {
          type: 'string',
          pattern: '^\\d+\\.\\d+\\.\\d+(-[0-9A-Za-z.-]+)?$',
          description:
            'Exact version of the package, like "2.1.0" or "2.1.0-beta.1". Ranges, dist-tags, git, "file:" and "workspace:" are refused.',
          errorMessage: {
            type: 'Mobile shell plugin "version" should be a string.',
            pattern:
              'Mobile shell plugin "version" should be an exact version, like "2.1.0" or "2.1.0-beta.1".',
          },
        },
        typePrefix: {
          type: 'string',
          description: "A prefix added to the plugin's type names, as for app plugins.",
          errorMessage: {
            type: 'Mobile shell plugin "typePrefix" should be a string.',
          },
        },
        options: {
          type: 'object',
          description:
            "Options passed to the plugin's config plugins. They are baked into the binary and change its runtime version, so they never hold secrets.",
          errorMessage: {
            type: 'Mobile shell plugin "options" should be an object.',
          },
        },
      },
      errorMessage: {
        type: 'Mobile shell plugin should be an object.',
        required: {
          name: 'Mobile shell plugin should have required property "name".',
          version: 'Mobile shell plugin should have required property "version".',
        },
      },
    },
  },
  additionalProperties: false,
  required: ['lowdefy'],
  properties: {
    '~ignoreBuildChecks': ignoreBuildChecksSchema,
    '~r': {},
    '~l': {},
    name: {
      type: 'string',
      errorMessage: {
        type: 'App "name" should be a string.',
      },
    },
    lowdefy: {
      type: 'string',
      errorMessage: {
        type: 'Lowdefy version in field "lowdefy" should be a string.',
      },
    },
    license: {
      type: 'string',
      errorMessage: {
        type: 'App "license" should be a string.',
      },
    },
    version: {
      type: 'string',
      errorMessage: {
        type: 'App "version" should be a string.',
      },
    },
    slug: {
      type: 'string',
      pattern: '^[a-z][a-z0-9]*(-[a-z0-9]+)*$',
      errorMessage: {
        type: 'App "slug" should be a string.',
        pattern:
          'App "slug" must be kebab-case: lowercase letters and digits, hyphen-separated, starting with a letter, no leading/trailing/consecutive hyphens, no underscores.',
      },
    },
    description: {
      type: 'string',
      errorMessage: {
        type: 'App "description" should be a string.',
      },
    },
    app: {
      $ref: '#/definitions/app',
    },
    auth: {
      $ref: '#/definitions/authConfig',
    },
    mcp: {
      $ref: '#/definitions/mcp',
    },
    cli: {
      type: 'object',
      errorMessage: {
        type: 'App "cli" should be an object.',
      },
    },
    config: {
      type: 'object',
      errorMessage: {
        type: 'App "config" should be an object.',
      },
      additionalProperties: false,
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        basePath: {
          type: 'string',
          description: 'App base path to apply to all routes. Base path must start with "/".',
          errorMessage: {
            type: 'App "config.basePath" should be a string.',
          },
        },
        experimental: {
          type: 'object',
          additionalProperties: false,
          description:
            'Opt in to features that are not yet stable. An experimental feature may change in a minor release.',
          errorMessage: {
            type: 'App "config.experimental" should be an object.',
            additionalProperties:
              'App "config.experimental" contains an unknown property. The known properties are "mobile".',
          },
          properties: {
            mobile: {
              type: 'boolean',
              description:
                'Build the "mobile" section, so the app runs in native iOS and Android shells, and allow "offline" on requests. Defaults to false.',
              errorMessage: {
                type: 'App "config.experimental.mobile" should be a boolean.',
              },
            },
          },
        },
        dependencyTracking: {
          type: 'boolean',
          description:
            'Set false to evaluate every block on every page update. By default an update evaluates only the blocks that read what changed. Defaults to true.',
          errorMessage: {
            type: 'App "config.dependencyTracking" should be a boolean.',
          },
        },
        vercel: {
          type: 'object',
          additionalProperties: false,
          description:
            'Vercel deployment function settings, applied by the CLI vercelOutput assembly.',
          errorMessage: {
            type: 'App "config.vercel" should be an object.',
          },
          properties: {
            maxDuration: {
              type: 'number',
              minimum: 1,
              description:
                'Maximum function execution time in seconds for the deployed serverless function. Defaults to 60. Plan limits apply (Vercel rejects over-limit values at deploy).',
              errorMessage: {
                type: 'App "config.vercel.maxDuration" should be a number.',
              },
            },
            memory: {
              type: 'number',
              description: 'Function memory in MB. Omit to use the Vercel default.',
              errorMessage: {
                type: 'App "config.vercel.memory" should be a number.',
              },
            },
          },
        },
        environment: {
          type: 'string',
          description:
            'The environment this build is for, one of the names in "config.environments". Used when the LOWDEFY_ENVIRONMENT environment variable is not set; the variable always wins.',
          errorMessage: {
            type: 'App "config.environment" should be a string.',
          },
        },
        environments: {
          type: 'object',
          description:
            'The deployment environments of the app, keyed by name. The current environment (LOWDEFY_ENVIRONMENT) supplies the defaults for everything environment-specific: the app url (auth, notification links), cron forwarding, the email delivery filter and the Sentry environment. Endpoint "schedules" can be keyed by these names.',
          additionalProperties: {
            type: 'object',
            additionalProperties: false,
            properties: {
              '~k': {},
              '~r': {},
              '~l': {},
              url: {
                type: 'string',
                description:
                  'The environment deployment origin, e.g. https://staging.example.com. Default for the auth base URL and notification links, and where crons are forwarded to.',
                errorMessage: {
                  type: 'App "config.environments.<name>.url" should be a string.',
                },
              },
              cron: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  '~k': {},
                  '~r': {},
                  '~l': {},
                  secret: {
                    type: 'string',
                    description:
                      "The NAME of the Lowdefy secret (a plain string, not a _secret operator; read from the LOWDEFY_SECRET_<name> env var on the deployment that forwards) holding this environment's CRON_SECRET. An environment with a secret is forwarded to: the environment Vercel fires crons on pings its /api/cron route when one of its schedules fires.",
                    errorMessage: {
                      type: 'App "config.environments.<name>.cron.secret" should be a string.',
                    },
                  },
                  enabled: {
                    type: 'boolean',
                    description:
                      'Set false to register no cron jobs for this environment. Defaults to true.',
                    errorMessage: {
                      type: 'App "config.environments.<name>.cron.enabled" should be a boolean.',
                    },
                  },
                },
                errorMessage: {
                  type: 'App "config.environments.<name>.cron" should be an object.',
                },
              },
              email: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  '~k': {},
                  '~r': {},
                  '~l': {},
                  enabled: {
                    type: 'boolean',
                    description:
                      'Set false to send no email from SMTPMailSend and SendGridMailSend requests in this environment. Auth emails still send. Defaults to true.',
                    errorMessage: {
                      type: 'App "config.environments.<name>.email.enabled" should be a boolean.',
                    },
                  },
                  filter: {
                    type: 'object',
                    description:
                      'Delivery filter applied to every SMTPMailSend and SendGridMailSend request in this environment, unless the connection sets its own "filter" (false turns filtering off for that connection). Auth emails are not filtered.',
                    additionalProperties: false,
                    properties: {
                      '~k': {},
                      '~r': {},
                      '~l': {},
                      replaceAddress: {
                        type: ['string', 'null'],
                        description: 'Send every email to this address instead of its recipients.',
                      },
                      allowlist: {
                        type: 'array',
                        items: { type: 'string' },
                        description: 'Only deliver to recipients on these domains.',
                      },
                      regex: {
                        type: 'string',
                        description: 'Only deliver to recipients matching this regular expression.',
                      },
                    },
                    errorMessage: {
                      type: 'App "config.environments.<name>.email.filter" should be an object.',
                    },
                  },
                },
                errorMessage: {
                  type: 'App "config.environments.<name>.email" should be an object.',
                },
              },
              posthog: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  '~k': {},
                  '~r': {},
                  '~l': {},
                  enabled: {
                    type: 'boolean',
                    description:
                      'Set false to turn PostHog off in this environment: PostHogInit behaves as "enabled: false" and every PostHog action is a no-op. Defaults to true.',
                    errorMessage: {
                      type: 'App "config.environments.<name>.posthog.enabled" should be a boolean.',
                    },
                  },
                },
                errorMessage: {
                  type: 'App "config.environments.<name>.posthog" should be an object.',
                },
              },
              guards: {
                type: 'object',
                additionalProperties: false,
                description:
                  'Pin secrets and environment variables to a regular expression kept in config: in this environment the build fails unless each value matches (a missing value fails too). Changing a guarded value then takes a config change as well. Values are never printed.',
                properties: {
                  '~k': {},
                  '~r': {},
                  '~l': {},
                  secrets: {
                    type: 'object',
                    description:
                      'Lowdefy secret name (LOWDEFY_SECRET_<name>) to the regular expression its value must match.',
                    additionalProperties: {
                      type: 'string',
                      errorMessage: {
                        type: 'App "config.environments.<name>.guards.secrets.<name>" should be a regular expression string.',
                      },
                    },
                    errorMessage: {
                      type: 'App "config.environments.<name>.guards.secrets" should be an object.',
                    },
                  },
                  env: {
                    type: 'object',
                    description:
                      'Environment variable name to the regular expression its value must match.',
                    additionalProperties: {
                      type: 'string',
                      errorMessage: {
                        type: 'App "config.environments.<name>.guards.env.<name>" should be a regular expression string.',
                      },
                    },
                    errorMessage: {
                      type: 'App "config.environments.<name>.guards.env" should be an object.',
                    },
                  },
                },
                errorMessage: {
                  type: 'App "config.environments.<name>.guards" should be an object.',
                },
              },
              sentry: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  '~k': {},
                  '~r': {},
                  '~l': {},
                  enabled: {
                    type: 'boolean',
                    description:
                      'Set false to turn Sentry off (server and client) in this environment. Defaults to true.',
                    errorMessage: {
                      type: 'App "config.environments.<name>.sentry.enabled" should be a boolean.',
                    },
                  },
                },
                errorMessage: {
                  type: 'App "config.environments.<name>.sentry" should be an object.',
                },
              },
            },
            errorMessage: {
              type: 'App "config.environments.<name>" should be an object.',
            },
          },
          errorMessage: {
            type: 'App "config.environments" should be an object.',
          },
        },
        requestTimeout: {
          type: 'number',
          minimum: 0,
          description:
            'Maximum time in milliseconds a request may run before the server returns a timeout. Protects against hung upstream calls (database, SMTP, external APIs) running to the platform function limit — important on serverless hosts billed by duration. Defaults to 30000 (30s). Set to 0 to disable. Agent streaming routes are exempt.',
          errorMessage: {
            type: 'App "config.requestTimeout" should be a number.',
          },
        },
        security: {
          type: 'object',
          additionalProperties: false,
          description: 'Opt-in browser security settings for the app.',
          errorMessage: {
            type: 'App "config.security" should be an object.',
          },
          properties: {
            '~k': {},
            '~r': {},
            '~l': {},
            contentSecurityPolicy: {
              type: ['boolean', 'object'],
              additionalProperties: false,
              description:
                'Send a Content-Security-Policy header with app pages. Set true for the default policy, or an object to send it report-only or add sources per directive. Inline scripts and styles Lowdefy writes carry a fresh nonce on every page render. Defaults to off.',
              errorMessage: {
                type: 'App "config.security.contentSecurityPolicy" should be a boolean or an object.',
              },
              properties: {
                '~k': {},
                '~r': {},
                '~l': {},
                reportOnly: {
                  type: 'boolean',
                  description:
                    'Send the policy as Content-Security-Policy-Report-Only: the browser reports what the policy would block, without blocking it. Defaults to false.',
                  errorMessage: {
                    type: 'App "config.security.contentSecurityPolicy.reportOnly" should be a boolean.',
                  },
                },
                directives: {
                  type: 'object',
                  description:
                    'Sources to add to the default policy, keyed by directive name (for example "script-src" or "img-src"). Sources are added to the defaults; a directive the defaults do not set is added.',
                  errorMessage: {
                    type: 'App "config.security.contentSecurityPolicy.directives" should be an object.',
                  },
                  properties: {
                    '~k': {},
                    '~r': {},
                    '~l': {},
                  },
                  additionalProperties: {
                    type: 'array',
                    errorMessage: {
                      type: 'App "config.security.contentSecurityPolicy.directives" values should be arrays of source strings.',
                    },
                    items: {
                      type: 'string',
                      errorMessage: {
                        type: 'App "config.security.contentSecurityPolicy.directives" sources should be strings.',
                      },
                    },
                  },
                },
              },
            },
          },
        },
        trustedProxies: {
          type: 'array',
          items: {
            type: 'string',
            errorMessage: {
              type: 'App "config.trustedProxies" entries should be IP address or CIDR range strings.',
            },
          },
          description:
            'IP addresses and CIDR ranges (e.g. "10.0.0.0/8") of the reverse proxies and load balancers in front of a self-hosted server. The server takes the client address from the connection, and reads X-Forwarded-For only when the connection comes from one of these, skipping trusted hops from the right. Auth rate limits, sessions and request logs use this address. Defaults to none, so a client cannot choose its own address. Not used on Vercel, where the platform supplies the client address.',
          errorMessage: {
            type: 'App "config.trustedProxies" should be an array of IP address or CIDR range strings.',
          },
        },
        homePageId: {
          type: 'string',
          description:
            'Page id to use as homepage. When visiting home route "/", the router will redirect to this page. If not provided, the first page in default or first menu will be used as the homePageId.',
          errorMessage: {
            type: 'App "config.homePageId" should be a string.',
          },
        },
        i18n: {
          type: 'object',
          additionalProperties: false,
          required: ['defaultLocale', 'locales'],
          properties: {
            '~k': {},
            '~r': {},
            '~l': {},
            defaultLocale: {
              type: 'string',
              description:
                'BCP 47 locale code used when no user preference or browser match is available.',
            },
            locales: {
              type: 'array',
              minItems: 1,
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['code'],
                properties: {
                  '~k': {},
                  '~r': {},
                  '~l': {},
                  code: {
                    type: 'string',
                    description: 'BCP 47 locale code (e.g. "en-US", "de-DE").',
                  },
                  label: {
                    type: 'string',
                    description: 'Human-readable label for language pickers.',
                  },
                  antd: {
                    type: 'string',
                    description:
                      'Ant Design locale module name (e.g. "en_US"). Loaded from antd/locale/{name}.',
                  },
                  dayjs: {
                    type: 'string',
                    description: 'Dayjs locale id (e.g. "en", "zh-cn").',
                  },
                },
              },
            },
            messages: {
              type: 'object',
              description:
                'Translation messages keyed by locale code. Each locale maps to an object of { key: ICU MessageFormat string }.',
              additionalProperties: {
                type: 'object',
              },
            },
          },
          errorMessage: {
            type: 'App "config.i18n" should be an object.',
            required: {
              defaultLocale: 'App "config.i18n" requires "defaultLocale".',
              locales: 'App "config.i18n" requires a "locales" array.',
            },
          },
        },
      },
    },
    theme: {
      type: 'object',
      additionalProperties: false,
      properties: {
        antd: { type: 'object' },
        tailwind: { type: 'object' },
        darkMode: {
          type: 'string',
          enum: ['system', 'light', 'dark'],
          description:
            'Dark mode behavior. "system" follows OS preference (default), "light" forces light mode, "dark" forces dark mode.',
        },
        icons: {
          type: 'object',
          additionalProperties: false,
          description:
            'Icon settings for the app. Icons are Lucide icons; built-in semantic names like "edit" and "delete" map to them, and icon set plugins can add or replace icons.',
          properties: {
            set: {
              type: 'string',
              description:
                'Default icon set for PascalCase icon names. Defaults to "lucide". Names the set lacks still resolve in Lucide. Must be "lucide" or a set an installed plugin declares.',
              errorMessage: {
                type: 'App "theme.icons.set" should be an icon set id, like "lucide".',
              },
            },
            size: {
              type: ['string', 'number'],
              description:
                'Default icon size, as a CSS length or a number of pixels. Defaults to "1em", so icons follow the font size.',
              errorMessage: {
                type: 'App "theme.icons.size" should be a string or a number.',
              },
            },
            strokeWidth: {
              type: 'number',
              exclusiveMinimum: 0,
              description: 'Default icon stroke width. Defaults to 2.',
              errorMessage: {
                type: 'App "theme.icons.strokeWidth" should be a number.',
                exclusiveMinimum: 'App "theme.icons.strokeWidth" should be greater than 0.',
              },
            },
            nonScalingStroke: {
              type: 'boolean',
              description: 'Keep the stroke width constant at any icon size. Defaults to false.',
              errorMessage: {
                type: 'App "theme.icons.nonScalingStroke" should be a boolean.',
              },
            },
            aliases: {
              type: 'object',
              description:
                'Semantic icon names (lowercase kebab-case) mapped to a Lucide name or a qualified set name, e.g. invoice: Receipt or edit: tabler:Pencil. Overrides a built-in name of the same key.',
              additionalProperties: {
                type: 'string',
              },
              errorMessage: {
                type: 'App "theme.icons.aliases" should be an object.',
                additionalProperties:
                  'App "theme.icons.aliases" values should be icon names, like "Pencil".',
              },
            },
            include: {
              type: 'array',
              description:
                'Icon names (semantic, Lucide or qualified) to bundle even though no config string names them, e.g. names that come from state or requests.',
              items: {
                type: 'string',
              },
              errorMessage: {
                type: 'App "theme.icons.include" should be an array of icon names.',
              },
            },
          },
          errorMessage: {
            type: 'App "theme.icons" should be an object.',
            additionalProperties:
              'App "theme.icons" contains an unknown property. The known properties are "set", "size", "strokeWidth", "nonScalingStroke", "aliases" and "include".',
          },
        },
      },
      errorMessage: {
        type: 'App "theme" should be an object.',
      },
    },
    plugins: {
      type: 'array',
      items: {
        $ref: '#/definitions/plugin',
      },
      errorMessage: {
        type: 'App "plugins" should be an array.',
      },
    },
    global: {
      type: 'object',
      errorMessage: {
        type: 'App "global" should be an object.',
      },
    },
    events: {
      type: 'object',
      errorMessage: {
        type: 'App "events" should be an object.',
      },
    },
    agents: {
      type: 'array',
      items: {
        $ref: '#/definitions/agent',
      },
      errorMessage: {
        type: 'App "agents" should be an array.',
      },
    },
    policies: {
      type: 'object',
      additionalProperties: false,
      description:
        'Named rule sets that other config references by id, grouped by kind. App-wide switches belong in config.security.',
      properties: {
        '~k': {},
        '~r': {},
        '~l': {},
        dynamicBlocks: {
          type: 'array',
          items: {
            $ref: '#/definitions/dynamicPolicy',
          },
          errorMessage: {
            type: 'App "policies.dynamicBlocks" should be an array.',
          },
        },
      },
      errorMessage: {
        type: 'App "policies" should be an object.',
        additionalProperties: 'App "policies" should only have "dynamicBlocks".',
      },
    },
    connections: {
      type: 'array',
      items: {
        $ref: '#/definitions/connection',
      },
      errorMessage: {
        type: 'App "connections" should be an array.',
      },
    },
    api: {
      type: 'array',
      items: {
        $ref: '#/definitions/endpoint',
      },
      errorMessage: {
        type: 'App "api" should be an array.',
      },
    },
    websockets: {
      type: 'array',
      items: {
        $ref: '#/definitions/websocket',
      },
      errorMessage: {
        type: 'App "websockets" should be an array.',
      },
    },
    notifications: {
      type: 'array',
      items: {
        $ref: '#/definitions/notification',
      },
      errorMessage: {
        type: 'App "notifications" should be an array.',
      },
    },
    menus: {
      type: 'array',
      items: {
        $ref: '#/definitions/menu',
      },
      errorMessage: {
        type: 'App "menus" should be an array.',
      },
    },
    mobile: {
      type: 'object',
      additionalProperties: false,
      description:
        'Experimental, needs "config.experimental.mobile: true". The mobile surface of the app: the pages, menus and home page a native shell shows.',
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        homePageId: {
          type: 'string',
          description:
            'Mobile home page id. Defaults to the first menu item, or else the first mobile page.',
          errorMessage: {
            type: 'App "mobile.homePageId" should be a string.',
          },
        },
        minShellVersion: {
          type: 'string',
          description:
            'Oldest shell version that may open the app, as a semver version. Older shells show an update screen on every page.',
          errorMessage: {
            type: 'App "mobile.minShellVersion" should be a string.',
          },
        },
        menus: {
          type: 'object',
          additionalProperties: false,
          description: 'The navigation frame: exactly one of tabs, drawer or stack.',
          properties: {
            '~ignoreBuildChecks': ignoreBuildChecksSchema,
            '~r': {},
            '~l': {},
            tabs: {
              type: 'array',
              minItems: 2,
              maxItems: 5,
              items: {
                $ref: '#/definitions/mobileMenuItem',
              },
              errorMessage: {
                type: 'App "mobile.menus.tabs" should be an array.',
                minItems: 'App "mobile.menus.tabs" should have 2 to 5 items.',
                maxItems: 'App "mobile.menus.tabs" should have 2 to 5 items.',
              },
            },
            drawer: {
              type: 'array',
              items: {
                $ref: '#/definitions/mobileMenuItem',
              },
              errorMessage: {
                type: 'App "mobile.menus.drawer" should be an array.',
              },
            },
            stack: {
              const: true,
              errorMessage: {
                const: 'App "mobile.menus.stack" should be true.',
              },
            },
          },
          errorMessage: {
            type: 'App "mobile.menus" should be an object.',
          },
        },
        pages: {
          type: 'array',
          items: {
            $ref: '#/definitions/block',
          },
          errorMessage: {
            type: 'App "mobile.pages" should be an array.',
          },
        },
        events: {
          type: 'object',
          description:
            'App events a native shell runs (onInit, onInitAsync), in place of the root "events", which stay web-only. Each action type must have a native version.',
          errorMessage: {
            type: 'App "mobile.events" should be an object.',
          },
        },
        shells: {
          type: 'array',
          description:
            'The shells that open this app. Each shell opens only this app, never another one.',
          items: {
            $ref: '#/definitions/mobileShell',
          },
          errorMessage: {
            type: 'App "mobile.shells" should be an array.',
          },
        },
        notifications: {
          type: 'object',
          description:
            'Push and local notifications: the API endpoints push tokens are registered with ("register", "unregister"), how a notification shows while the app is open ("foreground": banner or silent), and "categories" of action buttons ({ id, actions: [{ id, title, endpointId?, input?, snooze?, destructive?, authenticationRequired? }] }). A button with endpointId calls it in the background; snooze shows the notification again after that many minutes; any other button opens the app and fires onNotificationAction.',
          errorMessage: {
            type: 'App "mobile.notifications" should be an object.',
          },
        },
        share: {
          type: 'object',
          description:
            'The page ({ pageId }) a shell with the share extension opens when text, links, images or files are shared into the app. The payload is in the onShare app event and the page query.',
          errorMessage: {
            type: 'App "mobile.share" should be an object.',
          },
        },
        widgets: {
          type: 'array',
          description:
            'Widget sources for shells with the widgets extension: [{ id, title, layout: count | list, endpointId, path? }]. The shell fetches each endpoint and shows its answer ({ count, label } or { items: [{ title, subtitle }] }) on the Home Screen and Lock Screen.',
          errorMessage: {
            type: 'App "mobile.widgets" should be an array.',
          },
        },
        shortcuts: {
          type: 'array',
          description:
            'Up to 4 app icon quick actions and App Shortcuts: [{ id, title, subtitle?, icon?, path? }]. Choosing one opens its path and fires onShortcut.',
          errorMessage: {
            type: 'App "mobile.shortcuts" should be an array.',
          },
        },
        background: {
          type: 'object',
          description:
            'Background fetch while the app is closed: { endpointId, interval } (minutes, at least 15). The endpoint answers { badge?, refreshWidgets? }; the shell also sends its offline queue and refreshes its cached pages.',
          errorMessage: {
            type: 'App "mobile.background" should be an object.',
          },
        },
        auth: {
          type: 'object',
          additionalProperties: false,
          description: 'How people sign in to the app on a phone and keep it locked.',
          properties: {
            '~ignoreBuildChecks': ignoreBuildChecksSchema,
            '~r': {},
            '~l': {},
            emailCode: {
              type: 'boolean',
              default: true,
              description:
                'Show the native email-code sign-in screen when the app has auth.emailOTP on. When false, the shell opens the sign-in sheet directly.',
              errorMessage: {
                type: 'App "mobile.auth.emailCode" should be a boolean.',
              },
            },
            unlock: {
              type: 'string',
              enum: ['none', 'biometric'],
              default: 'none',
              description:
                'Ask for Face ID or a fingerprint before any page shows, after the app has been in the background for unlockAfter seconds.',
              errorMessage: {
                type: 'App "mobile.auth.unlock" should be a string.',
                enum: 'App "mobile.auth.unlock" should be "none" or "biometric".',
              },
            },
            unlockAfter: {
              type: 'integer',
              minimum: 0,
              default: 300,
              description:
                'Seconds in the background after which the app asks to unlock again. Used when unlock is "biometric".',
              errorMessage: {
                type: 'App "mobile.auth.unlockAfter" should be an integer.',
                minimum: 'App "mobile.auth.unlockAfter" should be 0 or more.',
              },
            },
            sharedDevice: {
              type: 'boolean',
              default: false,
              description:
                'Sign out every time the app closes and skip biometric unlock, for phones that several people share.',
              errorMessage: {
                type: 'App "mobile.auth.sharedDevice" should be a boolean.',
              },
            },
            sessionExpiresIn: {
              type: 'integer',
              minimum: 1,
              description:
                'Lifetime in seconds of sessions signed in on a phone. Defaults to auth.session.expiresIn.',
              errorMessage: {
                type: 'App "mobile.auth.sessionExpiresIn" should be an integer.',
                minimum: 'App "mobile.auth.sessionExpiresIn" should be 1 or more.',
              },
            },
          },
          errorMessage: {
            type: 'App "mobile.auth" should be an object.',
          },
        },
      },
      errorMessage: {
        type: 'App "mobile" should be an object.',
      },
    },
    pages: {
      type: 'array',
      items: {
        $ref: '#/definitions/block',
      },
      errorMessage: {
        type: 'App "pages" should be an array.',
      },
    },
    modules: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'source'],
        properties: {
          '~r': {},
          '~l': {},
          id: {
            type: 'string',
            errorMessage: {
              type: 'Module "id" should be a string.',
            },
          },
          source: {
            type: 'string',
            errorMessage: {
              type: 'Module "source" should be a string.',
            },
          },
          vars: {
            type: 'object',
            errorMessage: {
              type: 'Module "vars" should be an object.',
            },
          },
          connections: {
            type: 'object',
            errorMessage: {
              type: 'Module "connections" should be an object.',
            },
          },
          dependencies: {
            type: 'object',
            additionalProperties: { type: 'string' },
            errorMessage: {
              type: 'Module "dependencies" should be an object with string values.',
            },
          },
        },
        additionalProperties: false,
        errorMessage: {
          type: 'Module should be an object.',
          required: {
            id: 'Module should have required property "id".',
            source: 'Module should have required property "source".',
          },
        },
      },
      errorMessage: {
        type: 'App "modules" should be an array.',
      },
    },
    logger: {
      type: 'object',
      additionalProperties: false,
      errorMessage: {
        type: 'App "logger" should be an object.',
      },
      properties: {
        '~ignoreBuildChecks': ignoreBuildChecksSchema,
        '~r': {},
        '~l': {},
        sentry: {
          type: 'object',
          additionalProperties: false,
          errorMessage: {
            type: 'App "logger.sentry" should be an object.',
          },
          properties: {
            '~ignoreBuildChecks': ignoreBuildChecksSchema,
            '~r': {},
            '~l': {},
            client: {
              type: 'boolean',
              errorMessage: {
                type: 'App "logger.sentry.client" should be a boolean.',
              },
            },
            server: {
              type: 'boolean',
              errorMessage: {
                type: 'App "logger.sentry.server" should be a boolean.',
              },
            },
            serverTracing: {
              type: 'boolean',
              description:
                'Trace server requests as Sentry transactions, sampled at tracesSampleRate. Defaults to true on the Node server and false on Vercel, where the server reports errors only: tracing sets up OpenTelemetry on every cold start, and the function stays billed while each sampled transaction uploads.',
              errorMessage: {
                type: 'App "logger.sentry.serverTracing" should be a boolean.',
              },
            },
            tracesSampleRate: {
              type: 'number',
              minimum: 0,
              maximum: 1,
              errorMessage: {
                type: 'App "logger.sentry.tracesSampleRate" should be a number between 0 and 1.',
              },
            },
            replaysSessionSampleRate: {
              type: 'number',
              minimum: 0,
              maximum: 1,
              errorMessage: {
                type: 'App "logger.sentry.replaysSessionSampleRate" should be a number between 0 and 1.',
              },
            },
            replaysOnErrorSampleRate: {
              type: 'number',
              minimum: 0,
              maximum: 1,
              errorMessage: {
                type: 'App "logger.sentry.replaysOnErrorSampleRate" should be a number between 0 and 1.',
              },
            },
            feedback: {
              type: 'boolean',
              errorMessage: {
                type: 'App "logger.sentry.feedback" should be a boolean.',
              },
            },
            environment: {
              type: 'string',
              errorMessage: {
                type: 'App "logger.sentry.environment" should be a string.',
              },
            },
            userFields: {
              type: 'array',
              items: {
                type: 'string',
              },
              errorMessage: {
                type: 'App "logger.sentry.userFields" should be an array of strings.',
              },
            },
          },
        },
      },
    },
  },
  errorMessage: {
    type: 'Lowdefy configuration should be an object.',
    required: {
      lowdefy: 'Lowdefy configuration should have required property "lowdefy".',
    },
  },
};
