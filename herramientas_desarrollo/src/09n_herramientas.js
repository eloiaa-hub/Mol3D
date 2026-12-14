
/* ===================== MEDIR, SECCIÓN Y REPRODUCIR ===================== */
const MED = { p: [], info: null, snaps: new WeakMap() };

/* ----- medir ----- */
function modoMedir() {
  if (UI.edita) salirEdicion(true);
  UI.herramientaGlobal = 'medir'; MED.p = []; MED.info = null;
  pintarBarraMedir(); construirMedida();
  prepararCarasVisibles(['aristas', 'caras']);
}
// con worker: se piden ya las aristas y caras de los sólidos visibles (para medir y elegir caras sin esperas)
function prepararCarasVisibles(claves = ['caras']) {
  if (!MOTOR.remoto) return;
  esperarRegen().then(() => asegurarDatos(cuerposVisibles().filter(c => c.tipo === 'brep').map(c => c.forma), claves)).catch(e => console.warn(e));
}
function pintarBarraMedir(txt) {
  const b = $('#barraEdicion'); b.classList.remove('oculto');
  b.innerHTML = '<span class="tit-ed">📏 Medir</span><span class="nota-ed medida" id="medTxt">' + (txt || 'Pincha un punto, una arista o una cara. Con dos puntos, la distancia (se engancha a vértices, puntos medios y centros)') + '</span><button id="medOtra">Otra medida</button><button id="edTerminar" class="primario">✓ Terminar</button>';
  $('#edTerminar').onclick = () => salirMedir();
  $('#medOtra').onclick = () => { MED.p = []; MED.info = null; pintarBarraMedir(); construirMedida(); };
}
function salirMedir() { UI.herramientaGlobal = null; MED.p = []; $('#barraEdicion').classList.add('oculto'); vaciar(G.edicion); pedirRender(); }
// puntos de enganche de un sólido: extremos y medios de las aristas y centros de los círculos
function enganchesB(forma) {
  let r = MED.snaps.get(forma); if (r) return r;
  r = [];
  const lista = listaAristas(forma);
  for (const a of lista) {
    if (!a.pts.length) continue;
    r.push({ p: a.pts[0], t: 'vértice' }, { p: a.pts[a.pts.length - 1], t: 'vértice' }, { p: a.medio, t: 'punto medio' });
    if (a.centro) r.push({ p: a.centro, t: 'centro' });
  }
  if (lista.length) MED.snaps.set(forma, r);
  return r;
}
function infoArista(edge) {
  const oc = K.oc, g = new oc.GProp_GProps(); oc.BRepGProp.LinearProperties(edge, g, false, false); const L = g.Mass(); g.delete();
  const ad = new oc.BRepAdaptor_Curve(edge), T = oc.GeomAbs_CurveType, t = ad.GetType();
  let s = 'Arista: largo ' + fmt(L, 2) + ' mm';
  if (t === T.GeomAbs_Line) s += ' (recta)';
  else if (t === T.GeomAbs_Circle) { const r = ad.Circle().Radius(); s += ' · círculo R ' + fmt(r, 2) + ' (Ø ' + fmt(2 * r, 2) + ') mm'; }
  else s += ' (curva)';
  ad.delete();
  return s;
}
function infoCara(cara) {
  const oc = K.oc, g = new oc.GProp_GProps(); oc.BRepGProp.SurfaceProperties(cara, g, false, false); const A = g.Mass(); g.delete();
  const s = new oc.BRepAdaptor_Surface(cara, true), T = oc.GeomAbs_SurfaceType, t = s.GetType();
  let txt = 'Cara', normal = null;
  if (t === T.GeomAbs_Plane) { txt = 'Cara plana'; const fr = marcoCara(cara); if (fr) normal = fr.n; }
  else if (t === T.GeomAbs_Cylinder) { const r = s.Cylinder().Radius(); txt = 'Cara cilíndrica R ' + fmt(r, 2) + ' (Ø ' + fmt(2 * r, 2) + ') mm'; }
  else if (t === T.GeomAbs_Sphere) txt = 'Cara esférica R ' + fmt(s.Sphere().Radius(), 2) + ' mm';
  else if (t === T.GeomAbs_Cone) txt = 'Cara cónica';
  else if (t === T.GeomAbs_Torus) txt = 'Cara tórica';
  else txt = 'Cara de forma libre';
  s.delete();
  return { txt: txt + ' · área ' + fmt(A, 1) + ' mm²', normal };
}
function clicMedir(ev) {
  const hit = rayoDe(ev).intersectObjects(G.mallasPick, false)[0];
  if (!hit) {
    // sin superficie debajo (el centro de un taladro…): se busca un enganche cercano en los sólidos visibles
    const en = []; cuerposVisibles().filter(c => c.tipo === 'brep').forEach(c => en.push(...enganchesB(c.forma)));
    const i = masCercano(ev, en.map(e => e.p), 10);
    if (i < 0) return;
    ponerPuntoMedida({ p: en[i].p.slice(), tipo: en[i].t, normal: null }, '');
    return;
  }
  const c = ESTADO.cuerpos.get(hit.object.userData.cuerpo);
  let p = [hit.point.x, hit.point.y, hit.point.z], tipo = 'superficie', texto = '', normal = null;
  if (c && c.tipo === 'brep') {
    const en = enganchesB(c.forma), i = masCercano(ev, en.map(e => e.p), 10);
    if (i >= 0) { p = en[i].p.slice(); tipo = en[i].t; }
    // ¿cerca de una arista? → su largo y radio; si no, la cara
    const m = posRaton(ev); let ar = null, dm = 7;
    listaAristas(c.forma).forEach(a => { const d = distPantallaPolilinea(m, a.pts).d; if (d < dm) { dm = d; ar = a; } });
    if (ar) texto = ar.info;
    else { const f = caraBajoRaton(ev); if (f && f.item) { texto = f.item.info; normal = f.item.normal; } }
  } else if (c) texto = 'Malla (punto de la superficie)';
  ponerPuntoMedida({ p, tipo, normal }, texto);
}
function ponerPuntoMedida(pt, texto) {
  const p = pt.p, tipo = pt.tipo;
  MED.p.push(pt);
  if (MED.p.length > 2) MED.p = [MED.p[2]];
  let txt = (texto ? texto + ' · ' : '') + 'punto (' + tipo + '): ' + p.map(v => fmt(v, 2)).join(' · ');
  if (MED.p.length === 2) {
    const [a, b] = MED.p, d = v3.res(b.p, a.p);
    txt = '<b>Distancia ' + fmt(v3.lon(d), 2) + ' mm</b> · ΔX ' + fmt(d[0], 2) + ' · ΔY ' + fmt(d[1], 2) + ' · ΔZ ' + fmt(d[2], 2);
    if (a.normal && b.normal) {
      const ang = grados(Math.acos(clamp(Math.abs(v3.dot(a.normal, b.normal)), 0, 1)));
      txt += ' · ángulo entre caras ' + fmt(ang, 2) + '°';
      if (ang < 0.01) txt += ' · separación entre planos ' + fmt(Math.abs(v3.dot(d, a.normal)), 2) + ' mm';
    }
  }
  pintarBarraMedir(txt); construirMedida();
}
function construirMedida() {
  vaciar(G.edicion);
  if (!MED.p.length) { pedirRender(); return; }
  G.edicion.add(puntosDe(MED.p.map(x => x.p), ['#ff8a00'], 12));
  if (MED.p.length === 2) G.edicion.add(lineaDe(MED.p.map(x => x.p), 0xff7a00, 1, false, true));
  pedirRender();
}

