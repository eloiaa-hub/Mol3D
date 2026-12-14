
/* ===================== SÓLIDOS EXACTOS (B-rep, OpenCascade) ===================== */
const PR = () => new K.oc.Message_ProgressRange();
const gpP = p => new K.oc.gp_Pnt(p[0], p[1], p[2]);
const gpD = d => new K.oc.gp_Dir(d[0], d[1], d[2]);
const gpV = d => new K.oc.gp_Vec(d[0], d[1], d[2]);

/* ----- planos de boceto ----- */
// marco: origen o, ejes x, y del boceto y normal n (x × y = n)
const PLANOS = {
  XY: { x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1], nombre: 'XY (planta, suelo)' },
  XZ: { x: [1, 0, 0], y: [0, 0, 1], n: [0, -1, 0], nombre: 'XZ (alzado, frente)' },
  YZ: { x: [0, 1, 0], y: [0, 0, 1], n: [1, 0, 0], nombre: 'YZ (perfil, lado)' },
};
function marcoPlano(pl) {
  const b = PLANOS[pl.base] || PLANOS.XY;
  let x = b.x, y = b.y, n = b.n;
  if (pl.giro) { // giro del plano alrededor de su eje x (para bocetos inclinados)
    const c = Math.cos(rad(pl.giro)), s = Math.sin(rad(pl.giro));
    y = v3.sum(v3.esc(b.y, c), v3.esc(b.n, s)); n = v3.cruz(x, y);
  }
  const o = v3.sum(v3.esc(n, pl.desfase || 0), [pl.ox || 0, pl.oy || 0, pl.oz || 0]);
  return { o, x, y, n };
}
const a3d = (fr, p) => [fr.o[0] + fr.x[0] * p[0] + fr.y[0] * p[1], fr.o[1] + fr.x[1] * p[0] + fr.y[1] * p[1], fr.o[2] + fr.x[2] * p[0] + fr.y[2] * p[1]];
const a2d = (fr, q) => { const d = v3.res(q, fr.o); return [v3.dot(d, fr.x), v3.dot(d, fr.y)]; };

