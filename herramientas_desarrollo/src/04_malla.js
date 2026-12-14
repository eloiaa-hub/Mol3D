
/* ===================== MALLAS (Manifold) ===================== */
// malla JS: { pos: Float32Array xyz, idx: Uint32Array }, vértices soldados (sin repetir)
function soldar(pos, idx, tol) {
  const t = tol || 1e-4, mapa = new Map(), np = [], remap = new Uint32Array(pos.length / 3);
  for (let i = 0; i < pos.length / 3; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const k = Math.round(x / t) + ',' + Math.round(y / t) + ',' + Math.round(z / t);
    let j = mapa.get(k);
    if (j === undefined) { j = np.length / 3; np.push(x, y, z); mapa.set(k, j); }
    remap[i] = j;
  }
  const ni = [];
  for (let i = 0; i < idx.length; i += 3) {
    const a = remap[idx[i]], b = remap[idx[i + 1]], c = remap[idx[i + 2]];
    if (a !== b && b !== c && a !== c) ni.push(a, b, c);
  }
  return { pos: new Float32Array(np), idx: new Uint32Array(ni) };
}
function aManifold(m) {
  const mf = K.mf;
  const me = new mf.Mesh({ numProp: 3, vertProperties: new Float32Array(m.pos), triVerts: new Uint32Array(m.idx) });
  me.merge();
  const r = new mf.Manifold(me);
  const st = r.status();
  if (st && st !== 'NoError' && st.value !== 0) { /* malla no cerrada: se intenta igualmente */ }
  return r;
}
function deManifold(man) {
  const g = man.getMesh(), np = g.numProp, n = g.vertProperties.length / np, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = g.vertProperties[i * np]; pos[i * 3 + 1] = g.vertProperties[i * np + 1]; pos[i * 3 + 2] = g.vertProperties[i * np + 2]; }
  return { pos, idx: new Uint32Array(g.triVerts) };
}
// malla de cualquier cuerpo (los sólidos exactos se triangulan con la tolerancia indicada)
function mallaCuerpo(c, fino) {
  if (c.tipo === 'malla') return c.malla;
  if (esRemota(c.forma)) {
    if (fino) { const m = datosDe(c.forma, 'fina'); if (!m) throw new Error('la malla fina aún no ha llegado del motor'); return m; }
    const v = datosDe(c.forma, 'vista'); return v ? soldar(v.pos, v.idx, c.forma.tol[0] * 0.01) : { pos: new Float32Array(0), idx: new Uint32Array(0) };
  }
  const tol = tolMalla(c.forma, fino);
  const m = mallaB(c.forma, tol, fino ? 0.15 : 0.3);
  return soldar(m.pos, m.idx, tol * 0.01);
}
function booleanaM(tipo, a, b) {
  const A = aManifold(a), B = aManifold(b);
  const R = tipo === 'unir' ? A.add(B) : tipo === 'restar' ? A.subtract(B) : A.intersect(B);
  const r = deManifold(R);
  A.delete(); B.delete(); R.delete();
  if (!r.idx.length) throw new Error('el resultado está vacío');
  return r;
}
function volumenM(m) {
  let v = 0; const p = m.pos, ix = m.idx;
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3;
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return Math.abs(v / 6);
}
function transformarM(m, fn) {
  const pos = new Float32Array(m.pos.length);
  for (let i = 0; i < pos.length; i += 3) { const q = fn([m.pos[i], m.pos[i + 1], m.pos[i + 2]]); pos[i] = q[0]; pos[i + 1] = q[1]; pos[i + 2] = q[2]; }
  return { pos, idx: m.idx };
}
// cambiar el sentido de los triángulos (tras una simetría)
function invertirM(m) { const ix = new Uint32Array(m.idx); for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } return { pos: m.pos, idx: ix }; }

