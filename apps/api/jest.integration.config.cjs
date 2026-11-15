const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');

if (!process.env.TEST_DATABASE_URL) {
  for (const rel of ['.env', '../../.env']) {
    const candidate = path.resolve(__dirname, rel);
    if (fs.existsSync(candidate)) {
      const parsed = dotenv.parse(fs.readFileSync(candidate, 'utf8'));
      if (parsed.TEST_DATABASE_URL) {
        process.env.TEST_DATABASE_URL = parsed.TEST_DATABASE_URL;
      }
      break;
    }
  }
}

module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: '.*\\.integration-spec\\.ts$',
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
  testEnvironment: 'node'
};
