import { execFileSync } from 'node:child_process';

process.loadEnvFile('.env');
const url = new URL(process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL);
if (!process.env.TEST_DATABASE_URL) url.pathname = '/petsystem_test';
if (!url.pathname.endsWith('petsystem_test')) throw new Error('não é o banco de teste');
execFileSync('node_modules/.bin/prisma', ['migrate', 'reset', '--force', '--skip-generate'], {
  env: { ...process.env, DATABASE_URL: url.toString(), PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION: 'sim' },
  stdio: 'inherit',
});