/* ----- subdivisión Catmull-Clark (caras de cualquier número de lados) ----- */
function catmullClark(V, F) {
  const nv = V.length;
  const fp = F.map(f => { const s = [0, 0, 0]; f.forEach(i => { s[0] += V[i][0]; s[1] += V[i][1]; s[2] += V[i][2]; }); return v3.esc(s, 1 / f.length); });
  const aristas = new Map(); // "a,b" → { a, b, caras: [] , i }
  const clave = (a, b) => a < b ? a + ',' + b : b + ',' + a;
  F.forEach((f, fi) => f.forEach((a, k) => {
    const b = f[(k + 1) % f.length], ck = clave(a, b);
    let e = aristas.get(ck); if (!e) { e = { a: Math.min(a, b), b: Math.max(a, b), caras: [] }; aristas.set(ck, e); }
    e.caras.push(fi);
  }));
  const NV = V.map(p => p.slice()), ep = new Map();
  let k = nv;
  for (const [ck, e] of aristas) {
    const m = v3.esc(v3.sum(V[e.a], V[e.b]), 0.5);
    const p = e.caras.length === 2 ? v3.esc(v3.sum(v3.sum(V[e.a], V[e.b]), v3.sum(fp[e.caras[0]], fp[e.caras[1]])), 0.25) : m;
    e.medio = m; ep.set(ck, k++); NV.push(p);
  }
  // nuevos vértices originales
  const carasDe = Array.from({ length: nv }, () => []), aristasDe = Array.from({ length: nv }, () => []);
  F.forEach((f, fi) => f.forEach(i => carasDe[i].push(fi)));
  for (const e of aristas.values()) { aristasDe[e.a].push(e); aristasDe[e.b].push(e); }
  for (let i = 0; i < nv; i++) {
    const es = aristasDe[i], borde = es.filter(e => e.caras.length < 2);
    if (borde.length >= 2) { // vértice de borde: regla de curva
      const s = v3.sum(borde[0].medio, borde[1].medio);
      NV[i] = v3.sum(v3.esc(V[i], 0.5), v3.esc(s, 0.25));
      continue;
    }
    const n = es.length; if (!n) continue;
    const Fm = v3.esc(carasDe[i].reduce((s, fi) => v3.sum(s, fp[fi]), [0, 0, 0]), 1 / carasDe[i].length);
    const Rm = v3.esc(es.reduce((s, e) => v3.sum(s, e.medio), [0, 0, 0]), 1 / n);
    NV[i] = v3.esc(v3.sum(v3.sum(Fm, v3.esc(Rm, 2)), v3.esc(V[i], n - 3)), 1 / n);
  }
  const fpi = fp.map(p => { NV.push(p); return NV.length - 1; });
  const NF = [];
  F.forEach((f, fi) => f.forEach((a, j) => {
    const b = f[(j + 1) % f.length], z = f[(j - 1 + f.length) % f.length];
    NF.push([a, ep.get(clave(a, b)), fpi[fi], ep.get(clave(z, a))]);
  }));
  return { V: NV, F: NF };
}
function triangularCaras(V, F) {
  const pos = new Float32Array(V.length * 3); V.forEach((p, i) => pos.set(p, i * 3));
  const ix = [];
  F.forEach(f => { for (let k = 1; k < f.length - 1; k++) ix.push(f[0], f[k], f[k + 1]); });
  return { pos, idx: new Uint32Array(ix) };
}

