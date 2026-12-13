
/* ===================== COTAS Y RESTRICCIONES DEL BOCETO =====================
   o.restr = [{ t, a, b, v, expr }]
   a, b: { c: curva, p: punto } (punto) o { c, s } (tramo de polilínea del punto s al s+1) o { c } (círculo)
   t: H, V (tramo o dos puntos) · coinc (dos puntos) · dist (tramo o dos puntos, valor v) · radio (círculo o arco, v)
      tang (tramo y círculo o arco: la distancia del centro a la recta es el radio)
      paral, perp, igual (dos tramos) · fijo (punto, guarda su posición en v = [x, y])
   Se resuelven con Levenberg-Marquardt moviendo los puntos lo menos posible; el punto que se arrastra pesa más. */
const RESTR = {
  H: { nombre: 'Horizontal', ic: '↔', pide: ['tramo'], ayuda: 'Pincha un tramo recto de una polilínea' },
  V: { nombre: 'Vertical', ic: '↕', pide: ['tramo'], ayuda: 'Pincha un tramo recto de una polilínea' },
  coinc: { nombre: 'Coincidente', ic: '⊙', pide: ['punto', 'punto'], ayuda: 'Pincha dos puntos (de la misma curva o de dos curvas)' },
  dist: { nombre: 'Cota de distancia', ic: '⟷', pide: ['tramo|punto', 'punto?'], valor: true, ayuda: 'Pincha un tramo (su largo) o dos puntos; luego escribe la medida (admite variables)' },
  radio: { nombre: 'Cota de radio', ic: 'R', pide: ['circulo|arco'], valor: true, ayuda: 'Pincha un círculo o un arco y escribe el radio' },
  tang: { nombre: 'Tangente', ic: '⌒', pide: ['tramo', 'circulo|arco'], ayuda: 'Pincha un tramo recto y después un círculo o un arco' },
  paral: { nombre: 'Paralelo', ic: '∥', pide: ['tramo', 'tramo'], ayuda: 'Pincha dos tramos rectos' },
  perp: { nombre: 'Perpendicular', ic: '⊥', pide: ['tramo', 'tramo'], ayuda: 'Pincha dos tramos rectos' },
  igual: { nombre: 'Igual longitud', ic: '=', pide: ['tramo', 'tramo'], ayuda: 'Pincha dos tramos rectos' },
  fijo: { nombre: 'Fijar punto', ic: '📌', pide: ['punto'], ayuda: 'Pincha un punto: se queda donde está' },
};
const pto = (o, r) => o.curvas[r.c] && o.curvas[r.c].pts[r.p];
function extremosTramo(o, r) { const c = o.curvas[r.c]; if (!c) return null; const n = c.pts.length; return [{ c: r.c, p: r.s }, { c: r.c, p: (r.s + 1) % n }]; }
function puntosDeRestr(o, x) {
  const L = [];
  [x.a, x.b].forEach(r => { if (!r) return; if (r.p != null) L.push(r); else if (r.s != null) L.push(...(extremosTramo(o, r) || [])); else if (r.c != null) { L.push({ c: r.c, p: 0 }, { c: r.c, p: 1 }); if (o.curvas[r.c] && o.curvas[r.c].tipo === 'arco') L.push({ c: r.c, p: 2 }); } });
  return L;
}
function restrValida(o, x) {
  return puntosDeRestr(o, x).every(r => pto(o, r)) && (!x.a || o.curvas[x.a.c]) && (!x.b || o.curvas[x.b.c]);
}
// residuos de una restricción con las coordenadas actuales (P(r) da [x, y])
function residuos(x, P, val) {
  const tr = r => { const [a, b] = r.ex; return [P(a), P(b)]; };
  const d = (a, b) => [b[0] - a[0], b[1] - a[1]];
  const L = v => Math.hypot(v[0], v[1]) || 1e-12;
  // centro y radio de un círculo (centro y punto del radio) o de un arco (por sus 3 puntos)
  const circ = r => {
    if (r.k === 'arco') { const A = P({ c: r.c, p: 0 }), B = P({ c: r.c, p: 1 }), C = P({ c: r.c, p: 2 }); return circunferencia3(A, B, C); }
    const c = P({ c: r.c, p: 0 }), q = P({ c: r.c, p: 1 }); return { c, r: Math.hypot(q[0] - c[0], q[1] - c[1]) };
  };
  switch (x.t) {
    case 'H': { const [a, b] = x.a.s != null ? tr(x.a) : [P(x.a), P(x.b)]; return [b[1] - a[1]]; }
    case 'V': { const [a, b] = x.a.s != null ? tr(x.a) : [P(x.a), P(x.b)]; return [b[0] - a[0]]; }
    case 'coinc': { const a = P(x.a), b = P(x.b); return [b[0] - a[0], b[1] - a[1]]; }
    case 'dist': { const [a, b] = x.a.s != null ? tr(x.a) : [P(x.a), P(x.b)]; return [L(d(a, b)) - val]; }
    case 'radio': return [circ(x.a).r - val];
    case 'tang': {
      const [a, b] = tr(x.a), cc = circ(x.b), u = d(a, b), w = d(a, cc.c);
      return [Math.abs(u[0] * w[1] - u[1] * w[0]) / L(u) - cc.r];
    }
    case 'paral': case 'perp': case 'igual': {
      const [a1, b1] = tr(x.a), [a2, b2] = tr(x.b), u = d(a1, b1), v = d(a2, b2), lu = L(u), lv = L(v);
      if (x.t === 'paral') return [(u[0] * v[1] - u[1] * v[0]) / (lu * lv) * 100];
      if (x.t === 'perp') return [(u[0] * v[0] + u[1] * v[1]) / (lu * lv) * 100];
      return [lu - lv];
    }
    case 'fijo': { const a = P(x.a); return [a[0] - x.v[0], a[1] - x.v[1]]; }
  }
  return [];
}
function circunferencia3(a, b, c) {
  const dd = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(dd) < 1e-12) return { c: [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], r: 1e6 };
  const A = a[0] * a[0] + a[1] * a[1], B = b[0] * b[0] + b[1] * b[1], C = c[0] * c[0] + c[1] * c[1];
  const o = [(A * (b[1] - c[1]) + B * (c[1] - a[1]) + C * (a[1] - b[1])) / dd, (A * (c[0] - b[0]) + B * (a[0] - c[0]) + C * (b[0] - a[0])) / dd];
  return { c: o, r: Math.hypot(a[0] - o[0], a[1] - o[1]) };
}
function valorRestr(x, vars) {
  if (!RESTR[x.t] || !RESTR[x.t].valor) return 0;
  if (x.expr) return evaluarExpr(x.expr, vars);
  return +x.v;
}
// resuelve y escribe las posiciones en o.curvas; devuelve { ok, error, residuo }
function resolverRestricciones(o, arrastre) {
  const lista = (o.restr || []).filter(x => RESTR[x.t] && restrValida(o, x));
  if (!lista.length) return { ok: true };
  const vars = valoresVariables().vars;
  const vals = lista.map(x => { let v = 0; try { v = valorRestr(x, vars); } catch (e) { v = +x.v || 0; } if (x.expr) x.v = +v.toFixed(6); return v; });
  lista.forEach(x => { [x.a, x.b].forEach(r => { if (r && r.s != null) r.ex = extremosTramo(o, r); }); });
  // variables: coordenadas de los puntos que salen en alguna restricción
  const idx = new Map(), X = [], peso = [];
  const clave = r => r.c + ':' + r.p;
  lista.forEach(x => puntosDeRestr(o, x).forEach(r => {
    if (idx.has(clave(r))) return;
    const q = pto(o, r); idx.set(clave(r), X.length); X.push(q[0], q[1]);
    const arr = arrastre && arrastre.ci === r.c && arrastre.pi === r.p;
    peso.push(arr ? 3 : 0.01, arr ? 3 : 0.01);
  }));
  const X0 = X.slice(), n = X.length;
  const P = (Xv => r => { const i = idx.get(clave(r)); return [Xv[i], Xv[i + 1]]; });
  const res = Xv => { const out = []; const f = P(Xv); lista.forEach((x, k) => out.push(...residuos(x, f, vals[k]))); return out; };
  const resTotal = Xv => { const r = res(Xv); for (let i = 0; i < n; i++) r.push(peso[i] * (Xv[i] - X0[i])); return r; };
  const norma = r => Math.sqrt(r.reduce((s, v) => s + v * v, 0));
  let Xc = X.slice(), r = resTotal(Xc), lam = 1e-3;
  const escala = Math.max(1, ...X.map(Math.abs));
  // pasadas sucesivas: el término que mantiene los puntos cerca se recentra en la posición nueva,
  // así las restricciones se cumplen del todo moviendo los puntos lo menos posible
  for (let pasada = 0; pasada < 12; pasada++) {
  if (pasada) { for (let k = 0; k < n; k++) X0[k] = Xc[k]; r = resTotal(Xc); lam = 1e-3; }
  for (let it = 0; it < 60; it++) {
    const m = r.length, J = Array.from({ length: m }, () => new Float64Array(n)), h = 1e-7 * escala;
    for (let j = 0; j < n; j++) { const s = Xc[j]; Xc[j] = s + h; const r2 = resTotal(Xc); Xc[j] = s; for (let i = 0; i < m; i++) J[i][j] = (r2[i] - r[i]) / h; }
    // (JᵀJ + λ·diag) δ = −Jᵀr
    const A = Array.from({ length: n }, () => new Float64Array(n)), g = new Float64Array(n);
    for (let i = 0; i < m; i++) { const Ji = J[i]; for (let a = 0; a < n; a++) { if (!Ji[a]) continue; g[a] += Ji[a] * r[i]; for (let b = 0; b < n; b++) A[a][b] += Ji[a] * Ji[b]; } }
    let mejora = false;
    for (let intento = 0; intento < 8; intento++) {
      const M = A.map((f, a) => { const c = Array.from(f); c[a] += lam * (A[a][a] + 1e-9); return c; }), bb = Array.from(g, v => -v);
      const dlt = resolverLineal(M, bb); if (!dlt) { lam *= 10; continue; }
      const Xn = Xc.map((v, k) => v + dlt[k]), rn = resTotal(Xn);
      if (norma(rn) < norma(r)) { Xc = Xn; r = rn; lam = Math.max(lam / 4, 1e-12); mejora = true; break; }
      lam *= 8;
    }
    const rr = norma(res(Xc));
    if (!mejora || rr < 1e-10) break;
  }
  if (norma(res(Xc)) < 1e-9) break;
  }
  const rr = norma(res(Xc));
  idx.forEach((i, k) => { const [c, p] = k.split(':').map(Number); o.curvas[c].pts[p] = [+Xc[i].toFixed(6), +Xc[i + 1].toFixed(6)]; });
  lista.forEach(x => { [x.a, x.b].forEach(rf => { if (rf) delete rf.ex; }); });
  return { ok: rr < 1e-4, residuo: rr };
}
function resolverLineal(A, b) {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-14) return null;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = c + 1; r < n; r++) { const f = A[r][c] / A[c][c]; if (!f) continue; for (let k = c; k < n; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
  }
  const x = new Array(n);
  for (let r = n - 1; r >= 0; r--) { let s = b[r]; for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k]; x[r] = s / A[r][r]; }
  return x;
}
function quitarRestrCurvas(o, ci, desde) {
  if (!o.restr || !o.restr.length) return;
  const toca = r => r && (desde ? r.c >= ci : r.c === ci);
  const antes = o.restr.length;
  o.restr = o.restr.filter(x => !toca(x.a) && !toca(x.b));
  if (o.restr.length < antes) aviso('Se han quitado ' + (antes - o.restr.length) + ' restricción(es) de esa curva');
}

