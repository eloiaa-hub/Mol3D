
/* ===================== CÁLCULO EN SEGUNDO PLANO (WORKER) =====================
   OpenCascade y Manifold viven dentro de un worker: la ventana no se queda congelada mientras se recalcula
   y una operación que tarda demasiado se puede parar (⏹ Parar). Los motores se cargan solo allí (no dos veces).
   - El worker ejecuta este mismo programa (MOL3D_APP.toString()) con ENTORNO = 'worker' y su propia copia del documento.
   - La página le manda el documento; él regenera (con su caché) y devuelve, de cada operación recalculada, su resultado
     y su estado. Los sólidos exactos llegan como FormaRemota: un número y sus datos ya calculados (caja, malla de la vista,
     aristas, caras, volumen…), que la página pide cuando los necesita.
   - Lo que solo se puede hacer con el sólido (STEP, plano con vistas, secciones, cara a DXF) se pide con llamarMotor().
   - Sin worker (navegador que no lo deja, o «?motor=local») todo funciona igual en la página: las mismas funciones
     calculan los datos al momento con el sólido de verdad. */
const MOTOR = { remoto: false, w: null, url: null, n: 0, esperas: new Map(), listo: null, invalidar: false, reiniciando: false, trasReinicio: null,
  mem: 0, memBase: 0, limite: 0, reinicios: 0, ultimaAccion: Date.now() };
class FormaRemota { constructor(id) { this.id = id; } }
const esRemota = s => s instanceof FormaRemota;

/* ----- datos de una forma (se calculan donde está el motor) ----- */
function datoForma(s, clave) {
  switch (clave) {
    case 'base': return { caja: cajaB(s), tol: [tolMalla(s, false), tolMalla(s, true)] };
    case 'vista': {
      const tol = tolMalla(s, false), m = mallaB(s, tol, 0.25);
      let lineas = null;
      try {
        const oc = K.oc, d = oc.ReplicadEdgeMeshExtractor.extract(s, tol, 0.25);
        const p = new Float32Array(oc.wasmMemory.buffer, d.getLinesPtr(), d.getLinesSize()).slice();
        const gr = new Int32Array(oc.wasmMemory.buffer, d.getEdgeGroupsPtr(), d.getEdgeGroupsSize()).slice();
        d.delete();
        // cada grupo es una polilínea: se pasa a segmentos sueltos
        const seg = [];
        for (let i = 0; i + 2 < gr.length; i += 3) {
          const a = gr[i], n = gr[i + 1];
          for (let k = a; k < a + n - 1; k++) seg.push(p[k * 3], p[k * 3 + 1], p[k * 3 + 2], p[k * 3 + 3], p[k * 3 + 4], p[k * 3 + 5]);
        }
        lineas = new Float32Array(seg);
      } catch (e) { lineas = null; }
      return { pos: m.pos, nor: m.nor, idx: m.idx, grupos: m.grupos, lineas };
    }
    case 'vol': return volumenB(s);
    case 'aristas': {
      const oc = K.oc;
      return aristasB(s, cajaB(s).diag * 0.002).map(a => {
        let info = 'Arista', centro = null;
        try { info = infoArista(a.arista); } catch (e) { /* arista rara */ }
        try { const ad = new oc.BRepAdaptor_Curve(a.arista); if (ad.GetType() === oc.GeomAbs_CurveType.GeomAbs_Circle) { const c = ad.Circle().Location(); centro = [c.X(), c.Y(), c.Z()]; } ad.delete(); } catch (e) { /* nada */ }
        return { pts: a.pts, medio: a.medio, info, centro };
      });
    }
    case 'caras':
      return carasB(s).map(f => {
        let ic = { txt: 'Cara', normal: null }, marco = null;
        try { ic = infoCara(f.cara); } catch (e) { /* nada */ }
        try { marco = marcoCara(f.cara); } catch (e) { /* nada */ }
        return { centro: f.centro, info: ic.txt, normal: ic.normal, marco };
      });
    case 'fina': return mallaCuerpo({ tipo: 'brep', forma: s }, true);
  }
  throw new Error('dato desconocido: ' + clave);
}
const DATOS_AQUI = new WeakMap();
// en la página: el dato de una forma (o undefined si aún no ha llegado del worker; entonces se pide y se repinta al llegar)
function datosDe(s, clave) {
  if (esRemota(s)) { if (s[clave] === undefined) pedirFalta(s, clave); return s[clave]; }
  let d = DATOS_AQUI.get(s); if (!d) { d = {}; DATOS_AQUI.set(s, d); }
  if (!(clave in d)) d[clave] = datoForma(s, clave);
  return d[clave];
}
// aristas y caras listas para elegir y medir: { pts, medio, info, centro } y { centro, info, normal, marco }
const listaAristas = s => datosDe(s, 'aristas') || [];
const listaCaras = s => datosDe(s, 'caras') || [];

