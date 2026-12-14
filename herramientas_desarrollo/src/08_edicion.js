
/* ===================== EDICIÓN EN LA VISTA =====================
   Bocetos (curvas 2D), puntos 3D, jaulas de subdivisión, elementos implícitos, posición con el gizmo,
   y selección de aristas y caras. Todo se regenera al momento mientras se arrastra. */
const HERR_BOCETO = [
  ['sel', '➤', 'Seleccionar y mover puntos (V). Doble clic en una curva: añadir punto. Supr: borrar'],
  ['polilinea', '⟋', 'Polilínea (L): clic por punto; clic en el primero para cerrar; doble clic o Intro para terminar'],
  ['spline', '∿', 'Spline (S): la curva pasa por los puntos'],
  ['nurbs', '⌇', 'NURBS (N): puntos de control (la curva no pasa por ellos); peso editable'],
  ['arco', '◠', 'Arco (A): inicio, final y un punto por donde pasa'],
  ['circulo', '◯', 'Círculo (C): centro y radio'],
  ['rectangulo', '▭', 'Rectángulo (R): dos esquinas'],
  ['poligono', '⬡', 'Polígono regular (P): centro y vértice'],
  ['texto', 'T', 'Texto (T): pincha donde empieza y escribe; se convierte en contornos'],
];
const HERR_GLOBALES = { caraDXF: ev => clicCaraDXF(ev), medir: ev => clicMedir(ev), bocetoCara: ev => clicBocetoCara(ev) };
const ED = { selRestr: [], etiquetas: [], arrastre: null, dibujo: null, abajo: null, ayudante: null, inicioTc: null, aristasCache: null, carasCache: null, vivoPend: false, lados: 6, modoTc: 'translate' };

function tipoEdicion(o) { return o ? TIPOS[o.tipo].edita : null; }
function entrarEdicion(id) {
  const o = opPorId(id); if (!o || !TIPOS[o.tipo].edita) return;
  if (indiceOp(id) >= finActivo()) { aviso('Esta operación está después del final del historial'); return; }
  if (UI.edita && UI.edita !== id) salirEdicion(true);
  UI.edita = id; UI.sel = id; UI.curva = -1; UI.punto = -1; UI.puntos = []; UI.elemento = -1; UI.restr = -1; ED.selRestr = [];
  UI.herramienta = tipoEdicion(o) === 'boceto' && !o.curvas.length ? 'polilinea' : 'sel';
  ED.dibujo = null; ED.aristasCache = null; ED.carasCache = null;
  const res = CACHE.res[o.id];
  if (tipoEdicion(o) === 'boceto' && res && res.guia) camara('normal', marcoBoceto(o));
  actualizarTodo();
  // un boceto nuevo (o sobre una cara) aún no tiene su plano calculado: se mira cuando llega
  if (tipoEdicion(o) === 'boceto' && !(res && res.guia)) alTerminar(() => { if (UI.edita === o.id) camara('normal', marcoBoceto(o)); });
}
function salirEdicion(sinPintar) {
  if (ED.dibujo) terminarDibujo();
  UI.edita = null; UI.punto = -1; UI.puntos = []; ED.dibujo = null; ED.arrastre = null;
  if (G.tc) G.tc.detach();
  if (!sinPintar) { guardarPaso(); actualizarTodo(); }
}
// regeneración durante el arrastre: completa si es rápida; si no, solo se rehace la guía de la operación editada
function pintarVivo() { construirEscena(); pintarEstado(); }
function cambioVivo() {
  if (ED.vivoPend) return; ED.vivoPend = true;
  requestAnimationFrame(() => {
    ED.vivoPend = false;
    pedirRegen(pintarVivo);
  });
}

