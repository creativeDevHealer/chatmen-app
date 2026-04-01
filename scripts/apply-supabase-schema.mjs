import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import pg from 'pg';

const { Client } = pg;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

await loadEnvFile(path.join(projectRoot, '.env'));
await loadEnvFile(path.join(projectRoot, '.env.local'));

const connectionString = process.env.SUPABASE_DB_URL;

if (!connectionString) {
  console.error('Missing SUPABASE_DB_URL environment variable.');
  process.exit(1);
}

let parsedConnectionUrl;

try {
  parsedConnectionUrl = new URL(connectionString);
} catch {
  console.error('SUPABASE_DB_URL is not a valid PostgreSQL connection string.');
  process.exit(1);
}

const schemaPath = path.resolve(__dirname, '..', 'supabase', 'schema.sql');

const sql = await fs.readFile(schemaPath, 'utf8');

const client = new Client({
  connectionString,
  ssl: {
    rejectUnauthorized: false,
  },
});

try {
  await client.connect();
  await client.query(sql);
  console.log('Supabase schema applied successfully.');
} catch (error) {
  console.error('Failed to apply Supabase schema.');
  if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOTFOUND') {
    console.error('');
    console.error(`Host lookup failed for: ${parsedConnectionUrl.hostname}`);
    console.error('');
    console.error('Your current SUPABASE_DB_URL is using the direct database host.');
    console.error('Supabase direct connections use IPv6 by default.');
    console.error('Use the Session pooler connection string from the Supabase dashboard instead:');
    console.error('Dashboard > Connect > Session pooler');
    console.error('');
    console.error('Expected host format:');
    console.error('postgresql://postgres.<project-ref>:YOUR_PASSWORD@aws-0-<region>.pooler.supabase.com:5432/postgres');
  } else {
    console.error(error);
  }
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}

async function loadEnvFile(filePath) {
  try {
    const contents = await fs.readFile(filePath, 'utf8');

    for (const rawLine of contents.split(/\r?\n/)) {
      const line = rawLine.trim();

      if (!line || line.startsWith('#')) {
        continue;
      }

      const separatorIndex = line.indexOf('=');

      if (separatorIndex <= 0) {
        continue;
      }

      const key = line.slice(0, separatorIndex).trim();
      const value = stripWrappingQuotes(line.slice(separatorIndex + 1).trim());

      if (!key || process.env[key] !== undefined) {
        continue;
      }

      process.env[key] = value;
    }
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return;
    }

    throw error;
  }
}

function stripWrappingQuotes(value) {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }

  return value;
}