/* ----- lo que solo se puede hacer con el sólido de verdad ----- */
function tamWasm(m) {
  if (!m) return 0;
  const mem = m.wasmMemory || m.HEAP8 || m.HEAPU8;
  return mem ? (mem.buffer ? mem.buffer.byteLength : mem.byteLength) : 0;
}
const FN_MOTOR = {
  step: formas => exportarSTEPB(formas),
  vistas: formas => vistasHLR(formas),
  seccion: (base, desfase) => entidadesSeccion(base, desfase),
  // memoria del motor (bytes): la de los dos .wasm y, si el navegador la da, la de JavaScript
  memoria: () => ({ oc: tamWasm(K.oc), mf: tamWasm(K.mf), js: self.performance && performance.memory ? performance.memory.usedJSHeapSize : 0 }),
  cara: (forma, i, fr, fl) => {
    const f = carasB(forma)[i]; if (!f) throw new Error('la cara ya no existe');
    return unicas(explorar(f.cara, 'TopAbs_EDGE')).map(e => entidadArista(K.oc.TopoDS.Edge(e), fr, fl));
  },
};
function llamarMotor(fn, ...args) {
  if (!MOTOR.remoto) { try { return Promise.resolve(FN_MOTOR[fn](...args)); } catch (e) { return Promise.reject(e); } }
  const ref = a => esRemota(a) ? { __f: a.id } : Array.isArray(a) ? a.map(ref) : a;
  return pedirAlMotor({ t: 'llamar', fn, args: args.map(ref) });
}
// asegura que han llegado unos datos de unas formas (antes de exportar, medir…)
async function asegurarDatos(formas, claves) {
  if (!MOTOR.remoto) return;
  const falta = [];
  formas.filter(esRemota).forEach(s => claves.forEach(k => { if (s[k] === undefined) falta.push([s.id, k]); }));
  if (!falta.length) return;
  const r = await pedirAlMotor({ t: 'datos', pares: falta });
  recibirFormas(r);
}
const FALTA = { pares: new Map(), t: 0 };
function pedirFalta(s, clave) {
  if (!MOTOR.remoto || MOTOR.reiniciando) return;
  const k = s.id + ':' + clave; if (FALTA.pares.has(k)) return;
  FALTA.pares.set(k, [s.id, clave]);
  clearTimeout(FALTA.t);
  FALTA.t = setTimeout(async () => {
    const pares = Array.from(FALTA.pares.values()).filter(([id, c]) => REG.formas.has(id) && REG.formas.get(id)[c] === undefined);
    if (!pares.length) { FALTA.pares.clear(); return; }
    try { recibirFormas(await pedirAlMotor({ t: 'datos', pares })); }
    catch (e) { console.warn(e); }
    FALTA.pares.clear();
    construirEscena(); pintarPropiedades();
  }, 0);
}

