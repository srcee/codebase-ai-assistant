module.exports = {
  displayName: 'runner',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  // Real child processes start slowly on a loaded machine.
  testTimeout: 60000,
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }],
  },
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../coverage/apps/runner',
  // main.ts only wires signals to start(), which is tested.
  coveragePathIgnorePatterns: ['/node_modules/', '/testing/', '/src/main.ts'],
  coverageThreshold: {
    global: { statements: 85, branches: 70, functions: 85, lines: 85 },
  },
};