/* ----- vista en sección (plano de corte) ----- */
const CORTE = { activo: false, eje: 'X', pos: 0, invertir: false, plano: T ? new T.Plane(new T.Vector3(-1, 0, 0), 0) : null };
function planoCorte() {
  // por defecto se queda la mitad del lado positivo del eje (la cámara mira desde el negativo: se ve el interior)
  const s = CORTE.invertir ? -1 : 1, n = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, -1] }[CORTE.eje].map(v => v * s);
  const k = CORTE.eje === 'Z' ? -s : s;
  CORTE.plano.set(new T.Vector3(...n), -k * CORTE.pos);
  return CORTE.plano;
}
function aplicarCorte() {
  const pl = CORTE.activo ? [planoCorte()] : [];
  G.cuerpos.traverse(o => { if (o.material) { o.material.clippingPlanes = pl; o.material.needsUpdate = true; } });
  pedirRender();
}
function pintarCorte() {
  const b = $('#barraCorte'); if (!b) return;
  b.classList.toggle('oculto', !CORTE.activo);
  if (!CORTE.activo) return;
  const cj = G.cajaEscena && !G.cajaEscena.isEmpty() ? G.cajaEscena : new T.Box3(new T.Vector3(-50, -50, 0), new T.Vector3(50, 50, 50));
  const k = { X: 'x', Y: 'y', Z: 'z' }[CORTE.eje], mn = cj.min[k], mx = cj.max[k];
  if (!isFinite(CORTE.pos) || CORTE.pos < mn || CORTE.pos > mx) CORTE.pos = +((mn + mx) / 2).toFixed(2);
  b.innerHTML = '<b>◧ Sección</b> <select id="coEje">' + ['X', 'Y', 'Z'].map(e => '<option' + (e === CORTE.eje ? ' selected' : '') + '>' + e + '</option>').join('') + '</select>' +
    '<input type="range" id="coPos" min="' + mn + '" max="' + mx + '" step="' + ((mx - mn) / 400 || 0.1) + '" value="' + CORTE.pos + '"><span id="coVal">' + fmt(CORTE.pos, 1) + ' mm</span>' +
    '<label><input type="checkbox" id="coInv"' + (CORTE.invertir ? ' checked' : '') + '> Otro lado</label><button id="coCerrar" title="Quitar la sección">✕</button>';
  $('#coEje').onchange = e => { CORTE.eje = e.target.value; CORTE.pos = NaN; pintarCorte(); aplicarCorte(); };
  $('#coPos').oninput = e => { CORTE.pos = +e.target.value; $('#coVal').textContent = fmt(CORTE.pos, 1) + ' mm'; aplicarCorte(); };
  $('#coInv').onchange = e => { CORTE.invertir = e.target.checked; aplicarCorte(); };
  $('#coCerrar').onclick = () => alternarCorte(false);
}
function alternarCorte(v) {
  CORTE.activo = v == null ? !CORTE.activo : v;
  if (CORTE.activo && !isFinite(CORTE.pos)) CORTE.pos = 0;
  $('#bCorte').classList.toggle('activo', CORTE.activo);
  pintarCorte(); construirEscena();
}

