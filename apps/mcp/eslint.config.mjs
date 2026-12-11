import baseConfig from '../../eslint.config.mjs';

const apiClientMessage =
  'Only src/api-client may call the API; no other module may open a connection.';

const restrictedImports = [
  'error',
  {
    paths: ['http', 'https', 'node:http', 'node:https', 'undici', 'axios'].map(
      (name) => ({ name, message: apiClientMessage }),
    ),
    patterns: [
      {
        group: [
          'fishery',
          '@faker-js/*',
          '@codebase-ai/*-testing',
          '@codebase-ai/server-database/testing',
        ],
        message:
          'Test factories and helpers may only be imported from spec files and testing folders.',
      },
    ],
  },
];

export default [
  ...baseConfig,
  {
    // The API client is the only module that opens a connection (decision 0018).
    files: ['src/**/*.ts'],
    ignores: ['src/**/*.spec.ts', 'src/api-client/**'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: apiClientMessage },
      ],
      'no-restricted-imports': restrictedImports,
    },
  },
];