/* ----- superposición de edición ----- */
function construirEdicion() {
  vaciar(G.edicion);
  const o = UI.edita && opPorId(UI.edita);
  if (!o && UI.herramientaGlobal === 'medir') { G.tc.detach(); construirMedida(); return; }
  if (!o && (UI.herramientaGlobal || REPRO.activo)) { G.tc.detach(); return; }
  if (!o) { G.tc.detach(); pintarBarraEdicion(); return; }
  const te = tipoEdicion(o);
  if (te === 'boceto') edicionBoceto(o);
  else if (te === 'puntos') edicionPuntos(o);
  else if (te === 'jaula') edicionJaula(o);
  else if (te === 'sdf') edicionSdf(o);
  else if (te === 'mover') edicionMover(o);
  else if (te === 'aristas') edicionAristas(o);
  else if (te === 'caras') edicionCaras(o);
  pintarBarraEdicion();
}
function rejillaPlano(fr) {
  const t = Math.max(100, Math.pow(10, Math.ceil(Math.log10(G.tam * 1.5)))), paso = t / 20, seg = [];
  for (let i = -10; i <= 10; i++) {
    seg.push(...a3d(fr, [i * paso, -t / 2]), ...a3d(fr, [i * paso, t / 2]), ...a3d(fr, [-t / 2, i * paso]), ...a3d(fr, [t / 2, i * paso]));
  }
  const g = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(seg, 3));
  const l = new T.LineSegments(g, new T.LineBasicMaterial({ color: 0x5b8fd8, transparent: true, opacity: 0.22, depthWrite: false }));
  l.userData.propio = true;
  G.edicion.add(l);
  // ejes u (rojo) y v (verde) del boceto
  G.edicion.add(lineaDe([a3d(fr, [0, 0]), a3d(fr, [t / 4, 0])], 0xd03a3a, 0.9, false, true));
  G.edicion.add(lineaDe([a3d(fr, [0, 0]), a3d(fr, [0, t / 4])], 0x2f9a40, 0.9, false, true));
}
function edicionBoceto(o) {
  const fr = marcoBoceto(o);
  rejillaPlano(fr);
  const pts = [], col = [];
  o.curvas.forEach((c, ci) => c.pts.forEach((p, pi) => {
    if (c.texto && ci !== UI.curva) return; // los contornos de texto tienen muchos puntos: solo se ven al elegirlos
    pts.push(a3d(fr, p));
    col.push(ci === UI.curva && pi === UI.punto ? '#ff8a00' : ci === UI.curva ? '#1f6fd1' : '#9fb4cf');
  }));
  if (pts.length) G.edicion.add(puntosDe(pts, col, 11));
  dibujarRestricciones(o, fr);
  if (ED.selRestr.length) G.edicion.add(puntosDe(ED.selRestr.map(e => e.r.p != null ? a3d(fr, o.curvas[e.r.c].pts[e.r.p]) : a3d(fr, o.curvas[e.r.c].pts[e.r.s != null ? e.r.s : 0])), ['#ff2a8a'], 14));
  G.tc.detach();
}
function edicionPuntos(o) {
  const col = o.pts.map((p, i) => i === UI.punto ? '#ff8a00' : '#1f6fd1');
  G.edicion.add(puntosDe(o.pts, col, 12));
  if (UI.punto >= 0 && o.pts[UI.punto]) colocarGizmo(o.pts[UI.punto]); else G.tc.detach();
}
function centroCara(V, f) { return v3.esc(f.reduce((s, k) => v3.sum(s, V[k]), [0, 0, 0]), 1 / f.length); }
function edicionJaula(o) {
  const j = jaulaMovida(o);
  if (ED.modoJaula === 'caras') {
    UI.carasJ = (UI.carasJ || []).filter(i => i < j.F.length);
    const ix = [], pos = [];
    j.V.forEach(p => pos.push(...p));
    UI.carasJ.forEach(fi => { const f = j.F[fi]; for (let k = 1; k < f.length - 1; k++) ix.push(f[0], f[k], f[k + 1]); });
    if (ix.length) {
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setIndex(ix);
      const me = new T.Mesh(geo, new T.MeshBasicMaterial({ color: 0xff8a00, transparent: true, opacity: 0.45, side: T.DoubleSide, depthTest: false }));
      me.userData.propio = true; me.renderOrder = 8; G.edicion.add(me);
    }
    G.edicion.add(puntosDe(j.F.map(f => centroCara(j.V, f)), j.F.map((f, i) => UI.carasJ.includes(i) ? '#ff8a00' : '#7aa7e0'), 8));
    G.tc.detach();
    return;
  }
  const col = j.V.map((p, i) => UI.puntos.includes(i) ? '#ff8a00' : '#1f6fd1');
  G.edicion.add(puntosDe(j.V, col, 10));
  if (UI.puntos.length) colocarGizmo(v3.esc(UI.puntos.reduce((s, i) => v3.sum(s, j.V[i]), [0, 0, 0]), 1 / UI.puntos.length));
  else G.tc.detach();
}
function puntosSdf(o) {
  const r = [];
  o.elementos.forEach((e, i) => { r.push({ i, k: 'c', p: e.c }); if (e.tipo === 'capsula') r.push({ i, k: 'c2', p: e.c2 }); });
  return r;
}
function edicionSdf(o) {
  const ps = puntosSdf(o);
  G.edicion.add(puntosDe(ps.map(x => x.p), ps.map(x => x.i === UI.elemento ? (x.k === ED.claveSdf ? '#ff8a00' : '#f0b46a') : '#1f6fd1'), 12));
  const s = ps.find(x => x.i === UI.elemento && x.k === (ED.claveSdf || 'c'));
  if (s) colocarGizmo(s.p); else G.tc.detach();
}
function posMover(o) {
  if (o.tipo === 'transformar') return v3.sum(o.centro, o.mover);
  return o.pos;
}
function rotMover(o) { return o.tipo === 'transformar' ? o.rotar : o.rot; }
function edicionMover(o) {
  colocarGizmo(posMover(o), rotMover(o));
}
function colocarGizmo(p, rot) {
  if (!ED.ayudante) { ED.ayudante = new T.Object3D(); ED.ayudante.rotation.order = 'ZYX'; G.scene.add(ED.ayudante); }
  if (ED.tcArrastrando) return;
  ED.ayudante.position.set(p[0], p[1], p[2]);
  ED.ayudante.rotation.set(rad((rot || [0, 0, 0])[0]), rad((rot || [0, 0, 0])[1]), rad((rot || [0, 0, 0])[2]), 'ZYX');
  G.tc.setMode(rot ? ED.modoTc : 'translate');
  G.tc.setSpace(rot && ED.modoTc === 'rotate' ? 'local' : 'world');
  if (G.tc.object !== ED.ayudante) G.tc.attach(ED.ayudante);
}
function cuerpoEntrada(o) { const e = estadoAntes(o.id); return e.cuerpos.get(o.cuerpo); }
function edicionAristas(o) {
  const c = cuerpoEntrada(o);
  if (!c || c.tipo !== 'brep') { G.tc.detach(); return; }
  if (!ED.aristasCache || ED.aristasCache.forma !== c.forma || !ED.aristasCache.lista.length) {
    const diag = cajaB(c.forma).diag;
    ED.aristasCache = { forma: c.forma, lista: aristasB(c.forma, diag * 0.002), diag, cj: cajaB(c.forma) };
  }
  const { lista, diag, cj } = ED.aristasCache;
  const sel = o.todas ? lista : buscarAristas(lista, o.aristas, Math.max(0.05, diag * 0.03), cj).aristas;
  lista.forEach(a => G.edicion.add(lineaDe(a.pts, sel.includes(a) ? 0xff7a00 : 0x1f6fd1, sel.includes(a) ? 1 : 0.55, false, sel.includes(a))));
  G.tc.detach();
}
function edicionCaras(o) {
  const c = cuerpoEntrada(o);
  if (!c || c.tipo !== 'brep') { G.tc.detach(); return; }
  if (!ED.carasCache || ED.carasCache.forma !== c.forma || !ED.carasCache.caras.length || !ED.carasCache.m.idx.length) {
    const tol = tolMalla(c.forma, false), m = mallaB(c.forma, tol, 0.3), caras = carasB(c.forma);
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(m.pos, 3)); geo.setIndex(new T.BufferAttribute(m.idx, 1));
    const pick = new T.Mesh(geo, new T.MeshBasicMaterial({ visible: false, side: T.DoubleSide }));
    ED.carasCache = { forma: c.forma, m, caras, pick, diag: cajaPos(m.pos).diag, cj: cajaPos(m.pos) };
  }
  const { m, caras, diag, cj } = ED.carasCache;
  G.edicion.add(ED.carasCache.pick);
  const elegidas = new Set();
  o.caras.forEach(g => { const i = buscarCara(caras, g, diag * 0.08, cj); if (i >= 0) elegidas.add(i); });
  const ix = [];
  elegidas.forEach(fi => { const gr = m.grupos[fi]; if (gr) for (let k = gr.inicio; k < gr.inicio + gr.cuenta; k++) ix.push(m.idx[k]); });
  if (ix.length) {
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(m.pos, 3)); geo.setIndex(ix);
    const me = new T.Mesh(geo, new T.MeshBasicMaterial({ color: 0xff8a00, transparent: true, opacity: 0.55, side: T.DoubleSide, depthTest: false }));
    me.userData.propio = true; me.renderOrder = 8; G.edicion.add(me);
  }
  G.tc.detach();
}

