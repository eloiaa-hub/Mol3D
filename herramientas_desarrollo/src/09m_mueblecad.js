
/* ===================== MUEBLECAD 2D DENTRO DE MOL3D =====================
   La copia de MUEBLECAD (assets/mueblecad/mueblecad.html + mol3d-puente.js) sirve para:
   1. editar un boceto con todas sus herramientas (cotas, recortar, desfase, empalme…), en una ventana encima;
   2. sacar el plano: alzado, planta y perfil con aristas vistas y ocultas (HLR de OpenCascade);
   y Mol3D escribe el DXF de una sección o de una cara para la Suite CNC. */
const MC_URL = 'assets/mueblecad/mueblecad.html';
const MCV = { marco: null, op: null, ventanaPlano: null, paquete: null };
function firmaCurvas(curvas) { let h = 5381; const s = JSON.stringify(curvas); for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }

/* ----- 1. editar el boceto en MUEBLECAD ----- */
function editarEnMueblecad(o) {
  if (!o || o.tipo !== 'boceto') return;
  if (ED.dibujo) terminarDibujo();
  cerrarMueblecad();
  MCV.op = o.id;
  const m = document.createElement('div'); m.className = 'mc-ventana'; m.id = 'mcVentana';
  m.innerHTML = '<div class="mc-carga">Abriendo MUEBLECAD 2D…</div><iframe src="' + MC_URL + '?modo=mol3d&v=' + VERSION + '" title="MUEBLECAD 2D"></iframe>';
  document.body.appendChild(m);
  MCV.marco = m.querySelector('iframe');
}
function cerrarMueblecad() { const m = $('#mcVentana'); if (m) m.remove(); MCV.marco = null; MCV.op = null; }
function datosParaMueblecad(o) {
  const res = CACHE.res[o.id], fr = marcoBoceto(o);
  const curvas = o.curvas.map((c, i) => {
    const x = clonar(c);
    const g = res && res.guia && res.guia.curvas[i];
    if (c.tipo === 'nurbs' && c.cerrada && g && g.pts3.length) x.muestra = g.pts3.filter((_, k) => k % Math.max(1, Math.floor(g.pts3.length / 48)) === 0).map(q => a2d(fr, q).map(v => +v.toFixed(4)));
    return x;
  });
  const vale = o.mc && o.mc.firma === firmaCurvas(o.curvas);
  return { tipo: 'mol3d-boceto', nombre: o.nombre, plano: (PLANOS[o.plano.base] || PLANOS.XY).nombre, curvas, mc: vale ? o.mc.doc : null,
    aviso: o.mc && !vale ? 'El boceto se cambió en Mol3D: se abre con sus curvas (las cotas de la vez anterior no se conservan)' : null };
}
if (ENTORNO === 'pagina') window.addEventListener('message', ev => {
  const d = ev.data; if (!d || typeof d !== 'object' || !d.tipo) return;
  if (MCV.marco && ev.source === MCV.marco.contentWindow) {
    const o = opPorId(MCV.op);
    if (d.tipo === 'mol3d-listo') { const c = $('#mcVentana .mc-carga'); if (c) c.remove(); if (o) MCV.marco.contentWindow.postMessage(datosParaMueblecad(o), '*'); }
    else if (d.tipo === 'mol3d-cancelar') cerrarMueblecad();
    else if (d.tipo === 'mol3d-resultado' && o) {
      o.curvas = (d.curvas || []).filter(c => c && Array.isArray(c.pts) && c.pts.length >= 2);
      o.mc = { doc: d.mc, firma: firmaCurvas(o.curvas) };
      if (o.expr) quitarExprCurvas(o, 0, true);
      if (o.restr && o.restr.length) { o.restr = []; aviso('Las restricciones de Mol3D se quitan al volver de MUEBLECAD (usa allí sus cotas)'); }
      cerrarMueblecad(); UI.curva = -1; UI.punto = -1;
      guardarPaso(); actualizarTodo();
      aviso('Boceto actualizado desde MUEBLECAD (' + o.curvas.length + ' curva' + (o.curvas.length === 1 ? '' : 's') + ')');
    }
  } else if (MCV.ventanaPlano && ev.source === MCV.ventanaPlano && d.tipo === 'mueblecad-listo' && MCV.paquete) {
    MCV.ventanaPlano.postMessage({ tipo: 'boceto-mueble-envio', paquete: MCV.paquete }, '*');
  }
});