/* ----- curvas del boceto → aristas de OpenCascade ----- */
const CURVAS = {
  polilinea: { nombre: 'Polilínea', min: 2, abierta: true },
  spline: { nombre: 'Spline (pasa por los puntos)', min: 2, abierta: true },
  nurbs: { nombre: 'NURBS (puntos de control)', min: 3, abierta: true },
  arco: { nombre: 'Arco por 3 puntos', min: 3, max: 3, abierta: true, sinCerrar: true },
  circulo: { nombre: 'Círculo (centro y radio)', min: 2, max: 2, cerrada: true },
};
function arrayPuntos(pts3) {
  const a = new K.oc.NCollection_Array1_gp_Pnt(1, pts3.length);
  pts3.forEach((p, i) => a.SetValue(i + 1, gpP(p)));
  return a;
}
function aristaRecta(a, b) { return new K.oc.BRepBuilderAPI_MakeEdge(gpP(a), gpP(b)).Edge(); }
function aristaSpline(pts3, cerrada) {
  const oc = K.oc;
  if (pts3.length === 2 && !cerrada) return aristaRecta(pts3[0], pts3[1]);
  const h = new oc.NCollection_HArray1_gp_Pnt(arrayPuntos(pts3));
  const it = new oc.GeomAPI_Interpolate(h, !!cerrada, 1e-7);
  it.Perform();
  if (!it.IsDone()) throw new Error('la spline no se puede calcular (¿puntos repetidos?)');
  return new oc.BRepBuilderAPI_MakeEdge(it.Curve()).Edge();
}
function aristaNurbs(pts3, pesos, grado, cerrada, nudos) {
  const oc = K.oc, n = pts3.length;
  if (!cerrada && nudos && grado && nudos.length === n + grado + 1) { // vector de nudos completo (viene de MUEBLECAD)
    const dist_ = [], mult = [];
    nudos.forEach(k => { if (dist_.length && Math.abs(k - dist_[dist_.length - 1]) < 1e-12) mult[mult.length - 1]++; else { dist_.push(k); mult.push(1); } });
    const w = new oc.NCollection_Array1_double(1, n);
    for (let i = 0; i < n; i++) w.SetValue(i + 1, Math.max(0.01, (pesos && pesos[i]) || 1));
    const kn = new oc.NCollection_Array1_double(1, dist_.length), mu = new oc.NCollection_Array1_int(1, dist_.length);
    dist_.forEach((k, i) => { kn.SetValue(i + 1, k); mu.SetValue(i + 1, mult[i]); });
    const cv = new oc.Geom_BSplineCurve(arrayPuntos(pts3), w, kn, mu, grado, false);
    return new oc.BRepBuilderAPI_MakeEdge(cv).Edge();
  }
  const w = new oc.NCollection_Array1_double(1, n);
  for (let i = 0; i < n; i++) w.SetValue(i + 1, Math.max(0.01, (pesos && pesos[i]) || 1));
  let deg, kn, mu;
  if (cerrada) {
    deg = clamp(grado || 3, 1, n - 1);
    kn = new oc.NCollection_Array1_double(1, n + 1); mu = new oc.NCollection_Array1_int(1, n + 1);
    for (let i = 0; i <= n; i++) { kn.SetValue(i + 1, i / n); mu.SetValue(i + 1, 1); }
  } else {
    deg = clamp(grado || 3, 1, n - 1);
    const nk = n - deg + 1;
    kn = new oc.NCollection_Array1_double(1, nk); mu = new oc.NCollection_Array1_int(1, nk);
    for (let i = 0; i < nk; i++) { kn.SetValue(i + 1, i / (nk - 1)); mu.SetValue(i + 1, i === 0 || i === nk - 1 ? deg + 1 : 1); }
  }
  const c = new oc.Geom_BSplineCurve(arrayPuntos(pts3), w, kn, mu, deg, !!cerrada);
  return new oc.BRepBuilderAPI_MakeEdge(c).Edge();
}
function aristaArco(a, b, c) {
  const oc = K.oc;
  const lado = v3.lon(v3.cruz(v3.res(b, a), v3.res(c, a)));
  if (lado < 1e-6) return aristaRecta(a, c);
  const g = new oc.GC_MakeArcOfCircle(gpP(a), gpP(b), gpP(c));
  return new oc.BRepBuilderAPI_MakeEdge(g.Value()).Edge();
}
function aristaCirculo(c, r, n) {
  const oc = K.oc;
  const ci = new oc.gp_Circ(new oc.gp_Ax2(gpP(c), gpD(n)), Math.max(1e-3, r));
  return new oc.BRepBuilderAPI_MakeEdge(ci).Edge();
}
// limpia puntos repetidos seguidos (dan aristas nulas)
function sinRepetidos(pts, cerrada) {
  const r = [];
  for (const p of pts) if (!r.length || Math.hypot(p[0] - r[r.length - 1][0], p[1] - r[r.length - 1][1]) > 1e-6) r.push(p);
  if (cerrada && r.length > 2 && Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) < 1e-6) r.pop();
  return r;
}
function esCerrada(c) { return c.tipo === 'circulo' || (!!c.cerrada && c.tipo !== 'arco'); }
// aristas (en 3D) de una curva del boceto en el marco fr
function aristasCurva(c, fr) {
  const cerr = esCerrada(c);
  const pts = c.tipo === 'circulo' || c.tipo === 'arco' ? c.pts : sinRepetidos(c.pts, cerr);
  const P3 = pts.map(p => a3d(fr, p));
  if (P3.length < 2) throw new Error('la curva necesita al menos 2 puntos');
  if (c.tipo === 'polilinea') return aristasPerfil(c, fr, cerr);
  if (c.tipo === 'spline') return [aristaSpline(P3, cerr && P3.length > 2)];
  if (c.tipo === 'nurbs') return [aristaNurbs(P3, c.pesos, c.grado, cerr && P3.length > 2, c.nudos)];
  if (c.tipo === 'arco') { if (P3.length < 3) return [aristaRecta(P3[0], P3[1])]; return [aristaArco(P3[0], P3[1], P3[2])]; }
  if (c.tipo === 'circulo') return [aristaCirculo(P3[0], Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]), fr.n)];
  throw new Error('tipo de curva desconocido: ' + c.tipo);
}
/* polilínea con puntos de curva: los tramos entre esquinas que tienen puntos de curva son splines
   que pasan por ellos; los demás, rectas (como un perfil de torno o de mueble) */
