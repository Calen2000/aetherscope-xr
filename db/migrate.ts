import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { neon } from '@neondatabase/serverless';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function splitSqlStatements(sqlText: string): string[] {
  return sqlText
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) =>
      s
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n')
        .trim()
    )
    .filter((s) => s.length > 0);
}

async function runMigration() {
  const dryRun = process.argv.includes('--dry-run');
  const schemaPath = path.resolve(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  const statements = splitSqlStatements(schemaSql);

  if (dryRun) {
    console.log(`[db:migrate] Dry-run validated ${statements.length} SQL statements from db/schema.sql.`);
    for (let i = 0; i < statements.length; i++) {
      const head = statements[i].split('\n')[0];
      console.log(`  ${i + 1}. ${head}`);
    }
    return;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('[db:migrate] DATABASE_URL is not set. Add your Neon PostgreSQL connection string to .env or run with --dry-run.');
    process.exitCode = 1;
    return;
  }

  const sql = neon(databaseUrl);
  console.log(`[db:migrate] Applying ${statements.length} Neon PostgreSQL statements...`);
  for (let i = 0; i < statements.length; i++) {
    await sql.query(statements[i]);
  }
  console.log('[db:migrate] Neon schema migration completed successfully.');
}

const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  runMigration().catch((err) => {
    console.error('[db:migrate] Failed:', err);
    process.exit(1);
  });
}