/* ----- jaulas de subdivisión (formas base) ----- */
// devuelve { V: [[x,y,z]], F: [[i,j,k,l]] } centrado en el origen
function jaulaBase(p) {
  const V = [], F = [], mapa = new Map();
  const vert = (x, y, z) => { const k = x.toFixed(5) + ',' + y.toFixed(5) + ',' + z.toFixed(5); let i = mapa.get(k); if (i === undefined) { i = V.length; V.push([x, y, z]); mapa.set(k, i); } return i; };
  const forma = p.base || 'caja';
  if (forma === 'caja' || forma === 'esfera') {
    const n = [Math.max(1, p.sx | 0), Math.max(1, p.sy | 0), Math.max(1, p.sz | 0)];
    const t = forma === 'esfera' ? [1, 1, 1].map(() => p.radio * 2) : [p.ancho, p.fondo, p.alto];
    // seis caras de una caja de -0.5..0.5, rejilla de n segmentos
    const caras = [
      [2, 1, 0, +1], [2, 1, 0, -1], [0, 2, 1, +1], [0, 2, 1, -1], [1, 0, 2, +1], [1, 0, 2, -1],
    ];
    for (const [ua, va, wa, s] of caras) {
      const nu = n[ua], nvv = n[va];
      const idx = [];
      for (let j = 0; j <= nvv; j++) {
        idx.push([]);
        for (let i = 0; i <= nu; i++) {
          const q = [0, 0, 0]; q[ua] = i / nu - 0.5; q[va] = j / nvv - 0.5; q[wa] = 0.5 * s;
          idx[j].push(vert(q[0], q[1], q[2]));
        }
      }
      for (let j = 0; j < nvv; j++) for (let i = 0; i < nu; i++) {
        const a = idx[j][i], b = idx[j][i + 1], c = idx[j + 1][i + 1], d = idx[j + 1][i];
        F.push(s > 0 ? [a, b, c, d] : [a, d, c, b]);
      }
    }
    // orientación hacia fuera: se comprueba con la normal de la primera cara de cada lado
    F.forEach((f, i) => {
      const c = v3.esc(f.reduce((s, k) => v3.sum(s, V[k]), [0, 0, 0]), 1 / f.length);
      const nrm = v3.cruz(v3.res(V[f[1]], V[f[0]]), v3.res(V[f[2]], V[f[0]]));
      if (v3.dot(nrm, c) < 0) F[i] = f.slice().reverse();
    });
    for (let i = 0; i < V.length; i++) {
      if (forma === 'esfera') { const l = v3.lon(V[i]) || 1; V[i] = v3.esc(V[i], p.radio / l); }
      else V[i] = [V[i][0] * t[0], V[i][1] * t[1], V[i][2] * t[2]];
    }
  } else if (forma === 'cilindro') {
    const n = Math.max(3, p.lados | 0), h = Math.max(1, p.sz | 0), r = p.radio, H = p.alto;
    const anillo = [];
    for (let j = 0; j <= h; j++) {
      anillo.push([]);
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; anillo[j].push(vert(r * Math.cos(a), r * Math.sin(a), j / h * H - H / 2)); }
    }
    for (let j = 0; j < h; j++) for (let i = 0; i < n; i++) F.push([anillo[j][i], anillo[j][(i + 1) % n], anillo[j + 1][(i + 1) % n], anillo[j + 1][i]]);
    F.push(anillo[0].slice().reverse()); F.push(anillo[h].slice());
  } else if (forma === 'toro') {
    const n = Math.max(3, p.lados | 0), m = Math.max(3, p.sz | 0), R = p.radio, r = p.radio2;
    const g = [];
    for (let j = 0; j < m; j++) {
      g.push([]);
      for (let i = 0; i < n; i++) {
        const a = i / n * Math.PI * 2, b = j / m * Math.PI * 2;
        g[j].push(vert((R + r * Math.cos(b)) * Math.cos(a), (R + r * Math.cos(b)) * Math.sin(a), r * Math.sin(b)));
      }
    }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) F.push([g[j][i], g[j][(i + 1) % n], g[(j + 1) % m][(i + 1) % n], g[(j + 1) % m][i]]);
  } else if (forma === 'plano') {
    const nu = Math.max(1, p.sx | 0), nvv = Math.max(1, p.sy | 0), g = [];
    for (let j = 0; j <= nvv; j++) { g.push([]); for (let i = 0; i <= nu; i++) g[j].push(vert((i / nu - 0.5) * p.ancho, (j / nvv - 0.5) * p.fondo, 0)); }
    for (let j = 0; j < nvv; j++) for (let i = 0; i < nu; i++) F.push([g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]]);
  }
  return { V, F };
}
// extruye un grupo de caras de la jaula: las caras suben a lo largo de su normal y se cierran los lados
function normalCara(V, f) {
  let n = [0, 0, 0];
  for (let i = 0; i < f.length; i++) { const a = V[f[i]], b = V[f[(i + 1) % f.length]]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); }
  return v3.norm(n);
}
function extruirCaras(V, F, S, dist) {
  V = V.map(p => p.slice()); F = F.map(f => f.slice());
  const sel = new Set(S.filter(i => i >= 0 && i < F.length));
  if (!sel.size || !dist) return { V, F };
  const nv = new Map(), suma = new Map();
  sel.forEach(fi => { const n = normalCara(V, F[fi]); F[fi].forEach(v => suma.set(v, v3.sum(suma.get(v) || [0, 0, 0], n))); });
  suma.forEach((n, v) => { const nn = v3.norm(n); nv.set(v, V.length); V.push(v3.sum(V[v], v3.esc(nn, dist))); });
  const dirigidas = new Set();
  sel.forEach(fi => F[fi].forEach((a, k) => dirigidas.add(a + '>' + F[fi][(k + 1) % F[fi].length])));
  const lados = [];
  sel.forEach(fi => F[fi].forEach((a, k) => { const b = F[fi][(k + 1) % F[fi].length]; if (!dirigidas.has(b + '>' + a)) lados.push([a, b, nv.get(b), nv.get(a)]); }));
  sel.forEach(fi => { F[fi] = F[fi].map(v => nv.get(v)); });
  return { V, F: F.concat(lados) };
}
// aristas únicas de una jaula (para dibujarla)
function aristasJaula(F) {
  const s = new Set(), r = [];
  F.forEach(f => f.forEach((a, k) => { const b = f[(k + 1) % f.length], c = a < b ? a + ',' + b : b + ',' + a; if (!s.has(c)) { s.add(c); r.push([a, b]); } }));
  return r;
}
// vértice simétrico respecto al plano YZ (x = 0) en la forma base
function simetricos(V) {
  const mapa = new Map(), r = new Int32Array(V.length).fill(-1);
  V.forEach((p, i) => mapa.set(p[0].toFixed(3) + ',' + p[1].toFixed(3) + ',' + p[2].toFixed(3), i));
  V.forEach((p, i) => { const j = mapa.get((-p[0]).toFixed(3) + ',' + p[1].toFixed(3) + ',' + p[2].toFixed(3)); if (j !== undefined && j !== i) r[i] = j; });
  return r;
}

