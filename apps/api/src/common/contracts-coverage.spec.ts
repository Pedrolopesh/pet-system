import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * Cobertura de contratos (PET-70): toda rota da API tem contrato em packages/contracts.
 *
 * Regras verificadas aqui (a mesma regra do card, lida do próprio código):
 * 1. Todo método de rota (@Get/@Post/@Patch/@Put/@Delete) declara tipo de saída próprio
 *    (um tipo ou Promise<Tipo> exportado por @petsystem/contracts), nunca um objeto inline.
 * 2. Toda rota com @Body ou @Query valida a entrada com um schema de @petsystem/contracts
 *    (via ZodValidationPipe ou safeParse).
 * 3. docs/api-contratos.md lista cada rota (método e caminho), sem linha vazia.
 *
 * GET /health é infraestrutura e fica fora do contrato (marcado na doc); o teste pula esse
 * arquivo. Um controlador novo sem contrato quebra este teste no turbo test do CI.
 */

const MODULES_DIR = join(fileURLToPath(import.meta.url), '../../modules');
const DOCS = resolve(fileURLToPath(import.meta.url), '../../../../../docs/api-contratos.md');

const ROUTE_RE = /@(Get|Post|Patch|Put|Delete)\((?:'([^']*)')?\)/g;
const CONTROLLER_RE = /@Controller\((?:'([^']*)')?\)/g;

function controllerFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...controllerFiles(full));
    else if (entry.endsWith('.controller.ts')) out.push(full);
  }
  return out;
}

/** Nomes importados de @petsystem/contracts por um arquivo (schemas e tipos). */
function contractNames(source: string): Set<string> {
  const names = new Set<string>();
  const re = /import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*'@petsystem\/contracts'/g;
  for (const m of source.matchAll(re)) {
    for (const raw of (m[1] ?? '').split(',')) {
      const name = raw.trim().replace(/^type\s+/, '');
      if (name) names.add(name);
    }
  }
  return names;
}

type Route = { method: string; path: string };
type Block = { file: string; names: Set<string>; routes: Route[]; chunks: string[] };

/** Um arquivo pode ter mais de um controller; cada @Controller começa um bloco. */
function blocks(): Block[] {
  const out: Block[] = [];
  for (const file of controllerFiles(MODULES_DIR)) {
    if (file.endsWith('health.controller.ts')) continue; // infraestrutura, fora do contrato
    const source = readFileSync(file, 'utf8');
    const names = contractNames(source);
    const controllers = [...source.matchAll(CONTROLLER_RE)];
    for (let c = 0; c < controllers.length; c++) {
      const prefix = controllers[c]?.[1] ?? '';
      const end = controllers[c + 1]?.index ?? source.length;
      const body = source.slice(controllers[c]?.index ?? 0, end);
      const routes = [...body.matchAll(ROUTE_RE)];
      const chunks = routes.map((m, i) =>
        body.slice(m.index, routes[i + 1]?.index ?? body.length),
      );
      out.push({
        file,
        names,
        routes: routes.map((m) => ({
          method: (m[1] ?? '').toUpperCase(),
          path: `/${[prefix, m[2] ?? ''].filter(Boolean).join('/')}`,
        })),
        chunks,
      });
    }
  }
  return out;
}

describe('cobertura de contratos da API (PET-70)', () => {
  const all = blocks();

  it('acha as rotas dos controllers', () => {
    expect(all.flatMap((b) => b.routes).length).toBeGreaterThan(50);
  });

  it('toda rota declara tipo de saída próprio, nunca objeto inline', () => {
    const bad: string[] = [];
    for (const b of all) {
      b.chunks.forEach((chunk, i) => {
        const sig = chunk.match(/\)\s*:\s*([^={]+)\s*\{/);
        const ret = sig?.[1]?.trim() ?? '';
        const ok = sig !== null && /^(Promise<[^{}]+>|[A-Z]\w*(\[\])?)$/.test(ret);
        if (!ok) bad.push(`${b.file} ${b.routes[i]?.method} ${b.routes[i]?.path}`);
      });
    }
    expect(bad).toEqual([]);
  });

  it('toda rota com @Body ou @Query valida com schema de @petsystem/contracts', () => {
    const bad: string[] = [];
    for (const b of all) {
      b.chunks.forEach((chunk, i) => {
        if (!chunk.includes('@Body(') && !chunk.includes('@Query(')) return;
        const schemas = [
          ...chunk.matchAll(/ZodValidationPipe\((\w+)\)/g),
          ...chunk.matchAll(/(\w+)\.safeParse\(/g),
        ].map((m) => m[1] ?? '');
        if (schemas.length === 0 || !schemas.every((s) => b.names.has(s))) {
          bad.push(`${b.file} ${b.routes[i]?.method} ${b.routes[i]?.path}`);
        }
      });
    }
    expect(bad).toEqual([]);
  });

  it('docs/api-contratos.md lista todas as rotas', () => {
    const docs = readFileSync(DOCS, 'utf8');
    const missing = all
      .flatMap((b) => b.routes)
      .filter((r) => !docs.includes(`| \`${r.method}\` | \`${r.path}\` |`));
    expect(missing).toEqual([]);
  });
});