/* ===================== LA PÁGINA ===================== */
const REG = { formas: new Map(), mallas: new Map() };
function textoTrabajador() {
  return 'self.window = self;\n(' + window.MOL3D_SRC_MANIFOLD.toString() + ')();\n(' + window.MOL3D_SRC_OCC.toString() + ')();\n(' +
    window.MOL3D_APP.toString() + ')("worker");\n';
}
function pedirAlMotor(msg, transferir) {
  const antes = MOTOR.reiniciando && MOTOR.trasReinicio ? MOTOR.trasReinicio : Promise.resolve();
  return antes.then(() => MOTOR.listo).then(() => new Promise((ok, mal) => {
    const n = ++MOTOR.n; msg.n = n;
    MOTOR.esperas.set(n, { ok, mal });
    MOTOR.w.postMessage(msg, transferir || []);
  }));
}
function arrancarTrabajador(progreso) {
  if (!MOTOR.url) MOTOR.url = URL.createObjectURL(new Blob([textoTrabajador()], { type: 'text/javascript' }));
  const w = new Worker(MOTOR.url);
  MOTOR.w = w; MOTOR.remoto = true; MOTOR.n = 0;
  let arrancado = false;
  MOTOR.listo = new Promise((ok, mal) => {
    // primero un saludo rápido (si el navegador no deja arrancar el worker, se nota en seguida) y luego, sin prisa, los motores
    let tiempo = setTimeout(() => mal(new Error('el worker no arranca')), 10000);
    w.onerror = e => { e.preventDefault && e.preventDefault(); if (!arrancado) { clearTimeout(tiempo); mal(new Error(e.message || 'no se puede crear el worker')); } else motorCaido('error del motor: ' + (e.message || '')); };
    w.onmessage = e => {
      const m = e.data;
      if (m.t === 'hola') { clearTimeout(tiempo); tiempo = setTimeout(() => mal(new Error('el worker no responde')), 180000); return; }
      if (m.t === 'progreso') { progreso && progreso(m.txt, m.pc); return; }
      if (m.t === 'listo') { arrancado = true; clearTimeout(tiempo); ok(); return; }
      if (m.t === 'fallo') { clearTimeout(tiempo); mal(new Error(m.txt)); return; }
      if (m.t === 'resp') {
        const es = MOTOR.esperas.get(m.n); if (!es) return;
        MOTOR.esperas.delete(m.n);
        if (m.ok) es.ok(m.r); else es.mal(new Error(m.err));
      }
    };
  });
  // los .wasm comprimidos se copian al worker (la página los guarda por si hay que volver a arrancarlo)
  w.postMessage({ t: 'motores', occ: window.MOL3D_OCC_WASM, mf: window.MOL3D_MANIFOLD_WASM });
  return MOTOR.listo.catch(e => { try { w.terminate(); } catch (x) { /* nada */ } MOTOR.w = null; throw e; });
}
function cancelarEsperas(motivo) {
  MOTOR.esperas.forEach(es => { const e = new Error(motivo); e.parado = true; es.mal(e); });
  MOTOR.esperas.clear();
}
// se para el cálculo: se tira el worker, se arranca otro y el modelo vuelve al paso anterior
function pararMotor(volverAtras = true, motivo = 'Cálculo parado') { return reiniciarMotor({ volverAtras, motivo, txt: '⏳ Reiniciando el motor…' }); }
async function reiniciarMotor({ volverAtras = false, motivo = '', txt = '⏳ Reiniciando el motor…' } = {}) {
  if (!MOTOR.remoto || MOTOR.reiniciando) return;
  MOTOR.reiniciando = true;
  let acabar; MOTOR.trasReinicio = new Promise(ok => { acabar = ok; });
  try { MOTOR.w.terminate(); } catch (e) { /* nada */ }
  cancelarEsperas('parado');
  REG.formas.clear(); REG.mallas.clear();
  CACHE.claves.length = 0; CACHE.estados.length = 0;
  RG.enCurso = false; RG.pendiente = false;
  if (volverAtras) RG.cbs.clear();
  MOTOR.mem = 0; MOTOR.memBase = 0;
  verCalculando(true, txt, false);
  try { await arrancarTrabajador(null); }
  catch (e) { MOTOR.reiniciando = false; acabar(); verCalculando(false); aviso('No se puede volver a arrancar el motor: recarga la página. (' + esc(e.message) + ')', 8000); return; }
  MOTOR.reiniciando = false; MOTOR.reinicios++; MOTOR.ultimaAccion = Date.now();
  acabar();
  verCalculando(false);
  // se vuelve al último documento que se llegó a calcular; si el cambio estaba en el historial, queda para ↷ Rehacer
  if (volverAtras && RG.bueno) {
    if (HIST.pos > 0 && HIST.pila[HIST.pos] !== RG.bueno && HIST.pila[HIST.pos - 1] === RG.bueno) HIST.pos--;
    D = JSON.parse(RG.bueno);
  }
  if (UI.edita && !opPorId(UI.edita)) salirEdicion(true);
  if (motivo) aviso(motivo + (volverAtras ? ': el modelo ha vuelto al paso anterior (con ↷ Rehacer recuperas el cambio).' : '.'), 6000);
  actualizarTodo(); pintarBotonesHist();
}
/* Reinicio automático para liberar memoria: la memoria de OpenCascade crece con cada cálculo y no se devuelve
   (unos 0,3 MB por cálculo completo). Cuando pasa del límite y nadie está tocando el programa, se arranca un motor nuevo
   y se recalcula el mismo modelo (sin volver atrás). Límite: localStorage «mol3d_limiteMotor» en MB (0 = nunca) o «?limiteMotor=». */
