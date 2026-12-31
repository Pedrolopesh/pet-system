import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

/** Servidor estático mínimo para o `out/` do Next (export estático, `trailingSlash: true`). */
const raiz = fileURLToPath(new URL("..", import.meta.url));
const porta = Number(process.env.PORT ?? 8099);
// PET-240: segunda porta, com os cabeçalhos de segurança do nginx de produção.
const portaNginx = Number(process.env.PORT_NGINX ?? 8098);

const tipos = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
  ".mp4": "video/mp4",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
};

/**
 * Lê os `add_header ... always;` de apps/infra/nginx/petsystem-web.conf.inc, para o teste ver o que o
 * navegador vê no ar (CSP incluída). O arquivo é a fonte: mudou lá, muda aqui.
 */
export function cabecalhosDoNginx() {
  const conf = readFileSync(fileURLToPath(new URL("../../infra/nginx/petsystem-web.conf.inc", import.meta.url)), "utf8");
  const saida = {};
  for (const linha of conf.split("\n")) {
    const m = /^add_header\s+(\S+)\s+"(.*)"\s+always;\s*$/.exec(linha.trim());
    if (m) saida[m[1]] = m[2];
  }
  return saida;
}

const criar = (extra) =>
  createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const caminho = normalize(join(raiz, "out", decodeURIComponent(url.pathname)));
    if (!caminho.startsWith(join(raiz, "out"))) {
      res.writeHead(403).end();
      return;
    }
    const candidatos = [caminho, join(caminho, "index.html"), `${caminho}.html`];
    const arquivo = candidatos.find((c) => existsSync(c) && statSync(c).isFile());
    if (!arquivo) {
      res.writeHead(404, extra).end("não encontrado");
      return;
    }
    res.writeHead(200, { ...extra, "content-type": tipos[extname(arquivo)] ?? "application/octet-stream" });
    createReadStream(arquivo).pipe(res);
  });

criar({}).listen(porta, "127.0.0.1", () => {
  console.log(`layout: servindo out/ em http://127.0.0.1:${porta}`);
});
criar(cabecalhosDoNginx()).listen(portaNginx, "127.0.0.1", () => {
  console.log(`layout: servindo out/ com os cabeçalhos do nginx em http://127.0.0.1:${portaNginx}`);
});
