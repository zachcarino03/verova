module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.js'],
  setupFiles: ['<rootDir>/tests/env.js'],
  globalSetup: '<rootDir>/tests/globalSetup.js',
  testTimeout: 15000,
  // Test files share one remote DB (and DELETE FROM webhook_events), so run them serially.
  maxWorkers: 1,
  forceExit: true,
};