/* ----- dibujo de las restricciones en la vista ----- */
const TEX_ETIQ = new Map();
function etiqueta(texto, color, fondo) {
  const k = texto + '|' + color + '|' + fondo;
  let t = TEX_ETIQ.get(k);
  if (!t) {
    const cv = document.createElement('canvas'), x = cv.getContext('2d'), fs = 36;
    x.font = '600 ' + fs + 'px system-ui, sans-serif';
    const w = Math.ceil(x.measureText(texto).width) + 22; cv.width = w; cv.height = fs + 18;
    x.font = '600 ' + fs + 'px system-ui, sans-serif';
    x.fillStyle = fondo; x.strokeStyle = color; x.lineWidth = 3;
    const rr = 10; x.beginPath(); x.moveTo(rr, 1.5); x.arcTo(w - 1.5, 1.5, w - 1.5, cv.height - 1.5, rr); x.arcTo(w - 1.5, cv.height - 1.5, 1.5, cv.height - 1.5, rr); x.arcTo(1.5, cv.height - 1.5, 1.5, 1.5, rr); x.arcTo(1.5, 1.5, w - 1.5, 1.5, rr); x.closePath(); x.fill(); x.stroke();
    x.fillStyle = color; x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillText(texto, w / 2, cv.height / 2 + 1);
    t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.userData = { w, h: cv.height };
    TEX_ETIQ.set(k, t);
  }
  const sp = new T.Sprite(new T.SpriteMaterial({ map: t, depthTest: false, sizeAttenuation: false, transparent: true }));
  const esc = 0.00032; sp.scale.set(t.userData.w * esc, t.userData.h * esc, 1);
  sp.renderOrder = 20; sp.material.userData.propio = true; sp.userData.propio = false;
  return sp;
}
function posRestr(o, x, fr) {
  const P3 = r => a3d(fr, pto(o, r));
  if (x.t === 'radio') { if (x.a.k === 'arco') return a3d(fr, pto(o, { c: x.a.c, p: 1 })); const a = pto(o, { c: x.a.c, p: 0 }), b = pto(o, { c: x.a.c, p: 1 }); return a3d(fr, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); }
  if (x.t === 'fijo' || x.t === 'coinc') return P3(x.a);
  // fuera del tramo, separada hacia un lado (las cotas a un lado y los símbolos al otro, para que no se tapen)
  const off = G.tam * (RESTR[x.t].valor ? 0.035 : 0.018) * (RESTR[x.t].valor ? 1 : -1);
  const medio = r => {
    const [a, b] = r.s != null ? extremosTramo(o, r) : [x.a, x.b]; const p = pto(o, a), q = pto(o, b);
    const d = [q[0] - p[0], q[1] - p[1]], l = Math.hypot(d[0], d[1]) || 1, t = x.t === 'igual' ? 0.3 : 0.5;
    return [p[0] + d[0] * t - d[1] / l * off, p[1] + d[1] * t + d[0] / l * off];
  };
  if (x.a.s != null && x.b && x.b.s != null && x.t !== 'igual') { const m1 = medio(x.a), m2 = medio(x.b); return a3d(fr, [(m1[0] + m2[0]) / 2, (m1[1] + m2[1]) / 2]); }
  return a3d(fr, medio(x.a));
}
function textoRestr(x) {
  if (x.t === 'dist') return (x.expr ? x.expr + ' = ' : '') + fmt(x.v, 2);
  if (x.t === 'radio') return 'R ' + (x.expr ? x.expr + ' = ' : '') + fmt(x.v, 2);
  return RESTR[x.t].ic;
}
function dibujarRestricciones(o, fr) {
  ED.etiquetas = [];
  (o.restr || []).forEach((x, i) => {
    if (!RESTR[x.t] || !restrValida(o, x)) return;
    const p = posRestr(o, x, fr), sel = UI.restr === i;
    const sp = etiqueta(textoRestr(x), sel ? '#ff7a00' : RESTR[x.t].valor ? '#1f6fd1' : '#2f8a46', sel ? '#fff4e6' : '#ffffff');
    sp.position.set(p[0], p[1], p[2]);
    G.edicion.add(sp); ED.etiquetas.push({ i, p });
    if (x.t === 'igual' && x.b) { const p2 = posRestr(o, Object.assign({}, x, { a: x.b }), fr); const s2 = etiqueta(textoRestr(x), sel ? '#ff7a00' : '#2f8a46', '#ffffff'); s2.position.set(p2[0], p2[1], p2[2]); G.edicion.add(s2); }
    if (x.t === 'dist' && x.a.p != null && x.b) G.edicion.add(lineaDe([a3d(fr, pto(o, x.a)), a3d(fr, pto(o, x.b))], 0x1f6fd1, 0.7, false, true, true));
  });
}

