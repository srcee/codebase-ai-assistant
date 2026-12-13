const { join } = require('node:path');
const nxPreset = require('@nx/jest/preset').default;

module.exports = {
  ...nxPreset,
  restoreMocks: true,
  clearMocks: true,
  coveragePathIgnorePatterns: ['/node_modules/', '/testing/'],
  // @faker-js/faker, unpdf, and parse5 are ESM-only; Jest needs them compiled to CommonJS.
  transformIgnorePatterns: [
    '/node_modules/(?!(@faker-js|unpdf|parse5|entities)/)',
  ],
  transform: {
    '^.+/node_modules/@faker-js/.+\\.js$': [
      'ts-jest',
      {
        tsconfig: join(__dirname, 'tsconfig.jest-vendor.json'),
        diagnostics: false,
      },
    ],
    // The path separator is a backslash on Windows, so the pattern accepts both.
    '^.+[\\\\/]node_modules[\\\\/]unpdf[\\\\/].+\\.mjs$': join(
      __dirname,
      'jest.esm-vendor-transform.js',
    ),
    ...nxPreset.transform,
  },
};