/* ----- formas implícitas (SDF): distancia con signo, negativa dentro ----- */
const SDF_TIPOS = {
  esfera: { nombre: 'Esfera', icono: '●' },
  caja: { nombre: 'Caja redondeada', icono: '■' },
  capsula: { nombre: 'Cápsula (entre dos puntos)', icono: '⬭' },
  toro: { nombre: 'Toro (rosco)', icono: '◎' },
  cilindro: { nombre: 'Cilindro', icono: '▮' },
};
function sdfElemento(e) {
  const c = e.c || [0, 0, 0];
  if (e.tipo === 'esfera') { const r = e.r; return p => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) - r; }
  if (e.tipo === 'caja') {
    const h = [e.t[0] / 2, e.t[1] / 2, e.t[2] / 2], rr = Math.min(e.redondeo || 0, Math.min(...h) * 0.99);
    return p => {
      const q = [Math.abs(p[0] - c[0]) - h[0] + rr, Math.abs(p[1] - c[1]) - h[1] + rr, Math.abs(p[2] - c[2]) - h[2] + rr];
      return Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)) + Math.min(Math.max(q[0], q[1], q[2]), 0) - rr;
    };
  }
  if (e.tipo === 'capsula') {
    const a = e.c, b = e.c2 || v3.sum(e.c, [0, 0, 50]), ba = v3.res(b, a), l2 = v3.dot(ba, ba) || 1, r = e.r, r2 = e.r2 != null ? e.r2 : e.r;
    return p => { const pa = v3.res(p, a), h = clamp(v3.dot(pa, ba) / l2, 0, 1); return v3.lon(v3.res(pa, v3.esc(ba, h))) - lerp(r, r2, h); };
  }
  if (e.tipo === 'toro') { const R = e.R, r = e.r; return p => { const x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2]; return Math.hypot(Math.hypot(x, y) - R, z) - r; }; }
  if (e.tipo === 'cilindro') { const r = e.r, h = e.h / 2; return p => { const d0 = Math.hypot(p[0] - c[0], p[1] - c[1]) - r, d1 = Math.abs(p[2] - c[2]) - h; return Math.min(Math.max(d0, d1), 0) + Math.hypot(Math.max(d0, 0), Math.max(d1, 0)); }; }
  return () => 1e9;
}
function sminP(a, b, k) { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
function smaxP(a, b, k) { return -sminP(-a, -b, k); }
function sdfDe(elementos) {
  const fs = elementos.map(e => ({ f: sdfElemento(e), op: e.op || 'unir', k: e.suave || 0 }));
  return p => {
    let d = 1e9, primero = true;
    for (const e of fs) {
      const v = e.f(p);
      if (primero) { d = e.op === 'restar' ? 1e9 : v; primero = false; if (e.op !== 'restar') continue; }
      if (e.op === 'unir') d = sminP(d, v, e.k);
      else if (e.op === 'restar') d = smaxP(d, -v, e.k);
      else d = smaxP(d, v, e.k);
    }
    return d;
  };
}
function cajaSdf(elementos) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const e of elementos) {
    if (e.op === 'restar') continue;
    const r = e.tipo === 'esfera' ? e.r : e.tipo === 'caja' ? Math.max(...e.t) * 0.87 : e.tipo === 'toro' ? e.R + e.r : e.tipo === 'cilindro' ? Math.hypot(e.r, e.h / 2) : Math.max(e.r, e.r2 || 0);
    const pts = e.tipo === 'capsula' ? [e.c, e.c2] : [e.c];
    for (const p of pts) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[k] - r - (e.suave || 0)); mx[k] = Math.max(mx[k], p[k] + r + (e.suave || 0)); }
  }
  return { min: mn, max: mx };
}
function mallaSdf(elementos, detalle) {
  if (!elementos.some(e => e.op !== 'restar')) throw new Error('hace falta al menos un elemento que sume');
  const f = sdfDe(elementos), b = cajaSdf(elementos);
  const diag = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
  const paso = Math.max(detalle || diag / 60, diag / 220); // límite para no colgar el navegador
  const m = paso * 2;
  const caja = { min: b.min.map(v => v - m), max: b.max.map(v => v + m) };
  const man = K.mf.Manifold.levelSet(p => -f(p), caja, paso, 0, -1);
  const r = deManifold(man); man.delete();
  if (!r.idx.length) throw new Error('la forma implícita está vacía');
  return r;
}

