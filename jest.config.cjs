/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'jsdom',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.{ts,tsx}'],
  setupFilesAfterEnv: ['<rootDir>/test/setupTests.ts'],
  moduleNameMapper: {
    '\\.(css|scss)$': 'identity-obj-proxy',
    // ionicons only exposes its web components under an "import" export condition; map them to the file.
    '^ionicons/components/(.*)\\.js$': '<rootDir>/node_modules/ionicons/components/$1.js',
    // import.meta.env is not parseable by Jest (CommonJS): swap the env module for a mock.
    '/config/env$': '<rootDir>/test/envMock.ts',
  },
  transform: {
    '^.+\\.[tj]sx?$': [
      'ts-jest',
      {
        tsconfig: {
          module: 'commonjs',
          moduleResolution: 'node',
          target: 'ES2020',
          jsx: 'react-jsx',
          allowJs: true,
          esModuleInterop: true,
          skipLibCheck: true,
          isolatedModules: true,
        },
        diagnostics: false,
      },
    ],
  },
  // Ionic, Stencil and ionicons ship ES modules: they must be transformed too.
  transformIgnorePatterns: ['/node_modules/(?!(@ionic|@stencil|@lit|lit|lit-html|lit-element|ionicons)/)'],
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/main.tsx', '!src/config/env.ts', '!src/**/*.d.ts'],
  coverageDirectory: 'coverage',
  reporters: ['default', ['jest-junit', { outputDirectory: 'reports', outputName: 'unit-junit.xml' }]],
};
