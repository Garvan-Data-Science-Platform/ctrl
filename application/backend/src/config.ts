import JSON5 from 'json5'
import fs from 'fs'
import path from 'path'
import Ajv from 'ajv'
import { FromSchema } from 'json-schema-to-ts'

// Blind-index hash salts required in every env. Kept above the test guard below so a missing salt
// fails loudly instead of silently falling back to unsalted hashing.
for (const name of [
  'EMAIL_HASH_SALT',
  'FIRST_NAME_HASH_SALT',
  'LAST_NAME_HASH_SALT',
  'DOB_HASH_SALT',
]) {
  if (!process.env[name]) {
    throw new Error(`${name} is required, see application/backend/.env.example`)
  }
}

// Can't be custom MFA claims: acr and amr have their own keys, and the others describe the token or
// the person, not MFA. E.g. iss: [the provider's URL] would pass every login
export const CLAIMS_REFUSED_AS_CUSTOM_MFA_CLAIMS = [
  'acr',
  'amr',
  // RFC 7519, OIDC Core 1.0 sections 2 and 3, and sid from OIDC logout
  'iss',
  'sub',
  'aud',
  'exp',
  'iat',
  'nbf',
  'jti',
  'auth_time',
  'nonce',
  'azp',
  'at_hash',
  'c_hash',
  'sid',
  // OIDC Core 1.0 section 5.1
  'name',
  'given_name',
  'family_name',
  'middle_name',
  'nickname',
  'preferred_username',
  'profile',
  'picture',
  'website',
  'email',
  'email_verified',
  'gender',
  'birthdate',
  'zoneinfo',
  'locale',
  'phone_number',
  'phone_number_verified',
  'address',
  'updated_at',
  // CILogon
  'idp',
  'idp_name',
] as const

const mfaTextValues = {
  type: 'array',
  items: { type: 'string', minLength: 1 },
  minItems: 1,
} as const

//Validate
export const schema = {
  type: 'object',
  properties: {
    oidc: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
          },
          providerUrl: {
            type: 'string',
            minLength: 1,
          },
          clientId: {
            type: 'string',
            minLength: 1,
          },
          clientSecret: { type: 'string', minLength: 1 },
          icon: { type: 'string', minLength: 1 },
          displayInAdminPortal: { type: 'boolean', default: true },
          displayInUserPortal: { type: 'boolean', default: true },
          authorizeUrlParams: { type: 'string', default: '' },
          additionalScopes: {
            type: 'array',
            items: { type: 'string', minLength: 1 },
          },
          // Extra MFA values, added to the built-in ones
          additionalMfaSignalValues: {
            type: 'object',
            properties: {
              acr: mfaTextValues,
              amr: mfaTextValues,
              customClaims: {
                type: 'object',
                additionalProperties: {
                  type: 'array',
                  items: {
                    anyOf: [
                      { type: 'string', minLength: 1 },
                      { type: 'number' },
                      { type: 'boolean' },
                    ],
                  },
                  minItems: 1,
                },
                propertyNames: {
                  minLength: 1,
                  not: { enum: CLAIMS_REFUSED_AS_CUSTOM_MFA_CLAIMS },
                },
                minProperties: 1,
              },
            },
            additionalProperties: false,
            minProperties: 1,
          },
          requireMfaSignal: { type: 'boolean', default: false },
        },
        required: ['name', 'providerUrl', 'icon', 'clientId', 'clientSecret'],
        additionalProperties: false,
      },
    },
    disableAdminPasswordLogin: { type: 'boolean' },
    otp: {
      type: 'boolean',
    },
    inviteExpiryDays: {
      type: 'number',
    },
    smtp: {
      type: 'object',
      properties: {
        host: {
          type: 'string',
        },
        port: {
          type: 'number',
        },
        username: {
          type: 'string',
        },
        password: {
          type: 'string',
        },
      },
      required: ['host', 'port', 'username', 'password'],
      additionalProperties: false,
    },
  },
  required: ['smtp'],
  additionalProperties: false,
} as const

export type Config = FromSchema<typeof schema>
export type OIDCProviderConfig = NonNullable<Config['oidc']>[number]

const dir = process.env['CONFIG_DIR']
let config = {}
if (process.env.NODE_ENV !== 'test') {
  if (dir) {
    fs.readdirSync(dir).map((file) => {
      if (['json', 'json5'].includes(file.toLowerCase().split('.').at(-1) || '')) {
        config = { ...config, ...JSON5.parse(fs.readFileSync(path.join(dir, file), 'ascii')) }
      }
    })
  }

  const ajv = new Ajv({ useDefaults: true })
  const validate = ajv.compile(schema)

  if (!validate(config)) {
    throw new Error(`Invalid config ${JSON.stringify(validate.errors)}`)
  }
} else {
  config = { smtp: { host: 'x', port: 1, username: 'x', password: 'x' } }
}

if (process.env.NODE_ENV !== 'production') {
  console.log('CONFIG', config)
}

export default config as Config
