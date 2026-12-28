import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Servidor estático mínimo para o `out/` do Next (export estático, `trailingSlash: true`). */
const raiz = fileURLToPath(new URL("..", import.meta.url));
const porta = Number(process.env.PORT ?? 8099);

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

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  const caminho = normalize(join(raiz, "out", decodeURIComponent(url.pathname)));
  if (!caminho.startsWith(join(raiz, "out"))) {
    res.writeHead(403).end();
    return;
  }
  const candidatos = [caminho, join(caminho, "index.html"), `${caminho}.html`];
  const arquivo = candidatos.find((c) => existsSync(c) && statSync(c).isFile());
  if (!arquivo) {
    res.writeHead(404).end("não encontrado");
    return;
  }
  res.writeHead(200, { "content-type": tipos[extname(arquivo)] ?? "application/octet-stream" });
  createReadStream(arquivo).pipe(res);
});

server.listen(porta, "127.0.0.1", () => {
  console.log(`layout: servindo out/ em http://127.0.0.1:${porta}`);
});
