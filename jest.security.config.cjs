/** Security integration tests: real network calls to Supabase, plain Node environment. */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/test/security'],
  testMatch: ['**/*.security.test.ts'],
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      { tsconfig: { module: 'commonjs', moduleResolution: 'node', target: 'ES2022', esModuleInterop: true, skipLibCheck: true, isolatedModules: true }, diagnostics: false },
    ],
  },
  testTimeout: 30000,
  reporters: ['default', ['jest-junit', { outputDirectory: 'reports', outputName: 'security-junit.xml' }]],
};
