import node from '@petsystem/eslint-config/node';
import { defineConfig } from 'eslint/config';

export default defineConfig(
  node,
  { ignores: ['src/generated/**'] },
  {
    // In e2e and route specs, supertest's `response.body` is `any` by nature
    files: ['test/**/*.ts', 'src/**/*.spec.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
    },
  },
);