function aristasPerfil(c, fr, cerr) {
  if (c.combas && c.combas.some(b => Math.abs(b) > 1e-9)) return aristasCombas(c, fr, cerr);
  const L = [];
  c.pts.forEach((p, i) => { const s = !!(c.suaves && c.suaves[i]); if (!L.length || Math.hypot(p[0] - L[L.length - 1].p[0], p[1] - L[L.length - 1].p[1]) > 1e-6) L.push({ p, s }); });
  if (cerr && L.length > 2 && Math.hypot(L[0].p[0] - L[L.length - 1].p[0], L[0].p[1] - L[L.length - 1].p[1]) < 1e-6) L.pop();
  if (L.length < 2) throw new Error('la curva necesita al menos 2 puntos');
  const P = L.map(x => a3d(fr, x.p));
  if (!L.some(x => x.s)) {
    const e = [];
    for (let i = 0; i < P.length - 1; i++) e.push(aristaRecta(P[i], P[i + 1]));
    if (cerr && P.length > 2) e.push(aristaRecta(P[P.length - 1], P[0]));
    return e;
  }
  if (cerr && L.every(x => x.s)) return [aristaSpline(P, true)];
  let idx = L.map((_, i) => i);
  if (cerr) { const k = L.findIndex(x => !x.s); idx = idx.slice(k).concat(idx.slice(0, k)); idx.push(idx[0]); }
  else { L[0].s = false; L[L.length - 1].s = false; }
  const e = [];
  let tramo = [idx[0]];
  for (let j = 1; j < idx.length; j++) {
    const i = idx[j];
    tramo.push(i);
    const esquina = !L[i].s || j === idx.length - 1;
    if (esquina) {
      const pts = tramo.map(k => P[k]);
      e.push(pts.length === 2 ? aristaRecta(pts[0], pts[1]) : aristaSpline(pts, false));
      tramo = [i];
    }
  }
  return e;
}
// polilínea con abombamiento (arcos entre puntos, como en MUEBLECAD y en el DXF): b = tan(ángulo/4), positivo = antihorario
function aristasCombas(c, fr, cerr) {
  const L = [];
  c.pts.forEach((p, i) => { const b = +(c.combas[i] || 0); if (!L.length || Math.hypot(p[0] - L[L.length - 1].p[0], p[1] - L[L.length - 1].p[1]) > 1e-6) L.push({ p, b }); else L[L.length - 1].b = b; });
  if (cerr && L.length > 2 && Math.hypot(L[0].p[0] - L[L.length - 1].p[0], L[0].p[1] - L[L.length - 1].p[1]) < 1e-6) L.pop();
  const e = [], n = L.length, m = cerr ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = L[i].p, q = L[(i + 1) % n].p, b = L[i].b;
    if (Math.abs(b) < 1e-9) { e.push(aristaRecta(a3d(fr, a), a3d(fr, q))); continue; }
    const d = Math.hypot(q[0] - a[0], q[1] - a[1]), u = [(q[0] - a[0]) / d, (q[1] - a[1]) / d], nrm = [-u[1], u[0]], s = b * d / 2;
    const mid = [(a[0] + q[0]) / 2 - nrm[0] * s, (a[1] + q[1]) / 2 - nrm[1] * s];
    e.push(aristaArco(a3d(fr, a), a3d(fr, mid), a3d(fr, q)));
  }
  return e;
}
function alambreDeAristas(aristas) {
  const w = new K.oc.BRepBuilderAPI_MakeWire();
  aristas.forEach(e => w.Add(e));
  if (!w.IsDone()) throw new Error('las aristas no forman un contorno continuo');
  return w.Wire();
}
function alambreCurva(c, fr) { return alambreDeAristas(aristasCurva(c, fr)); }

