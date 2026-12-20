export default {
  displayName: 'factory',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  transform: {
    '^.+\\.[tj]sx?$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }],
  },
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../coverage/apps/factory',
  // Database, git, and child-process specs slow down a lot when the pre-commit hook tests every project at once.
  testTimeout: 60_000,
};