/* ----- barra de edición (sobre la vista) ----- */
function pintarBarraEdicion() {
  const b = $('#barraEdicion'), o = UI.edita && opPorId(UI.edita);
  if (!o) { b.classList.add('oculto'); return; }
  b.classList.remove('oculto');
  const te = tipoEdicion(o);
  let h = '<span class="tit-ed">' + TIPOS[o.tipo].icono + ' ' + esc(o.nombre) + '</span>';
  if (te === 'boceto') {
    h += '<span class="grupo-ed">' + HERR_BOCETO.map(([k, ic, t]) => '<button data-herr="' + k + '" class="' + (UI.herramienta === k ? 'activo' : '') + '" title="' + esc(t) + '">' + ic + '</button>').join('') + '</span>';
    h += '<span class="grupo-ed restr">' + Object.keys(RESTR).map(k => '<button data-herr="r:' + k + '" class="' + (UI.herramienta === 'r:' + k ? 'activo' : '') + '" title="' + esc(RESTR[k].nombre + ': ' + RESTR[k].ayuda) + '">' + RESTR[k].ic + '</button>').join('') + '</span>';
    if (UI.herramienta.startsWith('r:')) h += '<span class="nota-ed">' + esc(RESTR[UI.herramienta.slice(2)].ayuda) + (ED.selRestr.length ? ' · elegidos ' + ED.selRestr.length : '') + '</span>';
    if (UI.herramienta === 'poligono') h += '<label class="mini">Lados <input type="number" id="edLados" min="3" max="64" value="' + ED.lados + '"></label>';
    h += '<label class="mini" title="Imán a la rejilla"><input type="checkbox" id="edIman"' + (UI.rejilla ? ' checked' : '') + '> Imán <input type="number" id="edPaso" min="0.01" step="0.5" value="' + UI.paso + '"> mm</label>';
    h += '<button id="edMirar" title="Mirar el plano de frente">⊡ De frente</button>';
    h += '<button id="edMC" title="Abrir este boceto en MUEBLECAD 2D: cotas, recortar, desfase, empalme, DXF…">▱ MUEBLECAD</button>';
  } else if (te === 'mover') {
    h += '<span class="grupo-ed"><button data-tc="translate" class="' + (ED.modoTc === 'translate' ? 'activo' : '') + '" title="Mover (G)">✥ Mover</button><button data-tc="rotate" class="' + (ED.modoTc === 'rotate' ? 'activo' : '') + '" title="Girar (R)">⟲ Girar</button></span>';
  } else if (te === 'jaula') {
    h += '<span class="grupo-ed"><button data-mj="vertices" class="' + (ED.modoJaula !== 'caras' ? 'activo' : '') + '" title="Elegir y mover vértices">• Vértices</button><button data-mj="caras" class="' + (ED.modoJaula === 'caras' ? 'activo' : '') + '" title="Elegir caras para extruirlas (sacar patas, brazos, asas…)">▣ Caras</button></span>';
    if (ED.modoJaula === 'caras') h += '<span class="nota-ed">Clic en el punto de una cara · Mayús+clic: varias</span><label class="mini">Distancia <input type="number" id="edDistJ" step="1" value="' + (ED.distJ || 15) + '"> mm</label><button id="edExtruirJ" class="primario"' + ((UI.carasJ || []).length ? '' : ' disabled') + '>⬆ Extruir caras</button>';
    else h += '<span class="nota-ed">Clic: elegir vértice · Mayús+clic: varios · Ctrl+A: todos · arrastra las flechas para mover</span>';
  } else if (te === 'puntos') {
    h += '<span class="nota-ed">Clic: elegir punto · flechas: moverlo · doble clic en la curva: añadir punto · Supr: borrar</span>';
  } else if (te === 'sdf') {
    h += '<span class="nota-ed">Clic en un punto: elegir el elemento · flechas: moverlo</span>';
  } else if (te === 'aristas') {
    h += '<span class="nota-ed">Pincha las aristas para elegirlas o quitarlas (' + (o.todas ? 'todas' : o.aristas.length) + ' elegidas)</span>';
  } else if (te === 'caras') {
    h += '<span class="nota-ed">Pincha las caras que se quitan (' + o.caras.length + ' elegidas)</span>';
  }
  h += '<button id="edTerminar" class="primario" title="Terminar la edición (Esc)">✓ Terminar</button>';
  b.innerHTML = h;
  b.querySelectorAll('[data-herr]').forEach(x => x.onclick = () => { if (ED.dibujo) terminarDibujo(); UI.herramienta = x.dataset.herr; ED.selRestr = []; construirEdicion(); });
  b.querySelectorAll('[data-tc]').forEach(x => x.onclick = () => { ED.modoTc = x.dataset.tc; construirEdicion(); });
  b.querySelectorAll('[data-mj]').forEach(x => x.onclick = () => { ED.modoJaula = x.dataset.mj; UI.puntos = []; construirEdicion(); });
  const dj = $('#edDistJ'); if (dj) dj.onchange = () => { ED.distJ = +dj.value || 15; };
  const xj = $('#edExtruirJ'); if (xj) xj.onclick = () => extruirCarasJaula(o);
  const l = $('#edLados'); if (l) l.onchange = () => { ED.lados = clamp(parseInt(l.value, 10) || 6, 3, 64); };
  const im = $('#edIman'); if (im) im.onchange = () => { UI.rejilla = im.checked; lsSet('mol3d_iman', UI.rejilla ? '1' : '0'); };
  const pa = $('#edPaso'); if (pa) pa.onchange = () => { UI.paso = Math.max(0.01, parseFloat(pa.value) || 1); lsSet('mol3d_paso', UI.paso); };
  const mi = $('#edMirar'); if (mi) mi.onclick = () => camara('normal', marcoBoceto(o));
  const mc = $('#edMC'); if (mc) mc.onclick = () => editarEnMueblecad(o);
  $('#edTerminar').onclick = () => salirEdicion();
}

