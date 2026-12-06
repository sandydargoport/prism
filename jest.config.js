/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  setupFiles: ['<rootDir>/jest.setup.js'],
  // collector/: the install counter's Worker, tested against real SQLite (#1311).
  roots: ['<rootDir>/src', '<rootDir>/collector'],
  moduleNameMapper: {
    // next-intl ships ESM ts-jest won't transpile; use a lightweight mock in tests.
    '^next-intl$': '<rootDir>/src/test-utils/nextIntlMock.tsx',
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  testMatch: ['**/__tests__/**/*.test.ts', '**/__tests__/**/*.test.tsx'],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', {
      tsconfig: {
        jsx: 'react-jsx',
        module: 'commonjs',
        moduleResolution: 'node',
        esModuleInterop: true,
      },
      diagnostics: false,
    }],
    // The Worker is plain ES-module JavaScript; its tests import it as CommonJS.
    '^.+/collector/[^/]+\\.js$': ['ts-jest', {
      tsconfig: { allowJs: true, module: 'commonjs' },
      diagnostics: false,
    }],
    // parse5 8, its entities dependency and postgres 4 ship only as ES modules.
    '^.+/node_modules/(parse5|entities|postgres)/.+\\.js$': ['<rootDir>/src/test-utils/esmPackageTransform.js', {
      tsconfig: { allowJs: true, module: 'commonjs' },
      diagnostics: false,
    }],
  },
  transformIgnorePatterns: ['/node_modules/(?!(parse5|entities|postgres)/)'],
};
