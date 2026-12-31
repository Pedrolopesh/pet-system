// Detector de defeitos de layout já apontados. Cole no console da página (ou rode pelo navegador automatizado).
// Devolve a lista de achados; lista vazia = nada encontrado. Não substitui olhar a captura.
(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0; };
  const nome = (e) => (e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + ' "' + (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 30) + '"');
  const achados = []; const por = (tipo, e, extra = '') => achados.push(tipo + ': ' + nome(e) + (extra ? ' ' + extra : ''));
  const todos = [...document.querySelectorAll('body *')].filter(vis);
  const w = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > w + 1) achados.push('rolagem-lateral: ' + (document.documentElement.scrollWidth - w) + 'px');
  const cartao = (e) => { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return r.width > w * 0.4 && r.height > 40 && parseFloat(s.borderTopLeftRadius) >= 6 && (parseFloat(s.borderTopWidth) > 0 || s.boxShadow !== 'none'); };
  // cartões irmãos empilhados e quase colados
  for (const pai of todos) {
    const f = [...pai.children].filter(vis).map((c) => ({ c, alvo: cartao(c) ? c : [...c.children].find((x) => vis(x) && cartao(x)) })).filter((x) => x.alvo);
    for (let i = 1; i < f.length; i++) { const a = f[i - 1].alvo.getBoundingClientRect(), b = f[i].alvo.getBoundingClientRect(); const v = b.top - a.bottom; if (Math.abs(a.left - b.left) < 4 && v > -2 && v < 8) { por('cartoes-colados', f[i].alvo, Math.round(v) + 'px'); break; } }
  }
  for (const e of todos) {
    const s = getComputedStyle(e); const r = e.getBoundingClientRect();
    const textoProprio = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    // texto cortado: por caixa com overflow escondido, por recorte (clip-path) do ancestral ou fora da tela
    if (textoProprio) {
      const faixa = document.createRange(); faixa.selectNodeContents(e); const t = faixa.getBoundingClientRect();
      let p = e; let rolavel = false;
      while (p && p !== document.body) { const ps = getComputedStyle(p); if (/(auto|scroll)/.test(ps.overflowX)) { rolavel = true; break; }
        if (ps.overflowX === 'hidden' || ps.overflowX === 'clip') { const c = p.getBoundingClientRect(); if (t.right > c.right + 1 || t.left < c.left - 1) { por('texto-cortado', e); break; } }
        const m = ps.clipPath.match(/^polygon\((.*)\)$/); if (m) { const c = p.getBoundingClientRect(); const pts = m[1].split(',').map((q) => q.trim().split(/\s+(?![^(]*\))/).map((v, i) => { const tam = i ? c.height : c.width; const cm = v.match(/calc\(100% - ([\d.]+)px\)/); if (cm) return tam - +cm[1]; return v.endsWith('%') ? tam * parseFloat(v) / 100 : parseFloat(v); }));
          const dentro = (x, y) => { let d = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) d = !d; } return d; };
          const y = t.top + t.height / 2 - c.top; if (!dentro(t.right - c.left - 1, y) || !dentro(t.left - c.left + 1, y)) { por('texto-recortado', e); break; } }
        p = p.parentElement; }
      if (!rolavel && (t.right > w + 1 || t.left < -1)) por('texto-fora-da-tela', e);
      // contraste
      const rgb = (c) => { const v = (c.match(/[\d.]+/g) || []).map(Number); return c.startsWith('color(') ? v.map((x, i) => (i < 3 ? x * 255 : x)) : v; };
      let f = e, fundo = null; while (f && !fundo) { const cf = getComputedStyle(f); if (cf.backgroundImage !== 'none' || getComputedStyle(f, '::before').backgroundColor !== 'rgba(0, 0, 0, 0)') { fundo = 'img'; break; } const v = rgb(cf.backgroundColor); if (v.length === 3 || v[3] > 0.6) fundo = v; f = f.parentElement; }
      if (fundo !== 'img') { const lum = (v) => { const [a, b, c] = v.slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * a + 0.7152 * b + 0.0722 * c; };
        const L1 = lum(rgb(s.color)), L2 = lum(fundo || [255, 255, 255]); const razao = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05); if (razao < 3 && !e.closest('[disabled],[aria-disabled=true]')) por('contraste-baixo', e, razao.toFixed(1) + ':1'); }
      if (parseFloat(s.fontSize) < 12) por('letra-miuda', e, s.fontSize);
    }
    if (e.tagName === 'IMG' && e.complete && !e.naturalWidth) por('imagem-quebrada', e, e.getAttribute('src'));
    // ícone sozinho numa linha, acima do texto do próprio selo
    if (/badge|chip|pill|selo|tag|status|ok|warn/i.test(String(e.className)) && r.width < w) {
      const icone = [...e.children].find((c) => c.tagName === 'svg' || c.tagName === 'I'); const txt = [...e.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim().length > 3);
      if (icone && txt) { const q = document.createRange(); q.selectNode(txt); const t = q.getClientRects()[0]; const i = icone.getBoundingClientRect(); if (t && i.width && i.bottom <= t.top + 2) por('icone-em-linha-separada', e); }
    }
    // selos irmãos com o mesmo texto
    const irmaos = [...e.children].filter((c) => vis(c) && /badge|chip|pill|selo|ok|warn/i.test(String(c.className))).map((c) => c.innerText.trim()).filter(Boolean);
    const rep = irmaos.find((t, i) => irmaos.indexOf(t) !== i); if (rep) por('selo-repetido', e, '"' + rep + '"');
    // trilha (breadcrumb) quebrada em várias linhas
    if (/breadcrumb|crumb|trilha|migalha/i.test(e.className + ' ' + (e.getAttribute('aria-label') || '')) && r.height > 44) por('trilha-em-varias-linhas', e, Math.round(r.height) + 'px');
    if ((e.tagName === 'BUTTON' || (e.tagName === 'A' && /btn/.test(e.className))) && r.height < 40 && w < 700) por('toque-pequeno', e, Math.round(r.height) + 'px');
  }
  return [...new Set(achados)];
})()
