/** Every test runs twice: once with the code an iPhone gets, once with what an Android phone gets. */
process.env.TZ = 'Asia/Karachi';
const tests = {
  testMatch: ['<rootDir>/tests/**/*.test.{ts,tsx}'], setupFiles: ['<rootDir>/tests/setup.ts'],
  moduleNameMapper: {
    '^@/assets/(.*)$': '<rootDir>/assets/$1',      // before the "@/" that is read from tsconfig.json
    '^react-native-reanimated$': '<rootDir>/tests/animations.tsx',
  },
};

module.exports = { projects: [{ preset: 'jest-expo/ios', ...tests }, { preset: 'jest-expo/android', ...tests }] };