/* ----- 2. plano: vistas con aristas vistas y ocultas ----- */
const VISTAS_PLANO = {
  alzado: { nombre: 'Alzado', n: [0, -1, 0], x: [1, 0, 0] },
  planta: { nombre: 'Planta', n: [0, 0, 1], x: [1, 0, 0] },
  perfil: { nombre: 'Perfil izquierdo', n: [-1, 0, 0], x: [0, -1, 0] },
};
function lineasCompuesto(s, flecha) {
  if (!s || (s.IsNull && s.IsNull())) return [];
  try { K.oc.BRepLib.BuildCurves3d(s); } catch (e) { /* ya tenían curva 3D */ }
  return unicas(explorar(s, 'TopAbs_EDGE')).map(e => { try { return puntosArista(K.oc.TopoDS.Edge(e), flecha).map(p => [+p[0].toFixed(3), +p[1].toFixed(3)]); } catch (x) { return []; } }).filter(l => l.length >= 2);
}
function vistasHLR(formas) {
  const oc = K.oc, r = {};
  const diag = Math.max(...formas.map(f => cajaB(f).diag));
  const fl = clamp(diag * 0.0015, 0.01, 0.5);
  for (const k in VISTAS_PLANO) {
    const v = VISTAS_PLANO[k];
    const algo = new oc.HLRBRep_Algo();
    formas.forEach(f => algo.Add(f, 0));
    algo.Projector(new oc.HLRAlgo_Projector(new oc.gp_Ax2(gpP([0, 0, 0]), gpD(v.n), gpD(v.x))));
    algo.Update(); algo.Hide();
    const h = new oc.HLRBRep_HLRToShape(algo);
    const vis = [].concat(lineasCompuesto(h.VCompound(), fl), lineasCompuesto(h.OutLineVCompound(), fl));
    const ocu = [].concat(lineasCompuesto(h.HCompound(), fl), lineasCompuesto(h.OutLineHCompound(), fl));
    // MUEBLECAD espera tramos de 2 puntos (como los manda Boceto a Render 3D)
    const tramos = L => { const o = []; L.forEach(l => { for (let i = 0; i < l.length - 1; i++) if (Math.hypot(l[i + 1][0] - l[i][0], l[i + 1][1] - l[i][1]) > 1e-4) o.push([l[i], l[i + 1]]); }); return o; };
    r[k] = { nombre: v.nombre, vis: tramos(vis), ocu: tramos(ocu) };
    h.delete(); algo.delete();
  }
  return r;
}
async function planoEnMueblecad() {
  const cs = cuerposVisibles(), b = cs.filter(c => c.tipo === 'brep');
  if (!b.length) { aviso('El plano se hace con sólidos exactos y no hay ninguno visible'); return; }
  // la ventana se abre ya (el navegador solo deja abrirla justo al hacer clic); el plano se le manda al terminar las vistas
  let abierta = false;
  try { abierta = MCV.ventanaPlano && !MCV.ventanaPlano.closed; } catch (e) { abierta = false; }
  if (!abierta) {
    MCV.paquete = null;
    MCV.ventanaPlano = window.open(MC_URL + '?desde=boceto', 'mol3d_mueblecad');
    if (!MCV.ventanaPlano) { aviso('El navegador ha bloqueado la ventana: permite las ventanas emergentes para este archivo'); return; }
  }
  aviso('Calculando las vistas…', 8000);
  let vistas;
  try { await esperarRegen(); vistas = await llamarMotor('vistas', b.map(c => c.forma)); }
  catch (e) { aviso('No se han podido calcular las vistas: ' + esc(textoError(e))); if (!abierta) try { MCV.ventanaPlano.close(); } catch (x) { /* nada */ } return; }
  MCV.paquete = { tipo: 'boceto-mueble', app: 'Mol3D', nombre: D.nombre, proyecto: 'mol3d-' + nombreArchivo(D.nombre), vistas, piezas: [], compras: [] };
  try { MCV.ventanaPlano.postMessage({ tipo: 'boceto-mueble-envio', paquete: MCV.paquete }, '*'); if (abierta) MCV.ventanaPlano.focus(); } catch (e) { /* aún cargando: lo pide ella al estar lista */ }
  aviso((abierta ? 'Plano reenviado a MUEBLECAD 2D' : 'Abriendo el plano en MUEBLECAD 2D') + (b.length < cs.length ? ' (las mallas no salen en el plano)' : ''), 4000);
}