/* ----- herramientas de restricción en la vista ----- */
// qué hay bajo el ratón en el boceto: punto, tramo o círculo
function elementoBoceto(ev, o, fr) {
  const m = posRaton(ev);
  let mejor = null;
  o.curvas.forEach((c, ci) => c.pts.forEach((q, pi) => {
    const s = aPantalla(a3d(fr, q)), d = Math.hypot(s[0] - m[0], s[1] - m[1]);
    if (d < 10 && (!mejor || d < mejor.d)) mejor = { tipo: 'punto', r: { c: ci, p: pi }, d };
  }));
  if (mejor) return mejor;
  o.curvas.forEach((c, ci) => {
    if (c.tipo === 'polilinea') {
      const n = c.pts.length, m2 = c.cerrada ? n : n - 1;
      for (let s = 0; s < m2; s++) {
        if (c.combas && Math.abs(c.combas[s] || 0) > 1e-9) continue;
        if (c.suaves && (c.suaves[s] || c.suaves[(s + 1) % n])) continue;
        const d = distPantallaPolilinea(m, [a3d(fr, c.pts[s]), a3d(fr, c.pts[(s + 1) % n])]).d;
        if (d < 8 && (!mejor || d < mejor.d)) mejor = { tipo: 'tramo', r: { c: ci, s }, d };
      }
    } else if (c.tipo === 'circulo' || c.tipo === 'arco') {
      const res = CACHE.res[o.id], g = res && res.guia && res.guia.curvas[ci];
      if (g) { const d = distPantallaPolilinea(m, g.pts3).d; if (d < 8 && (!mejor || d < mejor.d)) mejor = { tipo: c.tipo, r: { c: ci, k: c.tipo }, d }; }
    }
  });
  return mejor;
}
function clicRestriccion(ev, o) {
  const fr = marcoBoceto(o), h = UI.herramienta.slice(2), def = RESTR[h];
  const el = elementoBoceto(ev, o, fr);
  if (!el) return;
  const pide = def.pide[ED.selRestr.length] || '';
  if (!pide.split('|').some(t => t.replace('?', '') === el.tipo)) { aviso(def.ayuda); return; }
  if (el.r.k == null && (el.tipo === 'circulo' || el.tipo === 'arco')) el.r.k = el.tipo;
  ED.selRestr.push(el);
  const listo = ED.selRestr.length >= def.pide.filter(p => !p.endsWith('?')).length && (ED.selRestr.length === def.pide.length || ED.selRestr[0].tipo !== 'punto' || h !== 'dist' || ED.selRestr.length === 2);
  if (!listo) { pintarBarraEdicion(); return; }
  const [A, B] = ED.selRestr; ED.selRestr = [];
  const x = { t: h, a: A.r };
  if (B) x.b = B.r;
  if (h === 'H' || h === 'V') { /* nada más */ }
  if (h === 'fijo') x.v = pto(o, A.r).slice();
  if (def.valor) {
    let actual;
    if (h === 'radio') { const c = o.curvas[A.r.c]; if (c.tipo === 'arco') actual = circunferencia3(c.pts[0], c.pts[1], c.pts[2]).r; else { const a = pto(o, { c: A.r.c, p: 0 }), b = pto(o, { c: A.r.c, p: 1 }); actual = Math.hypot(b[0] - a[0], b[1] - a[1]); } }
    else { const [p, q] = A.tipo === 'tramo' ? extremosTramo(o, A.r) : [A.r, B.r]; const a = pto(o, p), b = pto(o, q); actual = Math.hypot(b[0] - a[0], b[1] - a[1]); }
    const t = prompt(def.nombre + ' (mm). Puedes escribir una variable o una expresión:', +actual.toFixed(3));
    if (t == null || !t.trim()) { pintarBarraEdicion(); return; }
    if (esNumeroSimple(t)) x.v = parseFloat(t.replace(',', '.'));
    else { try { x.v = evaluarExpr(t, valoresVariables().vars); x.expr = t.trim(); } catch (e) { aviso('⚠ ' + esc(e.message)); return; } }
  }
  o.restr = o.restr || []; o.restr.push(x); UI.restr = o.restr.length - 1;
  guardarPaso(); actualizarTodo();
}
function panelRestricciones(o) {
  const L = o.restr || [];
  let h = '<div class="sub"><div class="tit-sub">Cotas y restricciones <span class="cuenta">' + L.length + '</span></div>';
  const r = CACHE.res[o.id];
  if (r && r.restrMal) h += '<div class="msg atencion">! Las restricciones no se pueden cumplir todas a la vez (sobran o se contradicen)</div>';
  if (!L.length) h += '<p class="nota">En la barra azul, elige una restricción (↔ ↕ ⊙ ⟷ R ∥ ⊥ = 📌) y pincha los puntos o tramos.</p>';
  h += '<ul class="lista restr">' + L.map((x, i) => '<li data-restr="' + i + '" class="' + (i === UI.restr ? 'sel' : '') + (restrValida(o, x) ? '' : ' mal') + '"><span class="ic">' + (RESTR[x.t] || {}).ic + '</span><span class="nom">' + esc((RESTR[x.t] || {}).nombre || x.t) + '</span>' +
    ((RESTR[x.t] || {}).valor ? '<input type="text" inputmode="decimal" class="campo-num' + (x.expr ? ' con-expr' : '') + '" data-rv="' + i + '" value="' + esc(x.expr || +(+x.v).toFixed(3)) + '" title="Medida o expresión">' : '') +
    '<button class="mini-b" data-rq="' + i + '" title="Quitar">✕</button></li>').join('') + '</ul></div>';
  return h;
}
function enlazarPanelRestricciones(cont, o) {
  if (o.tipo !== 'boceto') return;
  const ok = () => { guardarPaso(); actualizarTodo(); };
  cont.querySelectorAll('[data-restr]').forEach(li => li.onclick = ev => { if (ev.target.closest('input,button')) return; UI.restr = +li.dataset.restr; construirEdicion(); pintarPropiedades(); });
  cont.querySelectorAll('[data-rq]').forEach(b => b.onclick = () => { o.restr.splice(+b.dataset.rq, 1); UI.restr = -1; ok(); });
  cont.querySelectorAll('[data-rv]').forEach(e => e.onchange = () => {
    const x = o.restr[+e.dataset.rv], t = e.value.trim();
    if (esNumeroSimple(t)) { x.v = parseFloat(t.replace(',', '.')); delete x.expr; }
    else { try { x.v = evaluarExpr(t, valoresVariables().vars); x.expr = t; } catch (er) { aviso('⚠ ' + esc(er.message)); return; } }
    ok();
  });
}