const LIMITE_MOTOR_MB = 300, REPOSO_MS = 15000;
function iniciarVigilanciaMemoria() {
  const q = /[?&]limiteMotor=(\d+)/.exec(location.search);
  const mb = q ? +q[1] : +(lsGet('mol3d_limiteMotor', LIMITE_MOTOR_MB));
  MOTOR.limite = (isFinite(mb) ? mb : LIMITE_MOTOR_MB) * 1048576;
  const reposo = /[?&]reposo=(\d+)/.exec(location.search), msReposo = reposo ? +reposo[1] : REPOSO_MS;
  const marca = () => { MOTOR.ultimaAccion = Date.now(); };
  ['pointerdown', 'pointermove', 'keydown', 'wheel'].forEach(ev => window.addEventListener(ev, marca, { capture: true, passive: true }));
  setInterval(() => {
    // solo si ha pasado del límite y ha crecido de verdad desde que arrancó (un motor nuevo ya ocupa unos 100 MB)
    if (!MOTOR.remoto || MOTOR.reiniciando || !MOTOR.limite || MOTOR.mem < MOTOR.limite || MOTOR.mem < MOTOR.memBase + 16 * 1048576) return;
    if (RG.enCurso || RG.pendiente || MOTOR.esperas.size || FALTA.pares.size || ED.arrastre || REPRO.activo) return;
    if (Date.now() - MOTOR.ultimaAccion < msReposo) return;
    console.info('Mol3D: motor reiniciado para liberar memoria (' + Math.round(MOTOR.mem / 1048576) + ' MB)');
    reiniciarMotor({ txt: '⏳ Liberando memoria del motor…' });
  }, Math.min(5000, Math.max(500, msReposo / 3)));
}
function motorCaido(txt) { console.error(txt); if (!MOTOR.reiniciando) pararMotor(false, 'El motor de cálculo se ha reiniciado'); }