/* ----- 3. sección o cara a DXF ----- */
// entidades 2D de una arista en el marco fr: recta, arco, círculo o polilínea
function entidadArista(edge, fr, flecha) {
  const oc = K.oc, ad = new oc.BRepAdaptor_Curve(edge);
  const tipo = ad.GetType(), T = oc.GeomAbs_CurveType;
  const f = ad.FirstParameter(), l = ad.LastParameter();
  try {
    if (tipo === T.GeomAbs_Line) {
      const a = ad.Value(f), b = ad.Value(l);
      return { t: 'L', a: a2d(fr, [a.X(), a.Y(), a.Z()]), b: a2d(fr, [b.X(), b.Y(), b.Z()]) };
    }
    if (tipo === T.GeomAbs_Circle) {
      const ci = ad.Circle(), pos = ci.Position(), c = ci.Location(), N = pos.Direction(), X = pos.XDirection();
      const n = [N.X(), N.Y(), N.Z()];
      if (Math.abs(Math.abs(v3.dot(n, fr.n)) - 1) < 1e-6) {
        const c2 = a2d(fr, [c.X(), c.Y(), c.Z()]), x2 = [v3.dot([X.X(), X.Y(), X.Z()], fr.x), v3.dot([X.X(), X.Y(), X.Z()], fr.y)];
        const a0 = Math.atan2(x2[1], x2[0]), s = v3.dot(n, fr.n) > 0 ? 1 : -1, r = ci.Radius();
        if (l - f > Math.PI * 2 - 1e-7) return { t: 'C', c: c2, r };
        let ini = a0 + s * f, fin = a0 + s * l; if (s < 0) [ini, fin] = [fin, ini];
        return { t: 'A', c: c2, r, a0: ini, a1: fin };
      }
    }
  } finally { ad.delete(); }
  return { t: 'P', pts: puntosArista(edge, flecha).map(p => a2d(fr, p)) };
}
function escribirDXF(ents, capa) {
  const O = [], w = (c, v) => O.push(String(c), String(v)), n = v => (+v).toFixed(6).replace(/\.?0+$/, '') || '0';
  const g = a => { let d = grados(a) % 360; if (d < 0) d += 360; return n(d); };
  w(0, 'SECTION'); w(2, 'HEADER'); w(9, '$ACADVER'); w(1, 'AC1015'); w(9, '$INSUNITS'); w(70, 4); w(0, 'ENDSEC');
  w(0, 'SECTION'); w(2, 'ENTITIES');
  ents.forEach(e => {
    if (e.t === 'L') { w(0, 'LINE'); w(8, capa); w(10, n(e.a[0])); w(20, n(e.a[1])); w(30, 0); w(11, n(e.b[0])); w(21, n(e.b[1])); w(31, 0); }
    else if (e.t === 'C') { w(0, 'CIRCLE'); w(8, capa); w(10, n(e.c[0])); w(20, n(e.c[1])); w(30, 0); w(40, n(e.r)); }
    else if (e.t === 'A') { w(0, 'ARC'); w(8, capa); w(10, n(e.c[0])); w(20, n(e.c[1])); w(30, 0); w(40, n(e.r)); w(50, g(e.a0)); w(51, g(e.a1)); }
    else if (e.t === 'P' && e.pts.length > 1) {
      const cerr = e.cerrada || (e.pts.length > 2 && Math.hypot(e.pts[0][0] - e.pts[e.pts.length - 1][0], e.pts[0][1] - e.pts[e.pts.length - 1][1]) < 1e-6);
      const pts = cerr && !e.cerrada ? e.pts.slice(0, -1) : e.pts;
      w(0, 'LWPOLYLINE'); w(8, capa); w(90, pts.length); w(70, cerr ? 1 : 0);
      pts.forEach(p => { w(10, n(p[0])); w(20, n(p[1])); });
    }
  });
  w(0, 'ENDSEC'); w(0, 'EOF');
  return O.join('\n') + '\n';
}
function entidadesSeccion(base, desfase) {
  const fr = marcoPlano({ base, desfase }), oc = K.oc, ents = [];
  for (const c of cuerposVisibles()) {
    if (c.tipo === 'brep') {
      const pl = new oc.gp_Pln(gpP(fr.o), gpD(fr.n));
      const sec = new oc.BRepAlgoAPI_Section(c.forma, pl, true);
      const s = sec.Shape();
      const fl = clamp(cajaB(c.forma).diag * 0.0008, 0.005, 0.2);
      unicas(explorar(s, 'TopAbs_EDGE')).forEach(e => { try { ents.push(entidadArista(oc.TopoDS.Edge(e), fr, fl)); } catch (x) { /* arista rara */ } });
    } else if (!c.abierta) {
      // malla: se gira para que el plano sea horizontal y se corta con Manifold
      const m = transformarM(c.malla, p => { const d = v3.res(p, fr.o); return [v3.dot(d, fr.x), v3.dot(d, fr.y), v3.dot(d, fr.n)]; });
      const A = aManifold(m), cs = A.slice(0), pol = cs.toPolygons();
      pol.forEach(pg => ents.push({ t: 'P', cerrada: true, pts: pg.map(q => [q[0], q[1]]) }));
      cs.delete(); A.delete();
    }
  }
  return { ents, fr };
}
function dialogoSeccionDXF() {
  const m = dialogo('✂ Sección a DXF', '<p class="nota">Corta los cuerpos visibles con un plano y guarda el contorno en DXF (mm), para el Calcador, el Generador de G-code o MUEBLECAD. Las rectas, arcos y círculos salen como tales.</p>' +
    '<label class="fila"><span>Plano</span><select id="sPlano">' + Object.keys(PLANOS).map(k => '<option value="' + k + '">' + PLANOS[k].nombre + '</option>').join('') + '</select></label>' +
    '<label class="fila"><span>Desfase</span><span class="con-u"><input type="number" id="sDesfase" step="any" value="' + lsGet('mol3d_secDes', '1') + '"><i>mm</i></span></label>' +
    '<p class="nota" id="sInfo"></p><div class="col2"><button id="sProbar">Ver cuántas curvas</button><button id="sGuardar" class="primario">Guardar DXF</button></div>');
  const leer = () => ({ base: $('#sPlano').value, des: parseFloat($('#sDesfase').value) || 0 });
  $('#sPlano').value = lsGet('mol3d_secPlano', 'XY');
  $('#sProbar').onclick = async () => { const p = leer(); try { await esperarRegen(); const r = await llamarMotor('seccion', p.base, p.des); $('#sInfo').textContent = r.ents.length ? r.ents.length + ' curvas en la sección' : 'El plano no corta ningún cuerpo visible'; } catch (e) { $('#sInfo').textContent = 'Error: ' + textoError(e); } };
  $('#sGuardar').onclick = async () => {
    const p = leer(); lsSet('mol3d_secPlano', p.base); lsSet('mol3d_secDes', p.des);
    try {
      await esperarRegen();
      const r = await llamarMotor('seccion', p.base, p.des);
      if (!r.ents.length) { $('#sInfo').textContent = 'El plano no corta ningún cuerpo visible'; return; }
      descargar(nombreArchivo(D.nombre) + '_seccion_' + p.base + '_' + String(p.des).replace('.', ',') + '.dxf', escribirDXF(r.ents, 'CORTE'), 'application/dxf');
      cerrarDialogo(); aviso('DXF de la sección guardado (' + r.ents.length + ' curvas)');
    } catch (e) { $('#sInfo').textContent = 'Error: ' + textoError(e); }
  };
  void m;
}
// cara plana a DXF: se elige en la vista
function modoCaraDXF() {
  if (UI.edita) salirEdicion(true);
  UI.herramientaGlobal = 'caraDXF';
  prepararCarasVisibles();
  $('#barraEdicion').classList.remove('oculto');
  $('#barraEdicion').innerHTML = '<span class="tit-ed">▭ Cara a DXF</span><span class="nota-ed">Pincha una cara plana de un sólido exacto</span><button id="edTerminar">✕ Cancelar</button>';
  $('#edTerminar').onclick = () => { UI.herramientaGlobal = null; $('#barraEdicion').classList.add('oculto'); };
}
function caraBajoRaton(ev) {
  const hit = rayoDe(ev).intersectObjects(G.mallasPick, false)[0];
  if (!hit) return null;
  const c = ESTADO.cuerpos.get(hit.object.userData.cuerpo); if (!c || c.tipo !== 'brep') return { malla: true };
  const g = G.cacheGeo.get(c.forma); if (!g || !g.grupos) return null;
  const t3 = hit.faceIndex * 3, gi = g.grupos.findIndex(q => t3 >= q.inicio && t3 < q.inicio + q.cuenta);
  const f = listaCaras(c.forma)[gi]; if (!f) return null;
  // item: { centro, info, normal, marco } (calculado aquí o en el worker); indice: el número de la cara en el sólido
  return { cuerpo: c, item: f, indice: gi, punto: [hit.point.x, hit.point.y, hit.point.z] };
}
function marcoCara(cara) {
  const oc = K.oc, s = new oc.BRepAdaptor_Surface(cara, true);
  try {
    if (s.GetType() !== oc.GeomAbs_SurfaceType.GeomAbs_Plane) return null;
    const a = s.Plane().Position(), o = a.Location(), x = a.XDirection(), y = a.YDirection(), n = a.Direction();
    let fr = { o: [o.X(), o.Y(), o.Z()], x: [x.X(), x.Y(), x.Z()], y: [y.X(), y.Y(), y.Z()], n: [n.X(), n.Y(), n.Z()] };
    if (cara.Orientation && cara.Orientation() === oc.TopAbs_Orientation.TopAbs_REVERSED) fr = { o: fr.o, x: fr.x, y: v3.esc(fr.y, -1), n: v3.esc(fr.n, -1) };
    return fr;
  } finally { s.delete(); }
}
async function clicCaraDXF(ev) {
  const r = caraBajoRaton(ev);
  if (!r) return;
  if (r.malla) { aviso('Las mallas no tienen caras planas exactas: usa «Sección a DXF»'); return; }
  const fr = r.item.marco;
  if (!fr) { aviso('Esa cara no es plana'); return; }
  const fl = clamp(cajaB(r.cuerpo.forma).diag * 0.0008, 0.005, 0.2);
  let ents;
  try { ents = await llamarMotor('cara', r.cuerpo.forma, r.indice, fr, fl); }
  catch (e) { aviso('No se puede sacar la cara: ' + esc(textoError(e))); return; }
  if (!ents.length) { aviso('La cara no tiene contorno'); return; }
  // se mueve al origen (esquina inferior izquierda en 0,0), como espera el Calcador
  const xs = [], ys = [];
  ents.forEach(e => { const ps = e.t === 'L' ? [e.a, e.b] : e.t === 'P' ? e.pts : [[e.c[0] - e.r, e.c[1] - e.r], [e.c[0] + e.r, e.c[1] + e.r]]; ps.forEach(p => { xs.push(p[0]); ys.push(p[1]); }); });
  const dx = Math.min(...xs), dy = Math.min(...ys), mv = p => [p[0] - dx, p[1] - dy];
  ents.forEach(e => { if (e.a) { e.a = mv(e.a); e.b = mv(e.b); } if (e.c) e.c = mv(e.c); if (e.pts) e.pts = e.pts.map(mv); });
  const nom = ((opPorId(r.cuerpo.id) || {}).nombre || 'cara');
  descargar(nombreArchivo(D.nombre + '_' + nom) + '_cara.dxf', escribirDXF(ents, 'CORTE'), 'application/dxf');
  UI.herramientaGlobal = null; $('#barraEdicion').classList.add('oculto');
  aviso('DXF de la cara guardado (' + ents.length + ' curvas, ' + fmt(Math.max(...xs) - dx, 1) + ' × ' + fmt(Math.max(...ys) - dy, 1) + ' mm)');
}
