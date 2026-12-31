import { defineConfig } from "@playwright/test";

/**
 * PET-152: medição automática de layout. Serve o `out/` já construído (o `test` do turbo
 * depende de `build`) e roda o navegador nas larguras do card. Sem API de verdade: a
 * resposta vem dos dados de teste em `e2e/fixtures.ts`, com o nome comprido da creche.
 */
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: process.env.CI ? 4 : 2,
  retries: 0,
  // PET-223: no CI o erro de cada teste vira anotação ("github") e sai um relatório HTML, para a falha não sumir do log.
  reporter: [["list"], ["./e2e/resumo.ts"], ...(process.env.CI ? ([["github"], ["html", { open: "never" }]] as const) : [])],
  globalTimeout: 15 * 60_000,
  use: {
    baseURL: "http://127.0.0.1:8099",
    trace: "on",
    // No CI usa o Google Chrome do runner (sem baixar navegador nem mexer no workflow); se não abrir, o teste falha.
    ...(process.env.CI ? { channel: "chrome" } : {}),
  },
  webServer: {
    command: "node e2e/serve.mjs",
    url: "http://127.0.0.1:8099/",
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