/* ----- regenerar en el worker ----- */
const RG = { enCurso: false, pendiente: false, cbs: new Set(), tAviso: 0, bueno: null };
function pedirRegen(cb) {
  if (!MOTOR.remoto) { regenerar(); if (cb) cb(); return; }
  if (cb) RG.cbs.add(cb);
  if (RG.enCurso || MOTOR.reiniciando) { RG.pendiente = true; return; }
  enviarRegen();
}
// promesa que se cumple cuando no queda nada por calcular (para las pruebas y para quien necesite el resultado)
function esperarRegen() {
  return new Promise(ok => { const mira = () => (RG.enCurso || RG.pendiente || MOTOR.reiniciando || FALTA.pares.size) ? setTimeout(mira, 20) : ok(); mira(); });
}
// ejecuta fn cuando el modelo esté calculado (en seguida si no hay worker)
function alTerminar(fn) { if (!MOTOR.remoto) { fn(); return; } esperarRegen().then(fn); }
function verCalculando(si, txt, parar = true) {
  const c = $('#calculando'); if (!c) return;
  if (!si) { c.classList.add('oculto'); return; }
  const t = $('#calcTxt'); if (t) t.textContent = txt || '⏳ Calculando…';
  const b = $('#calcParar'); if (b) b.classList.toggle('oculto', !parar);
  c.classList.remove('oculto');
}
async function enviarRegen() {
  RG.enCurso = true; RG.pendiente = false;
  const cbs = Array.from(RG.cbs); RG.cbs.clear();
  // lo que se resuelve en la página antes de mandar el documento: expresiones y restricciones del boceto
  // (así el punto que se arrastra manda, y el worker no las vuelve a resolver)
  resolverExpresiones();
  const restrMal = {};
  D.operaciones.slice(0, finActivo()).forEach(o => {
    if (o.tipo !== 'boceto' || !o.restr || !o.restr.length || o.suprimida) return;
    try {
      const arr = ED.arrastre && ED.arrastre.tipo === 'boceto' && UI.edita === o.id ? ED.arrastre : null;
      if (!resolverRestricciones(o, arr).ok) restrMal[o.id] = true;
    } catch (e) { restrMal[o.id] = true; }
  });
  // estados que la página va a enseñar además del final: antes de la operación que se edita y antes y después de la elegida
  const pedir = [];
  if (UI.edita) pedir.push({ op: UI.edita, cuando: 'antes' });
  if (UI.sel) pedir.push({ op: UI.sel, cuando: 'antes' }, { op: UI.sel, cuando: 'tras' });
  const doc = { nombre: D.nombre, operaciones: D.operaciones, variables: D.variables, fin: D.fin };
  const inval = MOTOR.invalidar; MOTOR.invalidar = false;
  clearTimeout(RG.tAviso);
  RG.tAviso = setTimeout(() => verCalculando(true), 300);
  try {
    const foto = JSON.stringify(D);
    const r = await pedirAlMotor({ t: 'regen', doc, restrMal, inval, pedir });
    aplicarRegen(r);
    RG.bueno = foto;
  } catch (e) {
    if (e.parado) return;
    console.error(e); aviso('Error al regenerar: ' + esc(textoError(e)));
  } finally {
    clearTimeout(RG.tAviso);
    if (!MOTOR.reiniciando) { verCalculando(false); RG.enCurso = false; }
  }
  if (MOTOR.reiniciando) return;
  cbs.forEach(f => { try { f(); } catch (e) { console.error(e); } });
  if (RG.pendiente) enviarRegen();
}
function recibirFormas(r) {
  (r.formas || []).forEach(p => {
    let f = REG.formas.get(p.id);
    if (!f) { f = new FormaRemota(p.id); REG.formas.set(p.id, f); }
    Object.assign(f, p.datos);
  });
  (r.mallas || []).forEach(p => { REG.mallas.set(p.id, { pos: p.pos, idx: p.idx }); });
}
function deserEstado(e) {
  const cuerpo = c => Object.assign({}, c, { forma: c.forma ? REG.formas.get(c.forma) : null, malla: c.malla ? REG.mallas.get(c.malla) : null });
  return { cuerpos: new Map(e.cuerpos.map(([k, c]) => [k, cuerpo(c)])), datos: new Map(e.datos) };
}
function aplicarRegen(r) {
  recibirFormas(r);
  CACHE.claves.length = r.k; CACHE.estados.length = r.k;
  r.estados.forEach((e, j) => { CACHE.estados[r.k + j] = deserEstado(e); });
  Object.assign(CACHE.res, r.res);
  (r.mut || []).forEach(m => { const o = opPorId(m.id); if (o && o.plano) o.plano.marco = m.marco; });
  const ult = r.fin > 0 ? CACHE.estados[r.fin - 1] : null;
  ESTADO = ult ? { cuerpos: new Map(ult.cuerpos), datos: new Map(ult.datos) } : { cuerpos: new Map(), datos: new Map() };
  ESTADO.ms = r.ms; ESTADO.desde = r.k;
  if (r.mem) { MOTOR.mem = r.mem; if (!MOTOR.memBase) MOTOR.memBase = r.mem; }   // memBase: la del motor recién arrancado
  // se olvidan las formas y mallas que ya no salen en ningún estado (el worker hace lo mismo con las suyas)
  const vivas = new Set(), vivasM = new Set();
  CACHE.estados.forEach(e => e && e.cuerpos.forEach(c => { if (c.forma) vivas.add(c.forma.id); if (c.malla) vivasM.add(c.malla); }));
  Array.from(REG.formas.keys()).forEach(id => { if (!vivas.has(id)) REG.formas.delete(id); });
  REG.mallas.forEach((m, id) => { if (!vivasM.has(m)) REG.mallas.delete(id); });
}

