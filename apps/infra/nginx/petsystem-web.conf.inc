# Regras do web para o nginx que serve apps/web/out (incluir dentro do bloco server).
add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob: https:; media-src 'self'; connect-src 'self' http://localhost:3340 https://petsystem-api.pedrolopes.tech; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" always;
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "DENY" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;

# No nginx, um location com add_header próprio não herda os de cima: repita aqui os que precisar.
location /assets/ {
    add_header Cache-Control "public, max-age=31536000, immutable";
}

# Endereço por creche (PET-123): /<loja>/entrar, /agendar e /portal entregam a mesma página estática
# e o código lê a loja pelo caminho.
location ~* ^/(?!app/|_next/|api/)[a-z0-9-]+/(entrar|agendar|portal/reservas|portal)/?$ {
    try_files /$1/index.html =404;
}

# Links da versão antiga (HTML estático).
location ~ ^/[Pp]et-[Ss]ystem-website/ { return 301 /; }
location ~ ^/pet-system/ { return 301 /entrar/; }

location / {
    try_files $uri $uri/ $uri.html /404.html;
}