/* ----- eventos del ratón ----- */
// imán a los puntos que ya hay en el boceto (para unir curvas exactamente), excepto los que se están moviendo
function imanBoceto(ev, o, fr, q) {
  const lista = [];
  o.curvas.forEach((c, ci) => c.pts.forEach((p, pi) => {
    if (ED.arrastre && ED.arrastre.ci === ci && ED.arrastre.pi === pi) return;
    if (ED.dibujo && ED.dibujo.ci === ci && (pi === c.pts.length - 1 || !['polilinea', 'spline', 'nurbs'].includes(ED.dibujo.tipo))) return;
    lista.push(p);
  }));
  const i = masCercano(ev, lista.map(p => a3d(fr, p)), 9);
  return i >= 0 ? lista[i].slice() : q;
}
function iman(p) { if (!UI.rejilla) return [+p[0].toFixed(4), +p[1].toFixed(4)]; const s = UI.paso; return [Math.round(p[0] / s) * s, Math.round(p[1] / s) * s].map(v => +v.toFixed(4)); }
function iniciarEventosVista(cv) {
  cv.addEventListener('pointerdown', ev => abajoVista(ev), true);
  cv.addEventListener('pointermove', ev => movimientoVista(ev));
  window.addEventListener('pointerup', ev => arribaVista(ev));
  cv.addEventListener('dblclick', ev => dobleClicVista(ev));
  cv.addEventListener('contextmenu', ev => { if (ED.dibujo) { ev.preventDefault(); terminarDibujo(); } });
  G.tc.addEventListener('mouseDown', () => { ED.tcArrastrando = true; inicioGizmo(); });
  G.tc.addEventListener('objectChange', () => cambioGizmo());
  G.tc.addEventListener('mouseUp', () => { ED.tcArrastrando = false; guardarPaso(); pintarPropiedades(); pintarHistorial(); });
}
function abajoVista(ev) {
  ED.abajo = { x: ev.clientX, y: ev.clientY, b: ev.button };
  if (ev.button !== 0) return;
  const o = UI.edita && opPorId(UI.edita);
  if (!o) return;
  const te = tipoEdicion(o);
  if (te === 'boceto' && UI.herramienta === 'sel') {
    const fr = marcoBoceto(o);
    // primero los puntos de la curva elegida, luego los de las demás
    const lista = [];
    o.curvas.forEach((c, ci) => c.pts.forEach((p, pi) => lista.push({ ci, pi, p3: a3d(fr, p), pref: ci === UI.curva ? 0 : 1 })));
    lista.sort((a, b) => a.pref - b.pref);
    const i = masCercano(ev, lista.map(x => x.p3), 10);
    if (i >= 0) {
      UI.curva = lista[i].ci; UI.punto = lista[i].pi; UI.restr = -1;
      ED.arrastre = { tipo: 'boceto', ci: UI.curva, pi: UI.punto, movido: false };
      ev.stopImmediatePropagation(); G.ctl.enabled = false;
      construirEdicion(); pintarPropiedades();
    }
  }
}
function movimientoVista(ev) {
  const o = UI.edita && opPorId(UI.edita);
  if (!o) { return; }
  const te = tipoEdicion(o);
  if (te !== 'boceto') return;
  const fr = marcoBoceto(o);
  const p = puntoEnPlano(ev, fr); if (!p) return;
  const q = imanBoceto(ev, o, fr, iman(p));
  pintarCoordenadas(q);
  if (ED.arrastre && ED.arrastre.tipo === 'boceto') {
    const c = o.curvas[ED.arrastre.ci]; if (!c) return;
    const ant = c.pts[ED.arrastre.pi];
    if (ant[0] === q[0] && ant[1] === q[1]) return;
    // el centro del círculo arrastra también el punto del radio
    if (c.tipo === 'circulo' && ED.arrastre.pi === 0) { const d = [q[0] - ant[0], q[1] - ant[1]]; c.pts[1] = [c.pts[1][0] + d[0], c.pts[1][1] + d[1]]; }
    c.pts[ED.arrastre.pi] = q; ED.arrastre.movido = true;
    if (o.expr) { const b = 'curvas.' + ED.arrastre.ci + '.pts.' + ED.arrastre.pi + '.'; delete o.expr[b + '0']; delete o.expr[b + '1']; }
    cambioVivo();
  } else if (ED.dibujo) {
    actualizarDibujo(q); cambioVivo();
  }
}
function arribaVista(ev) {
  const ab = ED.abajo; ED.abajo = null;
  if (ED.arrastre) {
    const mov = ED.arrastre.movido; ED.arrastre = null; G.ctl.enabled = true;
    if (mov) { guardarPaso(); actualizarTodo(); }
    return;
  }
  if (!ab || ev.target !== G.renderer.domElement) return;
  if (Math.hypot(ev.clientX - ab.x, ev.clientY - ab.y) > 4 || ab.b !== 0) return; // era un giro de cámara
  if (ED.tcClic) { ED.tcClic = false; return; }
  clicVista(ev);
}
function clicVista(ev) {
  if (UI.herramientaGlobal && HERR_GLOBALES[UI.herramientaGlobal]) { HERR_GLOBALES[UI.herramientaGlobal](ev); return; }
  const o = UI.edita && opPorId(UI.edita);
  if (!o) { // sin edición: elegir cuerpo
    const id = cuerpoBajoRaton(ev);
    UI.cuerpoSel = id;
    if (id) UI.sel = opsDeCuerpo(id).pop() || id;
    actualizarTodo();
    return;
  }
  const te = tipoEdicion(o);
  if (te === 'boceto') clicBoceto(ev, o);
  else if (te === 'puntos') {
    const i = masCercano(ev, o.pts, 12);
    if (G.tc.dragging) return;
    UI.punto = i; construirEdicion(); pintarPropiedades();
  } else if (te === 'jaula' && ED.modoJaula === 'caras') {
    const j = jaulaMovida(o), i = masCercano(ev, j.F.map(f => centroCara(j.V, f)), 14);
    UI.carasJ = UI.carasJ || [];
    if (i < 0) { if (!ev.shiftKey) UI.carasJ = []; }
    else if (ev.shiftKey) UI.carasJ = UI.carasJ.includes(i) ? UI.carasJ.filter(x => x !== i) : UI.carasJ.concat(i);
    else UI.carasJ = [i];
    construirEdicion();
  } else if (te === 'jaula') {
    const j = jaulaMovida(o), i = masCercano(ev, j.V, 10);
    if (i < 0) { if (!ev.shiftKey) UI.puntos = []; }
    else if (ev.shiftKey) UI.puntos = UI.puntos.includes(i) ? UI.puntos.filter(x => x !== i) : UI.puntos.concat(i);
    else UI.puntos = [i];
    construirEdicion(); pintarPropiedades();
  } else if (te === 'sdf') {
    const ps = puntosSdf(o), i = masCercano(ev, ps.map(x => x.p), 12);
    if (i >= 0) { UI.elemento = ps[i].i; ED.claveSdf = ps[i].k; }
    else { const c = cuerpoBajoRaton(ev); if (!c) UI.elemento = -1; }
    construirEdicion(); pintarPropiedades();
  } else if (te === 'aristas') {
    if (!ED.aristasCache) return;
    const m = posRaton(ev); let mejor = null, dm = 9;
    ED.aristasCache.lista.forEach(a => { const d = distPantallaPolilinea(m, a.pts).d; if (d < dm) { dm = d; mejor = a; } });
    if (!mejor) return;
    const cj = ED.aristasCache.cj;
    if (o.todas) { o.todas = false; o.aristas = ED.aristasCache.lista.map(a => guardarPto(a.medio, cj)); }
    const tol = Math.max(0.05, ED.aristasCache.diag * 0.03);
    const k = o.aristas.findIndex(g => distPuntoPolilinea(ptoGuardado(g), mejor.pts) <= tol || (g.r && distPuntoPolilinea(desdeRel(g.r, cj), mejor.pts) <= tol));
    if (k >= 0) o.aristas.splice(k, 1); else o.aristas.push(guardarPto(mejor.medio, cj));
    guardarPaso(); actualizarTodo();
  } else if (te === 'caras') {
    if (!ED.carasCache) return;
    const hit = rayoDe(ev).intersectObject(ED.carasCache.pick, false)[0];
    if (!hit) return;
    const t3 = hit.faceIndex * 3, gi = ED.carasCache.m.grupos.findIndex(g => t3 >= g.inicio && t3 < g.inicio + g.cuenta);
    const f = ED.carasCache.caras[gi]; if (!f) return;
    const diag = ED.carasCache.diag;
    const k = o.caras.findIndex(g => buscarCara([f], g, diag * 0.01, ED.carasCache.cj) === 0);
    if (k >= 0) o.caras.splice(k, 1); else o.caras.push(guardarPto(f.centro, ED.carasCache.cj));
    guardarPaso(); actualizarTodo();
  }
}
function opsDeCuerpo(id) { return D.operaciones.slice(0, finActivo()).filter(o => o.id === id || o.objetivo === id || o.cuerpo === id).map(o => o.id); }