/* ----- deformadores (sobre malla) ----- */
function refinarM(m, largo) {
  const A = aManifold(m), R = A.refineToLength(largo), r = deManifold(R); A.delete(); R.delete(); return r;
}
function deformarM(m, p) {
  const cj = cajaPos(m.pos);
  const ejes = { X: [1, 2, 0], Y: [2, 0, 1], Z: [0, 1, 2] }[p.eje || 'Z']; // [a, b, eje]
  const [ia, ib, iz] = ejes;
  const z0 = cj.min[iz], h = (cj.max[iz] - cj.min[iz]) || 1;
  const ca = (cj.min[ia] + cj.max[ia]) / 2, cb = (cj.min[ib] + cj.max[ib]) / 2;
  const la = (cj.max[ia] - cj.min[ia]) || 1;
  const k = p.cantidad;
  return transformarM(m, q => {
    const r = q.slice(), t = (q[iz] - z0) / h;
    if (p.deformacion === 'torcer') {
      const a = rad(k) * t, c = Math.cos(a), s = Math.sin(a), x = q[ia] - ca, y = q[ib] - cb;
      r[ia] = ca + x * c - y * s; r[ib] = cb + x * s + y * c;
    } else if (p.deformacion === 'afilar') {
      const e = 1 + (k / 100 - 1) * t;
      r[ia] = ca + (q[ia] - ca) * e; r[ib] = cb + (q[ib] - cb) * e;
    } else if (p.deformacion === 'doblar') {
      // dobla a lo largo del eje a (curvando hacia el eje elegido)
      const ang = rad(k); if (Math.abs(ang) < 1e-6) return r;
      const R = la / ang, th = (q[ia] - ca) / R, dz = q[iz] - z0;
      r[ia] = ca + (R - dz) * Math.sin(th);
      r[iz] = z0 + R - (R - dz) * Math.cos(th);
    } else if (p.deformacion === 'ondular') {
      const lam = Math.max(1, p.onda || 40);
      r[iz] = q[iz] + k * Math.sin(2 * Math.PI * (q[ia] - cj.min[ia]) / lam) * Math.cos(2 * Math.PI * (q[ib] - cj.min[ib]) / lam) * (p.soloArriba ? t : 1);
    } else if (p.deformacion === 'inflar') {
      const cz = z0 + h / 2, d = v3.res(q, [ca, cb, cz].map((v, i) => i === ia ? ca : i === ib ? cb : cz));
      const l = v3.lon(d) || 1; const e = k / 100;
      for (let i = 0; i < 3; i++) r[i] = q[i] + d[i] / l * e * (h / 2) * Math.sin(Math.PI * t);
    }
    return r;
  });
}
function suavizarM(m, niveles, angulo) {
  let A = aManifold(m);
  const B = A.calculateNormals(0, angulo == null ? 60 : angulo);
  const C = B.smoothByNormals();
  const R = C.refine(Math.pow(2, clamp(niveles | 0, 1, 4)));
  const r = deManifold(R);
  [A, B, C, R].forEach(o => { try { o.delete(); } catch (e) { /* nada */ } });
  return r;
}