/* ===================== EL WORKER ===================== */
const WREG = { formas: new Map(), ids: new Map(), mallas: new Map(), idsM: new Map(), enviado: new Map(), n: 0 };
let RESTR_MAL = null;   // en el worker: restricciones que la página no ha podido cumplir (las resuelve ella)
function idForma(s) { let id = WREG.ids.get(s); if (!id) { id = ++WREG.n; WREG.ids.set(s, id); WREG.formas.set(id, s); } return id; }
function iniciarTrabajador() {
  const progreso = (txt, pc) => postMessage({ t: 'progreso', txt, pc });
  postMessage({ t: 'hola' });
  self.onmessage = async e => {
    const m = e.data;
    if (m.t === 'motores') {
      window.MOL3D_OCC_WASM = m.occ; window.MOL3D_MANIFOLD_WASM = m.mf;
      try { await iniciarMotoresAqui(progreso); D = documentoNuevo(); postMessage({ t: 'listo' }); }
      catch (err) { postMessage({ t: 'fallo', txt: textoError(err) }); }
      return;
    }
    try {
      const tr = [];
      let r;
      if (m.t === 'regen') r = wRegen(m, tr);
      else if (m.t === 'datos') r = wDatos(m.pares.map(([id, k]) => [WREG.formas.get(id), k]).filter(p => p[0]), tr);
      else if (m.t === 'llamar') {
        const deref = a => a && a.__f ? WREG.formas.get(a.__f) : Array.isArray(a) ? a.map(deref) : a;
        r = FN_MOTOR[m.fn](...m.args.map(deref));
      }
      postMessage({ t: 'resp', n: m.n, ok: true, r }, tr);
    } catch (err) {
      console.warn(err);
      postMessage({ t: 'resp', n: m.n, ok: false, err: textoError(err) });
    }
  };
}
// datos pedidos de unas formas (los que aún no se han mandado); los arrays grandes se pasan sin copiar
function wDatos(pares, tr) {
  const porId = new Map();
  pares.forEach(([s, k]) => {
    const id = idForma(s);
    let env = WREG.enviado.get(id); if (!env) { env = new Set(); WREG.enviado.set(id, env); }
    const claves = env.has('base') ? [] : ['base'];
    if (!env.has(k)) claves.push(k);
    claves.forEach(c => {
      let d;
      try { d = datoForma(s, c); } catch (e) { d = c === 'vol' ? NaN : null; console.warn(e); }
      env.add(c);
      const p = porId.get(id) || { id, datos: {} }; porId.set(id, p);
      if (c === 'base') Object.assign(p.datos, d); else p.datos[c] = d;
      if (d && (c === 'vista' || c === 'fina')) ['pos', 'nor', 'idx', 'lineas'].forEach(q => { if (d[q] && d[q].buffer) tr.push(d[q].buffer); });
    });
  });
  return { formas: Array.from(porId.values()) };
}
function wRegen(m, tr) {
  D = m.doc; RESTR_MAL = m.restrMal || {};
  if (m.inval) invalidarCache();
  regenerar();
  const k = ESTADO.desde, fin = finActivo(), ops = D.operaciones;
  const nuevasM = [];
  const refM = ma => { let id = WREG.idsM.get(ma); if (!id) { id = ++WREG.n; WREG.idsM.set(ma, id); WREG.mallas.set(id, ma); nuevasM.push({ id, pos: ma.pos, idx: ma.idx }); } return id; };
  const pares = [];
  const serCuerpo = c => Object.assign({}, c, { forma: c.forma ? idForma(c.forma) : null, malla: c.malla ? refM(c.malla) : null });
  const serDato = d => { const o = {}; for (const q in d) { const v = d[q]; if (!(v && typeof v === 'object' && v.$$)) o[q] = v; } return o; };
  const serEstado = e => ({ cuerpos: Array.from(e.cuerpos, ([q, c]) => [q, serCuerpo(c)]), datos: Array.from(e.datos, ([q, d]) => [q, serDato(d)]) });
  const estados = [];
  for (let i = k; i < fin; i++) estados.push(serEstado(CACHE.estados[i]));
  const res = {};
  for (let i = k; i < fin; i++) res[ops[i].id] = CACHE.res[ops[i].id];
  // vista y volumen de los cuerpos del estado final y de los que pide la página
  const ver = e => e && e.cuerpos.forEach(c => { if (c.tipo === 'brep' && c.forma) pares.push([c.forma, 'vista'], [c.forma, 'vol']); });
  ver(ESTADO);
  (m.pedir || []).forEach(p => { const i = indiceOp(p.op); if (i < 0) return; ver(p.cuando === 'antes' ? (i > 0 ? CACHE.estados[i - 1] : null) : CACHE.estados[i]); });
  // las formas nuevas llevan siempre su caja
  estados.forEach(e => e.cuerpos.forEach(([, c]) => { if (c.forma) pares.push([WREG.formas.get(c.forma), 'base']); }));
  const formas = wDatos(pares, tr).formas;
  const mut = ops.slice(0, fin).filter(o => o.tipo === 'boceto' && o.plano && o.plano.base === 'CARA' && o.plano.marco).map(o => ({ id: o.id, marco: o.plano.marco }));
  // se olvidan las formas que ya no salen en ningún estado
  const vivas = new Set(), vivasM = new Set();
  CACHE.estados.forEach(e => e && e.cuerpos.forEach(c => { if (c.forma) vivas.add(c.forma); if (c.malla) vivasM.add(c.malla); }));
  WREG.formas.forEach((s, id) => { if (!vivas.has(s)) { WREG.formas.delete(id); WREG.ids.delete(s); WREG.enviado.delete(id); } });
  WREG.mallas.forEach((ma, id) => { if (!vivasM.has(ma)) { WREG.mallas.delete(id); WREG.idsM.delete(ma); } });
  return { k, fin, res, estados, ms: ESTADO.ms, formas, mallas: nuevasM, mut, mem: tamWasm(K.oc) + tamWasm(K.mf) };
}