// polilínea 3D de una arista (para dibujarla)
function puntosArista(edge, flecha) {
  const oc = K.oc;
  const ad = new oc.BRepAdaptor_Curve(edge);
  // versión de 8 argumentos (con parámetros inicial y final): la de 6 es ambigua en esta compilación
  const td = new oc.GCPnts_TangentialDeflection(ad, ad.FirstParameter(), ad.LastParameter(), 0.12, Math.max(1e-3, flecha), 2, 1e-9, 1e-7);
  const n = td.NbPoints(), r = [];
  for (let i = 1; i <= n; i++) { const p = td.Value(i); r.push([p.X(), p.Y(), p.Z()]); p.delete(); }
  td.delete(); ad.delete();
  return r;
}
function puntosCurva(c, fr, flecha) {
  const out = [];
  for (const e of aristasCurva(c, fr)) {
    const p = puntosArista(e, flecha);
    if (out.length && p.length && v3.dist(out[out.length - 1], p[0]) < 1e-6) p.shift();
    out.push(...p);
  }
  return out;
}
function areaPoligono(p) { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]); return a / 2; }
function dentroPoligono(pt, poly) {
  let d = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) d = !d;
  }
  return d;
}
/* caras planas de las curvas cerradas de un boceto: las curvas dentro de otras son agujeros
   (par/impar: una isla dentro de un agujero vuelve a ser cara) */
// regiones: [{ c, w (alambre exterior), p2 (polígono 2D), huecos: [{ c, w, p2 }] }]
function extremosCurva(c) { const p = c.pts; return [p[0], p[p.length - 1]]; }
/* une curvas abiertas encadenadas (el final de una en el principio de otra) en contornos cerrados:
   así un arco y una recta que se tocan forman una región */
function cadenasCerradas(abiertas, fr, flecha) {
  const tol = 1e-3, cerca = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < tol;
  const libres = abiertas.slice(), r = [];
  while (libres.length) {
    const cad = [{ c: libres.shift(), inv: false }];
    let ini = extremosCurva(cad[0].c)[0], fin = extremosCurva(cad[0].c)[1], sigue = true;
    while (sigue && !cerca(ini, fin)) {
      sigue = false;
      for (let i = 0; i < libres.length; i++) {
        const [a, b] = extremosCurva(libres[i]);
        if (cerca(a, fin)) { cad.push({ c: libres[i], inv: false }); fin = b; libres.splice(i, 1); sigue = true; break; }
        if (cerca(b, fin)) { cad.push({ c: libres[i], inv: true }); fin = a; libres.splice(i, 1); sigue = true; break; }
      }
    }
    if (cad.length > 1 && cerca(ini, fin)) {
      const aristas = [], p2 = [];
      cad.forEach(({ c, inv }) => {
        aristas.push(...aristasCurva(c, fr));
        const q = puntosCurva(c, fr, flecha).map(x => a2d(fr, x)); if (inv) q.reverse();
        p2.push(...q);
      });
      r.push({ c: cad[0].c, p2, area: Math.abs(areaPoligono(p2)), w: alambreDeAristas(aristas) });
    }
  }
  return r;
}
function regionesBoceto(curvas, fr, flecha) {
  const cer = curvas.filter(c => esCerrada(c) && c.pts.length >= (c.tipo === 'circulo' ? 2 : 3));
  const abiertas = curvas.filter(c => !esCerrada(c) && c.pts.length >= 2);
  const info = cer.map(c => {
    const p2 = puntosCurva(c, fr, flecha).map(q => a2d(fr, q));
    return { c, p2, area: Math.abs(areaPoligono(p2)), w: alambreCurva(c, fr) };
  }).concat(abiertas.length > 1 ? cadenasCerradas(abiertas, fr, flecha) : []);
  if (!info.length) throw new Error('el boceto no tiene ninguna curva cerrada (ni curvas abiertas que se unan formando un contorno)');
  info.forEach(a => {
    a.padres = info.filter(b => b !== a && b.area > a.area && dentroPoligono(a.p2[0], b.p2));
    a.nivel = a.padres.length;
  });
  return info.filter(i => i.nivel % 2 === 0).map(a => Object.assign(a, { huecos: info.filter(h => h.nivel === a.nivel + 1 && h.padres.includes(a)) }));
}
function caraRegion(r) {
  const oc = K.oc;
  let f = new oc.BRepBuilderAPI_MakeFace(r.w, true).Face();
  for (const h of r.huecos) f = new oc.BRepAlgoAPI_Cut(f, new oc.BRepBuilderAPI_MakeFace(h.w, true).Face(), PR()).Shape();
  return f;
}
function carasBoceto(curvas, fr, flecha) { return regionesBoceto(curvas, fr, flecha).map(caraRegion); }