/* ----- boceto: herramientas de dibujo ----- */
function clicBoceto(ev, o) {
  const fr = marcoBoceto(o), p0 = puntoEnPlano(ev, fr); if (!p0) return;
  const q = imanBoceto(ev, o, fr, iman(p0));
  const h = UI.herramienta;
  if (h.startsWith('r:')) { clicRestriccion(ev, o); return; }
  if (h === 'texto') { dialogoTexto(o, q); return; }
  if (h === 'sel') {
    // ¿clic en la etiqueta de una restricción?
    if (ED.etiquetas && ED.etiquetas.length) { const k = masCercano(ev, ED.etiquetas.map(e => e.p), 14); if (k >= 0) { UI.restr = ED.etiquetas[k].i; UI.curva = -1; UI.punto = -1; construirEscena(); pintarPropiedades(); return; } }
    UI.restr = -1;
    // ¿clic sobre una curva?
    const m = posRaton(ev); let mejor = -1, dm = 8;
    const res = CACHE.res[o.id];
    (res && res.guia ? res.guia.curvas : []).forEach((c, i) => { const d = distPantallaPolilinea(m, c.pts3).d; if (d < dm) { dm = d; mejor = i; } });
    UI.curva = mejor; UI.punto = -1;
    construirEscena(); pintarPropiedades();
    return;
  }
  if (!ED.dibujo) {
    let c;
    if (h === 'polilinea' || h === 'spline' || h === 'nurbs') c = { tipo: h, pts: [q, q], cerrada: false };
    if (h === 'nurbs') { c.pesos = [1, 1]; c.grado = 3; }
    if (h === 'arco') c = { tipo: 'arco', pts: [q, q, q] };
    if (h === 'circulo') c = { tipo: 'circulo', pts: [q, q] };
    if (h === 'rectangulo') c = { tipo: 'polilinea', pts: [q, q, q, q], cerrada: true, rect: true };
    if (h === 'poligono') c = { tipo: 'polilinea', pts: poligonoRegular(q, q, ED.lados), cerrada: true, pol: true };
    o.curvas.push(c);
    ED.dibujo = { ci: o.curvas.length - 1, tipo: h, fase: 1, centro: q };
    UI.curva = ED.dibujo.ci; UI.punto = -1;
    cambioVivo();
    return;
  }
  const c = o.curvas[ED.dibujo.ci], d = ED.dibujo;
  if (h === 'polilinea' || h === 'spline' || h === 'nurbs') {
    const fijos = c.pts.length - 1;
    // clic sobre el primer punto: cerrar
    if (fijos >= 2 && masCercano(ev, [a3d(fr, c.pts[0])], 10) === 0) { c.pts.pop(); if (c.pesos) c.pesos.pop(); c.cerrada = true; terminarDibujo(); return; }
    c.pts[c.pts.length - 1] = q; c.pts.push(q); if (c.pesos) c.pesos.push(1);
    cambioVivo();
  } else if (h === 'arco') {
    if (d.fase === 1) { c.pts[2] = q; c.pts[1] = q; d.fase = 2; }
    else { c.pts[1] = q; terminarDibujo(); }
  } else { actualizarDibujo(q); terminarDibujo(); }
}
function poligonoRegular(c, v, n) {
  const r = Math.hypot(v[0] - c[0], v[1] - c[1]), a0 = Math.atan2(v[1] - c[1], v[0] - c[0]);
  return Array.from({ length: n }, (_, i) => { const a = a0 + i / n * Math.PI * 2; return [+(c[0] + r * Math.cos(a)).toFixed(4), +(c[1] + r * Math.sin(a)).toFixed(4)]; });
}
function actualizarDibujo(q) {
  const o = opPorId(UI.edita), d = ED.dibujo; if (!o || !d) return;
  const c = o.curvas[d.ci]; if (!c) return;
  if (d.tipo === 'polilinea' || d.tipo === 'spline' || d.tipo === 'nurbs') c.pts[c.pts.length - 1] = q;
  else if (d.tipo === 'arco') {
    if (d.fase === 1) { c.pts[2] = q; c.pts[1] = [(c.pts[0][0] + q[0]) / 2 + (q[1] - c.pts[0][1]) * 0.25, (c.pts[0][1] + q[1]) / 2 - (q[0] - c.pts[0][0]) * 0.25]; }
    else c.pts[1] = q;
  } else if (d.tipo === 'circulo') c.pts[1] = q;
  else if (d.tipo === 'rectangulo') { const a = c.pts[0]; c.pts = [a, [q[0], a[1]], q, [a[0], q[1]]]; }
  else if (d.tipo === 'poligono') c.pts = poligonoRegular(d.centro, q, ED.lados);
}
function terminarDibujo() {
  const o = opPorId(UI.edita), d = ED.dibujo; ED.dibujo = null;
  if (!o || !d) return;
  const c = o.curvas[d.ci];
  if (c && (d.tipo === 'polilinea' || d.tipo === 'spline' || d.tipo === 'nurbs')) {
    if (!c.cerrada) { c.pts.pop(); if (c.pesos) c.pesos.pop(); }
    // quita los puntos repetidos del doble clic
    const r = [], w = [], sv = [];
    c.pts.forEach((p, i) => { if (!r.length || Math.hypot(p[0] - r[r.length - 1][0], p[1] - r[r.length - 1][1]) > 1e-6) { r.push(p); if (c.pesos) w.push(c.pesos[i] || 1); if (c.suaves) sv.push(!!c.suaves[i]); } });
    c.pts = r; if (c.pesos) c.pesos = w; if (c.suaves) c.suaves = sv;
  }
  const minimo = c ? (CURVAS[c.tipo] || {}).min || 2 : 2;
  const valido = c && c.pts.length >= minimo && !(c.tipo === 'circulo' && Math.hypot(c.pts[1][0] - c.pts[0][0], c.pts[1][1] - c.pts[0][1]) < 1e-6)
    && !(c.rect && Math.abs(areaPoligono(c.pts)) < 1e-9);
  if (!valido) { o.curvas.splice(d.ci, 1); UI.curva = -1; }
  if (c) { delete c.rect; delete c.pol; }
  guardarPaso(); actualizarTodo();
}
function dobleClicVista(ev) {
  const o = UI.edita && opPorId(UI.edita); if (!o) { // sin edición: doble clic en un cuerpo edita su operación
    const id = cuerpoBajoRaton(ev); if (id && TIPOS[opPorId(id) ? opPorId(id).tipo : ''] && TIPOS[opPorId(id).tipo].edita) entrarEdicion(id);
    return;
  }
  const te = tipoEdicion(o);
  if (te === 'boceto') {
    if (ED.dibujo) { terminarDibujo(); return; }
    if (UI.herramienta !== 'sel') return;
    const fr = marcoBoceto(o), p0 = puntoEnPlano(ev, fr); if (!p0) return;
    insertarPunto(ev, o.curvas, c => c.pts.map(p => a3d(fr, p)), iman(p0));
  } else if (te === 'puntos') {
    const ray = rayoDe(ev), m = posRaton(ev);
    const r = distPantallaPolilinea(m, o.cerrada ? o.pts.concat([o.pts[0]]) : o.pts);
    if (r.d > 12) return;
    const a = o.pts[r.seg], b = o.pts[(r.seg + 1) % o.pts.length];
    o.pts.splice(r.seg + 1, 0, v3.esc(v3.sum(a, b), 0.5).map(v => +v.toFixed(3)));
    UI.punto = r.seg + 1; guardarPaso(); actualizarTodo();
  }
}
function insertarPunto(ev, curvas, ctrl3d, q) {
  const m = posRaton(ev);
  let mejor = null;
  curvas.forEach((c, ci) => {
    if (!['polilinea', 'spline', 'nurbs'].includes(c.tipo)) return;
    const P = ctrl3d(c), cerr = esCerrada(c);
    const r = distPantallaPolilinea(m, cerr ? P.concat([P[0]]) : P);
    // para la spline y la NURBS se mira también la curva dibujada
    if (!mejor || r.d < mejor.d) mejor = { ci, seg: r.seg, d: r.d };
  });
  if (!mejor || mejor.d > 25) return;
  const c = curvas[mejor.ci];
  c.pts.splice(mejor.seg + 1, 0, q);
  if (c.pesos) c.pesos.splice(mejor.seg + 1, 0, 1);
  if (c.combas) c.combas.splice(mejor.seg + 1, 0, 0);
  delete c.nudos;
  if (curvas === (opPorId(UI.edita) || {}).curvas) { quitarExprCurvas(opPorId(UI.edita), mejor.ci, false); quitarRestrCurvas(opPorId(UI.edita), mejor.ci, false); }
  if (c.suaves) c.suaves.splice(mejor.seg + 1, 0, c.tipo === 'polilinea' && !!(c.suaves[mejor.seg] && c.suaves[(mejor.seg + 2) % c.suaves.length]));
  UI.curva = mejor.ci; UI.punto = mejor.seg + 1;
  guardarPaso(); actualizarTodo();
}
function pintarCoordenadas(q) {
  const e = $('#coord'); if (e) e.textContent = 'u ' + fmt(q[0], 2) + '   v ' + fmt(q[1], 2) + ' mm';
}

