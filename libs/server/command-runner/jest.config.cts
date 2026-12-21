module.exports = {
  displayName: 'server-command-runner',
  preset: '../../../jest.preset.js',
  testEnvironment: 'node',
  // Real child processes start slowly on a loaded machine.
  testTimeout: 60000,
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }],
  },
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../../coverage/libs/server/command-runner',
  coverageThreshold: {
    global: { statements: 80, branches: 65, functions: 80, lines: 80 },
  },
};