/* ----- utilidades de formas ----- */
const TA = () => K.oc.TopAbs_ShapeEnum;
function explorar(forma, tipo) {
  const r = [];
  const ex = new K.oc.TopExp_Explorer(forma, TA()[tipo], TA().TopAbs_SHAPE);
  for (; ex.More(); ex.Next()) r.push(ex.Current());
  ex.delete();
  return r;
}
function unicas(formas) {
  const oc = K.oc, cubos = new Map(), r = [];
  for (const s of formas) {
    const h = oc.ReplicadShapeHasher.HashCode(s, 100000007);
    const l = cubos.get(h) || []; if (l.some(o => o.IsSame(s))) continue;
    l.push(s); cubos.set(h, l); r.push(s);
  }
  return r;
}
function compuesto(formas) {
  if (formas.length === 1) return formas[0];
  // sin BRep_Builder en esta compilación: se unen con una booleana (las piezas separadas quedan juntas en un compuesto)
  let r = formas[0];
  for (let i = 1; i < formas.length; i++) r = new K.oc.BRepAlgoAPI_Fuse(r, formas[i], PR()).Shape();
  return r;
}
function limpiarForma(s) {
  try { const u = new K.oc.ShapeUpgrade_UnifySameDomain(s, true, true, false); u.Build(); return u.Shape(); } catch (e) { return s; }
}
function booleanaB(tipo, a, b) {
  const oc = K.oc;
  let op;
  if (tipo === 'unir') op = new oc.BRepAlgoAPI_Fuse(a, b, PR());
  else if (tipo === 'restar') op = new oc.BRepAlgoAPI_Cut(a, b, PR());
  else op = new oc.BRepAlgoAPI_Common(a, b, PR());
  if (op.HasErrors && op.HasErrors()) throw new Error('la booleana ha fallado');
  return limpiarForma(op.Shape());
}
function trsfDe(mover, rotar, escala, centro) {
  const oc = K.oc, t = new oc.gp_Trsf();
  const c = centro || [0, 0, 0];
  if (escala && escala !== 1) { const s = new oc.gp_Trsf(); s.SetScale(gpP(c), escala); t.PreMultiply(s); }
  [[0, [1, 0, 0]], [1, [0, 1, 0]], [2, [0, 0, 1]]].forEach(([i, eje]) => {
    if (rotar && rotar[i]) { const r = new oc.gp_Trsf(); r.SetRotation(new oc.gp_Ax1(gpP(c), gpD(eje)), rad(rotar[i])); t.PreMultiply(r); }
  });
  if (mover && (mover[0] || mover[1] || mover[2])) { const m = new oc.gp_Trsf(); m.SetTranslation(gpV(mover)); t.PreMultiply(m); }
  return t;
}
function transformarB(s, trsf) { return new K.oc.BRepBuilderAPI_Transform(s, trsf, true, false).Shape(); }
function volumenB(s) {
  if (esRemota(s)) { const v = datosDe(s, 'vol'); return v === undefined || v === null ? NaN : v; }
  try { const g = new K.oc.GProp_GProps(); K.oc.BRepGProp.VolumeProperties(s, g, false, false, false); const v = g.Mass(); g.delete(); return Math.abs(v); } catch (e) { return NaN; }
}
function cajaB(s) {
  if (esRemota(s)) return s.caja;
  const m = mallaB(s, 1, 0.5);
  return cajaPos(m.pos);
}
function cajaPos(pos) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = pos[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
  return { min: mn, max: mx, diag: Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1 };
}
// malla triangular de un sólido: posiciones, normales, índices y grupos por cara (para seleccionar caras)
function mallaB(s, tol, angTol = 0.3) {
  if (esRemota(s)) return datosDe(s, 'vista') || { pos: new Float32Array(0), nor: new Float32Array(0), idx: new Uint32Array(0), grupos: [] };   // la malla de la vista, ya calculada en el worker
  const oc = K.oc;
  const d = oc.ReplicadMeshExtractor.extract(s, tol, angTol, false);
  const buf = () => oc.wasmMemory.buffer;
  const pos = new Float32Array(buf(), d.getVerticesPtr(), d.getVerticesSize()).slice();
  const nor = new Float32Array(buf(), d.getNormalsPtr(), d.getNormalsSize()).slice();
  const idx = new Uint32Array(buf(), d.getTrianglesPtr(), d.getTrianglesSize()).slice();
  const g = new Int32Array(buf(), d.getFaceGroupsPtr(), d.getFaceGroupsSize()).slice();
  d.delete();
  const grupos = [];
  for (let i = 0; i + 2 < g.length; i += 3) grupos.push({ inicio: g[i], cuenta: g[i + 1] });
  return { pos, nor, idx, grupos };
}
function tolMalla(s, fino) {
  if (esRemota(s)) return s.tol[fino ? 1 : 0];
  const m = mallaB(s, 5, 0.6);
  const d = cajaPos(m.pos).diag;
  return clamp(d * (fino ? 0.0006 : 0.0018), 0.005, 2);
}
// aristas únicas del sólido, con su polilínea y su punto medio (para elegirlas y reconocerlas tras regenerar)
function aristasB(s, flecha) {
  if (esRemota(s)) return listaAristas(s);
  const oc = K.oc;
  return unicas(explorar(s, 'TopAbs_EDGE')).map(e => {
    const ed = oc.TopoDS.Edge(e);
    let pts = [];
    try { pts = puntosArista(ed, flecha); } catch (x) { /* arista degenerada */ }
    let medio = pts.length ? pts[pts.length >> 1] : [0, 0, 0];
    try { const ad = new oc.BRepAdaptor_Curve(ed); const p = ad.Value((ad.FirstParameter() + ad.LastParameter()) / 2); medio = [p.X(), p.Y(), p.Z()]; ad.delete(); } catch (x) { /* nada */ }
    return { arista: ed, pts, medio };
  }).filter(a => a.pts.length >= 2);
}
function carasB(s) {
  if (esRemota(s)) return listaCaras(s);
  const oc = K.oc;
  return explorar(s, 'TopAbs_FACE').map(f => {
    const cara = oc.TopoDS.Face(f);
    let centro = [0, 0, 0];
    try { const g = new oc.GProp_GProps(); oc.BRepGProp.SurfaceProperties(cara, g, false, false); const c = g.CentreOfMass(); centro = [c.X(), c.Y(), c.Z()]; g.delete(); } catch (x) { /* nada */ }
    return { cara, centro };
  });
}
function distPuntoPolilinea(p, pts) {
  let m = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], ab = v3.res(b, a), l2 = v3.dot(ab, ab);
    const t = l2 > 0 ? clamp(v3.dot(v3.res(p, a), ab) / l2, 0, 1) : 0;
    m = Math.min(m, v3.dist(p, v3.sum(a, v3.esc(ab, t))));
  }
  return m;
}
// busca las aristas guardadas (por su punto medio) en el sólido actual
// una arista o cara guardada: [x,y,z] (antiguo) o { p: [x,y,z], r: posición relativa en la caja del cuerpo (0…1) }
const ptoGuardado = g => Array.isArray(g) ? g : g.p;
const relEnCaja = (p, cj) => [0, 1, 2].map(k => (cj.max[k] - cj.min[k]) > 1e-9 ? (p[k] - cj.min[k]) / (cj.max[k] - cj.min[k]) : 0.5);
const desdeRel = (r, cj) => [0, 1, 2].map(k => cj.min[k] + r[k] * (cj.max[k] - cj.min[k]));
function guardarPto(p, cj) { return { p: p.map(v => +v.toFixed(4)), r: relEnCaja(p, cj).map(v => +v.toFixed(5)) }; }
function buscarAristas(lista, guardadas, tol, cj) {
  const r = [], perdidas = [];
  for (const g of guardadas) {
    let mejor = null, dm = Infinity;
    for (const a of lista) { const d = distPuntoPolilinea(ptoGuardado(g), a.pts); if (d < dm) { dm = d; mejor = a; } }
    // si la pieza ha cambiado de medida, se busca por su posición relativa en la caja del cuerpo
    if (!(mejor && dm <= tol) && cj && g.r) {
      const q = desdeRel(g.r, cj); dm = Infinity;
      for (const a of lista) { const d = distPuntoPolilinea(q, a.pts); if (d < dm) { dm = d; mejor = a; } }
    }
    if (mejor && dm <= tol) { if (!r.includes(mejor)) r.push(mejor); } else perdidas.push(g);
  }
  return { aristas: r, perdidas };
}
// cara guardada: se puntúa cada cara por su distancia absoluta y por su distancia relativa en la caja del cuerpo
// (así, si la pieza crece, no se confunde con otra cara que ha quedado donde estaba la elegida)
function buscarCara(lista, g, tol, cj) {
  const p = ptoGuardado(g), diag = (cj && cj.diag) || 1;
  let mj = -1, dm = Infinity;
  lista.forEach((f, i) => {
    const da = v3.dist(f.centro, p) / diag;
    const dr = cj && g.r ? v3.lon(v3.res(relEnCaja(f.centro, cj), g.r)) : da;
    const d = g.r ? da + dr : da;
    if (d < dm) { dm = d; mj = i; }
  });
  return dm * diag < tol * (g.r ? 2 : 1) ? mj : -1;
}
function exportarSTEPB(formas) {
  const oc = K.oc, w = new oc.STEPControl_Writer();
  for (const s of formas) w.Transfer(s, oc.STEPControl_StepModelType.STEPControl_AsIs, true, PR());
  w.Write('/mol3d.step');
  const t = oc.FS.readFile('/mol3d.step', { encoding: 'utf8' });
  oc.FS.unlink('/mol3d.step');
  return t;
}
function importarSTEPB(texto) {
  const oc = K.oc;
  oc.FS.writeFile('/entrada.step', texto);
  const r = new oc.STEPControl_Reader();
  const st = r.ReadFile('/entrada.step');
  oc.FS.unlink('/entrada.step');
  if (st !== oc.IFSelect_ReturnStatus.IFSelect_RetDone) throw new Error('el archivo STEP no se puede leer');
  r.TransferRoots(PR());
  return r.OneShape();
}