/* ----- reproducir el historial paso a paso ----- */
const REPRO = { activo: false, i: 0, finAnt: null, t: 0, pausa: 1200 };
function reproducirHistorial() {
  if (REPRO.activo) { pararReproduccion(); return; }
  if (!D.operaciones.length) { aviso('El historial está vacío'); return; }
  if (UI.edita) salirEdicion(true);
  REPRO.activo = true; REPRO.finAnt = D.fin; REPRO.i = 0;
  camara('encuadrar');
  $('#bRepro').classList.add('activo'); $('#bRepro').textContent = '■';
  const b = $('#barraEdicion'); b.classList.remove('oculto');
  pasoReproduccion();
}
function pintarPasoRepro() { construirEscena(); pintarHistorial(); pintarPropiedades(); }
function pasoReproduccion() {
  if (!REPRO.activo) return;
  const total = D.fin == null && REPRO.finAnt == null ? D.operaciones.length : (REPRO.finAnt == null ? D.operaciones.length : REPRO.finAnt);
  REPRO.i++;
  D.fin = REPRO.i;
  const o = D.operaciones[REPRO.i - 1];
  UI.sel = o ? o.id : null;
  pedirRegen(pintarPasoRepro);
  $('#barraEdicion').innerHTML = '<span class="tit-ed">▶ Paso ' + REPRO.i + ' de ' + total + '</span><span class="nota-ed">' + (o ? TIPOS[o.tipo].icono + ' ' + esc(o.nombre) + ' — ' + esc(TIPOS[o.tipo].nombre) : '') + '</span>' +
    '<label class="mini">Pausa <input type="range" id="rpVel" min="300" max="4000" step="100" value="' + REPRO.pausa + '"></label><button id="rpParar" class="primario">■ Parar</button>';
  $('#rpVel').oninput = e => { REPRO.pausa = +e.target.value; };
  $('#rpParar').onclick = pararReproduccion;
  if (REPRO.i >= total) { REPRO.t = setTimeout(() => pararReproduccion(true), REPRO.pausa * 1.5); return; }
  REPRO.t = setTimeout(pasoReproduccion, REPRO.pausa);
}
function pararReproduccion() {
  clearTimeout(REPRO.t); REPRO.activo = false;
  D.fin = REPRO.finAnt;
  $('#bRepro').classList.remove('activo'); $('#bRepro').textContent = '▶';
  $('#barraEdicion').classList.add('oculto');
  actualizarTodo();
}

/* ----- boceto sobre una cara ----- */
let OP_CARA = null;
function modoBocetoCara(id) {
  if (UI.edita) salirEdicion(true);
  OP_CARA = id;
  UI.herramientaGlobal = 'bocetoCara';
  prepararCarasVisibles();
  const b = $('#barraEdicion'); b.classList.remove('oculto');
  b.innerHTML = '<span class="tit-ed">▭ Boceto en cara</span><span class="nota-ed">Pincha una cara plana de un sólido exacto</span><button id="edTerminar">✕ Cancelar</button>';
  $('#edTerminar').onclick = () => { UI.herramientaGlobal = null; b.classList.add('oculto'); };
}
function clicBocetoCara(ev) {
  const r = caraBajoRaton(ev);
  if (!r) return;
  if (r.malla) { aviso('Las mallas no tienen caras planas exactas'); return; }
  if (!r.item.marco) { aviso('Esa cara no es plana: elige una cara plana'); return; }
  const cj = cajaB(r.cuerpo.forma), f = r.item;
  const plano = { base: 'CARA', cuerpo: r.cuerpo.id, cara: guardarPto(f.centro, cj), desfase: 0, giro: 0 };
  UI.herramientaGlobal = null; $('#barraEdicion').classList.add('oculto');
  if (OP_CARA && opPorId(OP_CARA)) {
    const o = opPorId(OP_CARA);
    // la cara tiene que ser de un cuerpo que existe antes del boceto
    if (!estadoAntes(o.id).cuerpos.has(r.cuerpo.id)) { aviso('Esa cara es de un cuerpo que se crea después de este boceto'); return; }
    o.plano = Object.assign({}, o.plano, plano); guardarPaso(); actualizarTodo(); entrarEdicion(o.id);
  } else {
    const o = nuevaOperacion('boceto', { plano });
    void o;
  }
}
