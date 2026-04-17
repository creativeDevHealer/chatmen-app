import fs from 'node:fs';
import path from 'node:path';

const targetPath = path.join(
  process.cwd(),
  'node_modules',
  'react-native',
  'scripts',
  'codegen',
  'generate-specs-cli-executor.js',
);

const marker = 'const WINDOWS_RENAME_RETRYABLE_ERRORS = new Set([';

const patch = `
const WINDOWS_RENAME_RETRYABLE_ERRORS = new Set([
  'EBUSY',
  'EPERM',
  'EACCES',
]);

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function moveGeneratedFile(sourcePath, destinationPath) {
  const maxAttempts = process.platform === 'win32' ? 20 : 1;
  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      fs.renameSync(sourcePath, destinationPath);
      return;
    } catch (error) {
      lastError = error;
      if (
        process.platform !== 'win32' ||
        !WINDOWS_RENAME_RETRYABLE_ERRORS.has(error.code) ||
        attempt === maxAttempts
      ) {
        break;
      }

      sleepSync(50);
    }
  }

  if (
    process.platform === 'win32' &&
    lastError != null &&
    WINDOWS_RENAME_RETRYABLE_ERRORS.has(lastError.code)
  ) {
    fs.copyFileSync(sourcePath, destinationPath);

    for (let attempt = 1; attempt <= 20; attempt += 1) {
      try {
        fs.unlinkSync(sourcePath);
        return;
      } catch (error) {
        if (
          !WINDOWS_RENAME_RETRYABLE_ERRORS.has(error.code) ||
          attempt === 20
        ) {
          return;
        }

        sleepSync(50);
      }
    }
  }

  throw lastError;
}
`;

if (!fs.existsSync(targetPath)) {
  console.warn(`Skipping React Native codegen patch; file not found: ${targetPath}`);
  process.exit(0);
}

const original = fs.readFileSync(targetPath, 'utf8');

if (original.includes(marker)) {
  console.log('React Native codegen Windows patch already applied.');
  process.exit(0);
}

const withHelper = original.replace(
  "const path = require('path');\n",
  "const path = require('path');\n" + patch + "\n",
);

if (withHelper === original) {
  throw new Error('Failed to insert React Native codegen Windows patch helper.');
}

const updated = withHelper.replace(
  '        fs.renameSync(`${outputDirectory}/${f}`, `${jniOutputDirectory}/${f}`);\n',
  '        moveGeneratedFile(`${outputDirectory}/${f}`, `${jniOutputDirectory}/${f}`);\n',
);

if (updated === withHelper) {
  throw new Error('Failed to replace React Native codegen rename call.');
}

fs.writeFileSync(targetPath, updated);
console.log('Applied React Native codegen Windows patch.');