/* ----- gizmo (TransformControls) ----- */
function inicioGizmo() {
  const o = UI.edita && opPorId(UI.edita); if (!o) return;
  ED.inicioTc = { pos: ED.ayudante.position.clone(), mov: clonar(o.mov || {}), op: clonar(o) };
}
function cambioGizmo() {
  const o = UI.edita && opPorId(UI.edita); if (!o || !ED.inicioTc) return;
  const p = ED.ayudante.position, te = tipoEdicion(o);
  const r3 = v => +v.toFixed(3);
  if (te === 'puntos' && UI.punto >= 0) o.pts[UI.punto] = [r3(p.x), r3(p.y), r3(p.z)];
  else if (te === 'jaula') {
    const d = [p.x - ED.inicioTc.pos.x, p.y - ED.inicioTc.pos.y, p.z - ED.inicioTc.pos.z];
    const base = topologiaJaula(o, false).V, sim = o.simetria ? simetricos(base) : null;
    const mov = clonar(ED.inicioTc.mov);
    const suma = (i, dd) => { const a = mov[i] || [0, 0, 0]; mov[i] = [r3(a[0] + dd[0]), r3(a[1] + dd[1]), r3(a[2] + dd[2])]; };
    UI.puntos.forEach(i => {
      // un vértice en el plano de simetría no se sale de él
      const enMedio = sim && Math.abs(base[i][0]) < 1e-6;
      suma(i, enMedio ? [0, d[1], d[2]] : d);
      if (sim && sim[i] >= 0 && !UI.puntos.includes(sim[i])) suma(sim[i], [-d[0], d[1], d[2]]);
    });
    for (const k in mov) if (!mov[k][0] && !mov[k][1] && !mov[k][2]) delete mov[k];
    o.mov = mov;
  } else if (te === 'sdf' && UI.elemento >= 0) {
    const e = o.elementos[UI.elemento]; const k = ED.claveSdf || 'c';
    if (k === 'c' && e.tipo === 'capsula') { const d = v3.res([p.x, p.y, p.z], e.c); e.c2 = v3.sum(e.c2, d).map(r3); } // la cápsula entera se mueve con su primer punto
    e[k] = [r3(p.x), r3(p.y), r3(p.z)];
  } else if (te === 'mover') {
    const rot = [grados(ED.ayudante.rotation.x), grados(ED.ayudante.rotation.y), grados(ED.ayudante.rotation.z)].map(v => +v.toFixed(2));
    if (o.tipo === 'transformar') { o.mover = v3.res([p.x, p.y, p.z], o.centro).map(r3); o.rotar = rot; }
    else { o.pos = [r3(p.x), r3(p.y), r3(p.z)]; o.rot = rot; }
  }
  cambioVivo();
}

