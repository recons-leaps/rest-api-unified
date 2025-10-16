module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  setupFilesAfterEnv: ['<rootDir>/tests/test-setup.ts'],
  testPathIgnorePatterns: ['/node_modules/', '/dist/'],
};