/* ----- archivos de malla ----- */
function leerSTL(buf) {
  const dv = new DataView(buf), n = dv.getUint32(80, true);
  const pos = [], idx = [];
  if (84 + n * 50 === buf.byteLength) {
    for (let i = 0; i < n; i++) { const o = 84 + i * 50 + 12; for (let k = 0; k < 9; k++) pos.push(dv.getFloat32(o + k * 4, true)); idx.push(i * 3, i * 3 + 1, i * 3 + 2); }
  } else {
    const t = new TextDecoder().decode(buf), re = /vertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/g; let m;
    while ((m = re.exec(t))) pos.push(+m[1], +m[2], +m[3]);
    for (let i = 0; i < pos.length / 3; i++) idx.push(i);
  }
  if (!pos.length) throw new Error('el STL está vacío o no se reconoce');
  return soldar(new Float32Array(pos), new Uint32Array(idx), 1e-4);
}
function escribirSTL(mallas, nombre) {
  let nt = 0; mallas.forEach(m => nt += m.idx.length / 3);
  const buf = new ArrayBuffer(84 + nt * 50), dv = new DataView(buf);
  const cab = ('Mol3D - ' + nombre).slice(0, 79); for (let i = 0; i < cab.length; i++) dv.setUint8(i, cab.charCodeAt(i) & 127);
  dv.setUint32(80, nt, true);
  let o = 84;
  for (const m of mallas) for (let i = 0; i < m.idx.length; i += 3) {
    const a = m.idx[i] * 3, b = m.idx[i + 1] * 3, c = m.idx[i + 2] * 3, P = m.pos;
    const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], w = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const nn = v3.norm(v3.cruz(u, w));
    [nn[0], nn[1], nn[2], P[a], P[a + 1], P[a + 2], P[b], P[b + 1], P[b + 2], P[c], P[c + 1], P[c + 2]].forEach((v, k) => dv.setFloat32(o + k * 4, v, true));
    o += 50;
  }
  return buf;
}
function escribirOBJ(mallas) {
  const l = ['# Mol3D — Por Eloi A.A. (unidades: mm)'];
  let base = 1;
  mallas.forEach(m => {
    l.push('o ' + (m.nombre || 'cuerpo').replace(/\s+/g, '_'));
    for (let i = 0; i < m.pos.length; i += 3) l.push('v ' + m.pos[i].toFixed(4) + ' ' + m.pos[i + 1].toFixed(4) + ' ' + m.pos[i + 2].toFixed(4));
    for (let i = 0; i < m.idx.length; i += 3) l.push('f ' + (m.idx[i] + base) + ' ' + (m.idx[i + 1] + base) + ' ' + (m.idx[i + 2] + base));
    base += m.pos.length / 3;
  });
  return l.join('\n') + '\n';
}