/* ----- teclado ----- */
function teclaVista(ev) {
  const enCampo = /INPUT|SELECT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName);
  if ((ev.ctrlKey || ev.metaKey) && !enCampo) {
    if (ev.key.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? rehacer() : deshacer(); return; }
    if (ev.key.toLowerCase() === 'y') { ev.preventDefault(); rehacer(); return; }
    if (ev.key.toLowerCase() === 's') { ev.preventDefault(); guardarProyecto(); return; }
    if (ev.key.toLowerCase() === 'a') {
      const o = UI.edita && opPorId(UI.edita);
      if (o && tipoEdicion(o) === 'jaula') { ev.preventDefault(); if (ED.modoJaula === 'caras') UI.carasJ = jaulaMovida(o).F.map((_, i) => i); else UI.puntos = jaulaMovida(o).V.map((_, i) => i); construirEdicion(); }
      return;
    }
  }
  if (enCampo) return;
  const o = UI.edita && opPorId(UI.edita), te = tipoEdicion(o);
  if (ev.key === 'Escape') {
    if (REPRO.activo) { pararReproduccion(); return; }
    if (UI.herramientaGlobal) { UI.herramientaGlobal = null; MED.p = []; $('#barraEdicion').classList.add('oculto'); construirEscena(); return; }
    if (ED.dibujo) terminarDibujo();
    else if (o) salirEdicion();
    return;
  }
  if (ev.key === 'Enter' && ED.dibujo) { terminarDibujo(); return; }
  if ((ev.key === 'Delete' || ev.key === 'Backspace') && o) {
    ev.preventDefault();
    if (te === 'boceto' && UI.restr >= 0 && o.restr && o.restr[UI.restr]) { o.restr.splice(UI.restr, 1); UI.restr = -1; guardarPaso(); actualizarTodo(); }
    else if (te === 'boceto' && UI.curva >= 0) {
      const c = o.curvas[UI.curva];
      const min = (CURVAS[c.tipo] || {}).min || 2;
      if (UI.punto >= 0 && c.pts.length > min && c.tipo !== 'circulo' && c.tipo !== 'arco') { c.pts.splice(UI.punto, 1); if (c.pesos) c.pesos.splice(UI.punto, 1); if (c.suaves) c.suaves.splice(UI.punto, 1); if (c.combas) c.combas.splice(UI.punto, 1); delete c.nudos; quitarExprCurvas(o, UI.curva, false); quitarRestrCurvas(o, UI.curva, false); UI.punto = Math.min(UI.punto, c.pts.length - 1); }
      else { o.curvas.splice(UI.curva, 1); quitarExprCurvas(o, UI.curva, true); quitarRestrCurvas(o, UI.curva, true); UI.curva = -1; UI.punto = -1; }
      guardarPaso(); actualizarTodo();
    } else if (te === 'puntos' && UI.punto >= 0 && o.pts.length > 2) { o.pts.splice(UI.punto, 1); UI.punto = -1; guardarPaso(); actualizarTodo(); }
    else if (te === 'sdf' && UI.elemento >= 0 && o.elementos.length > 1) { o.elementos.splice(UI.elemento, 1); UI.elemento = -1; guardarPaso(); actualizarTodo(); }
    return;
  }
  if (te === 'boceto') {
    const k = { v: 'sel', l: 'polilinea', s: 'spline', n: 'nurbs', a: 'arco', c: 'circulo', r: 'rectangulo', p: 'poligono', t: 'texto' }[ev.key.toLowerCase()];
    if (k) { if (ED.dibujo) terminarDibujo(); UI.herramienta = k; construirEdicion(); return; }
  }
  if (te === 'mover') {
    if (ev.key.toLowerCase() === 'g') { ED.modoTc = 'translate'; construirEdicion(); return; }
    if (ev.key.toLowerCase() === 'r') { ED.modoTc = 'rotate'; construirEdicion(); return; }
  }
  if (ev.key.toLowerCase() === 'f') camara('encuadrar');
}

function extruirCarasJaula(o) {
  const caras = (UI.carasJ || []).slice(); if (!caras.length) return;
  if (o.simetria) {
    // también la cara simétrica (respecto a X = 0, en la forma sin mover)
    const t = topologiaJaula(o, false), cs = t.F.map(f => centroCara(t.V, f));
    caras.slice().forEach(fi => { const c = cs[fi]; if (Math.abs(c[0]) < 1e-6) return; const k = cs.findIndex(q => Math.abs(q[0] + c[0]) < 1e-4 && Math.abs(q[1] - c[1]) < 1e-4 && Math.abs(q[2] - c[2]) < 1e-4); if (k >= 0 && !caras.includes(k)) caras.push(k); });
  }
  o.extrusiones = (o.extrusiones || []).concat([{ caras, dist: ED.distJ || 15 }]);
  guardarPaso(); actualizarTodo();
  aviso('Caras extruidas (' + caras.length + '). Ahora puedes mover los vértices nuevos en «• Vértices»');
}
