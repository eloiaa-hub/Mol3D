/* Mol3D — Por Eloi A.A.
   Programa: EUPL-1.2 · Manual: CC BY-SA 4.0
   Modelador 3D con historial de operaciones (paramétrico): bocetos con curvas editables,
   extrusión, revolución, loft, barrido, booleanas, redondeos, mallas de subdivisión y formas implícitas (SDF).
   Motores: OpenCascade (sólidos exactos B-rep, compilación de replicad, LGPL-2.1) y Manifold (mallas, Apache-2.0).
   Unidades: milímetros. Ejes: Z hacia arriba (como en CNC y CAD).
   Este archivo se genera uniendo las partes de herramientas_desarrollo/src (01_base … 09_inicio). */
/* ENTORNO: 'pagina' (la ventana del programa) o 'worker' (el cálculo en segundo plano, ver 02b_trabajador.js).
   El worker ejecuta este mismo código (MOL3D_APP.toString()), sin ventana: solo usa el motor y las operaciones. */
window.MOL3D_APP = function (ENTORNO) {
'use strict';
const HAY_DOM = typeof document !== 'undefined';
const $ = s => HAY_DOM ? document.querySelector(s) : null;
const $$ = s => HAY_DOM ? Array.from(document.querySelectorAll(s)) : [];
const VERSION = '1.8.1';
const T = window.THREE;

/* ===================== UTILIDADES ===================== */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const clonar = o => JSON.parse(JSON.stringify(o));
const rad = g => g * Math.PI / 180;
const grados = r => r * 180 / Math.PI;
function fmt(v, d = 1) {
  if (!isFinite(v)) return '—';
  return Number(v).toLocaleString('es-ES', { minimumFractionDigits: 0, maximumFractionDigits: d });
}
function cssVar(n) { if (!HAY_DOM) return ''; return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
let tAviso = 0;
function aviso(msg, ms = 2800) {
  const a = $('#aviso'); if (!a) return; a.innerHTML = msg; a.classList.add('ver');
  clearTimeout(tAviso); tAviso = setTimeout(() => a.classList.remove('ver'), ms);
}
function lsGet(k, def) { try { const v = localStorage.getItem(k); return v == null ? def : v; } catch (e) { return def; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento */ } }
function descargar(nombre, contenido, tipo) {
  const blob = contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo || 'text/plain' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function nombreArchivo(s) { return (s || 'modelo').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') || 'modelo'; }
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function abrirArchivo(acepta, comoTexto = true) {
  return new Promise(ok => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = acepta;
    i.onchange = () => {
      const f = i.files[0]; if (!f) return ok(null);
      const r = new FileReader();
      r.onload = () => ok({ nombre: f.name, datos: r.result });
      if (comoTexto) r.readAsText(f); else r.readAsArrayBuffer(f);
    };
    i.click();
  });
}
function bytesABase64(u8) {
  let s = ''; const N = 0x8000;
  for (let i = 0; i < u8.length; i += N) s += String.fromCharCode.apply(null, u8.subarray(i, i + N));
  return btoa(s);
}
function base64ABytes(b64) {
  const bin = atob(b64); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

/* vectores 3D como arrays [x, y, z] */
const v3 = {
  sum: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  res: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  esc: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cruz: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  lon: a => Math.hypot(a[0], a[1], a[2]),
  norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
};
// rota un punto por ángulos en grados alrededor de X, luego Y, luego Z (ejes globales)
function rotarXYZ(p, r) {
  let [x, y, z] = p;
  if (r[0]) { const c = Math.cos(rad(r[0])), s = Math.sin(rad(r[0])); [y, z] = [y * c - z * s, y * s + z * c]; }
  if (r[1]) { const c = Math.cos(rad(r[1])), s = Math.sin(rad(r[1])); [x, z] = [x * c + z * s, -x * s + z * c]; }
  if (r[2]) { const c = Math.cos(rad(r[2])), s = Math.sin(rad(r[2])); [x, y] = [x * c - y * s, x * s + y * c]; }
  return [x, y, z];
}

/* ===================== ESTADO ===================== */
let D = null;          // documento (lo que se guarda): { nombre, operaciones: [...], fin }
const UI = {
  sel: null,           // id de la operación seleccionada en el historial
  edita: null,         // id de la operación que se edita en la vista (boceto, puntos, aristas…)
  herramienta: 'sel',  // herramienta del boceto: sel, polilinea, spline, nurbs, arco, circulo, rectangulo, poligono
  curva: -1,           // curva seleccionada del boceto
  punto: -1,           // punto seleccionado (de la curva, de la curva 3D o de la jaula)
  puntos: [],          // selección múltiple de vértices de la jaula
  elemento: -1,        // elemento seleccionado de la forma implícita
  restr: -1,           // restricción seleccionada del boceto
  cuerpoSel: null,     // cuerpo resaltado
  sucio: false,
  rejilla: true,       // imán a la rejilla en el boceto
  paso: 1,             // paso del imán (mm)
};
let contadorId = 1;
function nuevoId(pref) {
  let id;
  do { id = pref + (contadorId++); } while (D && D.operaciones.some(o => o.id === id));
  return id;
}

/* ===================== MOTORES: OPENCASCADE Y MANIFOLD =====================
   Los .wasm van comprimidos (gzip + base64) dentro de assets/js/*-wasm.js para que el programa
   funcione con doble clic (file://), donde el navegador no deja leer archivos con fetch(). */
const K = { oc: null, mf: null };
async function b64gzABytes(b64) {
  const u = base64ABytes(b64);
  if (typeof DecompressionStream === 'undefined') throw new Error('Este navegador es muy antiguo: actualiza Chrome, Edge o Firefox.');
  const s = new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
function cargarScript(src) {
  return new Promise((ok, mal) => {
    const s = document.createElement('script'); s.src = src;
    s.onload = ok; s.onerror = () => mal(new Error('No se puede cargar ' + src + '. Copia la carpeta completa del programa.'));
    document.head.appendChild(s);
  });
}
async function cargarFuentesMotores(progreso) {
  const v = '?v=' + VERSION;
  progreso('Cargando Manifold (mallas)…', 5);
  if (!window.MOL3D_SRC_MANIFOLD) await cargarScript('assets/js/manifold-glue.js' + v);
  if (!window.MOL3D_MANIFOLD_WASM) await cargarScript('assets/js/manifold-wasm.js' + v);
  progreso('Cargando OpenCascade (sólidos exactos, 10 MB)…', 25);
  if (!window.MOL3D_SRC_OCC) await cargarScript('assets/js/occ-glue.js' + v);
  if (!window.MOL3D_OCC_WASM) await cargarScript('assets/js/occ-wasm.js' + v);
}
// arranca los dos motores en este mismo hilo (la página sin worker, o dentro del worker)
async function iniciarMotoresAqui(progreso) {
  if (!window.Mol3D_Manifold_Module) window.MOL3D_SRC_MANIFOLD();
  if (!window.Mol3D_OCC_Module) window.MOL3D_SRC_OCC();
  progreso('Arrancando Manifold…', 40);
  const bm = await b64gzABytes(window.MOL3D_MANIFOLD_WASM);
  K.mf = await window.Mol3D_Manifold_Module({
    locateFile: () => 'manifold.wasm',
    instantiateWasm(imp, ok) { WebAssembly.instantiate(bm, imp).then(r => ok(r.instance, r.module)); return {}; },
  });
  K.mf.setup();
  progreso('Descomprimiendo OpenCascade…', 65);
  const bo = await b64gzABytes(window.MOL3D_OCC_WASM);
  progreso('Arrancando OpenCascade…', 85);
  K.oc = await window.Mol3D_OCC_Module({
    print: () => {}, printErr: () => {},
    instantiateWasm(imp, ok) { WebAssembly.instantiate(bo, imp).then(r => ok(r.instance, r.module)); return {}; },
  });
  window.MOL3D_OCC_WASM = window.MOL3D_MANIFOLD_WASM = null;
  progreso('Listo', 100);
}
/* En la página: primero se intenta el cálculo en segundo plano (worker); si el navegador no lo deja,
   los motores se arrancan aquí, como en las versiones anteriores. Con «?motor=local» en la dirección se fuerza lo segundo. */
async function iniciarMotores(progreso) {
  await cargarFuentesMotores(progreso);
  const forzarLocal = /[?&]motor=local\b/.test(location.search);
  if (!forzarLocal && typeof Worker !== 'undefined') {
    try { await arrancarTrabajador(progreso); return; }
    catch (e) { console.warn('Mol3D: sin cálculo en segundo plano, se calcula en la página.', e); MOTOR.remoto = false; }
  }
  await iniciarMotoresAqui(progreso);
}
// mensaje legible de un error de OpenCascade (a veces lanza un número: puntero a la excepción C++)
function textoError(e) {
  if (typeof e === 'number') {
    try { if (K.oc && K.oc.OCJS && K.oc.OCJS.getStandard_FailureData) return K.oc.OCJS.getStandard_FailureData(e).GetMessageString(); } catch (x) { /* nada */ }
    return 'la geometría no es válida para esta operación (OpenCascade)';
  }
  return (e && e.message) || String(e);
}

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

/* ===================== OPERACIONES DEL HISTORIAL =====================
   Cada operación: { id, tipo, nombre, oculto, suprimida, ...parámetros }
   Los cuerpos se identifican con el id de la operación que los creó. */
const COLORES = ['#c9a27a', '#7aa6c9', '#9cc77a', '#c97a8f', '#b49ad6', '#d6c35e', '#7ac9bd', '#d68f5e'];
const OPS_CREAN = [['nuevo', 'Cuerpo nuevo'], ['unir', 'Unir a un cuerpo'], ['restar', 'Restar de un cuerpo'], ['intersecar', 'Intersecar con un cuerpo']];
const CAMPOS_OP = [
  { k: 'op', t: 'sel', et: 'Resultado', op: OPS_CREAN, ayuda: 'Crear un cuerpo nuevo o combinar el resultado con un cuerpo que ya existe' },
  { k: 'objetivo', t: 'cuerpo', et: 'Cuerpo', si: o => o.op !== 'nuevo' },
  { k: 'color', t: 'color', et: 'Color', si: o => o.op === 'nuevo' },
];
const v3campo = (k, et, u = 'mm') => ({ k, t: 'vec3', et, u });

const TIPOS = {
  boceto: {
    nombre: 'Boceto', icono: '✎', grupo: 'Curvas', edita: 'boceto',
    ayuda: 'Curvas 2D en un plano: polilíneas, splines, NURBS, arcos y círculos. Las cerradas se pueden extruir, girar, unir en loft…',
    nuevo: () => ({ plano: { base: 'XY', desfase: 0, giro: 0 }, curvas: [] }),
    campos: [
      { k: 'plano.base', t: 'sel', et: 'Plano', op: Object.keys(PLANOS).map(k => [k, PLANOS[k].nombre]).concat([['CARA', 'Sobre una cara de un sólido']]) },
      { k: 'plano.cara', t: 'accion', et: o => o.plano.cuerpo ? '▭ Elegir otra cara…' : '▭ Elegir la cara en la vista…', fn: 'elegirCaraBoceto', si: o => o.plano.base === 'CARA' },
      { k: 'plano.desfase', t: 'num', et: 'Desfase', u: 'mm', ayuda: 'Distancia del plano al origen (o a la cara), en la dirección de su normal' },
      { k: 'plano.giro', t: 'num', et: 'Inclinación', u: '°', ayuda: 'Gira el plano alrededor de su eje horizontal', si: o => o.plano.base !== 'CARA' },
    ],
    evaluar(o, ctx) {
      const fr = resolverMarco(o, ctx), fl = ctx.flecha;
      let restrMal = false;
      if (RESTR_MAL) { if (RESTR_MAL[o.id]) { restrMal = true; ctx.aviso('Las cotas y restricciones no se pueden cumplir todas a la vez'); } }   // en el worker: ya resueltas en la página
      else if (o.restr && o.restr.length) {
        const arr = ED.arrastre && ED.arrastre.tipo === 'boceto' && UI.edita === o.id ? ED.arrastre : null;
        const rr = resolverRestricciones(o, arr);
        if (!rr.ok) { restrMal = true; ctx.aviso('Las cotas y restricciones no se pueden cumplir todas a la vez'); }
      }
      const curvas = o.curvas.map(c => {
        try { return { pts3: puntosCurva(c, fr, fl), cerrada: esCerrada(c), ctrl: c.pts.map(p => a3d(fr, p)), tipo: c.tipo }; }
        catch (e) { return { pts3: [], cerrada: false, ctrl: c.pts.map(p => a3d(fr, p)), tipo: c.tipo, error: textoError(e) }; }
      });
      ctx.datos.set(o.id, { tipo: 'boceto', fr, curvas: o.curvas });
      const errs = curvas.filter(c => c.error);
      if (errs.length) ctx.aviso('Curva no válida: ' + errs[0].error);
      return { guia: { tipo: 'boceto', fr, curvas }, restrMal };
    },
  },
  curva3d: {
    nombre: 'Curva 3D', icono: '〰', grupo: 'Curvas', edita: 'puntos',
    ayuda: 'Una curva en el espacio (spline o polilínea) para usarla como trayectoria de un barrido. Se puede generar una hélice.',
    nuevo: () => ({ curva: 'spline', cerrada: false, pts: [[0, 0, 0], [40, 0, 40], [0, 40, 80], [-40, 0, 120]] }),
    campos: [
      { k: 'curva', t: 'sel', et: 'Tipo', op: [['spline', 'Spline (pasa por los puntos)'], ['polilinea', 'Polilínea'], ['nurbs', 'NURBS (puntos de control)']] },
      { k: 'cerrada', t: 'bool', et: 'Cerrada' },
      { k: 'helice', t: 'accion', et: 'Hacer una hélice…', fn: 'helice' },
    ],
    evaluar(o, ctx) {
      const c = { tipo: o.curva, pts: o.pts, cerrada: o.cerrada };
      const fr = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] };
      const aristas = aristas3d(c);
      const pts3 = []; aristas.forEach(e => pts3.push(...puntosArista(e, ctx.flecha)));
      ctx.datos.set(o.id, { tipo: 'curva3d', alambre: alambreDeAristas(aristas), pts3 });
      return { guia: { tipo: 'curva3d', curvas: [{ pts3, ctrl: o.pts, cerrada: o.cerrada, tipo: o.curva }], fr } };
    },
  },
  primitiva: {
    nombre: 'Primitiva', icono: '▣', grupo: 'Sólidos', edita: 'mover',
    ayuda: 'Caja, cilindro, esfera, cono o toro, con medidas y posición editables.',
    nuevo: () => ({ forma: 'caja', ancho: 60, fondo: 40, alto: 30, radio: 20, radio2: 8, apoyo: 'base', pos: [0, 0, 0], rot: [0, 0, 0], op: 'nuevo', objetivo: '', color: '' }),
    campos: [
      { k: 'forma', t: 'selimg', img: 'prim', et: 'Forma', op: [['caja', 'Caja'], ['cilindro', 'Cilindro'], ['esfera', 'Esfera'], ['cono', 'Cono / tronco de cono'], ['toro', 'Toro (rosco)']] },
      { k: 'ancho', t: 'num', et: 'Ancho (X)', u: 'mm', min: 0.01, si: o => o.forma === 'caja' },
      { k: 'fondo', t: 'num', et: 'Fondo (Y)', u: 'mm', min: 0.01, si: o => o.forma === 'caja' },
      { k: 'alto', t: 'num', et: 'Alto (Z)', u: 'mm', min: 0.01, si: o => ['caja', 'cilindro', 'cono'].includes(o.forma) },
      { k: 'radio', t: 'num', et: o => o.forma === 'cono' ? 'Radio abajo' : o.forma === 'toro' ? 'Radio mayor' : 'Radio', u: 'mm', min: 0.01, si: o => o.forma !== 'caja' },
      { k: 'radio2', t: 'num', et: o => o.forma === 'cono' ? 'Radio arriba' : 'Radio del tubo', u: 'mm', min: 0, si: o => o.forma === 'cono' || o.forma === 'toro' },
      { k: 'apoyo', t: 'sel', et: 'Punto de apoyo', op: [['base', 'Centro de la base'], ['centro', 'Centro'], ['esquina', 'Esquina']], si: o => o.forma !== 'esfera' && o.forma !== 'toro' },
      v3campo('pos', 'Posición'), Object.assign(v3campo('rot', 'Giro', '°'), {}),
      ...CAMPOS_OP,
    ],
    evaluar(o, ctx) {
      const oc = K.oc;
      let s, dz = 0, dx = 0, dy = 0;
      const h = o.alto;
      if (o.forma === 'caja') {
        if (o.apoyo === 'base') { dx = -o.ancho / 2; dy = -o.fondo / 2; }
        else if (o.apoyo === 'centro') { dx = -o.ancho / 2; dy = -o.fondo / 2; dz = -h / 2; }
        s = new oc.BRepPrimAPI_MakeBox(gpP([dx, dy, dz]), o.ancho, o.fondo, h).Shape();
      } else if (o.forma === 'cilindro') {
        dz = o.apoyo === 'centro' ? -h / 2 : 0;
        const c = o.apoyo === 'esquina' ? [o.radio, o.radio, 0] : [0, 0, dz];
        s = new oc.BRepPrimAPI_MakeCylinder(new oc.gp_Ax2(gpP(c), gpD([0, 0, 1])), o.radio, h).Shape();
      } else if (o.forma === 'esfera') {
        s = new oc.BRepPrimAPI_MakeSphere(gpP([0, 0, 0]), o.radio).Shape();
      } else if (o.forma === 'toro') {
        s = new oc.BRepPrimAPI_MakeTorus(new oc.gp_Ax2(gpP([0, 0, 0]), gpD([0, 0, 1])), o.radio, Math.min(o.radio2, o.radio * 0.999)).Shape();
      } else if (o.forma === 'cono') {
        dz = o.apoyo === 'centro' ? -h / 2 : 0;
        const r1 = Math.max(0, o.radio), r2 = Math.max(0, o.radio2);
        const pts = [[0, 0, dz], [r1, 0, dz], [r2, 0, dz + h], [0, 0, dz + h]].filter((p, i, a) => i === 0 || v3.dist(p, a[i - 1]) > 1e-6);
        const e = []; for (let i = 0; i < pts.length; i++) e.push(aristaRecta(pts[i], pts[(i + 1) % pts.length]));
        const f = new oc.BRepBuilderAPI_MakeFace(alambreDeAristas(e), true).Face();
        s = new oc.BRepPrimAPI_MakeRevol(f, new oc.gp_Ax1(gpP([0, 0, 0]), gpD([0, 0, 1])), Math.PI * 2, false).Shape();
        if (o.apoyo === 'esquina') s = transformarB(s, trsfDe([Math.max(r1, r2), Math.max(r1, r2), 0]));
      }
      s = transformarB(s, trsfDe(o.pos, o.rot, 1, [0, 0, 0]));
      aplicarResultado(ctx, o, { tipo: 'brep', forma: s });
    },
  },
  extrusion: {
    nombre: 'Extrusión', icono: '⬆', grupo: 'Sólidos',
    ayuda: 'Levanta las curvas cerradas de un boceto en la dirección de su normal. Las curvas dentro de otras hacen agujeros.',
    nuevo: () => ({ boceto: '', distancia: 20, sentido: 'normal', ahusado: 100, op: 'nuevo', objetivo: '', color: '' }),
    campos: [
      { k: 'boceto', t: 'boceto', et: 'Boceto' },
      { k: 'distancia', t: 'num', et: 'Distancia', u: 'mm' },
      { k: 'sentido', t: 'sel', et: 'Sentido', op: [['normal', 'Hacia la normal'], ['inverso', 'Al revés'], ['simetrica', 'Simétrica (mitad a cada lado)']] },
      { k: 'ahusado', t: 'num', et: 'Escala arriba', u: '%', min: 0, ayuda: '100 % = recta. Menos de 100 estrecha la forma hacia arriba (sin agujeros)' },
      ...CAMPOS_OP,
    ],
    evaluar(o, ctx) {
      const b = datoBoceto(ctx, o.boceto);
      const d = o.distancia * (o.sentido === 'inverso' ? -1 : 1);
      const dir = v3.esc(b.fr.n, o.sentido === 'simetrica' ? Math.abs(d) : d);
      const ini = o.sentido === 'simetrica' ? v3.esc(b.fr.n, -Math.abs(d) / 2) : [0, 0, 0];
      const regs = regionesBoceto(b.curvas, b.fr, ctx.flecha);
      const solidos = [];
      for (const r of regs) {
        if (Math.abs(o.ahusado - 100) < 1e-6) {
          let f = caraRegion(r);
          if (o.sentido === 'simetrica') f = transformarB(f, trsfDe(ini));
          solidos.push(new K.oc.BRepPrimAPI_MakePrism(f, gpV(dir), false, true).Shape());
        } else {
          if (r.huecos.length) ctx.aviso('Con escala arriba distinta de 100 % los agujeros se extruyen rectos');
          const ts = new K.oc.BRepOffsetAPI_ThruSections(true, true, 1e-6);
          const c2 = r.p2.reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]).map(v => v / r.p2.length);
          const c3 = a3d(b.fr, c2), k = Math.max(0.001, o.ahusado / 100);
          const w0 = transformarB(r.w, trsfDe(ini)), w1 = transformarB(r.w, trsfDe(v3.sum(ini, dir), [0, 0, 0], k, c3));
          ts.AddWire(K.oc.TopoDS.Wire(w0)); ts.AddWire(K.oc.TopoDS.Wire(w1)); ts.Build(PR());
          let s = ts.Shape();
          for (const hh of r.huecos) {
            const fh = transformarB(new K.oc.BRepBuilderAPI_MakeFace(hh.w, true).Face(), trsfDe(ini));
            s = booleanaB('restar', s, new K.oc.BRepPrimAPI_MakePrism(fh, gpV(dir), false, true).Shape());
          }
          solidos.push(s);
        }
      }
      aplicarResultado(ctx, o, { tipo: 'brep', forma: compuesto(solidos) });
    },
  },
  revolucion: {
    nombre: 'Revolución', icono: '⟳', grupo: 'Sólidos',
    ayuda: 'Gira las curvas cerradas de un boceto alrededor de uno de sus ejes (como en un torno). Dibuja medio perfil a un lado del eje.',
    nuevo: () => ({ boceto: '', eje: 'Y', angulo: 360, op: 'nuevo', objetivo: '', color: '' }),
    campos: [
      { k: 'boceto', t: 'boceto', et: 'Boceto' },
      { k: 'eje', t: 'sel', et: 'Eje de giro', op: [['Y', 'Eje vertical del boceto (v)'], ['X', 'Eje horizontal del boceto (u)']] },
      { k: 'angulo', t: 'num', et: 'Ángulo', u: '°', min: 0.1, max: 360 },
      ...CAMPOS_OP,
    ],
    evaluar(o, ctx) {
      const b = datoBoceto(ctx, o.boceto), oc = K.oc;
      const eje = new oc.gp_Ax1(gpP(b.fr.o), gpD(o.eje === 'X' ? b.fr.x : b.fr.y));
      const caras = carasBoceto(b.curvas, b.fr, ctx.flecha);
      const ang = rad(clamp(o.angulo, 0.1, 360));
      const sol = caras.map(f => new oc.BRepPrimAPI_MakeRevol(f, eje, ang, false).Shape());
      aplicarResultado(ctx, o, { tipo: 'brep', forma: compuesto(sol) });
    },
  },
  loft: {
    nombre: 'Loft (piel entre perfiles)', icono: '⧉', grupo: 'Sólidos',
    ayuda: 'Une con una superficie suave la primera curva cerrada de cada boceto, en el orden de la lista. Los bocetos suelen estar en planos paralelos a distinto desfase.',
    nuevo: () => ({ bocetos: [], solido: true, reglado: false, op: 'nuevo', objetivo: '', color: '' }),
    campos: [
      { k: 'bocetos', t: 'bocetos', et: 'Perfiles (en orden)' },
      { k: 'solido', t: 'bool', et: 'Sólido (con tapas)' },
      { k: 'reglado', t: 'bool', et: 'Reglado (caras rectas entre perfiles)' },
      ...CAMPOS_OP,
    ],
    evaluar(o, ctx) {
      if ((o.bocetos || []).length < 2) throw new Error('elige al menos dos bocetos');
      const oc = K.oc, ts = new oc.BRepOffsetAPI_ThruSections(!!o.solido, !!o.reglado, 1e-6);
      for (const id of o.bocetos) {
        const b = datoBoceto(ctx, id);
        const c = b.curvas.find(esCerrada) || b.curvas[0];
        if (!c) throw new Error('un boceto del loft está vacío');
        ts.AddWire(alambreCurva(c, b.fr));
      }
      ts.CheckCompatibility(true);
      ts.Build(PR());
      if (!ts.IsDone()) throw new Error('el loft no se puede calcular con estos perfiles');
      const r = ts.Shape();
      if (!o.solido) { aplicarSuperficie(ctx, o, r); return; }
      aplicarResultado(ctx, o, { tipo: 'brep', forma: r });
    },
  },
  barrido: {
    nombre: 'Barrido', icono: '↝', grupo: 'Sólidos',
    ayuda: 'Pasa el perfil (curva cerrada de un boceto) a lo largo de una trayectoria (curva 3D o curva de otro boceto).',
    nuevo: () => ({ perfil: '', trayectoria: '', colocar: true, modo: 'frenet', op: 'nuevo', objetivo: '', color: '' }),
    campos: [
      { k: 'perfil', t: 'boceto', et: 'Perfil' },
      { k: 'trayectoria', t: 'trayectoria', et: 'Trayectoria' },
      { k: 'colocar', t: 'bool', et: 'Llevar el perfil al inicio', ayuda: 'Mueve el origen del boceto del perfil al principio de la trayectoria, perpendicular a ella' },
      { k: 'modo', t: 'sel', et: 'Orientación', op: [['frenet', 'Sigue la curva (Frenet)'], ['fijo', 'Mantiene la vertical']] },
      ...CAMPOS_OP,
    ],
    evaluar(o, ctx) {
      const oc = K.oc, b = datoBoceto(ctx, o.perfil), tr = datoTrayectoria(ctx, o.trayectoria);
      const c = b.curvas.find(esCerrada);
      if (!c) throw new Error('el perfil necesita una curva cerrada');
      let w = alambreCurva(c, b.fr);
      if (o.colocar && tr.pts3.length > 1) {
        const p0 = tr.pts3[0], t = v3.norm(v3.res(tr.pts3[1], p0));
        w = oc.TopoDS.Wire(transformarB(w, trsfAlinear(b.fr.o, b.fr.n, p0, t)));
      }
      const ps = new oc.BRepOffsetAPI_MakePipeShell(tr.alambre);
      if (o.modo === 'fijo') ps.SetMode(gpD([0, 0, 1])); else ps.SetMode(true);
      ps.Add(w, false, true);
      ps.Build(PR());
      if (!ps.IsDone()) throw new Error('el barrido no se puede calcular (¿perfil demasiado grande para la curvatura?)');
      ps.MakeSolid();
      aplicarResultado(ctx, o, { tipo: 'brep', forma: ps.Shape() });
    },
  },
  booleana: {
    nombre: 'Booleana', icono: '⊕', grupo: 'Combinar',
    ayuda: 'Une, resta o interseca cuerpos. Las herramientas desaparecen salvo que marques «Conservar».',
    nuevo: () => ({ operacion: 'restar', objetivo: '', herramientas: [], conservar: false }),
    campos: [
      { k: 'operacion', t: 'sel', et: 'Operación', op: [['unir', 'Unir'], ['restar', 'Restar'], ['intersecar', 'Intersecar']] },
      { k: 'objetivo', t: 'cuerpo', et: 'Cuerpo' },
      { k: 'herramientas', t: 'cuerpos', et: 'Herramientas' },
      { k: 'conservar', t: 'bool', et: 'Conservar las herramientas' },
    ],
    evaluar(o, ctx) {
      const a = cuerpo(ctx, o.objetivo);
      if (!(o.herramientas || []).length) throw new Error('elige al menos una herramienta');
      let r = a;
      for (const id of o.herramientas) {
        if (id === o.objetivo) continue;
        const b = cuerpo(ctx, id);
        r = combinar(o.operacion, r, b);
        if (!o.conservar) ctx.cuerpos.delete(id);
      }
      ctx.cuerpos.set(a.id, Object.assign({}, a, r, { id: a.id }));
    },
  },
  redondeo: {
    nombre: 'Redondeo', icono: '◜', grupo: 'Modificar', edita: 'aristas',
    ayuda: 'Redondea aristas de un sólido exacto. Pulsa «Elegir aristas» y pincha las aristas en la vista 3D.',
    nuevo: () => ({ cuerpo: '', radio: 3, todas: false, aristas: [] }),
    campos: [
      { k: 'cuerpo', t: 'cuerpo', et: 'Cuerpo' },
      { k: 'radio', t: 'num', et: 'Radio', u: 'mm', min: 0.01 },
      { k: 'todas', t: 'bool', et: 'Todas las aristas' },
      { k: 'aristas', t: 'aristas', et: 'Aristas', si: o => !o.todas },
    ],
    evaluar(o, ctx) { aristasOp(o, ctx, 'redondeo'); },
  },
  chaflan: {
    nombre: 'Chaflán', icono: '◸', grupo: 'Modificar', edita: 'aristas',
    ayuda: 'Corta en bisel aristas de un sólido exacto.',
    nuevo: () => ({ cuerpo: '', distancia: 2, todas: false, aristas: [] }),
    campos: [
      { k: 'cuerpo', t: 'cuerpo', et: 'Cuerpo' },
      { k: 'distancia', t: 'num', et: 'Distancia', u: 'mm', min: 0.01 },
      { k: 'todas', t: 'bool', et: 'Todas las aristas' },
      { k: 'aristas', t: 'aristas', et: 'Aristas', si: o => !o.todas },
    ],
    evaluar(o, ctx) { aristasOp(o, ctx, 'chaflan'); },
  },
  vaciado: {
    nombre: 'Vaciado (cáscara)', icono: '▢', grupo: 'Modificar', edita: 'caras',
    ayuda: 'Deja el sólido hueco con paredes del grosor indicado, quitando las caras elegidas (por ejemplo, la de arriba de un vaso).',
    nuevo: () => ({ cuerpo: '', grosor: 2, caras: [] }),
    campos: [
      { k: 'cuerpo', t: 'cuerpo', et: 'Cuerpo' },
      { k: 'grosor', t: 'num', et: 'Grosor de pared', u: 'mm', min: 0.01 },
      { k: 'caras', t: 'caras', et: 'Caras que se quitan' },
    ],
    evaluar(o, ctx) {
      const c = cuerpo(ctx, o.cuerpo);
      if (c.tipo !== 'brep') throw new Error('el vaciado solo funciona en sólidos exactos');
      if (!o.caras.length) throw new Error('elige al menos una cara para abrir');
      const oc = K.oc, lista = carasB(c.forma), cj = cajaB(c.forma), diag = cj.diag;
      const l = new oc.NCollection_List_TopoDS_Shape(); let n = 0;
      for (const g of o.caras) {
        const i = buscarCara(lista, g, diag * 0.08, cj);
        if (i >= 0) { l.Append(lista[i].cara); n++; } else ctx.aviso('Una cara elegida ya no existe');
      }
      if (!n) throw new Error('no se encuentran las caras elegidas');
      const t = new oc.BRepOffsetAPI_MakeThickSolid();
      t.MakeThickSolidByJoin(c.forma, l, -Math.abs(o.grosor), 1e-3);
      t.Build(PR());
      if (!t.IsDone()) throw new Error('el vaciado no se puede hacer con ese grosor');
      ctx.cuerpos.set(c.id, Object.assign({}, c, { forma: t.Shape() }));
    },
  },
  transformar: {
    nombre: 'Mover / girar / escalar', icono: '✥', grupo: 'Modificar', edita: 'mover',
    ayuda: 'Mueve, gira o escala un cuerpo (o una copia). El giro y la escala son respecto al centro indicado.',
    nuevo: () => ({ cuerpo: '', mover: [0, 0, 0], rotar: [0, 0, 0], escala: 1, centro: [0, 0, 0], copia: false, color: '' }),
    campos: [
      { k: 'cuerpo', t: 'cuerpo', et: 'Cuerpo' },
      v3campo('mover', 'Mover'), v3campo('rotar', 'Girar', '°'),
      { k: 'escala', t: 'num', et: 'Escala', u: '×', min: 0.0001, paso: 0.1 },
      v3campo('centro', 'Centro de giro'),
      { k: 'copia', t: 'bool', et: 'Hacer una copia (cuerpo nuevo)' },
    ],
    evaluar(o, ctx) {
      const c = cuerpo(ctx, o.cuerpo);
      const r = transformarCuerpo(c, o.mover, o.rotar, o.escala, o.centro);
      if (o.copia) ctx.cuerpos.set(o.id, Object.assign({}, r, { id: o.id, nombre: o.nombre, color: o.color || siguienteColor(ctx) }));
      else ctx.cuerpos.set(c.id, Object.assign({}, c, r, { id: c.id }));
    },
  },
  matriz: {
    nombre: 'Matriz (repetir)', icono: '⁂', grupo: 'Modificar',
    ayuda: 'Repite un cuerpo en línea o en círculo y lo une todo en un solo cuerpo.',
    nuevo: () => ({ cuerpo: '', modo: 'circular', n: 6, paso: [30, 0, 0], angulo: 360, eje: 'Z', centro: [0, 0, 0] }),
    campos: [
      { k: 'cuerpo', t: 'cuerpo', et: 'Cuerpo' },
      { k: 'modo', t: 'sel', et: 'Tipo', op: [['lineal', 'En línea'], ['circular', 'En círculo']] },
      { k: 'n', t: 'int', et: 'Número de piezas', min: 2, max: 200 },
      Object.assign(v3campo('paso', 'Separación'), { si: o => o.modo === 'lineal' }),
      { k: 'angulo', t: 'num', et: 'Ángulo total', u: '°', si: o => o.modo === 'circular' },
      { k: 'eje', t: 'sel', et: 'Eje', op: [['Z', 'Z'], ['Y', 'Y'], ['X', 'X']], si: o => o.modo === 'circular' },
      Object.assign(v3campo('centro', 'Centro'), { si: o => o.modo === 'circular' }),
    ],
    evaluar(o, ctx) {
      const c = cuerpo(ctx, o.cuerpo), n = clamp(o.n | 0, 2, 200);
      let r = { tipo: c.tipo, forma: c.forma, malla: c.malla };
      const lleno = Math.abs(Math.abs(o.angulo) - 360) < 1e-6;
      for (let i = 1; i < n; i++) {
        let t;
        if (o.modo === 'lineal') t = transformarCuerpo(c, v3.esc(o.paso, i), [0, 0, 0], 1, [0, 0, 0]);
        else {
          const a = o.angulo / (lleno ? n : n - 1) * i, rot = { X: [a, 0, 0], Y: [0, a, 0], Z: [0, 0, a] }[o.eje];
          t = transformarCuerpo(c, [0, 0, 0], rot, 1, o.centro);
        }
        r = combinar('unir', r, t);
      }
      ctx.cuerpos.set(c.id, Object.assign({}, c, r, { id: c.id }));
    },
  },
  simetria: {
    nombre: 'Simetría', icono: '⇋', grupo: 'Modificar',
    ayuda: 'Refleja un cuerpo respecto a un plano que pasa por el origen y lo une con el original (o crea una copia reflejada).',
    nuevo: () => ({ cuerpo: '', plano: 'YZ', unir: true, color: '' }),
    campos: [
      { k: 'cuerpo', t: 'cuerpo', et: 'Cuerpo' },
      { k: 'plano', t: 'sel', et: 'Plano de simetría', op: [['YZ', 'YZ (refleja la X)'], ['XZ', 'XZ (refleja la Y)'], ['XY', 'XY (refleja la Z)']] },
      { k: 'unir', t: 'bool', et: 'Unir con el original' },
    ],
    evaluar(o, ctx) {
      const c = cuerpo(ctx, o.cuerpo), nrm = { YZ: [1, 0, 0], XZ: [0, 1, 0], XY: [0, 0, 1] }[o.plano];
      let m;
      if (c.tipo === 'brep') {
        const t = new K.oc.gp_Trsf(); t.SetMirror(new K.oc.gp_Ax2(gpP([0, 0, 0]), gpD(nrm)));
        m = { tipo: 'brep', forma: transformarB(c.forma, t) };
      } else m = { tipo: 'malla', malla: invertirM(transformarM(c.malla, p => p.map((v, i) => nrm[i] ? -v : v))) };
      if (o.unir) ctx.cuerpos.set(c.id, Object.assign({}, c, combinar('unir', c, m), { id: c.id }));
      else ctx.cuerpos.set(o.id, Object.assign({}, m, { id: o.id, nombre: o.nombre, color: o.color || c.color }));
    },
  },
  jaula: {
    nombre: 'Malla de subdivisión', icono: '◈', grupo: 'Orgánico', edita: 'jaula',
    ayuda: 'Una jaula de pocos puntos que se suaviza (Catmull-Clark). Arrastra los vértices de la jaula para modelar formas orgánicas.',
    nuevo: () => ({ base: 'caja', ancho: 60, fondo: 40, alto: 40, radio: 30, radio2: 10, sx: 2, sy: 2, sz: 2, lados: 8, niveles: 2, simetria: true, mov: {}, extrusiones: [], pos: [0, 0, 20], op: 'nuevo', objetivo: '', color: '' }),
    campos: [
      { k: 'base', t: 'selimg', img: 'jaula', et: 'Forma de partida', op: [['caja', 'Caja'], ['esfera', 'Esfera (caja redondeada)'], ['cilindro', 'Cilindro'], ['toro', 'Toro (rosco)'], ['plano', 'Plano (lámina)']] },
      { k: 'ancho', t: 'num', et: 'Ancho (X)', u: 'mm', min: 0.1, si: o => o.base === 'caja' || o.base === 'plano' },
      { k: 'fondo', t: 'num', et: 'Fondo (Y)', u: 'mm', min: 0.1, si: o => o.base === 'caja' || o.base === 'plano' },
      { k: 'alto', t: 'num', et: 'Alto (Z)', u: 'mm', min: 0.1, si: o => o.base === 'caja' || o.base === 'cilindro' },
      { k: 'radio', t: 'num', et: o => o.base === 'toro' ? 'Radio mayor' : 'Radio', u: 'mm', min: 0.1, si: o => ['esfera', 'cilindro', 'toro'].includes(o.base) },
      { k: 'radio2', t: 'num', et: 'Radio del tubo', u: 'mm', min: 0.1, si: o => o.base === 'toro' },
      { k: 'sx', t: 'int', et: 'Divisiones en X', min: 1, max: 12, si: o => ['caja', 'esfera', 'plano'].includes(o.base) },
      { k: 'sy', t: 'int', et: 'Divisiones en Y', min: 1, max: 12, si: o => ['caja', 'esfera', 'plano'].includes(o.base) },
      { k: 'sz', t: 'int', et: o => o.base === 'toro' ? 'Divisiones del tubo' : 'Divisiones en Z', min: o => o.base === 'toro' ? 3 : 1, max: 12, si: o => o.base !== 'plano' },
      { k: 'lados', t: 'int', et: 'Lados alrededor', min: 3, max: 32, si: o => o.base === 'cilindro' || o.base === 'toro' },
      { k: 'niveles', t: 'int', et: 'Suavizado (niveles)', min: 0, max: 4 },
      { k: 'simetria', t: 'bool', et: 'Simetría izquierda-derecha (X)', ayuda: 'Al mover un vértice se mueve también su simétrico' },
      v3campo('pos', 'Posición'),
      { k: 'reiniciar', t: 'accion', et: 'Deshacer los movimientos y extrusiones de la jaula', fn: 'reiniciarJaula' },
      ...CAMPOS_OP,
    ],
    evaluar(o, ctx) {
      const j = jaulaMovida(o);
      if (o.base === 'plano') ctx.aviso('El plano es una lámina abierta: no sirve para booleanas ni para imprimir sin darle grosor');
      let V = j.V, F = j.F;
      for (let i = 0; i < clamp(o.niveles | 0, 0, 4); i++) ({ V, F } = catmullClark(V, F));
      const m = triangularCaras(V, F);
      const guia = { tipo: 'jaula', V: j.V, aristas: aristasJaula(j.F) };
      if (o.base === 'plano') { aplicarSuperficie(ctx, o, null, m); return { guia }; }
      aplicarResultado(ctx, o, { tipo: 'malla', malla: m });
      return { guia };
    },
  },
  sdf: {
    nombre: 'Forma implícita (SDF)', icono: '☁', grupo: 'Orgánico', edita: 'sdf',
    ayuda: 'Esferas, cápsulas, cajas, toros y cilindros que se funden entre sí con uniones suaves (como plastilina). Cada elemento suma, resta o interseca.',
    nuevo: () => ({ elementos: [
      { tipo: 'esfera', c: [0, 0, 30], r: 25, op: 'unir', suave: 0 },
      { tipo: 'esfera', c: [28, 0, 42], r: 16, op: 'unir', suave: 12 },
      { tipo: 'capsula', c: [-10, 0, 10], c2: [-35, 0, 0], r: 8, r2: 4, op: 'unir', suave: 8 },
    ], detalle: 1.5, op: 'nuevo', objetivo: '', color: '' }),
    campos: [
      { k: 'elementos', t: 'elementos', et: 'Elementos' },
      { k: 'detalle', t: 'num', et: 'Tamaño de la malla', u: 'mm', min: 0.1, ayuda: 'Más pequeño = más detalle pero más lento' },
      ...CAMPOS_OP,
    ],
    evaluar(o, ctx) {
      const m = mallaSdf(o.elementos, o.detalle);
      aplicarResultado(ctx, o, { tipo: 'malla', malla: m });
      return { guia: { tipo: 'sdf', elementos: o.elementos } };
    },
  },
  deformar: {
    nombre: 'Deformar', icono: '〽', grupo: 'Orgánico',
    ayuda: 'Tuerce, afila, dobla, ondula o infla un cuerpo. El resultado pasa a ser una malla.',
    nuevo: () => ({ cuerpo: '', deformacion: 'torcer', eje: 'Z', cantidad: 90, onda: 40, detalle: 2 }),
    campos: [
      { k: 'cuerpo', t: 'cuerpo', et: 'Cuerpo' },
      { k: 'deformacion', t: 'sel', et: 'Deformación', op: [['torcer', 'Torcer'], ['afilar', 'Afilar (escala a lo largo)'], ['doblar', 'Doblar'], ['ondular', 'Ondular'], ['inflar', 'Inflar']] },
      { k: 'eje', t: 'sel', et: 'Eje', op: [['Z', 'Z'], ['X', 'X'], ['Y', 'Y']] },
      { k: 'cantidad', t: 'num', et: o => ({ torcer: 'Ángulo total', afilar: 'Escala al final', doblar: 'Ángulo de doblado', ondular: 'Amplitud', inflar: 'Inflado' })[o.deformacion], u: o => ({ torcer: '°', afilar: '%', doblar: '°', ondular: 'mm', inflar: '%' })[o.deformacion] },
      { k: 'onda', t: 'num', et: 'Longitud de onda', u: 'mm', min: 1, si: o => o.deformacion === 'ondular' },
      { k: 'detalle', t: 'num', et: 'Tamaño de la malla', u: 'mm', min: 0.1, ayuda: 'Se divide la malla en triángulos de este tamaño para que la deformación sea suave' },
    ],
    evaluar(o, ctx) {
      const c = cuerpo(ctx, o.cuerpo);
      let m = mallaCuerpo(c, true);
      const cj = cajaPos(m.pos);
      const l = Math.max(o.detalle || 2, cj.diag / 160);
      try { m = refinarM(m, l); } catch (e) { ctx.aviso('No se ha podido refinar la malla'); }
      m = deformarM(m, o);
      ctx.cuerpos.set(c.id, Object.assign({}, c, { tipo: 'malla', malla: m, forma: null }));
    },
  },
  suavizar: {
    nombre: 'Suavizar malla', icono: '◍', grupo: 'Orgánico',
    ayuda: 'Redondea un cuerpo convirtiéndolo en una malla suave. Las aristas más vivas que el ángulo se mantienen.',
    nuevo: () => ({ cuerpo: '', niveles: 2, angulo: 70 }),
    campos: [
      { k: 'cuerpo', t: 'cuerpo', et: 'Cuerpo' },
      { k: 'niveles', t: 'int', et: 'Niveles', min: 1, max: 4 },
      { k: 'angulo', t: 'num', et: 'Ángulo de arista viva', u: '°', min: 0, max: 180 },
    ],
    evaluar(o, ctx) {
      const c = cuerpo(ctx, o.cuerpo);
      ctx.cuerpos.set(c.id, Object.assign({}, c, { tipo: 'malla', malla: suavizarM(mallaCuerpo(c), o.niveles, o.angulo), forma: null }));
    },
  },
  importar: {
    nombre: 'Importar STEP / STL', icono: '⤓', grupo: 'Sólidos',
    ayuda: 'Trae un sólido STEP (exacto) o una malla STL de otro programa. Se guarda dentro del proyecto.',
    nuevo: () => ({ formato: '', archivo: '', datos: '', pos: [0, 0, 0], rot: [0, 0, 0], escala: 1, op: 'nuevo', objetivo: '', color: '' }),
    campos: [
      { k: 'archivo', t: 'accion', et: o => o.archivo ? 'Cambiar archivo (' + o.archivo + ')' : 'Elegir archivo STEP o STL…', fn: 'importarArchivo' },
      v3campo('pos', 'Posición'), v3campo('rot', 'Giro', '°'),
      { k: 'escala', t: 'num', et: 'Escala', u: '×', min: 0.0001, paso: 0.1 },
      ...CAMPOS_OP,
    ],
    evaluar(o, ctx) {
      if (!o.datos) throw new Error('elige un archivo');
      let c;
      if (o.formato === 'step') c = { tipo: 'brep', forma: importarSTEPB(o.datos) };
      else c = { tipo: 'malla', malla: leerSTL(base64ABytes(o.datos).buffer) };
      c = transformarCuerpo(c, o.pos, o.rot, o.escala, [0, 0, 0]);
      aplicarResultado(ctx, o, c);
    },
  },
};
const GRUPOS = ['Curvas', 'Sólidos', 'Combinar', 'Modificar', 'Orgánico'];

/* ----- ayudas de evaluación ----- */
function aristas3d(c) {
  const pts = c.pts, cer = !!c.cerrada && pts.length > 2;
  if (pts.length < 2) throw new Error('la curva necesita al menos 2 puntos');
  if (c.tipo === 'polilinea') { const e = []; for (let i = 0; i < pts.length - 1; i++) e.push(aristaRecta(pts[i], pts[i + 1])); if (cer) e.push(aristaRecta(pts[pts.length - 1], pts[0])); return e; }
  if (c.tipo === 'nurbs') return [aristaNurbs(pts, c.pesos, c.grado, cer)];
  return [aristaSpline(pts, cer)];
}
function trsfAlinear(o, n, p, t) {
  const oc = K.oc, tr = new oc.gp_Trsf();
  const m1 = new oc.gp_Trsf(); m1.SetTranslation(gpV(v3.esc(o, -1))); tr.PreMultiply(m1);
  const eje = v3.cruz(n, t), s = v3.lon(eje), c = v3.dot(n, t);
  if (s > 1e-9) { const r = new oc.gp_Trsf(); r.SetRotation(new oc.gp_Ax1(gpP([0, 0, 0]), gpD(eje)), Math.atan2(s, c)); tr.PreMultiply(r); }
  else if (c < 0) { const r = new oc.gp_Trsf(); r.SetRotation(new oc.gp_Ax1(gpP([0, 0, 0]), gpD(Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), Math.PI); tr.PreMultiply(r); }
  const m2 = new oc.gp_Trsf(); m2.SetTranslation(gpV(p)); tr.PreMultiply(m2);
  return tr;
}
function datoBoceto(ctx, id) {
  const d = ctx.datos.get(id);
  if (!id) throw new Error('elige un boceto');
  if (!d || d.tipo !== 'boceto') throw new Error('el boceto no existe o está después en el historial');
  return d;
}
function datoTrayectoria(ctx, id) {
  if (!id) throw new Error('elige una trayectoria');
  const d = ctx.datos.get(id);
  if (!d) throw new Error('la trayectoria no existe o está después en el historial');
  if (d.tipo === 'curva3d') return d;
  const c = d.curvas[0];
  if (!c) throw new Error('el boceto de la trayectoria está vacío');
  const aristas = aristasCurva(c, d.fr), pts3 = [];
  aristas.forEach(e => pts3.push(...puntosArista(e, ctx.flecha)));
  return { alambre: alambreDeAristas(aristas), pts3 };
}
function cuerpo(ctx, id) {
  if (!id) throw new Error('elige un cuerpo');
  const c = ctx.cuerpos.get(id);
  if (!c) throw new Error('el cuerpo elegido ya no existe (¿se usó en una booleana anterior?)');
  return c;
}
function siguienteColor(ctx) { return COLORES[ctx.cuerpos.size % COLORES.length]; }
function combinar(tipo, a, b) {
  if (a.tipo === 'brep' && b.tipo === 'brep') return { tipo: 'brep', forma: booleanaB(tipo, a.forma, b.forma), malla: null };
  return { tipo: 'malla', malla: booleanaM(tipo, mallaCuerpo(a, true), mallaCuerpo(b, true)), forma: null };
}
function aplicarResultado(ctx, o, r) {
  if (o.op === 'nuevo' || !o.op) {
    ctx.cuerpos.set(o.id, { id: o.id, nombre: o.nombre, color: o.color || siguienteColor(ctx), tipo: r.tipo, forma: r.forma || null, malla: r.malla || null });
    return;
  }
  const t = cuerpo(ctx, o.objetivo);
  ctx.cuerpos.set(t.id, Object.assign({}, t, combinar(o.op, t, r), { id: t.id }));
}
// superficies abiertas (loft sin tapas, lámina de subdivisión): cuerpo que no admite booleanas
function aplicarSuperficie(ctx, o, forma, malla) {
  if (o.op && o.op !== 'nuevo') ctx.aviso('Una superficie abierta no se puede combinar: se crea como cuerpo nuevo');
  ctx.cuerpos.set(o.id, { id: o.id, nombre: o.nombre, color: o.color || siguienteColor(ctx), tipo: forma ? 'brep' : 'malla', forma: forma || null, malla: malla || null, abierta: true });
}
function transformarCuerpo(c, mover, rotar, escala, centro) {
  if (c.tipo === 'brep') return { tipo: 'brep', forma: transformarB(c.forma, trsfDe(mover, rotar, escala, centro)), malla: null };
  const ce = centro || [0, 0, 0], e = escala || 1;
  return { tipo: 'malla', forma: null, malla: transformarM(c.malla, p => v3.sum(v3.sum(rotarXYZ(v3.esc(v3.res(p, ce), e), rotar || [0, 0, 0]), ce), mover || [0, 0, 0])) };
}
function aristasOp(o, ctx, tipo) {
  const c = cuerpo(ctx, o.cuerpo);
  if (c.tipo !== 'brep') throw new Error('solo funciona en sólidos exactos (no en mallas)');
  const oc = K.oc, diag = cajaB(c.forma).diag;
  const lista = aristasB(c.forma, diag * 0.002);
  let sel;
  if (o.todas) sel = lista;
  else {
    if (!o.aristas.length) throw new Error('elige las aristas (botón «Elegir aristas»)');
    const b = buscarAristas(lista, o.aristas, Math.max(0.05, diag * 0.03), cajaB(c.forma));
    sel = b.aristas;
    if (b.perdidas.length) ctx.aviso(b.perdidas.length + ' arista(s) elegida(s) ya no existen tras los cambios');
    if (!sel.length) throw new Error('no se encuentra ninguna de las aristas elegidas');
  }
  const mk = tipo === 'redondeo' ? new oc.BRepFilletAPI_MakeFillet(c.forma, oc.ChFi3d_FilletShape.ChFi3d_Rational) : new oc.BRepFilletAPI_MakeChamfer(c.forma);
  sel.forEach(a => mk.Add(tipo === 'redondeo' ? o.radio : o.distancia, a.arista));
  mk.Build(PR());
  if (!mk.IsDone()) throw new Error((tipo === 'redondeo' ? 'el radio' : 'la distancia') + ' es demasiado grande para alguna arista');
  ctx.cuerpos.set(c.id, Object.assign({}, c, { forma: mk.Shape() }));
}
// jaula con sus extrusiones y los movimientos de vértices (los vértices nuevos se mueven al crearse)
function topologiaJaula(o, conMov) {
  const j = jaulaBase(o), mov = conMov ? (o.mov || {}) : {};
  let V = j.V.map(p => p.slice()), F = j.F;
  const aplicar = desde => { for (let i = desde; i < V.length; i++) { const d = mov[i]; if (d) V[i] = v3.sum(V[i], d); } };
  aplicar(0);
  for (const ex of (o.extrusiones || [])) { const n0 = V.length; ({ V, F } = extruirCaras(V, F, ex.caras || [], ex.dist || 0)); aplicar(n0); }
  return { V, F };
}
function jaulaMovida(o) {
  const t = topologiaJaula(o, true), r = topologiaJaula(o, false), pos = o.pos || [0, 0, 0];
  return { V: t.V.map(p => v3.sum(p, pos)), F: t.F, base: r.V };
}
// referencias de una operación a otras (para comprobar el orden del historial)
function refsDe(o) {
  const r = [];
  ['boceto', 'perfil', 'trayectoria', 'cuerpo'].forEach(k => o[k] && r.push(o[k]));
  if (o.plano && o.plano.base === 'CARA' && o.plano.cuerpo) r.push(o.plano.cuerpo);
  if (o.objetivo && (o.op ? o.op !== 'nuevo' : true)) r.push(o.objetivo);
  (o.bocetos || []).forEach(x => r.push(x));
  (o.herramientas || []).forEach(x => r.push(x));
  return r.filter(Boolean);
}

/* ----- boceto sobre una cara: el plano sigue a la cara aunque la pieza cambie ----- */
function alinearMarco(fr) {
  // eje u lo más parecido a X (o a Y si la cara mira hacia X); origen: el punto de la cara más cercano al origen
  let u = [1, 0, 0]; if (Math.abs(v3.dot(u, fr.n)) > 0.95) u = [0, 1, 0];
  u = v3.norm(v3.res(u, v3.esc(fr.n, v3.dot(u, fr.n))));
  const v = v3.cruz(fr.n, u), o = v3.res([0, 0, 0], v3.esc(fr.n, v3.dot(v3.res([0, 0, 0], fr.o), fr.n)));
  return { o, x: u, y: v, n: fr.n };
}
function resolverMarco(o, ctx) {
  const pl = o.plano;
  if (pl.base !== 'CARA') return marcoPlano(pl);
  let fr = null;
  const c = pl.cuerpo && ctx.cuerpos.get(pl.cuerpo);
  if (c && c.tipo === 'brep' && pl.cara) {
    const lista = carasB(c.forma), cj = cajaB(c.forma), i = buscarCara(lista, pl.cara, cj.diag * 0.08, cj);
    if (i >= 0) { const f = marcoCara(lista[i].cara); if (f) { fr = alinearMarco(f); pl.marco = { o: fr.o.map(v => +v.toFixed(5)), x: fr.x.map(v => +v.toFixed(7)), y: fr.y.map(v => +v.toFixed(7)), n: fr.n.map(v => +v.toFixed(7)) }; } }
  }
  if (!fr) {
    if (!pl.cuerpo) ctx.aviso('Elige la cara con «Elegir la cara en la vista»');
    else ctx.aviso('La cara de este boceto ya no se encuentra: se usa su última posición');
    fr = pl.marco ? clonar(pl.marco) : marcoPlano({ base: 'XY' });
  }
  if (pl.desfase) fr = Object.assign({}, fr, { o: v3.sum(fr.o, v3.esc(fr.n, pl.desfase)) });
  return fr;
}
function marcoBoceto(o) { const r = CACHE.res[o.id]; return (r && r.guia && r.guia.fr) || marcoPlano(o.plano.base === 'CARA' ? Object.assign({}, o.plano, { base: 'XY' }) : o.plano); }

/* ===================== DOCUMENTO E HISTORIAL ===================== */
function documentoNuevo() {
  return { app: 'Mol3D', version: 1, versionPrograma: VERSION, nombre: 'Modelo', operaciones: [], fin: null, unidades: 'mm', variables: [] };
}
const finActivo = () => D.fin == null ? D.operaciones.length : clamp(D.fin, 0, D.operaciones.length);
const opPorId = id => D.operaciones.find(o => o.id === id);
const indiceOp = id => D.operaciones.findIndex(o => o.id === id);

/* ----- regeneración con caché: solo se recalcula desde la primera operación que ha cambiado ----- */
const CACHE = { claves: [], estados: [], res: {} };
let ESTADO = { cuerpos: new Map(), datos: new Map(), guias: [] };
function contextoVacio() { return { cuerpos: new Map(), datos: new Map() }; }
function claveOp(o) { const c = Object.assign({}, o); delete c.nombre; delete c.oculto; delete c.color; return JSON.stringify(c) + '|' + (o.color || ''); }
function regenerar(rapido) {
  const t0 = performance.now();
  const errExpr = resolverExpresiones();
  const ops = D.operaciones, fin = finActivo();
  let k = 0;
  while (k < fin && k < CACHE.claves.length && CACHE.claves[k] === claveOp(ops[k]) + (ops[k].nombre || '') && !errExpr[ops[k].id] && !(CACHE.res[ops[k].id] || {}).errExpr) k++;
  CACHE.claves.length = k; CACHE.estados.length = k;
  const base = k ? CACHE.estados[k - 1] : contextoVacio();
  const ctx = { cuerpos: new Map(base.cuerpos), datos: new Map(base.datos), flecha: 0.05 };
  for (let i = k; i < fin; i++) {
    const o = ops[i], res = { avisos: [], error: null, guia: null, ms: 0 };
    const ti = performance.now();
    ctx.aviso = m => { if (!res.avisos.includes(m)) res.avisos.push(m); };
    if (errExpr[o.id] && !o.suprimida) { res.error = errExpr[o.id]; res.errExpr = true; }
    else if (!o.suprimida) {
      try {
        const r = TIPOS[o.tipo].evaluar(o, ctx);
        if (r && r.guia) res.guia = r.guia;
        if (r && r.restrMal) res.restrMal = true;
        // el nombre del cuerpo sigue al de la operación que lo crea
        const cc = ctx.cuerpos.get(o.id); if (cc) ctx.cuerpos.set(o.id, Object.assign({}, cc, { nombre: o.nombre, color: cc.color }));
      } catch (e) { res.error = textoError(e); console.warn(o.nombre, e); }
    }
    res.ms = performance.now() - ti;
    CACHE.res[o.id] = res;
    CACHE.claves[i] = claveOp(o) + (o.nombre || '');
    CACHE.estados[i] = { cuerpos: new Map(ctx.cuerpos), datos: new Map(ctx.datos) };
  }
  ESTADO = { cuerpos: ctx.cuerpos, datos: ctx.datos };
  ESTADO.ms = performance.now() - t0;
  ESTADO.desde = k;
  return ESTADO;
}
function invalidarCache() { CACHE.claves.length = 0; CACHE.estados.length = 0; if (ENTORNO === 'pagina') MOTOR.invalidar = true; }
// estado justo antes de una operación (para listar los cuerpos y bocetos que puede usar)
function estadoAntes(id) {
  const i = indiceOp(id);
  if (i <= 0) return contextoVacio();
  return CACHE.estados[i - 1] || contextoVacio();
}
function estadoTras(id) { const i = indiceOp(id); return CACHE.estados[i] || null; }

/* ----- deshacer / rehacer ----- */
const HIST = { pila: [], pos: -1, max: 120 };
function guardarPaso() {
  const s = JSON.stringify(D);
  if (HIST.pila[HIST.pos] === s) return;
  HIST.pila.length = HIST.pos + 1; HIST.pila.push(s);
  if (HIST.pila.length > HIST.max) HIST.pila.shift();
  HIST.pos = HIST.pila.length - 1;
  UI.sucio = true;
  try { lsSet('mol3d_auto', s); } catch (e) { /* demasiado grande */ }
  pintarBotonesHist();
}
function deshacer() { if (HIST.pos <= 0) return; HIST.pos--; D = JSON.parse(HIST.pila[HIST.pos]); trasCambioDoc(); }
function rehacer() { if (HIST.pos >= HIST.pila.length - 1) return; HIST.pos++; D = JSON.parse(HIST.pila[HIST.pos]); trasCambioDoc(); }
function pintarBotonesHist() { const a = $('#bDeshacer'), b = $('#bRehacer'); if (a) a.disabled = HIST.pos <= 0; if (b) b.disabled = HIST.pos >= HIST.pila.length - 1; }
function trasCambioDoc() {
  if (UI.sel && !opPorId(UI.sel)) UI.sel = null;
  if (UI.edita && !opPorId(UI.edita)) salirEdicion(true);
  actualizarTodo();
  pintarBotonesHist();
}

/* ----- añadir, borrar, mover operaciones ----- */
function nombreNuevo(tipo) {
  const base = TIPOS[tipo].nombre.replace(/\s*\(.*\)$/, '');
  let n = 1; while (D.operaciones.some(o => o.nombre === base + ' ' + n)) n++;
  return base + ' ' + n;
}
// valores por defecto inteligentes: el último boceto, el último cuerpo…
function anadirOperacion(tipo, extra) {
  const o = Object.assign({ id: nuevoId('op'), tipo, nombre: nombreNuevo(tipo), oculto: false, suprimida: false }, TIPOS[tipo].nuevo(), extra || {});
  const pos = finActivo();
  const antes = pos ? CACHE.estados[pos - 1] || contextoVacio() : contextoVacio();
  const bocetos = D.operaciones.slice(0, pos).filter(x => x.tipo === 'boceto' && !x.suprimida);
  const cuerpos = Array.from(antes.cuerpos.keys());
  const ultBoceto = bocetos.length ? bocetos[bocetos.length - 1].id : '';
  if ('boceto' in o && !o.boceto) o.boceto = ultBoceto;
  if ('perfil' in o && !o.perfil) o.perfil = ultBoceto;
  if ('trayectoria' in o && !o.trayectoria) {
    const c = D.operaciones.slice(0, pos).filter(x => x.tipo === 'curva3d' || x.tipo === 'boceto');
    const t = c.reverse().find(x => x.id !== o.perfil); o.trayectoria = t ? t.id : '';
  }
  if ('bocetos' in o && !o.bocetos.length) o.bocetos = bocetos.slice(-3).map(b => b.id);
  if ('cuerpo' in o && !o.cuerpo) o.cuerpo = cuerpos[cuerpos.length - 1] || '';
  if (tipo === 'booleana') { o.objetivo = cuerpos[cuerpos.length - 2] || ''; o.herramientas = cuerpos.length > 1 ? [cuerpos[cuerpos.length - 1]] : []; }
  else if ('objetivo' in o && !o.objetivo) o.objetivo = cuerpos[cuerpos.length - 1] || '';
  // los bocetos usados por una operación se ocultan (como en los programas de CAD)
  ['boceto', 'perfil'].forEach(k => { const b = o[k] && opPorId(o[k]); if (b && tipo !== 'boceto') b.oculto = true; });
  (o.bocetos || []).forEach(id => { const b = opPorId(id); if (b) b.oculto = true; });
  if (tipo === 'boceto' && bocetos.length) { // un boceto nuevo encima del anterior, para hacer lofts
    const ult = bocetos[bocetos.length - 1];
    if (ult && extra && extra.encima) o.plano = Object.assign({}, ult.plano, { desfase: (ult.plano.desfase || 0) + 40 });
  }
  D.operaciones.splice(pos, 0, o);
  if (D.fin != null) D.fin = pos + 1;
  UI.sel = o.id;
  return o;
}
function dependientes(id) {
  const r = new Set([id]); let cambio = true;
  while (cambio) {
    cambio = false;
    for (const o of D.operaciones) if (!r.has(o.id) && refsDe(o).some(x => r.has(x))) { r.add(o.id); cambio = true; }
  }
  r.delete(id);
  return D.operaciones.filter(o => r.has(o.id));
}
function borrarOperacion(id, conDependientes) {
  const dep = dependientes(id);
  const quitar = new Set([id].concat(conDependientes ? dep.map(o => o.id) : []));
  const i = indiceOp(id);
  const fin = finActivo();
  const antesDelFin = D.operaciones.slice(0, fin).filter(o => quitar.has(o.id)).length;
  D.operaciones = D.operaciones.filter(o => !quitar.has(o.id));
  if (D.fin != null) D.fin = fin - antesDelFin;
  if (D.fin != null && D.fin >= D.operaciones.length) D.fin = null;
  if (UI.sel && quitar.has(UI.sel)) UI.sel = D.operaciones[Math.min(i, D.operaciones.length - 1)] ? D.operaciones[Math.min(i, D.operaciones.length - 1)].id : null;
  if (UI.edita && quitar.has(UI.edita)) salirEdicion(true);
}
// mover arriba/abajo comprobando que nadie use algo que quede después
function moverOperacion(id, d) {
  const i = indiceOp(id), j = i + d;
  if (j < 0 || j >= D.operaciones.length) return false;
  const a = D.operaciones[i], b = D.operaciones[j];
  const [primero, segundo] = d < 0 ? [a, b] : [b, a]; // tras el cambio, «primero» queda antes
  if (refsDe(segundo).length && refsDe(primero).includes(segundo.id)) {
    aviso('«' + esc(primero.nombre) + '» usa «' + esc(segundo.nombre) + '»: no puede ir antes'); return false;
  }
  D.operaciones[i] = b; D.operaciones[j] = a;
  return true;
}
function duplicarOperacion(id) {
  const o = opPorId(id); if (!o) return;
  const c = clonar(o); c.id = nuevoId('op'); c.nombre = nombreNuevo(o.tipo);
  const i = indiceOp(id); D.operaciones.splice(i + 1, 0, c);
  if (D.fin != null && D.fin > i) D.fin++;
  UI.sel = c.id;
}

/* ----- archivo ----- */
function guardarProyecto() {
  const s = JSON.stringify(D, null, 1);
  descargar(nombreArchivo(D.nombre) + '.mol3d.json', s, 'application/json');
  UI.sucio = false; aviso('Proyecto guardado');
}
function cargarDocumento(obj) {
  if (!obj || !Array.isArray(obj.operaciones)) throw new Error('no es un proyecto de Mol3D');
  D = Object.assign(documentoNuevo(), obj);
  if (!Array.isArray(D.variables)) D.variables = [];
  // compatibilidad: completar parámetros nuevos con los valores por defecto
  D.operaciones.forEach(o => { if (TIPOS[o.tipo]) { const def = TIPOS[o.tipo].nuevo(); for (const k in def) if (!(k in o)) o[k] = def[k]; } });
  D.operaciones = D.operaciones.filter(o => TIPOS[o.tipo]);
  const nums = D.operaciones.map(o => parseInt(String(o.id).replace(/\D/g, ''), 10) || 0);
  contadorId = Math.max(contadorId, ...nums, 0) + 1;
  UI.sel = null; UI.edita = null; UI.curva = -1; UI.punto = -1;
  invalidarCache();
  HIST.pila = []; HIST.pos = -1;
}
async function abrirProyecto() {
  const f = await abrirArchivo('.json,.mol3d');
  if (!f) return;
  try { salirEdicion(true); cargarDocumento(JSON.parse(f.datos)); guardarPaso(); UI.sucio = false; actualizarTodo(); alTerminar(() => camara('encuadrar')); aviso('Abierto: ' + esc(f.nombre)); }
  catch (e) { aviso('No se puede abrir: ' + esc(e.message)); }
}

/* ===================== VARIABLES Y EXPRESIONES =====================
   D.variables = [{ nombre, expr, nota }] — cada una puede usar las anteriores.
   En cualquier campo numérico se puede escribir una expresión (ancho/2 + 5); se guarda en o.expr[campo]
   y el valor calculado en el propio campo, así la caché del historial ve el cambio. */
const FUNC_EXPR = { sin: x => Math.sin(rad(x)), cos: x => Math.cos(rad(x)), tan: x => Math.tan(rad(x)), asin: x => grados(Math.asin(x)), acos: x => grados(Math.acos(x)), atan: x => grados(Math.atan(x)),
  sqrt: Math.sqrt, raiz: Math.sqrt, abs: Math.abs, round: Math.round, redondear: Math.round, floor: Math.floor, ceil: Math.ceil, min: Math.min, max: Math.max, hypot: Math.hypot };
const CONST_EXPR = { pi: Math.PI, PI: Math.PI };
// analizador descendente: + - * / % ^, paréntesis, funciones y variables (sin eval)
function evaluarExpr(txt, vars) {
  const s = String(txt).replace(/,/g, '.').trim();
  let i = 0;
  const err = m => { throw new Error(m); };
  const esp = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  const ver = c => { esp(); return s[i] === c; };
  function primario() {
    esp();
    if (s[i] === '(') { i++; const v = suma(); esp(); if (s[i] !== ')') err('falta un paréntesis «)»'); i++; return v; }
    if (s[i] === '-') { i++; return -potencia(); }
    if (s[i] === '+') { i++; return potencia(); }
    const mn = /^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i.exec(s.slice(i));
    if (mn) { i += mn[0].length; return parseFloat(mn[0]); }
    const mi = /^[A-Za-z_áéíóúñÁÉÍÓÚÑ][\wáéíóúñÁÉÍÓÚÑ]*/.exec(s.slice(i));
    if (mi) {
      i += mi[0].length; const n = mi[0];
      if (ver('(')) {
        i++; const args = [];
        if (!ver(')')) { args.push(suma()); while (ver(',') || ver(';')) { i++; args.push(suma()); } }
        esp(); if (s[i] !== ')') err('falta «)» en ' + n); i++;
        const f = FUNC_EXPR[n.toLowerCase()]; if (!f) err('función desconocida: ' + n);
        return f(...args);
      }
      if (vars && Object.prototype.hasOwnProperty.call(vars, n)) { if (!isFinite(vars[n])) err('la variable «' + n + '» tiene un error'); return vars[n]; }
      if (CONST_EXPR[n] != null) return CONST_EXPR[n];
      err('variable desconocida: ' + n);
    }
    err(i < s.length ? 'no se entiende «' + s.slice(i, i + 8) + '»' : 'expresión incompleta');
  }
  function potencia() { const b = primario(); if (ver('^')) { i++; return Math.pow(b, potencia()); } return b; }
  function producto() { let v = potencia(); for (;;) { if (ver('*')) { i++; v *= potencia(); } else if (ver('/')) { i++; v /= potencia(); } else if (ver('%')) { i++; v %= potencia(); } else return v; } }
  function suma() { let v = producto(); for (;;) { if (ver('+')) { i++; v += producto(); } else if (ver('-')) { i++; v -= producto(); } else return v; } }
  if (!s) err('expresión vacía');
  const v = suma(); esp();
  if (i < s.length) err('sobra «' + s.slice(i, i + 8) + '»');
  if (!isFinite(v)) err('el resultado no es un número');
  return v;
}
const esNumeroSimple = t => /^\s*[-+]?(\d+[.,]?\d*|[.,]\d+)(e[-+]?\d+)?\s*$/i.test(String(t));
function valoresVariables() {
  const vars = {}, errores = {};
  (D.variables || []).forEach(v => {
    if (!v.nombre) return;
    try { vars[v.nombre] = evaluarExpr(v.expr, vars); } catch (e) { errores[v.nombre] = e.message; vars[v.nombre] = NaN; }
  });
  return { vars, errores };
}
// calcula todas las expresiones de las operaciones; devuelve { idOp: mensaje de error }
function resolverExpresiones() {
  const { vars } = valoresVariables(), err = {};
  for (const o of D.operaciones) {
    if (!o.expr) continue;
    for (const k in o.expr) {
      try {
        let v = evaluarExpr(o.expr[k], vars);
        const campo = (TIPOS[o.tipo].campos || []).find(c => c.k === k.replace(/\.\d+$/, ''));
        if (campo && campo.t === 'int') v = Math.round(v);
        if (getK(o, k) !== v) setK(o, k, +v.toFixed(6));
      } catch (e) { err[o.id] = 'Expresión de «' + k + '» (' + o.expr[k] + '): ' + e.message; }
    }
  }
  return err;
}
function nombreVariableValido(n) { return /^[A-Za-z_áéíóúñÁÉÍÓÚÑ][\wáéíóúñÁÉÍÓÚÑ]*$/.test(n) && !FUNC_EXPR[n.toLowerCase()] && !CONST_EXPR[n]; }

/* ----- panel de variables ----- */
function pintarVariables() {
  const cont = $('#variables'); if (!cont) return;
  const lista = D.variables || [], { vars, errores } = valoresVariables();
  $('#cuentaVars').textContent = lista.length;
  cont.innerHTML = lista.length
    ? '<table class="tabla-vars">' + lista.map(v => '<tr title="' + esc(v.nota || '') + '"><td class="nv">' + esc(v.nombre) + '</td><td class="ev">' + esc(v.expr) + '</td><td class="vv' + (errores[v.nombre] ? ' rojo' : '') + '">' + (errores[v.nombre] ? '⚠' : fmt(vars[v.nombre], 3)) + '</td></tr>').join('') + '</table>'
    : '<p class="nota">Sin variables. Crea por ejemplo <code>ancho = 80</code> y escribe <code>ancho/2</code> en cualquier medida.</p>';
}
function dialogoVariables() {
  const filas = () => (D.variables || []).map((v, i) => '<tr><td><input type="text" data-vn="' + i + '" value="' + esc(v.nombre) + '" placeholder="nombre"></td><td><input type="text" data-ve="' + i + '" value="' + esc(v.expr) + '" placeholder="80 o ancho/2"></td><td class="vv" data-vv="' + i + '"></td><td><input type="text" data-vt="' + i + '" value="' + esc(v.nota || '') + '" placeholder="nota"></td><td><button data-vq="' + i + '" title="Quitar">✕</button></td></tr>').join('');
  const m = dialogo('𝑥 Variables', '<p class="nota">Medidas con nombre que se pueden usar en cualquier campo numérico: escribe <code>ancho</code>, <code>ancho/2</code> o <code>grosor*2 + 1</code>. Cada variable puede usar las de encima. Funciones: sin, cos, tan (en grados), sqrt, abs, round, min, max; y pi.</p>' +
    '<table class="tabla-vars edit"><thead><tr><th>Nombre</th><th>Expresión</th><th>Valor</th><th>Nota</th><th></th></tr></thead><tbody id="vFilas"></tbody></table>' +
    '<div class="col2"><button id="vNueva">+ Variable</button><button id="vAplicar" class="primario">✓ Aplicar</button></div><p class="nota" id="vMsg"></p>', true);
  let copia = clonar(D.variables || []);
  const pintar = () => {
    const tb = $('#vFilas'); const guardado = D.variables; D.variables = copia; tb.innerHTML = filas(); const { vars, errores } = valoresVariables(); D.variables = guardado;
    copia.forEach((v, i) => { const c = tb.querySelector('[data-vv="' + i + '"]'); c.textContent = errores[v.nombre] ? '⚠ ' + errores[v.nombre] : (v.nombre ? fmt(vars[v.nombre], 4) : ''); c.classList.toggle('rojo', !!errores[v.nombre]); });
    tb.querySelectorAll('[data-vn]').forEach(e => e.onchange = () => { copia[+e.dataset.vn].nombre = e.value.trim(); pintar(); });
    tb.querySelectorAll('[data-ve]').forEach(e => e.onchange = () => { copia[+e.dataset.ve].expr = e.value.trim(); pintar(); });
    tb.querySelectorAll('[data-vt]').forEach(e => e.onchange = () => { copia[+e.dataset.vt].nota = e.value; });
    tb.querySelectorAll('[data-vq]').forEach(e => e.onclick = () => { copia.splice(+e.dataset.vq, 1); pintar(); });
  };
  pintar();
  $('#vNueva').onclick = () => { let n = 1; while (copia.some(v => v.nombre === 'v' + n)) n++; copia.push({ nombre: 'v' + n, expr: '10', nota: '' }); pintar(); const ins = m.querySelectorAll('[data-vn]'); ins[ins.length - 1].select(); };
  $('#vAplicar').onclick = () => {
    const malos = copia.filter(v => !nombreVariableValido(v.nombre)).map(v => v.nombre || '(vacío)');
    const rep = copia.map(v => v.nombre).filter((n, i, a) => a.indexOf(n) !== i);
    if (malos.length) { $('#vMsg').textContent = 'Nombres no válidos: ' + malos.join(', ') + ' (letras, números y _, empezando por letra; no pueden ser nombres de funciones)'; return; }
    if (rep.length) { $('#vMsg').textContent = 'Nombres repetidos: ' + rep.join(', '); return; }
    D.variables = copia; cerrarDialogo(); guardarPaso(); actualizarConAviso(); aviso('Variables aplicadas');
  };
}

/* ===================== VISTA 3D (Three.js, Z hacia arriba) ===================== */
const G = { renderer: null, scene: null, cam: null, ctl: null, tc: null, cuerpos: null, guias: null, edicion: null, rejilla: null, ejes: null,
  pend: false, cacheGeo: new WeakMap(), modo: 'sombreado', tam: 200, mallasPick: [], texPunto: null };
function texturaPunto() {
  if (G.texPunto) return G.texPunto;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  x.beginPath(); x.arc(32, 32, 26, 0, Math.PI * 2); x.fillStyle = '#fff'; x.fill();
  x.lineWidth = 7; x.strokeStyle = 'rgba(0,0,0,.55)'; x.stroke();
  G.texPunto = new T.CanvasTexture(c); G.texPunto.colorSpace = T.SRGBColorSpace;
  return G.texPunto;
}
function iniciar3D() {
  const cv = $('#c3d');
  const r = G.renderer = new T.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true });
  r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.0; r.outputColorSpace = T.SRGBColorSpace;
  r.localClippingEnabled = true;
  const s = G.scene = new T.Scene();
  const pm = new T.PMREMGenerator(r);
  s.environment = pm.fromScene(new T.RoomEnvironment(), 0.04).texture;
  s.environmentIntensity = 0.6;
  T.Object3D.DEFAULT_UP.set(0, 0, 1);
  G.cam = new T.PerspectiveCamera(35, 1, 0.5, 200000);
  G.cam.up.set(0, 0, 1);
  G.cam.position.set(260, -320, 220);
  G.ctl = new T.OrbitControls(G.cam, cv);
  G.ctl.enableDamping = false; G.ctl.screenSpacePanning = true; G.ctl.zoomToCursor = true;
  G.ctl.addEventListener('change', pedirRender);
  const hemi = new T.HemisphereLight(0xffffff, 0xcfc8bc, 0.7); hemi.position.set(0, 0, 1); s.add(hemi);
  const luz = G.luz = new T.DirectionalLight(0xffffff, 1.7); luz.position.set(-300, -400, 700); s.add(luz);
  const luz2 = new T.DirectionalLight(0xffffff, 0.5); luz2.position.set(400, 300, 200); s.add(luz2);
  G.cuerpos = new T.Group(); s.add(G.cuerpos);
  G.guias = new T.Group(); s.add(G.guias);
  G.edicion = new T.Group(); G.edicion.renderOrder = 10; s.add(G.edicion);
  G.tc = new T.TransformControls(G.cam, cv);
  G.tc.setSize(0.8);
  G.tc.addEventListener('change', pedirRender);
  G.tc.addEventListener('dragging-changed', e => { G.ctl.enabled = !e.value; });
  s.add(G.tc.getHelper());
  new ResizeObserver(() => ajustar3D()).observe(cv.parentElement);
  colores3D();
  iniciarEventosVista(cv);
}
function colores3D() {
  if (!G.scene) return;
  const oscuro = document.documentElement.dataset.theme === 'dark';
  G.scene.background = new T.Color(oscuro ? '#1a1f25' : '#eef0f2');
  if (G.rejilla) { G.scene.remove(G.rejilla); G.rejilla.traverse(o => o.geometry && o.geometry.dispose()); }
  if (G.ejes) { G.scene.remove(G.ejes); }
  const tam = Math.max(100, Math.pow(10, Math.ceil(Math.log10(G.tam * 3))));
  const paso = tam / 20;
  const g = new T.GridHelper(tam, tam / paso * 5, oscuro ? 0x2c343e : 0xdadde2, oscuro ? 0x232930 : 0xe6e8eb);
  g.rotation.x = Math.PI / 2;
  const g2 = new T.GridHelper(tam, tam / paso, oscuro ? 0x3a4450 : 0xc4c8ce, oscuro ? 0x3a4450 : 0xc4c8ce);
  g2.rotation.x = Math.PI / 2; g2.position.z = 0.01;
  [g, g2].forEach(x => { x.material.transparent = true; x.material.opacity = 0.9; x.material.depthWrite = false; });
  G.rejilla = new T.Group(); G.rejilla.add(g, g2); G.rejilla.renderOrder = -1; G.scene.add(G.rejilla);
  const L = tam / 4;
  const eg = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, L, 0, 0, 0, 0, 0, 0, L, 0, 0, 0, 0, 0, 0, L], 3));
  eg.setAttribute('color', new T.Float32BufferAttribute([0.85, 0.2, 0.2, 0.85, 0.2, 0.2, 0.2, 0.65, 0.2, 0.2, 0.65, 0.2, 0.2, 0.4, 0.9, 0.2, 0.4, 0.9], 3));
  G.ejes = new T.LineSegments(eg, new T.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8 }));
  G.ejes.renderOrder = 1; G.scene.add(G.ejes);
  pedirRender();
}
function ajustar3D() {
  const cv = $('#c3d'), r = cv.parentElement.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return;
  G.renderer.setSize(r.width, r.height, false);
  G.cam.aspect = r.width / r.height; G.cam.updateProjectionMatrix(); pedirRender();
}
function pedirRender() {
  if (G.pend) return; G.pend = true;
  requestAnimationFrame(() => { G.pend = false; G.renderer.render(G.scene, G.cam); });
}
function vaciar(grupo) {
  for (const o of grupo.children.slice()) {
    grupo.remove(o);
    o.traverse(x => { if (x.userData.propio) { if (x.geometry) x.geometry.dispose(); if (x.material && x.material.dispose) x.material.dispose(); } });
  }
}

/* ----- geometría de los cuerpos (en caché por forma: si no cambia, no se vuelve a triangular) ----- */
function geometriaCuerpo(c) {
  const clave = c.tipo === 'brep' ? c.forma : c.malla;
  let g = G.cacheGeo.get(clave);
  if (g) return g;
  if (c.tipo === 'brep') {
    // malla y aristas de la vista: del worker (FormaRemota) o calculadas aquí
    const m = esRemota(c.forma) ? datosDe(c.forma, 'vista') : datoForma(c.forma, 'vista');
    if (!m) return null;   // aún no ha llegado: se pinta al llegar
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(m.pos, 3));
    geo.setAttribute('normal', new T.BufferAttribute(m.nor, 3));
    geo.setIndex(new T.BufferAttribute(m.idx, 1));
    let lin = null;
    if (m.lineas) { lin = new T.BufferGeometry(); lin.setAttribute('position', new T.BufferAttribute(m.lineas, 3)); }
    g = { geo, lin, grupos: m.grupos, tris: m.idx.length / 3 };
  } else {
    let geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(c.malla.pos, 3));
    geo.setIndex(new T.BufferAttribute(c.malla.idx, 1));
    geo = T.toCreasedNormals(geo, rad(50));
    const lin = null;
    g = { geo, lin, tris: c.malla.idx.length / 3 };
  }
  G.cacheGeo.set(clave, g);
  return g;
}
function materialCuerpo(color, abierta, sel) {
  const m = new T.MeshStandardMaterial({ color: new T.Color(color), roughness: 0.55, metalness: 0.05, side: abierta ? T.DoubleSide : T.FrontSide,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, emissive: sel ? new T.Color(cssVar('--acento') || '#1f6fd1') : new T.Color(0), emissiveIntensity: sel ? 0.12 : 0 });
  if (G.modo === 'rayos') { m.transparent = true; m.opacity = 0.35; m.depthWrite = false; }
  if (G.modo === 'alambre') m.wireframe = true;
  m.userData.propio = true;
  return m;
}
function construirEscena() {
  vaciar(G.cuerpos); vaciar(G.guias);
  G.mallasPick = [];
  const caja = new T.Box3();
  const editando = UI.edita && opPorId(UI.edita);
  for (const c of ESTADO.cuerpos.values()) {
    const op = opPorId(c.id);
    if (op && op.oculto) continue;
    let g;
    try { g = geometriaCuerpo(c); } catch (e) { console.warn(e); continue; }
    if (!g) continue;
    const sel = UI.cuerpoSel === c.id;
    const m = new T.Mesh(g.geo, materialCuerpo(c.color, c.abierta, sel));
    m.userData = { cuerpo: c.id, propio: false };
    m.material.userData.propio = true;
    if (editando && ['aristas', 'caras'].includes(TIPOS[editando.tipo].edita)) { m.material.transparent = true; m.material.opacity = 0.55; }
    G.cuerpos.add(m); G.mallasPick.push(m);
    if (CORTE.activo) {
      // el interior cortado se ve en rojo (caras de detrás), como el rayado de una sección
      m.material.clippingPlanes = [planoCorte()];
      const atras = new T.Mesh(g.geo, new T.MeshBasicMaterial({ color: 0xc8463a, side: T.BackSide, clippingPlanes: [planoCorte()] }));
      atras.material.userData.propio = true; atras.userData.propio = false; G.cuerpos.add(atras);
    }
    if (g.lin && G.modo !== 'alambre' && c.tipo === 'brep') {
      const l = new T.LineSegments(g.lin, new T.LineBasicMaterial({ color: sel ? 0x0b3d80 : 0x1d232b, transparent: true, opacity: c.tipo === 'brep' ? 0.75 : 0.25 }));
      l.material.userData.propio = true; l.userData.propio = false;
      if (CORTE.activo) l.material.clippingPlanes = [planoCorte()];
      G.cuerpos.add(l);
    }
    g.geo.computeBoundingBox(); caja.union(g.geo.boundingBox);
  }
  // guías: bocetos, curvas 3D, jaulas y elementos implícitos
  const fin = finActivo();
  D.operaciones.slice(0, fin).forEach(o => {
    const res = CACHE.res[o.id]; if (!res || !res.guia || o.suprimida) return;
    const ed = o.id === UI.edita;
    if (o.oculto && !ed) return;
    if ((o.tipo === 'jaula' || o.tipo === 'sdf') && !ed && UI.sel !== o.id) return;
    dibujarGuia(o, res.guia, ed, caja);
  });
  if (!caja.isEmpty()) {
    const t = caja.getSize(new T.Vector3()).length();
    if (Math.abs(t - G.tam) / G.tam > 0.6) { G.tam = Math.max(50, t); colores3D(); }
  }
  G.cajaEscena = caja;
  construirEdicion();
  pedirRender();
}
function lineaDe(pts3, color, opac = 1, cerrada = false, sobre = false, discontinua = false) {
  const arr = []; pts3.forEach(p => arr.push(p[0], p[1], p[2]));
  if (cerrada && pts3.length > 2) arr.push(pts3[0][0], pts3[0][1], pts3[0][2]);
  const geo = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(arr, 3));
  const mat = discontinua ? new T.LineDashedMaterial({ color, dashSize: G.tam / 150, gapSize: G.tam / 220, transparent: true, opacity: opac, depthTest: !sobre })
    : new T.LineBasicMaterial({ color, transparent: true, opacity: opac, depthTest: !sobre });
  const l = new T.Line(geo, mat);
  if (discontinua) l.computeLineDistances();
  l.userData.propio = true; if (sobre) l.renderOrder = 5;
  return l;
}
function puntosDe(pts3, colores, tam = 11) {
  const arr = [], col = [];
  pts3.forEach((p, i) => { arr.push(p[0], p[1], p[2]); const c = new T.Color(colores[i] || colores[0]); col.push(c.r, c.g, c.b); });
  const geo = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(arr, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  const p = new T.Points(geo, new T.PointsMaterial({ size: tam, sizeAttenuation: false, vertexColors: true, map: texturaPunto(), alphaTest: 0.4, depthTest: false, transparent: true }));
  p.userData.propio = true; p.renderOrder = 12;
  return p;
}
function dibujarGuia(o, g, ed, caja) {
  const colCurva = ed ? 0x1f6fd1 : 0x3d7fd6;
  if (g.tipo === 'boceto' || g.tipo === 'curva3d') {
    g.curvas.forEach((c, i) => {
      if (c.pts3.length > 1) {
        const selc = ed && i === UI.curva;
        G.guias.add(lineaDe(c.pts3, c.error ? 0xd04030 : selc ? 0xe07b00 : colCurva, ed ? 1 : 0.85, false, ed));
        c.pts3.forEach(p => caja.expandByPoint(new T.Vector3(p[0], p[1], p[2])));
      }
      if (ed && c.tipo === 'nurbs' && c.ctrl.length > 1) G.guias.add(lineaDe(c.ctrl, 0x8a94a3, 0.9, c.cerrada, true, true));
    });
  } else if (g.tipo === 'jaula' && ed) {
    const seg = [];
    g.aristas.forEach(([a, b]) => seg.push(...g.V[a], ...g.V[b]));
    const geo = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(seg, 3));
    const l = new T.LineSegments(geo, new T.LineBasicMaterial({ color: 0x2a6fd6, transparent: true, opacity: 0.9, depthTest: false }));
    l.userData.propio = true; l.renderOrder = 6; G.guias.add(l);
  } else if (g.tipo === 'sdf' && ed) {
    g.elementos.forEach((e, i) => {
      if (e.tipo === 'capsula') G.guias.add(lineaDe([e.c, e.c2], i === UI.elemento ? 0xe07b00 : 0x2a6fd6, 0.9, false, true));
    });
  }
}

/* ----- proyección y selección en pantalla ----- */
function aPantalla(p) {
  const v = new T.Vector3(p[0], p[1], p[2]).project(G.cam);
  const r = G.renderer.domElement.getBoundingClientRect();
  return [(v.x + 1) / 2 * r.width, (1 - v.y) / 2 * r.height, v.z];
}
function posRaton(ev) { const r = G.renderer.domElement.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }
function rayoDe(ev) {
  const r = G.renderer.domElement.getBoundingClientRect(), ray = new T.Raycaster();
  ray.setFromCamera(new T.Vector2((ev.clientX - r.left) / r.width * 2 - 1, -(ev.clientY - r.top) / r.height * 2 + 1), G.cam);
  return ray;
}
// punto del plano del boceto bajo el ratón (coordenadas u, v del boceto)
function puntoEnPlano(ev, fr) {
  const ray = rayoDe(ev);
  const pl = new T.Plane().setFromNormalAndCoplanarPoint(new T.Vector3(...fr.n), new T.Vector3(...fr.o));
  const q = new T.Vector3();
  if (!ray.ray.intersectPlane(pl, q)) return null;
  return a2d(fr, [q.x, q.y, q.z]);
}
function masCercano(ev, pts3, maxPx = 10) {
  const m = posRaton(ev); let mejor = -1, dm = maxPx;
  pts3.forEach((p, i) => { const s = aPantalla(p); if (s[2] > 1) return; const d = Math.hypot(s[0] - m[0], s[1] - m[1]); if (d < dm) { dm = d; mejor = i; } });
  return mejor;
}
function distPantallaPolilinea(m, pts3) {
  let dm = Infinity, seg = -1;
  const S = pts3.map(aPantalla);
  for (let i = 0; i < S.length - 1; i++) {
    const a = S[i], b = S[i + 1], ab = [b[0] - a[0], b[1] - a[1]], l2 = ab[0] * ab[0] + ab[1] * ab[1];
    const t = l2 ? clamp(((m[0] - a[0]) * ab[0] + (m[1] - a[1]) * ab[1]) / l2, 0, 1) : 0;
    const d = Math.hypot(m[0] - a[0] - ab[0] * t, m[1] - a[1] - ab[1] * t);
    if (d < dm) { dm = d; seg = i; }
  }
  return { d: dm, seg };
}
function cuerpoBajoRaton(ev) {
  const hit = rayoDe(ev).intersectObjects(G.mallasPick, false)[0];
  return hit ? hit.object.userData.cuerpo : null;
}

/* ----- cámara ----- */
function camara(tipo, marco) {
  const bb = (G.cajaEscena && !G.cajaEscena.isEmpty()) ? G.cajaEscena.clone() : new T.Box3(new T.Vector3(-50, -50, 0), new T.Vector3(50, 50, 50));
  const c = bb.getCenter(new T.Vector3()), radio = Math.max(10, bb.getSize(new T.Vector3()).length() / 2);
  const fv = G.cam.fov * Math.PI / 180, fh = 2 * Math.atan(Math.tan(fv / 2) * G.cam.aspect);
  const d = radio / Math.sin(Math.min(fv, fh) / 2) * 1.05;
  let dir = { encuadrar: [0.55, -0.7, 0.48], iso: [0.55, -0.7, 0.48], frente: [0, -1, 0.0001], lado: [1, 0, 0.0001], planta: [0, -0.0001, 1], detras: [0, 1, 0.0001], izquierda: [-1, 0, 0.0001] }[tipo];
  if (tipo === 'normal' && marco) dir = marco.n.slice();
  if (!dir) dir = [0.55, -0.7, 0.48];
  const n = Math.hypot(...dir);
  if (tipo === 'normal' && marco) { G.cam.up.set(...marco.y); c.set(...marco.o).add(new T.Vector3(...marco.x).multiplyScalar(0)); }
  else G.cam.up.set(0, 0, 1);
  if (tipo === 'normal' && marco) {
    const cb = G.cajaEscena && !G.cajaEscena.isEmpty() ? G.cajaEscena.getCenter(new T.Vector3()) : new T.Vector3(...marco.o);
    const q = a2d(marco, [cb.x, cb.y, cb.z]); const p = a3d(marco, q); c.set(p[0], p[1], p[2]);
  }
  G.cam.position.set(c.x + dir[0] / n * d, c.y + dir[1] / n * d, c.z + dir[2] / n * d);
  G.ctl.target.copy(c); G.cam.lookAt(c); G.ctl.update(); pedirRender();
}
function imagenPNG() {
  const r = G.renderer, pr = r.getPixelRatio();
  const tcv = G.tc.getHelper().visible; G.tc.getHelper().visible = false;
  r.setPixelRatio(Math.max(3, pr)); ajustar3D(); r.render(G.scene, G.cam);
  r.domElement.toBlob(b => { descargar(nombreArchivo(D.nombre) + '.png', b); r.setPixelRatio(pr); G.tc.getHelper().visible = tcv; ajustar3D(); aviso('Imagen guardada'); }, 'image/png');
}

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

/* ===================== TEXTO EN EL BOCETO =====================
   El texto se dibuja en un lienzo con la fuente elegida y se calcan sus contornos (marching squares)
   con simplificación de Douglas-Peucker. Cada contorno es una polilínea cerrada: las letras con hueco
   (o, a, e…) quedan como agujeros al extruir. */
function contornosTexto(txt, fuente, negrita, cursiva, alto) {
  const lineas = String(txt).split('\n');
  const fs = 220, pad = 24;
  const cv = document.createElement('canvas'), x = cv.getContext('2d');
  const f = (cursiva ? 'italic ' : '') + (negrita ? 'bold ' : '') + fs + 'px "' + fuente.replace(/"/g, '') + '", sans-serif';
  x.font = f;
  const anchos = lineas.map(l => x.measureText(l).width), interl = fs * 1.15;
  const W = Math.ceil(Math.max(1, ...anchos)) + pad * 2, H = Math.ceil(interl * lineas.length) + pad * 2;
  if (W * H > 3e7) throw new Error('el texto es demasiado largo');
  cv.width = W; cv.height = H;
  x.font = f; x.fillStyle = '#000'; x.textBaseline = 'alphabetic';
  lineas.forEach((l, i) => x.fillText(l, pad, pad + fs * 0.92 + i * interl));
  const d = x.getImageData(0, 0, W, H).data;
  const den = (i, j) => (i < 0 || j < 0 || i >= W || j >= H) ? false : d[(j * W + i) * 4 + 3] > 127;
  // marching squares: segmentos entre puntos medios de las aristas de cada celda
  const segs = new Map(), clave = (a, b) => a + ',' + b;
  const anade = (a, b) => { segs.set(clave(a[0], a[1]), b); };
  for (let j = -1; j < H; j++) for (let i = -1; i < W; i++) {
    const tl = den(i, j), tr = den(i + 1, j), br = den(i + 1, j + 1), bl = den(i, j + 1);
    const c = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
    if (c === 0 || c === 15) continue;
    // puntos medios (en coordenadas ×2 para que sean enteros): arriba, derecha, abajo, izquierda
    const T_ = [2 * i + 1, 2 * j], R_ = [2 * i + 2, 2 * j + 1], B_ = [2 * i + 1, 2 * j + 2], L_ = [2 * i, 2 * j + 1];
    // sentido: el interior queda a la izquierda
    switch (c) {
      case 1: anade(L_, B_); break; case 2: anade(B_, R_); break; case 3: anade(L_, R_); break;
      case 4: anade(R_, T_); break; case 5: anade(L_, T_); anade(R_, B_); break; case 6: anade(B_, T_); break;
      case 7: anade(L_, T_); break; case 8: anade(T_, L_); break; case 9: anade(T_, B_); break;
      case 10: anade(T_, R_); anade(B_, L_); break; case 11: anade(T_, R_); break; case 12: anade(R_, L_); break;
      case 13: anade(R_, B_); break; case 14: anade(B_, L_); break;
    }
  }
  const lazos = [];
  const usados = new Set();
  for (const [k0] of segs) {
    if (usados.has(k0)) continue;
    const lazo = []; let k = k0, n = 0;
    while (!usados.has(k) && segs.has(k) && n++ < 1e6) { usados.add(k); const [a, b] = k.split(',').map(Number); lazo.push([a / 2, b / 2]); const sig = segs.get(k); k = clave(sig[0], sig[1]); }
    if (lazo.length >= 4) lazos.push(lazo);
  }
  // simplificar y pasar a mm (y hacia arriba)
  const esc = alto / fs;
  const base = pad + fs * 0.92;
  return lazos.map(l => douglasCerrado(l, 0.7).map(p => [+((p[0] - pad) * esc).toFixed(3), +((base - p[1]) * esc).toFixed(3)])).filter(l => l.length >= 3 && Math.abs(areaPoligono(l)) > (alto * alto) * 1e-4);
}
function douglasCerrado(pts, tol) {
  // se parte por el punto más lejano del primero y se simplifica cada mitad
  let far = 0, dm = -1; pts.forEach((p, i) => { const d = Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]); if (d > dm) { dm = d; far = i; } });
  const a = douglas(pts.slice(0, far + 1), tol), b = douglas(pts.slice(far).concat([pts[0]]), tol);
  return a.slice(0, -1).concat(b.slice(0, -1));
}
function douglas(P, tol) {
  if (P.length < 3) return P.slice();
  const A = P[0], B = P[P.length - 1], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1e-9;
  let mi = 0, md = -1;
  for (let i = 1; i < P.length - 1; i++) { const d = Math.abs((P[i][0] - A[0]) * dy - (P[i][1] - A[1]) * dx) / L; if (d > md) { md = d; mi = i; } }
  if (md <= tol) return [A, B];
  return douglas(P.slice(0, mi + 1), tol).slice(0, -1).concat(douglas(P.slice(mi), tol));
}
function dialogoTexto(o, punto) {
  const g = (k, d) => lsGet('mol3d_txt_' + k, d);
  const fuentes = ['Arial', 'Arial Black', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Georgia', 'Times New Roman', 'Courier New', 'Impact', 'Comic Sans MS', 'DejaVu Sans', 'Liberation Sans', 'Ubuntu', 'Segoe UI'];
  dialogo('T Texto en el boceto', '<p class="nota">El texto se convierte en contornos cerrados en el boceto (u, v), con la esquina de abajo a la izquierda en el punto pinchado. Usa las fuentes instaladas en este ordenador.</p>' +
    '<label class="fila col"><span>Texto (varias líneas con Intro)</span><textarea id="tTxt" rows="2">' + esc(g('t', 'Mol3D')) + '</textarea></label>' +
    '<label class="fila"><span>Fuente</span><input type="text" id="tFuente" list="tListaF" value="' + esc(g('f', 'Arial Black')) + '"><datalist id="tListaF">' + fuentes.map(f => '<option value="' + f + '">').join('') + '</datalist></label>' +
    '<label class="fila"><span>Alto de las letras</span><span class="con-u"><input type="number" id="tAlto" step="1" value="' + g('h', 20) + '"><i>mm</i></span></label>' +
    '<label class="fila chk"><input type="checkbox" id="tNeg"' + (g('n', '1') === '1' ? ' checked' : '') + '> Negrita</label><label class="fila chk"><input type="checkbox" id="tCur"' + (g('c', '0') === '1' ? ' checked' : '') + '> Cursiva</label>' +
    '<p class="nota" id="tInfo"></p><button id="tOk" class="primario ancho">✓ Poner el texto</button>');
  $('#tOk').onclick = () => {
    const t = $('#tTxt').value, f = $('#tFuente').value || 'Arial', h = Math.max(0.5, +$('#tAlto').value || 20), n = $('#tNeg').checked, c = $('#tCur').checked;
    lsSet('mol3d_txt_t', t); lsSet('mol3d_txt_f', f); lsSet('mol3d_txt_h', h); lsSet('mol3d_txt_n', n ? '1' : '0'); lsSet('mol3d_txt_c', c ? '1' : '0');
    if (!t.trim()) { $('#tInfo').textContent = 'Escribe un texto'; return; }
    let L;
    try { L = contornosTexto(t, f, n, c, h); } catch (e) { $('#tInfo').textContent = 'Error: ' + e.message; return; }
    if (!L.length) { $('#tInfo').textContent = 'No ha salido ningún contorno (¿la fuente existe?)'; return; }
    L.forEach(l => o.curvas.push({ tipo: 'polilinea', cerrada: true, pts: l.map(p => [+(p[0] + punto[0]).toFixed(3), +(p[1] + punto[1]).toFixed(3)]), texto: true }));
    cerrarDialogo(); UI.herramienta = 'sel'; guardarPaso(); actualizarTodo();
    aviso('Texto puesto: ' + L.length + ' contornos. Extrúyelo (resta o suma) para un rótulo');
  };
}

/* ===================== IMPORTAR DXF Y SVG EN UN BOCETO =====================
   Lectores de Made-rebanadas (mismo autor): DXF de texto (LINE, ARC, CIRCLE, ELLIPSE, LWPOLYLINE y POLYLINE
   con bulge, SPLINE) y SVG (path con curvas y arcos, rect, circle, ellipse, polygon, polyline, line, transform).
   Los contornos llegan como polilíneas (las curvas, muestreadas y simplificadas). Para conservar los arcos
   exactos de un DXF, ábrelo con «Insertar DXF» en MUEBLECAD. */
function paresDXF(texto) {
  const lineas = texto.split(/\r\n|\n|\r/), pares = [];
  for (let i = 0; i + 1 < lineas.length; i += 2) {
    const c = parseInt(lineas[i], 10);
    if (!isNaN(c)) pares.push([c, lineas[i + 1].trim()]);
  }
  return pares;
}
// muestrea un arco de circunferencia (ángulos en radianes, a1 > a0 en antihorario)
function arcoPts(cx, cy, r, a0, a1, conFin) {
  const paso = clamp(2 * Math.acos(Math.max(0, 1 - 0.1 / Math.max(r, 0.1))), 0.06, 0.3);
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / paso)), out = [];
  for (let i = 0; i <= (conFin ? n : n - 1); i++) { const a = a0 + (a1 - a0) * i / n; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return out;
}
// tramo con bulge (b = tan(ángulo/4)) entre p y q, sin el punto final
function bulgePts(p, q, b) {
  if (!b) return [p];
  const ang = 4 * Math.atan(b), d = Math.hypot(q[0] - p[0], q[1] - p[1]) / 2;
  if (d < 1e-9) return [p];
  const r = d / Math.sin(ang / 2), mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
  const h = r * Math.cos(ang / 2), s = b > 0 ? 1 : -1;
  const cx = mx - s * h * (q[1] - p[1]) / (2 * d), cy = my + s * h * (q[0] - p[0]) / (2 * d);
  const a0 = Math.atan2(p[1] - cy, p[0] - cx);
  return arcoPts(cx, cy, Math.abs(r), a0, a0 + ang, false);
}
// curva NURBS (de Boor): grado g, nudos U, controles C [[x,y]], pesos W
function nurbsPts(g, U, C, W) {
  if (C.length < g + 1 || U.length < C.length + g + 1) return C.slice();
  const u0 = U[g], u1 = U[U.length - 1 - g], out = [], N = Math.max(16, C.length * 8);
  for (let k = 0; k <= N; k++) {
    const u = u0 + (u1 - u0) * k / N;
    let s = g; while (s < U.length - g - 2 && u >= U[s + 1]) s++;
    const d = [];
    for (let j = 0; j <= g; j++) { const w = W[s - g + j] || 1; d.push([C[s - g + j][0] * w, C[s - g + j][1] * w, w]); }
    for (let r = 1; r <= g; r++) for (let j = g; j >= r; j--) {
      const i = s - g + j, den = U[i + g - r + 1] - U[i];
      const a = den ? (u - U[i]) / den : 0;
      d[j] = [d[j - 1][0] * (1 - a) + d[j][0] * a, d[j - 1][1] * (1 - a) + d[j][1] * a, d[j - 1][2] * (1 - a) + d[j][2] * a];
    }
    out.push([d[g][0] / d[g][2], d[g][1] / d[g][2]]);
  }
  return out;
}
/* lee el DXF y devuelve { lazos: [[x, y]…] cerrados (de mayor a menor área), abiertos, factor, aviso } */
function leerDXF(texto) {
  if (texto.slice(0, 22).includes('AutoCAD Binary')) throw new Error('Es un DXF binario: guárdalo como DXF de texto (ASCII), por ejemplo R12 o 2000.');
  const pares = paresDXF(texto);
  if (!pares.length) throw new Error('No parece un DXF de texto.');
  let factor = 1, enEnts = false, i = 0, hayInsert = 0;
  // $INSUNITS en HEADER: 1 pulgadas, 4 mm, 5 cm, 6 m (si no está, se toma mm)
  for (let j = 0; j + 1 < pares.length; j++) if (pares[j][0] === 9 && pares[j][1] === '$INSUNITS') { const v = +pares[j + 1][1]; factor = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000 }[v] || 1; break; }
  const trazos = [];   // cada uno: { pts, cerrado }
  while (i < pares.length) {
    const [c, v] = pares[i];
    if (c === 0 && v === 'SECTION' && pares[i + 1] && pares[i + 1][1] === 'ENTITIES') enEnts = true;
    else if (c === 0 && v === 'ENDSEC') enEnts = false;
    else if (enEnts && c === 0) {
      // recoge los códigos de la entidad (los repetidos, en orden)
      const ent = v, d = {}; let j = i + 1;
      for (; j < pares.length && pares[j][0] !== 0; j++) { const [cc, vv] = pares[j]; (d[cc] = d[cc] || []).push(parseFloat(vv) || (cc < 10 ? vv : 0)); }
      const n1 = cc => d[cc] ? +d[cc][0] : 0, rad = g => g * Math.PI / 180;
      if (ent === 'LINE') trazos.push({ pts: [[n1(10), n1(20)], [n1(11), n1(21)]], cerrado: false });
      else if (ent === 'ARC') { let a0 = rad(n1(50)), a1 = rad(n1(51)); while (a1 <= a0) a1 += 2 * Math.PI; trazos.push({ pts: arcoPts(n1(10), n1(20), n1(40), a0, a1, true), cerrado: false }); }
      else if (ent === 'CIRCLE') trazos.push({ pts: arcoPts(n1(10), n1(20), n1(40), 0, 2 * Math.PI, false), cerrado: true });
      else if (ent === 'ELLIPSE') {
        const cx = n1(10), cy = n1(20), ax = n1(11), ay = n1(21), rr = n1(40) || 1;
        let p0 = d[41] ? +d[41][0] : 0, p1 = d[42] ? +d[42][0] : 2 * Math.PI; while (p1 <= p0) p1 += 2 * Math.PI;
        const cer = Math.abs(p1 - p0 - 2 * Math.PI) < 1e-6, N = 72, pts = [];
        for (let k = 0; k <= (cer ? N - 1 : N); k++) { const t = p0 + (p1 - p0) * k / N, ct = Math.cos(t), st = Math.sin(t) * rr; pts.push([cx + ax * ct - ay * st, cy + ay * ct + ax * st]); }
        trazos.push({ pts, cerrado: cer });
      } else if (ent === 'LWPOLYLINE') {
        const xs = d[10] || [], ys = d[20] || [], bs = d[42], cer = (n1(70) & 1) === 1, pts = [];
        // el bulge solo acompaña a algunos vértices: hay que mirar el orden original
        const bPorV = new Array(xs.length).fill(0);
        if (bs) { let vi = -1, bi = 0; for (let k = i + 1; k < j; k++) { if (pares[k][0] === 10) vi++; if (pares[k][0] === 42) bPorV[vi] = +pares[k][1] || 0; } }
        for (let k = 0; k < xs.length; k++) {
          const p = [+xs[k], +ys[k]], q = k + 1 < xs.length ? [+xs[k + 1], +ys[k + 1]] : (cer ? [+xs[0], +ys[0]] : null);
          if (q) bulgePts(p, q, bPorV[k]).forEach(z => pts.push(z)); else pts.push(p);
        }
        if (pts.length > 1) trazos.push({ pts, cerrado: cer });
      } else if (ent === 'POLYLINE') {
        // vértices en entidades VERTEX hasta SEQEND
        const cer = (n1(70) & 1) === 1, vs = [];
        let k = j;
        while (k < pares.length && !(pares[k][0] === 0 && pares[k][1] === 'SEQEND')) {
          if (pares[k][0] === 0 && pares[k][1] === 'VERTEX') {
            const vd = {}; let m = k + 1;
            for (; m < pares.length && pares[m][0] !== 0; m++) vd[pares[m][0]] = +pares[m][1] || 0;
            if (!(vd[70] & 16)) vs.push({ p: [vd[10] || 0, vd[20] || 0], b: vd[42] || 0 });   // 16: vértice de control, no de la línea
            k = m; continue;
          }
          k++;
        }
        const pts = [];
        vs.forEach((v2, ki) => { const q = ki + 1 < vs.length ? vs[ki + 1].p : (cer ? vs[0].p : null); if (q) bulgePts(v2.p, q, v2.b).forEach(z => pts.push(z)); else pts.push(v2.p); });
        if (pts.length > 1) trazos.push({ pts, cerrado: cer });
        i = k; continue;
      } else if (ent === 'SPLINE') {
        const gr = n1(71) || 3, U = (d[40] || []).map(Number), C = (d[10] || []).map((x, k) => [+x, +(d[20] || [])[k] || 0]), W = (d[41] || []).map(Number);
        const cer = (n1(70) & 1) === 1;
        let pts;
        if (C.length && U.length) pts = nurbsPts(gr, U, C, W);
        else if (d[11]) pts = (d[11] || []).map((x, k) => [+x, +(d[21] || [])[k] || 0]);   // solo puntos de paso
        else pts = C;
        if (pts && pts.length > 1) { if (cer && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-6) pts.pop(); trazos.push({ pts, cerrado: cer }); }
      } else if (ent === 'INSERT') hayInsert++;
      i = j; continue;
    }
    i++;
  }
  let aviso2 = '';
  if (hayInsert) aviso2 = `Tiene ${hayInsert} bloque${hayInsert > 1 ? 's' : ''} (INSERT) que no se leen: explótalos antes de guardar el DXF.`;
  return Object.assign(lazosDeTrazos(trazos, factor), { factor, aviso: aviso2 });
}
/* encadena los trazos abiertos por sus extremos (con tolerancia) y devuelve { lazos (de mayor a menor área), abiertos } */
function lazosDeTrazos(trazos, factor) {
  const lazos = trazos.filter(t => t.cerrado).map(t => t.pts);
  let abiertos = trazos.filter(t => !t.cerrado).map(t => t.pts.slice());
  for (const tol of [0.01, 0.5]) {
    let unido = true;
    while (unido) {
      unido = false;
      for (let a = 0; a < abiertos.length && !unido; a++) {
        const A = abiertos[a], fA = A[A.length - 1];
        if (Math.hypot(fA[0] - A[0][0], fA[1] - A[0][1]) <= tol && A.length > 2) { lazos.push(A); abiertos.splice(a, 1); unido = true; break; }
        for (let b2 = 0; b2 < abiertos.length && !unido; b2++) {
          if (a === b2) continue;
          const B = abiertos[b2], d00 = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
          if (d00(fA, B[0]) <= tol) { abiertos[a] = A.concat(B.slice(1)); abiertos.splice(b2, 1); unido = true; }
          else if (d00(fA, B[B.length - 1]) <= tol) { abiertos[a] = A.concat(B.slice(0, -1).reverse()); abiertos.splice(b2, 1); unido = true; }
          else if (d00(A[0], B[B.length - 1]) <= tol) { abiertos[a] = B.concat(A.slice(1)); abiertos.splice(b2, 1); unido = true; }
          else if (d00(A[0], B[0]) <= tol) { abiertos[a] = B.slice(1).reverse().concat(A); abiertos.splice(b2, 1); unido = true; }
        }
      }
    }
  }
  // un trazo casi cerrado también vale
  abiertos = abiertos.filter(A => { if (A.length > 2 && Math.hypot(A[0][0] - A[A.length - 1][0], A[0][1] - A[A.length - 1][1]) <= 1) { lazos.push(A); return false; } return true; });
  const areaL = L => Math.abs(L.reduce((s, p, k) => { const q = L[(k + 1) % L.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  const limpios = lazos.map(L => L.filter((p, k) => { const q = L[(k - 1 + L.length) % L.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6; }))
    .filter(L => L.length >= 3 && areaL(L) > 1e-4).sort((a, b) => areaL(b) - areaL(a));
  limpios.forEach(L => L.forEach(p => { p[0] *= factor; p[1] *= factor; }));
  abiertos.forEach(A => A.forEach(p => { p[0] *= factor; p[1] *= factor; }));
  return { lazos: limpios, abiertos: abiertos.length, trazosAbiertos: abiertos.filter(A => A.length > 1) };
}

/* ===================== LEER UN SVG =====================
   Inkscape, Illustrator, Affinity… Lee path (con curvas y arcos), rect (también redondeados), circle, ellipse,
   polygon, polyline y line, con sus transform. Las medidas salen en mm según width/height y viewBox
   (sin unidades: 96 px por pulgada). Los textos y los <use> no se leen. Y hacia arriba, como en el DXF. */
function longitudMM(v) {
  const m = /^\s*([-+]?[\d.]+(?:e[-+]?\d+)?)\s*(mm|cm|in|pt|pc|px|q)?\s*$/i.exec(v || '');
  if (!m) return null;
  return +m[1] * ({ mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96, q: 0.25 }[(m[2] || 'px').toLowerCase()]);
}
const mulM = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
function matrizTransform(t) {
  let M = [1, 0, 0, 1, 0, 0];
  String(t || '').replace(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g, (_, f, a) => {
    const n = (a.match(/[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/gi) || []).map(Number), r = g => g * Math.PI / 180;
    let T2 = [1, 0, 0, 1, 0, 0];
    if (f === 'matrix' && n.length >= 6) T2 = n.slice(0, 6);
    else if (f === 'translate') T2 = [1, 0, 0, 1, n[0] || 0, n[1] || 0];
    else if (f === 'scale') T2 = [n[0] == null ? 1 : n[0], 0, 0, n[1] == null ? (n[0] == null ? 1 : n[0]) : n[1], 0, 0];
    else if (f === 'rotate') { const c = Math.cos(r(n[0] || 0)), s = Math.sin(r(n[0] || 0)), x = n[1] || 0, y = n[2] || 0; T2 = mulM(mulM([1, 0, 0, 1, x, y], [c, s, -s, c, 0, 0]), [1, 0, 0, 1, -x, -y]); }
    else if (f === 'skewX') T2 = [1, 0, Math.tan(r(n[0] || 0)), 1, 0, 0];
    else if (f === 'skewY') T2 = [1, Math.tan(r(n[0] || 0)), 0, 1, 0, 0];
    M = mulM(M, T2); return '';
  });
  return M;
}
// arco elíptico de SVG (de x1,y1 a x2,y2), sin el punto inicial
function arcoSVG(x1, y1, rx, ry, phi, fa, fs, x2, y2) {
  rx = Math.abs(rx); ry = Math.abs(ry);
  if (rx < 1e-9 || ry < 1e-9 || (x1 === x2 && y1 === y2)) return [[x2, y2]];
  const c = Math.cos(phi), s = Math.sin(phi), dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, xp = c * dx + s * dy, yp = -s * dx + c * dy;
  const L = xp * xp / (rx * rx) + yp * yp / (ry * ry); if (L > 1) { rx *= Math.sqrt(L); ry *= Math.sqrt(L); }
  const num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp, den = rx * rx * yp * yp + ry * ry * xp * xp;
  const co = Math.sqrt(Math.max(0, num / (den || 1))) * (fa === fs ? -1 : 1), cxp = co * rx * yp / ry, cyp = -co * ry * xp / rx;
  const cx = c * cxp - s * cyp + (x1 + x2) / 2, cy = s * cxp + c * cyp + (y1 + y2) / 2;
  const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = ang(1, 0, (xp - cxp) / rx, (yp - cyp) / ry);
  let dt = ang((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry);
  if (!fs && dt > 0) dt -= 2 * Math.PI; else if (fs && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(4, Math.ceil(Math.abs(dt) / 0.08)), out = [];
  for (let k = 1; k <= n; k++) { const t = t1 + dt * k / n, ct = Math.cos(t) * rx, st = Math.sin(t) * ry; out.push([cx + ct * c - st * s, cy + ct * s + st * c]); }
  out[out.length - 1] = [x2, y2];
  return out;
}
// el atributo d de un <path>: devuelve trazos { pts, cerrado } (uno por subtrazo)
function trazosPathSVG(d) {
  const s = String(d || ''), reNum = /[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?/y, trazos = [];
  let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, qx = null, qy = null, ant = '', cur = null;
  const ws = () => { while (i < s.length && /[\s,]/.test(s[i])) i++; };
  const num = () => { ws(); reNum.lastIndex = i; const m = reNum.exec(s); if (!m) throw new Error('Trayecto SVG mal formado.'); i = reNum.lastIndex; return +m[0]; };
  const bandera = () => { ws(); const c = s[i++]; if (c !== '0' && c !== '1') throw new Error('Trayecto SVG mal formado.'); return c === '1'; };
  const hayNum = () => { ws(); return i < s.length && /[-+.\d]/.test(s[i]); };
  const cerrarCur = () => { if (cur && cur.pts.length > 1) trazos.push(cur); cur = null; };
  const ir = (nx, ny) => { if (!cur) cur = { pts: [[x, y]], cerrado: false }; cur.pts.push([nx, ny]); x = nx; y = ny; };
  const curva = (P0, P1, P2, P3) => {   // Bézier cúbica
    const lg = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]) + Math.hypot(P2[0] - P1[0], P2[1] - P1[1]) + Math.hypot(P3[0] - P2[0], P3[1] - P2[1]);
    const n = clamp(Math.ceil(lg / 2), 6, 64);
    for (let k = 1; k <= n; k++) { const t = k / n, u = 1 - t; ir(u * u * u * P0[0] + 3 * u * u * t * P1[0] + 3 * u * t * t * P2[0] + t * t * t * P3[0], u * u * u * P0[1] + 3 * u * u * t * P1[1] + 3 * u * t * t * P2[1] + t * t * t * P3[1]); }
  };
  while (true) {
    ws(); if (i >= s.length) break;
    if (/[a-zA-Z]/.test(s[i])) cmd = s[i++];
    else if (!cmd || /[zZ]/.test(cmd)) break;
    const rel = cmd !== cmd.toUpperCase(), C = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === 'M') { const nx = num() + ox, ny = num() + oy; cerrarCur(); x = sx = nx; y = sy = ny; cur = { pts: [[x, y]], cerrado: false }; cmd = rel ? 'l' : 'L'; }
    else if (C === 'L') { const nx = num() + ox, ny = num() + oy; ir(nx, ny); }
    else if (C === 'H') ir(num() + ox, y);
    else if (C === 'V') ir(x, num() + oy);
    else if (C === 'C' || C === 'S') {
      let c1;
      if (C === 'C') c1 = [num() + ox, num() + oy];
      else c1 = /[CS]/.test(ant) && qx != null ? [2 * x - qx, 2 * y - qy] : [x, y];
      const c2 = [num() + ox, num() + oy], p = [num() + ox, num() + oy];
      curva([x, y], c1, c2, p); qx = c2[0]; qy = c2[1];
    } else if (C === 'Q' || C === 'T') {
      let c1;
      if (C === 'Q') c1 = [num() + ox, num() + oy];
      else c1 = /[QT]/.test(ant) && qx != null ? [2 * x - qx, 2 * y - qy] : [x, y];
      const p = [num() + ox, num() + oy], P0 = [x, y];
      curva(P0, [P0[0] + 2 / 3 * (c1[0] - P0[0]), P0[1] + 2 / 3 * (c1[1] - P0[1])], [p[0] + 2 / 3 * (c1[0] - p[0]), p[1] + 2 / 3 * (c1[1] - p[1])], p); qx = c1[0]; qy = c1[1];
    } else if (C === 'A') {
      const rx = num(), ry = num(), rot = num() * Math.PI / 180, fa = bandera(), fs = bandera(), nx = num() + ox, ny = num() + oy;
      arcoSVG(x, y, rx, ry, rot, fa, fs, nx, ny).forEach(p => ir(p[0], p[1]));
    } else if (C === 'Z') {
      if (cur) { cur.cerrado = true; const p0 = cur.pts[0], pf = cur.pts[cur.pts.length - 1]; if (cur.pts.length > 1 && Math.hypot(p0[0] - pf[0], p0[1] - pf[1]) < 1e-9) cur.pts.pop(); }
      cerrarCur(); x = sx; y = sy;
    } else throw new Error('Orden de trayecto SVG desconocida: ' + cmd);
    ant = C;
    if (!/[CS]/.test(C) && !/[QT]/.test(C)) qx = qy = null;
    if (C !== 'Z' && !hayNum() && i < s.length && !/[a-zA-Z]/.test(s[i])) break;
  }
  cerrarCur();
  return trazos;
}
function leerSVG(texto) {
  const doc = new DOMParser().parseFromString(texto, 'image/svg+xml'), raiz = doc.documentElement;
  if (!raiz || raiz.nodeName.toLowerCase() !== 'svg' || doc.getElementsByTagName('parsererror').length) throw new Error('No parece un SVG.');
  // milímetros por unidad del dibujo
  const vb = (raiz.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number), ancho = longitudMM(raiz.getAttribute('width')), alto = longitudMM(raiz.getAttribute('height'));
  let k = 25.4 / 96;
  if (vb.length === 4 && vb[2] > 0) { if (ancho) k = ancho / vb[2]; else if (alto && vb[3] > 0) k = alto / vb[3]; }
  const trazos = []; let nTexto = 0, nUse = 0;
  const n = v => parseFloat(v) || 0;
  const recorrer = (el, M) => {
    const tag = (el.localName || el.nodeName || '').toLowerCase();
    if (/^(defs|clippath|mask|symbol|marker|pattern|style|title|desc|metadata|script|lineargradient|radialgradient|filter)$/.test(tag)) return;
    if (el.getAttribute && (el.getAttribute('display') === 'none' || /display\s*:\s*none/.test(el.getAttribute('style') || ''))) return;
    const M2 = el.getAttribute && el.getAttribute('transform') ? mulM(M, matrizTransform(el.getAttribute('transform'))) : M;
    const a = q => el.getAttribute(q), pon = (ts) => ts.forEach(t => trazos.push({ pts: t.pts.map(p => [(M2[0] * p[0] + M2[2] * p[1] + M2[4]) * k, -(M2[1] * p[0] + M2[3] * p[1] + M2[5]) * k]), cerrado: t.cerrado }));
    if (tag === 'path') pon(trazosPathSVG(a('d')));
    else if (tag === 'rect') {
      const x = n(a('x')), y = n(a('y')), w = n(a('width')), h = n(a('height'));
      if (w > 0 && h > 0) {
        let rx = a('rx') != null ? n(a('rx')) : a('ry') != null ? n(a('ry')) : 0, ry = a('ry') != null ? n(a('ry')) : rx;
        rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
        pon(rx > 0 && ry > 0 ? trazosPathSVG(`M${x + rx},${y}H${x + w - rx}A${rx},${ry} 0 0 1 ${x + w},${y + ry}V${y + h - ry}A${rx},${ry} 0 0 1 ${x + w - rx},${y + h}H${x + rx}A${rx},${ry} 0 0 1 ${x},${y + h - ry}V${y + ry}A${rx},${ry} 0 0 1 ${x + rx},${y}Z`)
          : [{ pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], cerrado: true }]);
      }
    } else if (tag === 'circle' || tag === 'ellipse') {
      const cx = n(a('cx')), cy = n(a('cy')), rx = tag === 'circle' ? n(a('r')) : n(a('rx')), ry = tag === 'circle' ? rx : n(a('ry'));
      if (rx > 0 && ry > 0) { const N = 96, pts = []; for (let j = 0; j < N; j++) { const t = 2 * Math.PI * j / N; pts.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]); } pon([{ pts, cerrado: true }]); }
    } else if (tag === 'polygon' || tag === 'polyline') {
      const v = (a('points') || '').match(/[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/gi) || [], pts = [];
      for (let j = 0; j + 1 < v.length; j += 2) pts.push([+v[j], +v[j + 1]]);
      if (pts.length > 1) pon([{ pts, cerrado: tag === 'polygon' }]);
    } else if (tag === 'line') pon([{ pts: [[n(a('x1')), n(a('y1'))], [n(a('x2')), n(a('y2'))]], cerrado: false }]);
    else if (tag === 'text') { nTexto++; return; }
    else if (tag === 'use') { nUse++; return; }
    [...(el.children || [])].forEach(h => recorrer(h, M2));
  };
  recorrer(raiz, [1, 0, 0, 1, 0, 0]);
  const av = [];
  if (nTexto) av.push(`Tiene ${nTexto} texto${nTexto > 1 ? 's que no se leen' : ' que no se lee'}: pásalos a trayecto (en Inkscape, Trayecto → Objeto a trayecto).`);
  if (nUse) av.push(`Tiene ${nUse} clon${nUse > 1 ? 'es (<use>) que no se leen' : ' (<use>) que no se lee'}: desenlázalos antes de guardar.`);
  return Object.assign(lazosDeTrazos(trazos, 1), { factor: k, aviso: av.join(' ') });
}
/* quita puntos de un lazo hasta dejar n, primero los que menos cambian la forma (área del triángulo) */

function dialogoImportar2D(o) {
  const g = (k, d) => lsGet('mol3d_imp_' + k, d);
  dialogo('⤓ Importar DXF o SVG en el boceto', '<p class="nota">Trae los contornos de un dibujo de LibreCAD, QCAD, AutoCAD, Inkscape, Illustrator… al boceto «' + esc(o.nombre) + '» (X del dibujo → u, Y → v). Las curvas llegan como polilíneas; para conservar los arcos exactos de un DXF, usa «Insertar DXF» en MUEBLECAD.</p>' +
    '<label class="fila"><span>Escala</span><span class="con-u"><input type="number" id="iEsc" step="any" value="' + g('esc', 1) + '"><i>×</i></span></label>' +
    '<label class="fila chk"><input type="checkbox" id="iOrigen"' + (g('origen', '1') === '1' ? ' checked' : '') + '> Llevar la esquina de abajo a la izquierda al origen del boceto</label>' +
    '<label class="fila chk"><input type="checkbox" id="iAbiertos"' + (g('abiertos', '1') === '1' ? ' checked' : '') + '> Traer también las líneas abiertas</label>' +
    '<label class="fila"><span>Simplificar</span><span class="con-u"><input type="number" id="iTol" step="0.01" min="0" value="' + g('tol', 0.05) + '"><i>mm</i></span></label>' +
    '<p class="nota" id="iInfo"></p><button id="iElegir" class="primario ancho">Elegir archivo DXF o SVG…</button>');
  $('#iElegir').onclick = async () => {
    const esc_ = +$('#iEsc').value || 1, origen = $('#iOrigen').checked, abiertos = $('#iAbiertos').checked, tol = Math.max(0, +$('#iTol').value || 0);
    lsSet('mol3d_imp_esc', esc_); lsSet('mol3d_imp_origen', origen ? '1' : '0'); lsSet('mol3d_imp_abiertos', abiertos ? '1' : '0'); lsSet('mol3d_imp_tol', tol);
    const f = await abrirArchivo('.dxf,.svg', true);
    if (!f) return;
    let r;
    try { r = /\.svg$/i.test(f.nombre) ? leerSVG(f.datos) : leerDXF(f.datos); }
    catch (e) { $('#iInfo').textContent = 'No se puede leer: ' + e.message; return; }
    let trazos = r.lazos.map(L => ({ pts: L, cerrada: true })).concat(abiertos ? (r.trazosAbiertos || []).map(L => ({ pts: L, cerrada: false })) : []);
    if (!trazos.length) { $('#iInfo').textContent = 'El archivo no tiene contornos que se puedan leer. ' + (r.aviso || ''); return; }
    trazos.forEach(t => { t.pts = t.pts.map(p => [p[0] * esc_, p[1] * esc_]); });
    if (origen) {
      let mx = Infinity, my = Infinity; trazos.forEach(t => t.pts.forEach(p => { mx = Math.min(mx, p[0]); my = Math.min(my, p[1]); }));
      trazos.forEach(t => { t.pts = t.pts.map(p => [p[0] - mx, p[1] - my]); });
    }
    let nPts = 0;
    trazos.forEach(t => {
      let pts = t.pts;
      if (tol > 0) pts = t.cerrada ? douglasCerrado(pts, tol) : douglas(pts, tol);
      pts = pts.map(p => [+p[0].toFixed(4), +p[1].toFixed(4)]);
      if (pts.length < 2 || (t.cerrada && pts.length < 3)) return;
      nPts += pts.length;
      o.curvas.push({ tipo: 'polilinea', cerrada: t.cerrada, pts });
    });
    cerrarDialogo(); guardarPaso(); actualizarTodo(); alTerminar(() => { if (UI.edita === o.id) camara('normal', marcoBoceto(o)); });
    aviso('Importados ' + trazos.length + ' contornos (' + nPts + ' puntos) de ' + esc(f.nombre) + (r.aviso ? ' · ' + esc(r.aviso) : ''), 5000);
  };
}

/* ===================== INTERFAZ ===================== */
function actualizarTodo() {
  // con worker el cálculo va aparte y se pinta al llegar; sin él, aquí mismo
  if (MOTOR.remoto) { pedirRegen(pintarTodo); return; }
  try { regenerar(); } catch (e) { console.error(e); aviso('Error al regenerar: ' + esc(textoError(e))); }
  pintarTodo();
}
function pintarTodo() {
  construirEscena();
  pintarVariables();
  pintarEjercicio();
  pintarHistorial();
  pintarPropiedades();
  pintarEstado();
  pintarBotonesHist();
  const t = $('#nombreDoc'); if (t && document.activeElement !== t) t.value = D.nombre;
}

/* ----- botones para añadir operaciones ----- */
function pintarAnadir() {
  const cont = $('#anadir');
  cont.innerHTML = GRUPOS.map(g => '<div class="grupo-op"><div class="tit-grupo">' + g + '</div><div class="botones-op">' +
    Object.keys(TIPOS).filter(k => TIPOS[k].grupo === g).map(k => '<button data-op="' + k + '" title="' + esc(TIPOS[k].nombre + ': ' + TIPOS[k].ayuda) + '"><span class="ic">' + TIPOS[k].icono + '</span><span class="txt">' + esc(TIPOS[k].nombre.replace(/\s*\(.*\)$/, '')) + '</span></button>').join('') +
    '</div></div>').join('');
  const gc = cont.querySelector('.grupo-op .botones-op');
  if (gc) gc.insertAdjacentHTML('beforeend', '<button data-cara="1" title="Boceto sobre una cara plana de un sólido: pincha la cara y dibuja encima (el boceto sigue a la cara si la pieza cambia)"><span class="ic">▭</span><span class="txt">Boceto en cara</span></button>');
  const bc = cont.querySelector('[data-cara]'); if (bc) bc.onclick = () => modoBocetoCara(null);
  cont.querySelectorAll('[data-op]').forEach(b => b.onclick = () => nuevaOperacion(b.dataset.op));
}
function nuevaOperacion(tipo, extra) {
  if (UI.edita) salirEdicion(true);
  const o = anadirOperacion(tipo, extra);
  guardarPaso();
  actualizarTodo();
  if (TIPOS[tipo].edita && ['boceto', 'puntos', 'jaula', 'sdf', 'aristas', 'caras'].includes(TIPOS[tipo].edita)) {
    if (tipo !== 'importar') entrarEdicion(o.id);
  }
  if (tipo === 'importar') ACCIONES.importarArchivo(o);
  return o;
}

/* ----- historial ----- */
function pintarHistorial() {
  const ul = $('#historial'), fin = finActivo();
  const filas = [];
  D.operaciones.forEach((o, i) => {
    if (i === fin && fin < D.operaciones.length) filas.push('<li class="fin-hist" title="Las operaciones de debajo no se calculan. Arrastra o pulsa ⤓ en otra fila para mover el final"><span>▼ Final del historial</span><button id="bFinTodo">Ir al final</button></li>');
    const r = CACHE.res[o.id] || {};
    const est = r.error ? '<span class="est error" title="' + esc(r.error) + '">⚠</span>' : (r.avisos && r.avisos.length ? '<span class="est atencion" title="' + esc(r.avisos.join('\n')) + '">!</span>' : '');
    const cls = [UI.sel === o.id ? 'sel' : '', i >= fin ? 'despues' : '', o.suprimida ? 'suprimida' : '', o.oculto ? 'oculta' : '', UI.edita === o.id ? 'editando' : ''].join(' ');
    const cuerpo = ESTADO.cuerpos.has(o.id);
    filas.push('<li data-id="' + o.id + '" class="' + cls + '" draggable="true">' +
      '<span class="ic">' + TIPOS[o.tipo].icono + '</span><span class="nom" title="' + esc(TIPOS[o.tipo].nombre) + ' · doble clic: editar">' + esc(o.nombre) + '</span>' + est +
      (TIPOS[o.tipo].edita ? '<button class="mini-b editar" title="Editar en la vista">✎</button>' : '') +
      ((cuerpo || r.guia) ? '<button class="mini-b ojo" title="Mostrar / ocultar">' + (o.oculto ? '◌' : '◉') + '</button>' : '') +
      '<button class="mini-b fin" title="Llevar el final del historial justo después de esta operación">⤓</button>' +
      '</li>');
  });
  if (!D.operaciones.length) filas.push('<li class="vacio">Añade una operación con los botones de arriba. Empieza por un <b>Boceto</b> o una <b>Primitiva</b>.</li>');
  ul.innerHTML = filas.join('');
  $('#cuentaOps').textContent = D.operaciones.length;
  ul.querySelectorAll('li[data-id]').forEach(li => {
    const id = li.dataset.id;
    li.onclick = ev => {
      if (ev.target.closest('.ojo')) { const o = opPorId(id); o.oculto = !o.oculto; guardarPaso(); construirEscena(); pintarHistorial(); return; }
      if (ev.target.closest('.editar')) { UI.edita === id ? salirEdicion() : entrarEdicion(id); return; }
      if (ev.target.closest('.fin')) { D.fin = indiceOp(id) + 1; if (D.fin >= D.operaciones.length) D.fin = null; if (UI.edita && indiceOp(UI.edita) >= finActivo()) salirEdicion(true); guardarPaso(); actualizarTodo(); return; }
      UI.sel = id; UI.cuerpoSel = ESTADO.cuerpos.has(id) ? id : (opPorId(id).cuerpo || opPorId(id).objetivo || null);
      construirEscena(); pintarHistorial(); pintarPropiedades(); pintarEstado();
    };
    li.ondblclick = ev => { if (ev.target.closest('button')) return; if (TIPOS[opPorId(id).tipo].edita) entrarEdicion(id); else renombrar(id); };
    li.ondragstart = ev => { ev.dataTransfer.setData('text/plain', id); li.classList.add('arrastrando'); };
    li.ondragend = () => li.classList.remove('arrastrando');
    li.ondragover = ev => { ev.preventDefault(); li.classList.add('soltar'); };
    li.ondragleave = () => li.classList.remove('soltar');
    li.ondrop = ev => { ev.preventDefault(); li.classList.remove('soltar'); moverA(ev.dataTransfer.getData('text/plain'), id); };
  });
  const bf = $('#bFinTodo'); if (bf) bf.onclick = () => { D.fin = null; guardarPaso(); actualizarTodo(); };
}
function moverA(origen, destino) {
  if (!origen || origen === destino) return;
  let i = indiceOp(origen); const j = indiceOp(destino);
  const d = j > i ? 1 : -1; let ok = true;
  while (i !== j && ok) { ok = moverOperacion(origen, d); i += d; }
  guardarPaso(); actualizarTodo();
}
function renombrar(id) {
  const o = opPorId(id); const n = prompt('Nombre de la operación:', o.nombre);
  if (n && n.trim()) { o.nombre = n.trim(); guardarPaso(); actualizarTodo(); }
}

/* ----- propiedades ----- */
const getK = (o, k) => k.split('.').reduce((a, x) => a == null ? a : a[x], o);
function setK(o, k, v) { const p = k.split('.'); let a = o; for (let i = 0; i < p.length - 1; i++) { if (a[p[i]] == null) a[p[i]] = {}; a = a[p[i]]; } a[p[p.length - 1]] = v; }
const valF = (x, o) => typeof x === 'function' ? x(o) : x;
function opcionesBocetos(o, tipos) {
  const i = indiceOp(o.id);
  return D.operaciones.slice(0, i).filter(x => tipos.includes(x.tipo));
}
function opcionesCuerpos(o) {
  const e = estadoAntes(o.id);
  return Array.from(e.cuerpos.values()).map(c => [c.id, (opPorId(c.id) || {}).nombre || c.nombre || c.id]);
}
function pintarPropiedades() {
  const cont = $('#props'), o = UI.sel && opPorId(UI.sel);
  if (!o) {
    cont.innerHTML = '<p class="nota">Elige una operación del historial para ver y cambiar sus medidas.</p>' + resumenModelo();
    $('#titProps').textContent = 'Propiedades';
    return;
  }
  const def = TIPOS[o.tipo];
  $('#titProps').textContent = def.icono + ' ' + def.nombre;
  const r = CACHE.res[o.id] || {};
  let h = '<label class="fila"><span>Nombre</span><input type="text" data-k="nombre" value="' + esc(o.nombre) + '"></label>';
  h += '<p class="nota">' + esc(def.ayuda) + '</p>';
  if (r.error) h += '<div class="msg error">⚠ ' + esc(r.error) + '</div>';
  (r.avisos || []).forEach(a => { h += '<div class="msg atencion">! ' + esc(a) + '</div>'; });
  for (const c of def.campos) {
    if (c.si && !c.si(o)) continue;
    h += campoHTML(o, c);
  }
  if (o.tipo === 'boceto' && o.plano.base === 'CARA' && !o.plano.cuerpo) h += '<div class="msg atencion">Pulsa «Elegir la cara en la vista» y pincha una cara plana.</div>';
  if (o.tipo === 'boceto') h += '<button class="ancho" id="pMueblecad" title="Dibuja, acota, recorta, desfasa y empalma con todas las herramientas de MUEBLECAD 2D; al aceptar, las curvas vuelven aquí">▱ Editar en MUEBLECAD 2D' + (o.mc ? ' (con sus cotas)' : '') + '</button>';
  if (o.tipo === 'boceto') h += '<button class="ancho" id="pImp2D" title="Contornos de un DXF (LibreCAD, AutoCAD…) o un SVG (Inkscape, Illustrator…)">⤓ Importar DXF o SVG…</button>';
  if (o.tipo === 'boceto') h += panelCurvas(o);
  if (o.tipo === 'boceto') h += panelRestricciones(o);
  if (o.tipo === 'curva3d') h += panelPuntos3d(o);
  if (o.tipo === 'jaula') h += panelJaula(o);
  h += '<div class="acciones-op">' +
    (def.edita ? '<button id="pEditar" class="' + (UI.edita === o.id ? 'activo' : 'primario') + '">' + (UI.edita === o.id ? '✓ Terminar edición' : '✎ Editar en la vista') + '</button>' : '') +
    '<button id="pSubir" title="Subir en el historial">▲</button><button id="pBajar" title="Bajar en el historial">▼</button>' +
    '<button id="pSuprimir" title="Desactivar sin borrar">' + (o.suprimida ? '▶ Activar' : '⏸ Suprimir') + '</button>' +
    '<button id="pDuplicar" title="Duplicar">⧉</button>' +
    '<button id="pBorrar" class="peligro" title="Borrar">🗑</button></div>';
  if (r.ms != null) h += '<p class="nota tiempo">Calculada en ' + fmt(r.ms, 0) + ' ms</p>';
  h += infoCuerpo(UI.cuerpoSel || (ESTADO.cuerpos.has(o.id) ? o.id : null));
  cont.innerHTML = h;
  enlazarCampos(cont, o);
}
function campoHTML(o, c) {
  const et = esc(valF(c.et, o)), v = getK(o, c.k), u = valF(c.u, o) || '';
  const tip = c.ayuda ? ' title="' + esc(c.ayuda) + '"' : '';
  switch (c.t) {
    case 'num': case 'int': {
      const ex = o.expr && o.expr[c.k];
      return '<label class="fila"' + tip + '><span>' + et + '</span><span class="con-u"><input type="text" inputmode="decimal" class="campo-num' + (ex ? ' con-expr' : '') + '" data-k="' + c.k + '" data-t="' + c.t + '" value="' + esc(ex || (v ?? '')) + '"' +
        (ex ? ' title="= ' + fmt(v, 4) + ' (expresión)"' : ' title="Número o expresión con variables (ancho/2)"') + '><i>' + esc(u) + '</i></span></label>';
    }
    case 'bool':
      return '<label class="fila chk"' + tip + '><input type="checkbox" data-k="' + c.k + '" data-t="bool"' + (v ? ' checked' : '') + '> ' + et + '</label>';
    case 'sel':
      return '<label class="fila"' + tip + '><span>' + et + '</span><select data-k="' + c.k + '">' + c.op.map(([a, b]) => '<option value="' + a + '"' + (a === v ? ' selected' : '') + '>' + esc(b) + '</option>').join('') + '</select></label>';
    case 'selimg':
      return '<div class="fila col"' + tip + '><span>' + et + '</span><div class="selimg">' + c.op.map(([a, b]) => '<button type="button" data-ki="' + c.k + '" data-v="' + a + '" class="' + (a === v ? 'activo' : '') + '" title="' + esc(b) + '"><img src="assets/miniaturas/' + c.img + '_' + a + '.jpg" alt="" onerror="this.style.visibility=\'hidden\'"><span>' + esc(b.replace(/\s*\(.*\)$/, '').split(' / ')[0]) + '</span></button>').join('') + '</div></div>';
    case 'color':
      return '<label class="fila"' + tip + '><span>' + et + '</span><input type="color" data-k="' + c.k + '" data-t="color" value="' + (v || colorActual(o)) + '"></label>';
    case 'vec3':
      return '<div class="fila vec"' + tip + '><span>' + et + ' <i>' + esc(u) + '</i></span><span class="tres">' + [0, 1, 2].map(i => (() => { const ex = o.expr && o.expr[c.k + '.' + i]; return '<input type="text" inputmode="decimal" class="campo-num' + (ex ? ' con-expr' : '') + '" data-k="' + c.k + '" data-i="' + i + '" data-t="vec" value="' + esc(ex || +((v || [0, 0, 0])[i] || 0).toFixed(3)) + '" title="' + 'XYZ'[i] + (ex ? ' = ' + fmt((v || [])[i], 4) : '') + '">'; })()).join('') + '</span></div>';
    case 'texto':
      return '<label class="fila"' + tip + '><span>' + et + '</span><input type="text" data-k="' + c.k + '" value="' + esc(v || '') + '"></label>';
    case 'cuerpo': {
      const ops = opcionesCuerpos(o);
      return '<label class="fila"' + tip + '><span>' + et + '</span><select data-k="' + c.k + '"><option value="">— elegir —</option>' + ops.map(([a, b]) => '<option value="' + a + '"' + (a === v ? ' selected' : '') + '>' + esc(b) + '</option>').join('') + '</select></label>';
    }
    case 'cuerpos': {
      const ops = opcionesCuerpos(o).filter(([a]) => a !== o.objetivo);
      return '<div class="fila col"' + tip + '><span>' + et + '</span><div class="lista-chk">' + (ops.length ? ops.map(([a, b]) => '<label><input type="checkbox" data-k="' + c.k + '" data-t="multi" value="' + a + '"' + ((v || []).includes(a) ? ' checked' : '') + '> ' + esc(b) + '</label>').join('') : '<i>No hay otros cuerpos</i>') + '</div></div>';
    }
    case 'boceto': case 'trayectoria': {
      const ops = opcionesBocetos(o, c.t === 'boceto' ? ['boceto'] : ['boceto', 'curva3d']);
      return '<label class="fila"' + tip + '><span>' + et + '</span><select data-k="' + c.k + '"><option value="">— elegir —</option>' + ops.map(x => '<option value="' + x.id + '"' + (x.id === v ? ' selected' : '') + '>' + esc(x.nombre) + '</option>').join('') + '</select></label>';
    }
    case 'bocetos': {
      const ops = opcionesBocetos(o, ['boceto']), sel = v || [];
      return '<div class="fila col"' + tip + '><span>' + et + '</span><ol class="lista-orden">' + sel.map((id, i) => { const b = opPorId(id); return '<li>' + esc(b ? b.nombre : '¿' + id + '?') + ' <button data-ord="' + i + '" data-d="-1">▲</button><button data-ord="' + i + '" data-d="1">▼</button><button data-quita="' + i + '">✕</button></li>'; }).join('') + '</ol>' +
        '<select data-anade="' + c.k + '"><option value="">+ Añadir boceto…</option>' + ops.filter(x => !sel.includes(x.id)).map(x => '<option value="' + x.id + '">' + esc(x.nombre) + '</option>').join('') + '</select></div>';
    }
    case 'aristas':
      return '<div class="fila"><span>' + et + ': <b>' + (v || []).length + '</b></span><span><button data-elige="aristas">' + (UI.edita === o.id ? '✓ Hecho' : 'Elegir aristas') + '</button> <button data-vacia="' + c.k + '" title="Quitar todas">✕</button></span></div>';
    case 'caras':
      return '<div class="fila"><span>' + et + ': <b>' + (v || []).length + '</b></span><span><button data-elige="caras">' + (UI.edita === o.id ? '✓ Hecho' : 'Elegir caras') + '</button> <button data-vacia="' + c.k + '" title="Quitar todas">✕</button></span></div>';
    case 'accion':
      return '<button class="ancho" data-accion="' + c.fn + '">' + esc(valF(c.et, o)) + '</button>';
    case 'elementos':
      return panelElementos(o);
  }
  return '';
}
function colorActual(o) { const c = ESTADO.cuerpos.get(o.id); return (c && c.color) || o.color || '#c9a27a'; }
// si el modelo tarda en regenerarse, se enseña «Calculando…» antes de empezar (la ventana espera mientras tanto)
function actualizarConAviso() {
  if (MOTOR.remoto || (ESTADO.ms || 0) < 250) { actualizarTodo(); return; }
  verCalculando(true, '⏳ Calculando…', false);
  setTimeout(() => { try { actualizarTodo(); } finally { verCalculando(false); } }, 40);
}
function enlazarCampos(cont, o) {
  const cambio = () => { guardarPaso(); actualizarConAviso(); };
  cont.querySelectorAll('[data-k]').forEach(el => {
    const k = el.dataset.k, t = el.dataset.t;
    const ev = (el.tagName === 'SELECT' || t === 'bool' || t === 'multi') ? 'change' : (t === 'color' ? 'change' : 'change');
    el.addEventListener(ev, () => {
      if (t === 'num' || t === 'int' || t === 'vec') {
        const clave = t === 'vec' ? k + '.' + el.dataset.i : k, txt = el.value.trim();
        let v;
        if (esNumeroSimple(txt)) { v = parseFloat(txt.replace(',', '.')); if (o.expr) { delete o.expr[clave]; if (!Object.keys(o.expr).length) delete o.expr; } }
        else {
          try { v = evaluarExpr(txt, valoresVariables().vars); } catch (e) { aviso('⚠ ' + esc(e.message)); el.classList.add('mal'); return; }
          o.expr = o.expr || {}; o.expr[clave] = txt;
        }
        if (t === 'int') v = Math.round(v);
        if (t === 'vec') { const a = (getK(o, k) || [0, 0, 0]).slice(); a[+el.dataset.i] = v; setK(o, k, a); } else setK(o, k, v);
      }
      else if (t === 'bool') setK(o, k, el.checked);
      else if (t === 'multi') { const a = new Set(getK(o, k) || []); el.checked ? a.add(el.value) : a.delete(el.value); setK(o, k, Array.from(a)); }
      else setK(o, k, el.value);
      if (k === 'op' && o.op !== 'nuevo' && !o.objetivo) { const cs = opcionesCuerpos(o); if (cs.length) o.objetivo = cs[cs.length - 1][0]; }
      cambio();
    });
  });
  cont.querySelectorAll('[data-ki]').forEach(el => el.onclick = () => { if (getK(o, el.dataset.ki) === el.dataset.v) return; setK(o, el.dataset.ki, el.dataset.v); cambio(); });
  cont.querySelectorAll('[data-anade]').forEach(el => el.onchange = () => { if (!el.value) return; const k = el.dataset.anade; setK(o, k, (getK(o, k) || []).concat(el.value)); const b = opPorId(el.value); if (b) b.oculto = true; cambio(); });
  cont.querySelectorAll('[data-ord]').forEach(el => el.onclick = () => { const a = o.bocetos, i = +el.dataset.ord, j = i + +el.dataset.d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; cambio(); });
  cont.querySelectorAll('[data-quita]').forEach(el => el.onclick = () => { o.bocetos.splice(+el.dataset.quita, 1); cambio(); });
  cont.querySelectorAll('[data-elige]').forEach(el => el.onclick = () => { UI.edita === o.id ? salirEdicion() : entrarEdicion(o.id); });
  cont.querySelectorAll('[data-vacia]').forEach(el => el.onclick = () => { setK(o, el.dataset.vacia, []); if ('todas' in o) o.todas = false; cambio(); });
  cont.querySelectorAll('[data-accion]').forEach(el => el.onclick = () => ACCIONES[el.dataset.accion](o));
  enlazarPanelCurvas(cont, o); enlazarPanelRestricciones(cont, o); enlazarPanelElementos(cont, o); enlazarPanelJaula(cont, o); enlazarPanelPuntos3d(cont, o);
  const pm = $('#pMueblecad'); if (pm) pm.onclick = () => editarEnMueblecad(o);
  const pi = $('#pImp2D'); if (pi) pi.onclick = () => dialogoImportar2D(o);
  const pe = $('#pEditar'); if (pe) pe.onclick = () => { UI.edita === o.id ? salirEdicion() : entrarEdicion(o.id); };
  $('#pSubir').onclick = () => { if (moverOperacion(o.id, -1)) cambio(); };
  $('#pBajar').onclick = () => { if (moverOperacion(o.id, 1)) cambio(); };
  $('#pSuprimir').onclick = () => { o.suprimida = !o.suprimida; cambio(); };
  $('#pDuplicar').onclick = () => { duplicarOperacion(o.id); cambio(); };
  $('#pBorrar').onclick = () => {
    const dep = dependientes(o.id);
    if (dep.length) {
      if (!confirm('«' + o.nombre + '» la usan: ' + dep.map(d => d.nombre).join(', ') + '.\n\n¿Borrarla junto con ellas?')) return;
      borrarOperacion(o.id, true);
    } else borrarOperacion(o.id, false);
    cambio();
  };
}

/* ----- panel de curvas del boceto ----- */
function panelCurvas(o) {
  let h = '<div class="sub"><div class="tit-sub">Curvas <span class="cuenta">' + o.curvas.length + '</span></div>';
  if (!o.curvas.length) h += '<p class="nota">Pulsa «Editar en la vista» y dibuja con las herramientas de la barra azul.</p>';
  h += '<ul class="lista curvas">' + o.curvas.map((c, i) => '<li data-curva="' + i + '" class="' + (i === UI.curva ? 'sel' : '') + '"><span class="nom">' + (i + 1) + '. ' + esc((CURVAS[c.tipo] || {}).nombre || c.tipo) + (esCerrada(c) ? ' · cerrada' : '') + ' · ' + c.pts.length + ' p.</span></li>').join('') + '</ul>';
  const c = o.curvas[UI.curva];
  if (c) {
    h += '<label class="fila"><span>Tipo</span><select id="cTipo">' + ['polilinea', 'spline', 'nurbs'].concat(['arco', 'circulo'].includes(c.tipo) ? [c.tipo] : []).map(k => '<option value="' + k + '"' + (k === c.tipo ? ' selected' : '') + '>' + CURVAS[k].nombre + '</option>').join('') + '</select></label>';
    if (!['arco', 'circulo'].includes(c.tipo)) h += '<label class="fila chk"><input type="checkbox" id="cCerrada"' + (c.cerrada ? ' checked' : '') + '> Cerrada</label>';
    if (c.tipo === 'nurbs') h += '<label class="fila"><span>Grado</span><input type="number" id="cGrado" min="1" max="7" value="' + (c.grado || 3) + '"></label>';
    if (c.tipo === 'circulo') h += '<label class="fila"><span>Radio</span><span class="con-u"><input type="number" id="cRadio" step="any" value="' + +Math.hypot(c.pts[1][0] - c.pts[0][0], c.pts[1][1] - c.pts[0][1]).toFixed(3) + '"><i>mm</i></span></label>';
    const p = c.pts[UI.punto];
    if (p) {
      const exU = o.expr && o.expr['curvas.' + UI.curva + '.pts.' + UI.punto + '.0'], exV = o.expr && o.expr['curvas.' + UI.curva + '.pts.' + UI.punto + '.1'];
      h += '<div class="fila vec"><span>Punto ' + (UI.punto + 1) + ' <i>mm (admite variables)</i></span><span class="tres dos"><input type="text" inputmode="decimal" class="campo-num' + (exU ? ' con-expr' : '') + '" id="cPu" value="' + esc(exU || +p[0].toFixed(3)) + '" title="u"><input type="text" inputmode="decimal" class="campo-num' + (exV ? ' con-expr' : '') + '" id="cPv" value="' + esc(exV || +p[1].toFixed(3)) + '" title="v"></span></div>';
      if (c.tipo === 'nurbs') h += '<label class="fila" title="Más peso = la curva se acerca más a este punto"><span>Peso</span><input type="number" id="cPeso" step="0.1" min="0.01" value="' + ((c.pesos && c.pesos[UI.punto]) || 1) + '"></label>';
      if (c.tipo === 'polilinea') h += '<label class="fila chk" title="Punto de curva: la línea pasa suave por él (spline). Esquina: cambia de dirección"><input type="checkbox" id="cSuave"' + (c.suaves && c.suaves[UI.punto] ? ' checked' : '') + '> Punto de curva (no esquina)</label>';
    } else if (c.tipo === 'polilinea') h += '<div class="col2"><button id="cTodasCurva" title="Todos los puntos pasan a ser de curva">Todo curvo</button><button id="cTodasEsq" title="Todos los puntos pasan a ser esquinas">Todo esquinas</button></div>';
    h += '<div class="col2"><button id="cInvertir" title="Invertir el sentido">⇄ Invertir</button><button id="cBorrarCurva" class="peligro">🗑 Borrar curva</button></div>';
  }
  return h + '</div>';
}
function enlazarPanelCurvas(cont, o) {
  if (o.tipo !== 'boceto') return;
  const ok = () => { guardarPaso(); actualizarTodo(); };
  cont.querySelectorAll('[data-curva]').forEach(li => li.onclick = () => { UI.curva = +li.dataset.curva; UI.punto = -1; construirEscena(); pintarPropiedades(); });
  const c = o.curvas[UI.curva]; if (!c) return;
  const on = (id, f) => {
    const e = cont.querySelector('#' + id); if (!e) return;
    e[e.tagName === 'BUTTON' ? 'onclick' : 'onchange'] = () => { f(e); ok(); };
  };
  on('cTipo', e => { c.tipo = e.value; if (c.tipo === 'nurbs') { c.pesos = c.pts.map(() => 1); c.grado = c.grado || 3; } });
  on('cCerrada', e => { c.cerrada = e.checked; });
  on('cGrado', e => { c.grado = clamp(parseInt(e.value, 10) || 3, 1, 7); });
  on('cRadio', e => { const r = Math.max(0.001, parseFloat(e.value) || 1); const a = Math.atan2(c.pts[1][1] - c.pts[0][1], c.pts[1][0] - c.pts[0][0]); c.pts[1] = [c.pts[0][0] + r * Math.cos(a), c.pts[0][1] + r * Math.sin(a)]; });
  const coord = (e, k) => {
    const clave = 'curvas.' + UI.curva + '.pts.' + UI.punto + '.' + k, txt = e.value.trim();
    let v;
    if (esNumeroSimple(txt)) { v = parseFloat(txt.replace(',', '.')); if (o.expr) delete o.expr[clave]; }
    else { try { v = evaluarExpr(txt, valoresVariables().vars); } catch (x) { aviso('⚠ ' + esc(x.message)); return; } o.expr = o.expr || {}; o.expr[clave] = txt; }
    const q = c.pts[UI.punto].slice(); q[k] = v; c.pts[UI.punto] = q;
  };
  on('cPu', e => coord(e, 0));
  on('cPv', e => coord(e, 1));
  on('cPeso', e => { c.pesos = c.pesos || c.pts.map(() => 1); c.pesos[UI.punto] = Math.max(0.01, parseFloat(e.value) || 1); });
  on('cSuave', e => { c.suaves = c.suaves || c.pts.map(() => false); c.suaves[UI.punto] = e.checked; });
  on('cTodasCurva', () => { c.suaves = c.pts.map(() => true); });
  on('cTodasEsq', () => { c.suaves = c.pts.map(() => false); });
  on('cInvertir', () => { c.pts.reverse(); if (c.pesos) c.pesos.reverse(); if (c.suaves) c.suaves.reverse(); if (c.tipo === 'circulo' || c.tipo === 'arco') c.pts.reverse(); });
  on('cBorrarCurva', () => { o.curvas.splice(UI.curva, 1); quitarExprCurvas(o, UI.curva, true); quitarRestrCurvas(o, UI.curva, true); UI.curva = -1; UI.punto = -1; });
}
/* ----- puntos de la curva 3D ----- */
function panelPuntos3d(o) {
  let h = '<div class="sub"><div class="tit-sub">Puntos <span class="cuenta">' + o.pts.length + '</span></div><ul class="lista">' +
    o.pts.map((p, i) => '<li data-p3="' + i + '" class="' + (i === UI.punto ? 'sel' : '') + '"><span class="nom">' + (i + 1) + ': ' + p.map(v => fmt(v, 1)).join(' · ') + '</span></li>').join('') + '</ul>';
  const p = o.pts[UI.punto];
  if (p) h += '<div class="fila vec"><span>Punto ' + (UI.punto + 1) + ' <i>mm</i></span><span class="tres">' + [0, 1, 2].map(i => '<input type="number" step="any" data-p3i="' + i + '" value="' + +p[i].toFixed(3) + '">').join('') + '</span></div>';
  h += '<div class="col2"><button id="p3Anadir">+ Punto al final</button><button id="p3Borrar" class="peligro"' + (p ? '' : ' disabled') + '>🗑 Borrar punto</button></div>';
  return h + '</div>';
}
function enlazarPanelPuntos3d(cont, o) {
  if (o.tipo !== 'curva3d') return;
  const ok = () => { guardarPaso(); actualizarTodo(); };
  cont.querySelectorAll('[data-p3]').forEach(li => li.onclick = () => { UI.punto = +li.dataset.p3; if (UI.edita !== o.id) entrarEdicion(o.id); else { construirEdicion(); pintarPropiedades(); } });
  cont.querySelectorAll('[data-p3i]').forEach(el => el.onchange = () => { o.pts[UI.punto][+el.dataset.p3i] = parseFloat(el.value) || 0; ok(); });
  $('#p3Anadir').onclick = () => { const a = o.pts[o.pts.length - 1], b = o.pts[o.pts.length - 2] || [0, 0, 0]; o.pts.push(v3.sum(a, v3.res(a, b)).map(v => +v.toFixed(3))); UI.punto = o.pts.length - 1; ok(); };
  $('#p3Borrar').onclick = () => { if (o.pts.length > 2 && UI.punto >= 0) { o.pts.splice(UI.punto, 1); UI.punto = -1; ok(); } };
}
/* ----- jaula: vértices elegidos ----- */
function panelJaula(o) {
  const n = UI.edita === o.id ? UI.puntos.length : 0, movidos = Object.keys(o.mov || {}).length;
  const ex = (o.extrusiones || []).length;
  let h = '<div class="sub"><div class="tit-sub">Jaula</div><p class="nota">' + jaulaMovida(o).V.length + ' vértices · ' + movidos + ' movidos · ' + ex + ' extrusion' + (ex === 1 ? '' : 'es') + (n ? ' · <b>' + n + ' elegidos</b>' : '') + '</p>' +
    (ex ? '<button class="ancho" id="jQuitarEx" title="Quita la última extrusión de caras">↶ Quitar la última extrusión</button>' : '');
  if (n) {
    const j = jaulaMovida(o), c = v3.esc(UI.puntos.reduce((s, i) => v3.sum(s, j.V[i]), [0, 0, 0]), 1 / n);
    h += '<div class="fila vec"><span>' + (n > 1 ? 'Centro' : 'Vértice') + ' <i>mm</i></span><span class="tres">' + [0, 1, 2].map(i => '<input type="number" step="any" data-jv="' + i + '" value="' + +c[i].toFixed(3) + '">').join('') + '</span></div>';
    h += '<div class="col3"><button data-jesc="0.85" title="Acercar los vértices elegidos a su centro">⇲ Juntar</button><button data-jesc="1.15" title="Separar los vértices elegidos de su centro">⇱ Separar</button><button id="jRestaurar" title="Volver a la posición original">↺ Original</button></div>';
  }
  return h + '</div>';
}
function enlazarPanelJaula(cont, o) {
  if (o.tipo !== 'jaula') return;
  const ok = () => { guardarPaso(); actualizarTodo(); };
  const aplicar = fn => { // fn(posición actual) → nueva posición, con simetría
    const j = jaulaMovida(o), base = j.base, sim = o.simetria ? simetricos(base) : null;
    o.mov = o.mov || {};
    UI.puntos.forEach(i => {
      const q = fn(j.V[i]), d = v3.res(q, j.V[i]);
      const a = o.mov[i] || [0, 0, 0]; o.mov[i] = v3.sum(a, d).map(v => +v.toFixed(3));
      if (sim && sim[i] >= 0 && !UI.puntos.includes(sim[i])) { const b = o.mov[sim[i]] || [0, 0, 0]; o.mov[sim[i]] = v3.sum(b, [-d[0], d[1], d[2]]).map(v => +v.toFixed(3)); }
    });
  };
  cont.querySelectorAll('[data-jv]').forEach(el => el.onchange = () => {
    const j = jaulaMovida(o), n = UI.puntos.length, c = v3.esc(UI.puntos.reduce((s, i) => v3.sum(s, j.V[i]), [0, 0, 0]), 1 / n);
    const nc = c.slice(); nc[+el.dataset.jv] = parseFloat(el.value) || 0; const d = v3.res(nc, c);
    aplicar(p => v3.sum(p, d)); ok();
  });
  cont.querySelectorAll('[data-jesc]').forEach(el => el.onclick = () => {
    const j = jaulaMovida(o), n = UI.puntos.length, c = v3.esc(UI.puntos.reduce((s, i) => v3.sum(s, j.V[i]), [0, 0, 0]), 1 / n), k = +el.dataset.jesc;
    aplicar(p => v3.sum(c, v3.esc(v3.res(p, c), k))); ok();
  });
  const qx = $('#jQuitarEx'); if (qx) qx.onclick = () => { const nAntes = jaulaMovida(o).V.length; o.extrusiones.pop(); const nDesp = jaulaMovida(o).V.length; for (const k in o.mov || {}) if (+k >= nDesp) delete o.mov[k]; UI.carasJ = []; void nAntes; ok(); };
  const r = $('#jRestaurar'); if (r) r.onclick = () => { UI.puntos.forEach(i => { delete o.mov[i]; }); ok(); };
}
/* ----- elementos de la forma implícita ----- */
function panelElementos(o) {
  let h = '<div class="sub"><div class="tit-sub">Elementos <span class="cuenta">' + o.elementos.length + '</span></div><ul class="lista">' +
    o.elementos.map((e, i) => '<li data-el="' + i + '" class="' + (i === UI.elemento ? 'sel' : '') + '"><span class="ic">' + SDF_TIPOS[e.tipo].icono + '</span><span class="nom">' + (i + 1) + '. ' + SDF_TIPOS[e.tipo].nombre + '</span><span class="op-el ' + e.op + '">' + ({ unir: '+', restar: '−', intersecar: '∩' })[e.op] + '</span></li>').join('') + '</ul>';
  h += '<div class="botones-mini">' + Object.keys(SDF_TIPOS).map(k => '<button data-nuevoel="' + k + '" title="Añadir ' + SDF_TIPOS[k].nombre + '">' + SDF_TIPOS[k].icono + '</button>').join('') + '</div>';
  const e = o.elementos[UI.elemento];
  if (e) {
    const num = (k, et, u = 'mm', extra = '') => '<label class="fila"><span>' + et + '</span><span class="con-u"><input type="number" step="any" data-ek="' + k + '" value="' + +(e[k] ?? 0).toFixed(3) + '"' + extra + '><i>' + u + '</i></span></label>';
    const vec = (k, et) => '<div class="fila vec"><span>' + et + ' <i>mm</i></span><span class="tres">' + [0, 1, 2].map(i => '<input type="number" step="any" data-ev="' + k + '" data-i="' + i + '" value="' + +(e[k] || [0, 0, 0])[i].toFixed(3) + '">').join('') + '</span></div>';
    h += '<label class="fila"><span>Operación</span><select data-ek="op">' + [['unir', 'Sumar'], ['restar', 'Restar'], ['intersecar', 'Intersecar']].map(([a, b]) => '<option value="' + a + '"' + (a === e.op ? ' selected' : '') + '>' + b + '</option>').join('') + '</select></label>';
    h += num('suave', 'Suavidad de la unión', 'mm', ' min="0"');
    h += vec('c', e.tipo === 'capsula' ? 'Extremo 1' : 'Centro');
    if (e.tipo === 'capsula') { h += vec('c2', 'Extremo 2'); h += num('r', 'Radio 1'); h += num('r2', 'Radio 2'); }
    if (e.tipo === 'esfera') h += num('r', 'Radio');
    if (e.tipo === 'toro') { h += num('R', 'Radio mayor'); h += num('r', 'Radio del tubo'); }
    if (e.tipo === 'cilindro') { h += num('r', 'Radio'); h += num('h', 'Alto'); }
    if (e.tipo === 'caja') { h += vec('t', 'Tamaño'); h += num('redondeo', 'Redondeo'); }
    h += '<div class="col2"><button id="elDup">⧉ Duplicar</button><button id="elBorrar" class="peligro"' + (o.elementos.length > 1 ? '' : ' disabled') + '>🗑 Quitar</button></div>';
  } else h += '<p class="nota">Elige un elemento de la lista o pincha su punto en la vista.</p>';
  return h + '</div>';
}
function enlazarPanelElementos(cont, o) {
  if (o.tipo !== 'sdf') return;
  const ok = () => { guardarPaso(); actualizarTodo(); };
  cont.querySelectorAll('[data-el]').forEach(li => li.onclick = () => { UI.elemento = +li.dataset.el; ED.claveSdf = 'c'; if (UI.edita !== o.id) entrarEdicion(o.id); else { construirEdicion(); pintarPropiedades(); } });
  cont.querySelectorAll('[data-nuevoel]').forEach(b => b.onclick = () => {
    const t = b.dataset.nuevoel, c = (G.cajaEscena && !G.cajaEscena.isEmpty()) ? G.cajaEscena.getCenter(new T.Vector3()) : new T.Vector3(0, 0, 20);
    const base = [+c.x.toFixed(1), +c.y.toFixed(1), +(c.z + 10).toFixed(1)];
    const e = { tipo: t, c: base, op: 'unir', suave: 6, r: 12 };
    if (t === 'capsula') { e.c2 = v3.sum(base, [30, 0, 0]); e.r = 8; e.r2 = 8; }
    if (t === 'caja') { e.t = [30, 30, 30]; e.redondeo = 3; }
    if (t === 'toro') { e.R = 20; e.r = 6; }
    if (t === 'cilindro') { e.r = 10; e.h = 30; }
    o.elementos.push(e); UI.elemento = o.elementos.length - 1; ED.claveSdf = 'c'; ok();
  });
  const e = o.elementos[UI.elemento]; if (!e) return;
  cont.querySelectorAll('[data-ek]').forEach(el => el.onchange = () => { const k = el.dataset.ek; e[k] = k === 'op' ? el.value : (parseFloat(el.value) || 0); ok(); });
  cont.querySelectorAll('[data-ev]').forEach(el => el.onchange = () => { const k = el.dataset.ev; e[k] = (e[k] || [0, 0, 0]).slice(); e[k][+el.dataset.i] = parseFloat(el.value) || 0; ok(); });
  const d = $('#elDup'); if (d) d.onclick = () => { const c = clonar(e); c.c = v3.sum(c.c, [15, 0, 0]); if (c.c2) c.c2 = v3.sum(c.c2, [15, 0, 0]); o.elementos.push(c); UI.elemento = o.elementos.length - 1; ok(); };
  const b = $('#elBorrar'); if (b) b.onclick = () => { if (o.elementos.length > 1) { o.elementos.splice(UI.elemento, 1); UI.elemento = -1; ok(); } };
}

/* ----- acciones de los botones de las operaciones ----- */
const ACCIONES = {
  elegirCaraBoceto(o) { modoBocetoCara(o.id); },
  helice(o) {
    const r = parseFloat(prompt('Radio de la hélice (mm):', '30')); if (!(r > 0)) return;
    const paso = parseFloat(prompt('Paso: altura por vuelta (mm):', '20')); if (!isFinite(paso)) return;
    const vueltas = parseFloat(prompt('Número de vueltas:', '4')); if (!(vueltas > 0)) return;
    const n = Math.max(8, Math.round(vueltas * 12)), pts = [];
    for (let i = 0; i <= n; i++) { const a = i / n * vueltas * Math.PI * 2; pts.push([r * Math.cos(a), r * Math.sin(a), i / n * vueltas * paso].map(v => +v.toFixed(3))); }
    o.pts = pts; o.curva = 'spline'; o.cerrada = false; UI.punto = -1;
    guardarPaso(); actualizarTodo(); alTerminar(() => camara('encuadrar'));
  },
  reiniciarJaula(o) { if ((!Object.keys(o.mov || {}).length && !(o.extrusiones || []).length) || confirm('¿Volver la jaula a su forma de partida (sin movimientos ni extrusiones)?')) { o.mov = {}; o.extrusiones = []; UI.puntos = []; UI.carasJ = []; guardarPaso(); actualizarTodo(); } },
  async importarArchivo(o) {
    const f = await abrirArchivo('.step,.stp,.stl', false);
    if (!f) return;
    const ext = f.nombre.split('.').pop().toLowerCase();
    try {
      if (ext === 'stl') { o.formato = 'stl'; o.datos = bytesABase64(new Uint8Array(f.datos)); }
      else { o.formato = 'step'; o.datos = new TextDecoder().decode(new Uint8Array(f.datos)); }
      o.archivo = f.nombre;
      if (o.nombre.startsWith('Importar')) o.nombre = f.nombre.replace(/\.[^.]+$/, '');
      guardarPaso(); actualizarTodo(); alTerminar(() => camara('encuadrar'));
      if (o.datos.length > 3e6) aviso('El archivo es grande: el proyecto ocupará más al guardarlo');
    } catch (e) { aviso('No se puede leer: ' + esc(e.message)); }
  },
};

/* ----- información ----- */
function infoCuerpo(id) {
  const c = id && ESTADO.cuerpos.get(id);
  if (!c) return '';
  let vol = NaN, cj = null, tris = 0;
  try {
    if (c.tipo === 'brep') { vol = volumenB(c.forma); }
    else vol = c.abierta ? NaN : volumenM(c.malla);
    const g = G.cacheGeo.get(c.tipo === 'brep' ? c.forma : c.malla);
    if (g) { g.geo.computeBoundingBox(); const b = g.geo.boundingBox; cj = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z]; tris = g.tris; }
  } catch (e) { /* nada */ }
  return '<div class="sub info-cuerpo"><div class="tit-sub">Cuerpo «' + esc((opPorId(c.id) || {}).nombre || c.id) + '»</div>' +
    '<p class="nota">' + (c.tipo === 'brep' ? 'Sólido exacto (B-rep)' : 'Malla de ' + fmt(tris, 0) + ' triángulos') + (c.abierta ? ' · superficie abierta' : '') + '</p>' +
    (cj ? '<p class="nota">Tamaño: ' + cj.map(v => fmt(v, 1)).join(' × ') + ' mm</p>' : '') +
    (isFinite(vol) ? '<p class="nota">Volumen: ' + fmt(vol / 1000, 2) + ' cm³</p>' : '') + '</div>';
}
function resumenModelo() {
  const n = ESTADO.cuerpos.size;
  if (!n) return '';
  return '<div class="sub"><div class="tit-sub">Cuerpos <span class="cuenta">' + n + '</span></div><ul class="lista">' +
    Array.from(ESTADO.cuerpos.values()).map(c => '<li data-cuerpo="' + c.id + '"><span class="muestra" style="background:' + c.color + '"></span><span class="nom">' + esc((opPorId(c.id) || {}).nombre || c.id) + '</span><i class="nota">' + (c.tipo === 'brep' ? 'exacto' : 'malla') + '</i></li>').join('') + '</ul></div>';
}
function pintarEstado() {
  const e = $('#estado'); if (!e) return;
  const errores = D.operaciones.slice(0, finActivo()).filter(o => CACHE.res[o.id] && CACHE.res[o.id].error).length;
  e.innerHTML = ESTADO.cuerpos.size + ' cuerpo(s) · ' + D.operaciones.length + ' operaciones' + (errores ? ' · <b class="rojo">' + errores + ' con error</b>' : '') +
    ' · ' + fmt(ESTADO.ms || 0, 0) + ' ms';
}

/* ----- exportar ----- */
function cuerposVisibles() { return Array.from(ESTADO.cuerpos.values()).filter(c => { const o = opPorId(c.id); return !(o && o.oculto); }); }
async function exportar(formato) {
  await esperarRegen();
  const cs = cuerposVisibles();
  if (!cs.length) { aviso('No hay cuerpos visibles para exportar'); return; }
  const nom = nombreArchivo(D.nombre);
  try {
    if (formato !== 'step') await asegurarDatos(cs.filter(c => c.tipo === 'brep').map(c => c.forma), ['fina']);
    if (formato === 'sc' || formato === 'scjson') {
      const n = exportarSolidcraft(formato === 'scjson');
      aviso('SolidCraft guardado (' + n + ' cuerpo' + (n === 1 ? '' : 's') + ' como malla; con STEP se conservan las caras exactas)', 4000);
    } else if (formato === 'step') {
      const b = cs.filter(c => c.tipo === 'brep');
      if (!b.length) { aviso('STEP solo guarda sólidos exactos; los cuerpos visibles son mallas (usa STL u OBJ)'); return; }
      descargar(nom + '.step', await llamarMotor('step', b.map(c => c.forma)), 'model/step');
      aviso('STEP guardado' + (b.length < cs.length ? ' (' + (cs.length - b.length) + ' malla(s) no van en el STEP)' : ''));
    } else {
      const ms = cs.map(c => Object.assign({ nombre: (opPorId(c.id) || {}).nombre || c.id }, mallaCuerpo(c, true)));
      if (formato === 'stl') descargar(nom + '.stl', new Blob([escribirSTL(ms, D.nombre)]), 'model/stl');
      else descargar(nom + '.obj', escribirOBJ(ms), 'text/plain');
      aviso(formato.toUpperCase() + ' guardado');
    }
  } catch (e) { aviso('No se puede exportar: ' + esc(textoError(e))); }
}
function menu(boton, items) {
  cerrarMenus();
  const m = document.createElement('div'); m.className = 'menu';
  m.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : '<button data-i="' + i + '"' + (it.titulo ? ' title="' + esc(it.titulo) + '"' : '') + '>' + it.txt + '</button>').join('');
  document.body.appendChild(m);
  const r = boton.getBoundingClientRect();
  m.style.left = Math.min(r.left, innerWidth - 300) + 'px'; m.style.top = (r.bottom + 4) + 'px';
  m.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { cerrarMenus(); items[+b.dataset.i].fn(); });
  setTimeout(() => document.addEventListener('pointerdown', cierreMenu), 0);
}
function cierreMenu(ev) { if (!ev.target.closest('.menu')) cerrarMenus(); }
function cerrarMenus() { $$('.menu').forEach(m => m.remove()); document.removeEventListener('pointerdown', cierreMenu); }
function tema(t) {
  document.documentElement.dataset.theme = t; lsSet('mol3d_tema', t); colores3D();
}

// las expresiones de los puntos se guardan por posición: al insertar o borrar puntos se quitan las de esa curva
function quitarExprCurvas(o, ci, desde) {
  if (!o.expr) return;
  let n = 0;
  for (const k of Object.keys(o.expr)) { const m = /^curvas\.(\d+)\./.exec(k); if (m && (desde ? +m[1] >= ci : +m[1] === ci)) { delete o.expr[k]; n++; } }
  if (!Object.keys(o.expr).length) delete o.expr;
  if (n) aviso('Se han quitado ' + n + ' expresión(es) de puntos de esa curva');
}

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

/* ===================== DE MOL3D A LA SUITE CNC =====================
   Mapa de alturas de los cuerpos visibles (z máxima en cada punto de una rejilla, vista desde arriba)
   y G-code ISO: desbaste por capas con fresa plana (opcional) y acabado en zigzag con fresa de bola, para el Simulador 3D de la Suite.
   Convenciones de la Suite: N de 10 en 10, G71 (mm), T101 M06, comentarios con «;», bajada con avance reducido, M05 + M30. */
function mapaAlturas(mallas, paso, margen) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  mallas.forEach(m => { for (let i = 0; i < m.pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], m.pos[i + k]); mx[k] = Math.max(mx[k], m.pos[i + k]); } });
  const x0 = mn[0] - margen, y0 = mn[1] - margen;
  const nx = Math.ceil((mx[0] + margen - x0) / paso) + 1, ny = Math.ceil((mx[1] + margen - y0) / paso) + 1;
  if (nx * ny > 6e6) throw new Error('la rejilla sale demasiado fina (' + nx + ' × ' + ny + '): aumenta el paso');
  const fondo = mn[2];
  const h = new Float32Array(nx * ny).fill(fondo);
  for (const m of mallas) {
    const P = m.pos, I = m.idx;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ax = P[a], ay = P[a + 1], az = P[a + 2], bx = P[b], by = P[b + 1], bz = P[b + 2], cx = P[c], cy = P[c + 1], cz = P[c + 2];
      const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(den) < 1e-12) continue;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / paso)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx, cx) - x0) / paso));
      const j0 = Math.max(0, Math.floor((Math.min(ay, by, cy) - y0) / paso)), j1 = Math.min(ny - 1, Math.ceil((Math.max(ay, by, cy) - y0) / paso));
      for (let j = j0; j <= j1; j++) {
        const y = y0 + j * paso;
        for (let i = i0; i <= i1; i++) {
          const x = x0 + i * paso;
          const l1 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / den, l2 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / den, l3 = 1 - l1 - l2;
          if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
          const z = l1 * az + l2 * bz + l3 * cz, k = j * nx + i;
          if (z > h[k]) h[k] = z;
        }
      }
    }
  }
  return { h, nx, ny, x0, y0, paso, zmin: fondo, zmax: mx[2], caja: { min: mn, max: mx } };
}
// altura de la punta de una fresa de bola de radio r que toca la superficie desde arriba
function compensarBola(M, r) {
  const { h, nx, ny, paso } = M, k = Math.ceil(r / paso), out = new Float32Array(nx * ny), dis = [];
  for (let dj = -k; dj <= k; dj++) for (let di = -k; di <= k; di++) { const d = Math.hypot(di * paso, dj * paso); if (d <= r) dis.push([di, dj, Math.sqrt(r * r - d * d) - r]); }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let m = -Infinity;
    for (const [di, dj, s] of dis) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue; const v = h[jj * nx + ii] + s; if (v > m) m = v; }
    out[j * nx + i] = m;
  }
  return out;
}
// altura de la punta de una fresa plana de radio r (la más alta del disco que toca), más el sobremetal
function compensarPlana(M, r, sobre) {
  const { h, nx, ny, paso } = M, k = Math.ceil(r / paso), out = new Float32Array(nx * ny), dis = [];
  for (let dj = -k; dj <= k; dj++) for (let di = -k; di <= k; di++) if (Math.hypot(di * paso, dj * paso) <= r + 1e-9) dis.push([di, dj]);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let m = -Infinity;
    for (const [di, dj] of dis) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue; const v = h[jj * nx + ii]; if (v > m) m = v; }
    out[j * nx + i] = m + sobre;
  }
  return out;
}
/* G-code 3D: desbaste por capas con fresa plana (opcional) y acabado en zigzag con fresa de bola.
   El desbaste baja de «pasada» en «pasada» desde arriba del modelo; en cada capa la fresa va a la altura de la capa
   o, donde la pieza (más el sobremetal) queda más alta, por encima de ella. Solo recorre donde aún queda material:
   entre zonas separadas sube a la altura de seguridad. */
function gcodeAcabado(p) {
  const mallas = cuerposVisibles().filter(c => !c.abierta).map(c => mallaCuerpo(c, true));
  if (!mallas.length) throw new Error('no hay cuerpos visibles');
  const r = p.diam / 2, rp = p.desbaste ? p.diamPlana / 2 : 0;
  const M = mapaAlturas(mallas, p.muestreo, Math.max(r, rp) + 1);
  const Z = compensarBola(M, r);
  const ztop = M.zmax, zbase = M.zmin;
  const ox = M.caja.min[0], oy = M.caja.min[1];
  const z0 = p.cero === 'arriba' ? ztop : zbase;
  const n3 = v => (Math.abs(v) < 5e-4 ? 0 : v).toFixed(3).replace(/\.?0+$/, '') || '0';
  const L = []; let N = 10;
  const B = s => { L.push('N' + N + ' ' + s); N += 10; };
  const seg = n3(p.seguridad + (p.cero === 'arriba' ? 0 : ztop - zbase));
  const ij = (a, b) => (p.dir === 'X' ? [b, a] : [a, b]);
  const xyEn = (a, b) => { const [i, j] = ij(a, b); return [M.x0 + i * M.paso - ox, M.y0 + j * M.paso - oy]; };
  const nLin = p.dir === 'X' ? M.ny : M.nx, nPun = p.dir === 'X' ? M.nx : M.ny;
  // quita los puntos intermedios que están en línea recta (en z)
  const simplificar = pts => {
    if (pts.length < 3) return pts;
    const q = [pts[0]];
    for (let k = 1; k < pts.length - 1; k++) {
      const A = q[q.length - 1], Bp = pts[k], C = pts[k + 1];
      const t = Math.hypot(Bp[0] - A[0], Bp[1] - A[1]) / (Math.hypot(C[0] - A[0], C[1] - A[1]) || 1);
      if (Math.abs(A[2] + (C[2] - A[2]) * t - Bp[2]) > p.tol) q.push(Bp);
    }
    q.push(pts[pts.length - 1]);
    return q;
  };
  let ant = null, fActual = null;
  const mover = (q, F) => {
    let s = 'G01';
    if (!ant || Math.abs(q[0] - ant[0]) > 5e-4) s += ' X' + n3(q[0]);
    if (!ant || Math.abs(q[1] - ant[1]) > 5e-4) s += ' Y' + n3(q[1]);
    if (!ant || Math.abs(q[2] - ant[2]) > 5e-4) s += ' Z' + n3(q[2]);
    if (s === 'G01') return;
    if (F !== fActual) { s += ' F' + F; fActual = F; }
    B(s); ant = q;
  };
  const entrar = q => { B('G00 Z' + seg); B('G00 X' + n3(q[0]) + ' Y' + n3(q[1])); ant = [q[0], q[1], null]; fActual = null; mover(q, p.Fbajada); };
  L.push('; Mol3D — Por Eloi A.A. · ' + (p.desbaste ? 'desbaste por capas con fresa plana y ' : '') + 'acabado en zigzag con fresa de bola');
  L.push('; Modelo: ' + (D.nombre || '') + ' · ' + new Date().toLocaleDateString('es-ES'));
  L.push('; Cero pieza: X0 Y0 en la esquina de abajo a la izquierda de la caja del modelo; Z0 ' + (p.cero === 'arriba' ? 'arriba del modelo (la pieza queda en Z negativas)' : 'en la mesa (abajo del modelo)'));
  L.push('; Tamaño: ' + fmt(M.caja.max[0] - M.caja.min[0], 2) + ' x ' + fmt(M.caja.max[1] - M.caja.min[1], 2) + ' x ' + fmt(ztop - zbase, 2) + ' mm · bruto: un bloque con la altura del modelo');
  B('G71 G90 ; milimetros, cotas absolutas');
  let capas = 0;
  if (p.desbaste) {
    L.push('; DESBASTE: fresa plana Ø' + p.diamPlana + ' (T' + p.Tplana + ') · pasada ' + p.pasadaZ + ' mm · paso lateral ' + p.pasoLatPlana + ' mm · sobremetal ' + p.sobremetal + ' mm');
    const Zp = compensarPlana(M, rp, p.sobremetal);
    const zFondo = Math.max(zbase, Math.min(...Zp));
    B('T' + p.Tplana + ' M06 ; fresa plana Ø' + p.diamPlana);
    B('S' + p.S + ' M03');
    const salto = Math.max(1, Math.round(p.pasoLatPlana / M.paso));
    const hueco = Math.max(2, Math.ceil(2 * p.diamPlana / M.paso));    // zonas más cerca que 2 diámetros: se unen sin subir
    const zp = (a, b) => { const [i, j] = ij(a, b); return Zp[j * M.nx + i]; };
    let zAnt = ztop;
    for (let k = 1; zAnt > zFondo + 1e-6; k++) {
      const zc = Math.max(zFondo, ztop - k * p.pasadaZ);
      L.push('; capa ' + k + ': Z' + n3(zc - z0));
      let sentido = 1;
      for (let a = 0; a < nLin; a += salto) {
        // puntos de la línea donde aún queda material por encima de esta capa
        const act = []; for (let b = 0; b < nPun; b++) act.push(zp(a, b) < zAnt - 1e-6);
        const tramos = []; let ini = -1, fin = -1;
        for (let b = 0; b < nPun; b++) if (act[b]) {
          if (ini < 0) { ini = Math.max(0, b - 1); fin = b; } else if (b - fin <= hueco) fin = b; else { tramos.push([ini, Math.min(nPun - 1, fin + 1)]); ini = Math.max(0, b - 1); fin = b; }
        }
        if (ini >= 0) tramos.push([ini, Math.min(nPun - 1, fin + 1)]);
        if (!tramos.length) continue;
        if (sentido < 0) tramos.reverse();
        for (const [t0, t1] of tramos) {
          const pts = [];
          for (let s2 = 0; s2 <= t1 - t0; s2++) { const b = sentido > 0 ? t0 + s2 : t1 - s2, q = xyEn(a, b); pts.push([q[0], q[1], Math.max(zc, zp(a, b)) - z0]); }
          const q = simplificar(pts);
          // de una línea a la siguiente, si están pegadas, sin subir (la fresa ya va por encima de la pieza)
          const pegado = ant && ant[2] != null && Math.hypot(q[0][0] - ant[0], q[0][1] - ant[1]) <= p.pasoLatPlana * 1.5 + 1e-6;
          if (pegado) mover([q[0][0], q[0][1], Math.max(q[0][2], ant[2])], p.F); else entrar(q[0]);
          for (let k2 = 0; k2 < q.length; k2++) mover(q[k2], p.F);
        }
        sentido = -sentido;
      }
      zAnt = zc; capas++;
    }
    B('G00 Z' + seg);
    B('M05');
  }
  L.push('; ACABADO: fresa de bola Ø' + p.diam + ' (T' + p.T + ') · paso lateral ' + p.pasoLat + ' mm · pasadas en ' + p.dir);
  B('T' + p.T + ' M06 ; fresa de bola Ø' + p.diam);
  B('S' + p.S + ' M03');
  const salto = Math.max(1, Math.round(p.pasoLat / M.paso));
  const zEn = (a, b) => { const [i, j] = ij(a, b); return Z[j * M.nx + i] - z0; };
  let primero = true, sentido = 1, nl = 0;
  ant = null; fActual = null;
  for (let a = 0; a < nLin; a += salto) {
    const pts = []; for (let s2 = 0; s2 < nPun; s2++) { const b = sentido > 0 ? s2 : nPun - 1 - s2, q = xyEn(a, b); pts.push([q[0], q[1], zEn(a, b)]); }
    const q = simplificar(pts);
    if (primero) { entrar(q[0]); primero = false; }
    for (let k = 0; k < q.length; k++) mover(q[k], p.F);
    sentido = -sentido; nl++;
  }
  B('G00 Z' + seg);
  B('M05');
  B('M30');
  return { texto: L.join('\n') + '\n', lineas: nl, capas, bloques: (N - 10) / 10, M };
}
function pngAlturas(M) {
  const cv = document.createElement('canvas'); cv.width = M.nx; cv.height = M.ny;
  const x = cv.getContext('2d'), im = x.createImageData(M.nx, M.ny), dz = (M.zmax - M.zmin) || 1;
  for (let j = 0; j < M.ny; j++) for (let i = 0; i < M.nx; i++) {
    const v = Math.round((M.h[j * M.nx + i] - M.zmin) / dz * 255), k = ((M.ny - 1 - j) * M.nx + i) * 4;
    im.data[k] = im.data[k + 1] = im.data[k + 2] = v; im.data[k + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  return cv;
}
function dialogoCNC() {
  const g = (k, d) => { const v = lsGet('mol3d_cnc_' + k, null); return v == null ? d : v; };
  const m = dialogo('🪚 G-code 3D (desbaste y acabado)', '<p class="nota">Acabado en zigzag con fresa de bola de los cuerpos visibles, vistos desde arriba (Z), para el Simulador 3D de la Suite CNC. Cero pieza: X0 Y0 en la esquina de abajo a la izquierda del modelo. El bruto es un bloque con la altura del modelo: activa el desbaste para quitar antes el grueso con una fresa plana.</p>' +
    '<label class="fila chk"><input type="checkbox" id="cDes"' + (g('Des', '0') === '1' ? ' checked' : '') + '> Desbaste por capas con fresa plana antes del acabado (con cambio de herramienta)</label>' +
    '<div class="col2 form-cnc" id="cDesCampos">' +
    '<label class="fila"><span>Herramienta T</span><input type="number" id="cTp" value="' + g('Tp', 102) + '"></label>' +
    '<label class="fila"><span>Ø fresa plana</span><span class="con-u"><input type="number" id="cDp" step="0.5" value="' + g('Dp', 10) + '"><i>mm</i></span></label>' +
    '<label class="fila"><span>Pasada en Z</span><span class="con-u"><input type="number" id="cPz" step="0.5" value="' + g('Pz', 3) + '"><i>mm</i></span></label>' +
    '<label class="fila"><span>Paso lateral</span><span class="con-u"><input type="number" id="cPp" step="0.5" value="' + g('Pp', 5) + '"><i>mm</i></span></label>' +
    '<label class="fila"><span>Sobremetal</span><span class="con-u"><input type="number" id="cSm" step="0.1" value="' + g('Sm', 0.5) + '"><i>mm</i></span></label>' +
    '</div><h4 class="sub">Acabado con fresa de bola</h4>' +
    '<div class="col2 form-cnc">' +
    '<label class="fila"><span>Herramienta T</span><input type="number" id="cT" value="' + g('T', 101) + '"></label>' +
    '<label class="fila"><span>Ø fresa de bola</span><span class="con-u"><input type="number" id="cD" step="0.5" value="' + g('D', 6) + '"><i>mm</i></span></label>' +
    '<label class="fila"><span>Paso lateral</span><span class="con-u"><input type="number" id="cP" step="0.1" value="' + g('P', 1) + '"><i>mm</i></span></label>' +
    '<label class="fila"><span>Dirección</span><select id="cDir"><option value="X">A lo largo de X</option><option value="Y">A lo largo de Y</option></select></label>' +
    '<label class="fila"><span>Avance F</span><span class="con-u"><input type="number" id="cF" value="' + g('F', 1500) + '"><i>mm/min</i></span></label>' +
    '<label class="fila"><span>Avance de bajada</span><span class="con-u"><input type="number" id="cFb" value="' + g('Fb', 150) + '"><i>mm/min</i></span></label>' +
    '<label class="fila"><span>Giro S</span><span class="con-u"><input type="number" id="cS" value="' + g('S', 18000) + '"><i>rpm</i></span></label>' +
    '<label class="fila"><span>Altura de seguridad</span><span class="con-u"><input type="number" id="cZs" value="' + g('Zs', 10) + '"><i>mm</i></span></label>' +
    '<label class="fila"><span>Z0</span><select id="cZ0"><option value="arriba">Arriba del modelo</option><option value="mesa">En la mesa</option></select></label>' +
    '<label class="fila"><span>Muestreo</span><span class="con-u"><input type="number" id="cM" step="0.1" value="' + g('M', 0.5) + '"><i>mm</i></span></label>' +
    '</div><p class="nota" id="cInfo"></p><div class="col3"><button id="cPNG">Mapa de alturas (PNG)</button><button id="cCalc">Calcular</button><button id="cGuardar" class="primario">Guardar G-code</button></div>');
  $('#cDir').value = g('Dir', 'X'); $('#cZ0').value = g('Z0', 'arriba');
  const verDes = () => { $('#cDesCampos').style.display = $('#cDes').checked ? '' : 'none'; };
  $('#cDes').onchange = verDes; verDes();
  const leer = () => {
    const p = { T: parseInt($('#cT').value, 10) || 101, diam: Math.max(0.1, +$('#cD').value || 6), pasoLat: Math.max(0.05, +$('#cP').value || 1), dir: $('#cDir').value, F: +$('#cF').value || 1500, Fbajada: +$('#cFb').value || 150,
      S: +$('#cS').value || 18000, seguridad: +$('#cZs').value || 10, cero: $('#cZ0').value, muestreo: Math.max(0.05, +$('#cM').value || 0.5), tol: 0.01,
      desbaste: $('#cDes').checked, Tplana: parseInt($('#cTp').value, 10) || 102, diamPlana: Math.max(0.5, +$('#cDp').value || 10), pasadaZ: Math.max(0.1, +$('#cPz').value || 3),
      pasoLatPlana: Math.max(0.1, +$('#cPp').value || 5), sobremetal: Math.max(0, +$('#cSm').value || 0) };
    [['T', p.T], ['D', p.diam], ['P', p.pasoLat], ['Dir', p.dir], ['F', p.F], ['Fb', p.Fbajada], ['S', p.S], ['Zs', p.seguridad], ['Z0', p.cero], ['M', p.muestreo], ['Des', p.desbaste ? '1' : '0'], ['Tp', p.Tplana], ['Dp', p.diamPlana], ['Pz', p.pasadaZ], ['Pp', p.pasoLatPlana], ['Sm', p.sobremetal]].forEach(([k, v]) => lsSet('mol3d_cnc_' + k, v));
    return p;
  };
  const preparar = async () => { await esperarRegen(); await asegurarDatos(cuerposVisibles().filter(c => c.tipo === 'brep' && !c.abierta).map(c => c.forma), ['fina']); };
  const calcular = () => { const t0 = performance.now(); const r = gcodeAcabado(leer()); $('#cInfo').textContent = (r.capas ? 'Desbaste: ' + r.capas + ' capas · acabado: ' : '') + r.lineas + ' pasadas · ' + r.bloques + ' bloques · rejilla ' + r.M.nx + ' × ' + r.M.ny + ' · ' + fmt(performance.now() - t0, 0) + ' ms'; return r; };
  $('#cCalc').onclick = async () => { try { await preparar(); calcular(); } catch (e) { $('#cInfo').textContent = 'Error: ' + textoError(e); } };
  $('#cGuardar').onclick = async () => { try { await preparar(); const r = calcular(); descargar(nombreArchivo(D.nombre) + (r.capas ? '_desbaste_acabado.nc' : '_acabado.nc'), r.texto, 'text/plain'); aviso('G-code guardado (' + r.bloques + ' bloques)'); } catch (e) { $('#cInfo').textContent = 'Error: ' + textoError(e); } };
  $('#cPNG').onclick = async () => {
    try {
      await preparar();
      const p = leer(), mallas = cuerposVisibles().filter(c => !c.abierta).map(c => mallaCuerpo(c, true));
      const M = mapaAlturas(mallas, p.muestreo, 0);
      pngAlturas(M).toBlob(b => descargar(nombreArchivo(D.nombre) + '_alturas_' + String(p.muestreo).replace('.', ',') + 'mm.png', b), 'image/png');
      $('#cInfo').textContent = 'Mapa de alturas: ' + M.nx + ' × ' + M.ny + ' px (1 px = ' + p.muestreo + ' mm), blanco = ' + fmt(M.zmax, 2) + ' mm, negro = ' + fmt(M.zmin, 2) + ' mm';
    } catch (e) { $('#cInfo').textContent = 'Error: ' + textoError(e); }
  };
  void m;
}

/* ===================== 3MF ===================== */
async function exportar3MF() {
  await esperarRegen();
  const cs = cuerposVisibles().filter(c => !c.abierta);
  if (!cs.length) { aviso('No hay cuerpos cerrados visibles'); return; }
  try { await asegurarDatos(cs.filter(c => c.tipo === 'brep').map(c => c.forma), ['fina']); } catch (e) { aviso('No se puede exportar: ' + esc(textoError(e))); return; }
  const xe = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const col = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? c.toUpperCase() : '#C9A27A') + 'FF';
  let mats = '', objs = '', items = '';
  cs.forEach((c, i) => {
    const m = mallaCuerpo(c, true), nom = (opPorId(c.id) || {}).nombre || c.id;
    mats += '<base name="' + xe(nom) + '" displaycolor="' + col(c.color) + '"/>';
    const vs = [], ts = [];
    for (let k = 0; k < m.pos.length; k += 3) vs.push('<vertex x="' + m.pos[k].toFixed(4) + '" y="' + m.pos[k + 1].toFixed(4) + '" z="' + m.pos[k + 2].toFixed(4) + '"/>');
    for (let k = 0; k < m.idx.length; k += 3) ts.push('<triangle v1="' + m.idx[k] + '" v2="' + m.idx[k + 1] + '" v3="' + m.idx[k + 2] + '"/>');
    objs += '<object id="' + (i + 2) + '" type="model" name="' + xe(nom) + '" pid="1" pindex="' + i + '"><mesh><vertices>' + vs.join('') + '</vertices><triangles>' + ts.join('') + '</triangles></mesh></object>';
    items += '<item objectid="' + (i + 2) + '"/>';
  });
  const modelo = '<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="es-ES" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">' +
    '<metadata name="Title">' + xe(D.nombre) + '</metadata><metadata name="Designer">Mol3D — Por Eloi A.A.</metadata><metadata name="Application">Mol3D ' + VERSION + '</metadata>' +
    '<resources><basematerials id="1">' + mats + '</basematerials>' + objs + '</resources><build>' + items + '</build></model>';
  const enc = new TextEncoder();
  const tipos = '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';
  const rels = '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
  descargar(nombreArchivo(D.nombre) + '.3mf', zipSinComprimir([
    { nombre: '[Content_Types].xml', datos: enc.encode(tipos) },
    { nombre: '_rels/.rels', datos: enc.encode(rels) },
    { nombre: '3D/3dmodel.model', datos: enc.encode(modelo) },
  ]), 'model/3mf');
  aviso('3MF guardado (' + cs.length + ' cuerpo' + (cs.length === 1 ? '' : 's') + ' con su nombre y color)');
}

/* ===================== EJERCICIOS GUIADOS =====================
   D.ejercicio = { titulo, enunciado, maxOps, tol (%), objetivo: { volumen, tam: [x, y, z], cuerpos }, imagen (PNG en base64) }
   El profesor lo crea a partir de su modelo; el archivo del alumnado lleva solo el enunciado y los datos para comprobar. */
function medidasModelo() {
  const cs = cuerposVisibles().filter(c => !c.abierta);
  let vol = 0; const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  cs.forEach(c => {
    vol += c.tipo === 'brep' ? volumenB(c.forma) : volumenM(c.malla);
    const cj = c.tipo === 'brep' ? cajaB(c.forma) : cajaPos(c.malla.pos);
    for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], cj.min[k]); mx[k] = Math.max(mx[k], cj.max[k]); }
  });
  return { volumen: vol, tam: cs.length ? mx.map((v, k) => v - mn[k]) : [0, 0, 0], cuerpos: cs.length, ops: D.operaciones.filter(o => !o.suprimida).length };
}
function capturaModelo(ancho) {
  const r = G.renderer, pr = r.getPixelRatio();
  const tcv = G.tc.getHelper().visible; G.tc.getHelper().visible = false;
  const vis = [G.edicion.visible]; G.edicion.visible = false;
  r.setPixelRatio(1.5); ajustar3D(); r.render(G.scene, G.cam);
  const src = r.domElement, cv = document.createElement('canvas'), k = ancho / src.width;
  cv.width = ancho; cv.height = Math.round(src.height * k);
  cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height);
  r.setPixelRatio(pr); G.tc.getHelper().visible = tcv; G.edicion.visible = vis[0]; ajustar3D();
  return cv.toDataURL('image/jpeg', 0.85);
}
async function dialogoCrearEjercicio() {
  await esperarRegen();
  const m = medidasModelo();
  if (!m.cuerpos) { aviso('Primero modela la pieza del ejercicio'); return; }
  const e = D.ejercicio || {};
  dialogo('🎓 Crear un ejercicio con este modelo', '<p class="nota">El alumnado recibe un archivo con el enunciado, la imagen de la pieza y sus medidas, sin el historial. Con «✓ Comprobar» Mol3D compara su modelo con el tuyo: volumen, tamaño y número de operaciones.</p>' +
    '<label class="fila"><span>Título</span><input type="text" id="eTit" value="' + esc(e.titulo || D.nombre) + '"></label>' +
    '<label class="fila col"><span>Enunciado</span><textarea id="eEnun" rows="4">' + esc(e.enunciado || 'Modela la pieza de la imagen con las medidas del plano. Usa como mucho las operaciones indicadas.') + '</textarea></label>' +
    '<div class="col2"><label class="fila"><span>Máx. operaciones</span><input type="number" id="eMax" min="1" value="' + (e.maxOps || m.ops) + '"></label>' +
    '<label class="fila"><span>Tolerancia</span><span class="con-u"><input type="number" id="eTol" step="0.5" value="' + (e.tol || 1) + '"><i>%</i></span></label></div>' +
    '<p class="nota">Tu modelo: volumen ' + fmt(m.volumen / 1000, 3) + ' cm³ · tamaño ' + m.tam.map(v => fmt(v, 2)).join(' × ') + ' mm · ' + m.ops + ' operaciones · ' + m.cuerpos + ' cuerpo(s). Se guarda la imagen de la vista actual.</p>' +
    '<div class="col3"><button id="eHoja">📄 Hoja del ejercicio</button><button id="eGuardarAqui" title="Lo guarda en este proyecto (para el profesor)">Guardar en el proyecto</button><button id="eAlumno" class="primario">🎓 Archivo para el alumnado</button></div>');
  const leer = () => {
    const ej = { titulo: $('#eTit').value.trim() || 'Ejercicio', enunciado: $('#eEnun').value, maxOps: Math.max(1, parseInt($('#eMax').value, 10) || m.ops), tol: Math.max(0.1, +$('#eTol').value || 1),
      objetivo: { volumen: +m.volumen.toFixed(3), tam: m.tam.map(v => +v.toFixed(3)), cuerpos: m.cuerpos }, imagen: capturaModelo(900) };
    return ej;
  };
  $('#eGuardarAqui').onclick = () => { D.ejercicio = leer(); cerrarDialogo(); guardarPaso(); pintarEjercicio(); aviso('Ejercicio guardado en el proyecto'); };
  $('#eAlumno').onclick = () => {
    const ej = leer(); D.ejercicio = ej; guardarPaso();
    const alumno = { app: 'Mol3D', version: 1, versionPrograma: VERSION, nombre: ej.titulo, operaciones: [], fin: null, unidades: 'mm', variables: [], ejercicio: ej };
    descargar(nombreArchivo(ej.titulo) + '_alumnado.mol3d.json', JSON.stringify(alumno), 'application/json');
    cerrarDialogo(); pintarEjercicio(); aviso('Archivo del alumnado guardado (sin el historial)');
  };
  $('#eHoja').onclick = () => hojaEjercicio(leer());
}
function hojaEjercicio(ej) {
  const w = window.open('', '_blank');
  if (!w) { aviso('Permite las ventanas emergentes para ver la hoja'); return; }
  const o = ej.objetivo;
  w.document.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><title>' + esc(ej.titulo) + '</title><style>body{font:15px/1.5 system-ui,sans-serif;max-width:800px;margin:30px auto;color:#1f2329}h1{font-size:24px;border-bottom:3px solid #a8743f;padding-bottom:8px}img{width:100%;border:1px solid #ddd;border-radius:6px}table{border-collapse:collapse;margin:12px 0}td,th{border:1px solid #ccc;padding:5px 10px;text-align:left}.pie{color:#777;font-size:12px;margin-top:20px}@media print{body{margin:0}}</style></head><body>' +
    '<h1>' + esc(ej.titulo) + '</h1><p>' + esc(ej.enunciado).replace(/\n/g, '<br>') + '</p><img src="' + ej.imagen + '" alt="">' +
    '<table><tr><th>Tamaño total (X × Y × Z)</th><td>' + o.tam.map(v => fmt(v, 2)).join(' × ') + ' mm</td></tr><tr><th>Operaciones como máximo</th><td>' + ej.maxOps + '</td></tr><tr><th>Nombre y apellidos</th><td style="min-width:300px"></td></tr></table>' +
    '<p class="pie">Mol3D — Por Eloi A.A. · Abre el archivo del alumnado en Mol3D y pulsa «✓ Comprobar» cuando termines.</p><script>setTimeout(()=>print(),400)<\/script></body></html>');
  w.document.close();
}
async function comprobarEjercicio() {
  const ej = D.ejercicio; if (!ej) return;
  await esperarRegen();
  const m = medidasModelo(), o = ej.objetivo, tol = ej.tol / 100;
  const cerca = (a, b) => Math.abs(a - b) <= Math.max(Math.abs(b) * tol, 0.05);
  const tamOk = [0, 1, 2].every(k => cerca(m.tam[k], o.tam[k]));
  // también vale la pieza girada: se comparan las medidas ordenadas
  const ord = a => a.slice().sort((x, y) => x - y), tamGirada = !tamOk && [0, 1, 2].every(k => cerca(ord(m.tam)[k], ord(o.tam)[k]));
  const volOk = cerca(m.volumen, o.volumen), opsOk = m.ops <= ej.maxOps;
  const fila = (ok, txt) => '<li class="' + (ok ? 'ok' : 'mal') + '">' + (ok ? '✓' : '✗') + ' ' + txt + '</li>';
  const res = '<ul class="comprobacion">' +
    fila(m.cuerpos > 0, m.cuerpos ? m.cuerpos + ' cuerpo(s)' : 'No hay ningún cuerpo visible') +
    fila(tamOk || tamGirada, 'Tamaño ' + m.tam.map(v => fmt(v, 2)).join(' × ') + ' mm' + (tamOk ? '' : tamGirada ? ' (bien, pero girada respecto al modelo)' : ' — tiene que ser ' + o.tam.map(v => fmt(v, 2)).join(' × '))) +
    fila(volOk, 'Volumen ' + fmt(m.volumen / 1000, 3) + ' cm³' + (volOk ? '' : ' — ' + (m.volumen > o.volumen ? 'sobra' : 'falta') + ' material (' + fmt(Math.abs(m.volumen - o.volumen) / 1000, 3) + ' cm³)')) +
    fila(opsOk, m.ops + ' operaciones (máximo ' + ej.maxOps + ')') + '</ul>' +
    ((tamOk || tamGirada) && volOk && opsOk ? '<div class="msg ok">🎉 ¡Ejercicio correcto!</div>' : '<div class="msg atencion">Revisa lo marcado con ✗</div>');
  $('#ejRes').innerHTML = res;
}
function pintarEjercicio() {
  const cont = $('#ejercicio'); if (!cont) return;
  const ej = D.ejercicio;
  cont.classList.toggle('oculto', !ej);
  if (!ej) return;
  cont.innerHTML = '<h3>🎓 Ejercicio <button class="mini-h" id="ejQuitar" title="Quitar el ejercicio de este proyecto">✕</button></h3><b>' + esc(ej.titulo) + '</b><p class="nota">' + esc(ej.enunciado).replace(/\n/g, '<br>') + '</p>' +
    (ej.imagen ? '<img class="img-ej" id="ejImg" src="' + ej.imagen + '" alt="Pieza del ejercicio" title="Clic para ampliar">' : '') +
    '<p class="nota">Tamaño: ' + ej.objetivo.tam.map(v => fmt(v, 2)).join(' × ') + ' mm · máximo ' + ej.maxOps + ' operaciones</p><button id="ejComprobar" class="primario ancho">✓ Comprobar</button><div id="ejRes"></div>';
  $('#ejComprobar').onclick = comprobarEjercicio;
  $('#ejQuitar').onclick = () => { if (confirm('¿Quitar el ejercicio de este proyecto?')) { delete D.ejercicio; guardarPaso(); pintarEjercicio(); } };
  const im = $('#ejImg'); if (im) im.onclick = () => dialogo(esc(ej.titulo), '<img src="' + ej.imagen + '" style="width:100%">', true);
}

/* ===================== SOLIDCRAFT (.sc y JSON plano) =====================
   El mismo formato que exporta Made-rebanadas: un componente con una importación de mallas
   («mesh_import»), cada cuerpo con su nombre y su color. El .sc es un zip con el documento y cada malla
   en un blob binario SCMESH01; el JSON plano lleva las mallas escritas dentro.
   (Para conservar las caras exactas en SolidCraft, usa STEP: lo importa como operación base.) */
const FORMATO_SOLIDCRAFT = 'solidcraft/58';
function documentoSolidcraft(ps, nombre, archivo, blobs) {
  const usados = new Set(), unico = n => { let m = n, k = 2; while (usados.has(m)) m = `${n} (${k++})`; usados.add(m); return m; };
  const rgb = h => [1, 3, 5].map(k => +(parseInt(h.slice(k, k + 2), 16) / 255).toFixed(4));
  const meshes = ps.map((p, i) => {
    const m = { name: unico(p.nombre), positions: blobs ? [] : p.pos, triangles: blobs ? [] : p.tri, color: rgb(p.color) };
    if (blobs) m.mesh_blob = blobs[i];
    return m;
  });
  return {
    components: [{ id: 1, identification_color_index: 0, name: nombre, parent: 0 }],
    features: [{ body_names: meshes.map(m => m.name), component: 1, file: archivo, id: 3, inserted: true, meshes, name: nombre, suppressed: false, type: 'mesh_import' }],
    format: FORMATO_SOLIDCRAFT, name: nombre, next_component_color_index: 1, next_id: 4,
    occurrences: [{ component: 1, grounded: true, id: 2, name: nombre + ':1', parent: 0, transform: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]] }],
    params: [], units: 'mm',
  };
}
// SHA-256 (los blobs del .sc se llaman por el hash de su contenido)
function sha256(bytes) {
  const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const n = bytes.length, total = Math.ceil((n + 9) / 64) * 64, m = new Uint8Array(total); m.set(bytes); m[n] = 0x80;
  const dv = new DataView(m.buffer); dv.setUint32(total - 8, Math.floor(n / 0x20000000)); dv.setUint32(total - 4, (n * 8) >>> 0);
  const W = new Uint32Array(64), r = (x, k) => (x >>> k) | (x << (32 - k));
  for (let o = 0; o < total; o += 64) {
    for (let t = 0; t < 16; t++) W[t] = dv.getUint32(o + t * 4);
    for (let t = 16; t < 64; t++) { const a = W[t - 15], b = W[t - 2]; W[t] = (W[t - 16] + (r(a, 7) ^ r(a, 18) ^ (a >>> 3)) + W[t - 7] + (r(b, 17) ^ r(b, 19) ^ (b >>> 10))) >>> 0; }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t++) {
      const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[t] + W[t]) >>> 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  return [...H].map(v => v.toString(16).padStart(8, '0')).join('');
}
const TABLA_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLA_CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
// zip sin comprimir (método «store»), nombres en UTF-8
function zipSinComprimir(entradas) {
  const enc = new TextEncoder(), partes = [], centrales = []; let off = 0;
  entradas.forEach(({ nombre, datos }) => {
    const nb = enc.encode(nombre), crc = crc32(datos), L = new DataView(new ArrayBuffer(30));
    L.setUint32(0, 0x04034b50, true); L.setUint16(4, 20, true); L.setUint16(6, 0x0800, true); L.setUint16(8, 0, true); L.setUint16(10, 0, true); L.setUint16(12, 0x21, true);
    L.setUint32(14, crc, true); L.setUint32(18, datos.length, true); L.setUint32(22, datos.length, true); L.setUint16(26, nb.length, true); L.setUint16(28, 0, true);
    const C = new DataView(new ArrayBuffer(46));
    C.setUint32(0, 0x02014b50, true); C.setUint16(4, 20, true); C.setUint16(6, 20, true); C.setUint16(8, 0x0800, true); C.setUint16(10, 0, true); C.setUint16(12, 0, true); C.setUint16(14, 0x21, true);
    C.setUint32(16, crc, true); C.setUint32(20, datos.length, true); C.setUint32(24, datos.length, true); C.setUint16(28, nb.length, true); C.setUint32(42, off, true);
    partes.push(new Uint8Array(L.buffer), nb, datos); centrales.push(new Uint8Array(C.buffer), nb);
    off += 30 + nb.length + datos.length;
  });
  const tamC = centrales.reduce((a, b) => a + b.length, 0), E = new DataView(new ArrayBuffer(22));
  E.setUint32(0, 0x06054b50, true); E.setUint16(8, entradas.length, true); E.setUint16(10, entradas.length, true); E.setUint32(12, tamC, true); E.setUint32(16, off, true);
  return new Blob([...partes, ...centrales, new Uint8Array(E.buffer)], { type: 'application/zip' });
}
// malla en el binario SCMESH01: cabecera, nº de coordenadas y de índices (u64), coordenadas f64 e índices u32
function blobSCMESH(pos, tri) {
  const buf = new ArrayBuffer(8 + 16 + pos.length * 8 + tri.length * 4), dv = new DataView(buf), u8 = new Uint8Array(buf);
  u8.set(new TextEncoder().encode('SCMESH01'), 0);
  dv.setUint32(8, pos.length, true); dv.setUint32(12, 0, true); dv.setUint32(16, tri.length, true); dv.setUint32(20, 0, true);
  let o = 24; pos.forEach(v => { dv.setFloat64(o, v, true); o += 8; }); tri.forEach(v => { dv.setUint32(o, v, true); o += 4; });
  return u8;
}
function exportarSolidcraft(plano) {
  const cs = cuerposVisibles();
  const q = v => Math.round(v * 1e4) / 1e4;
  const ps = cs.map(c => {
    const m = mallaCuerpo(c, true);
    return { nombre: (opPorId(c.id) || {}).nombre || c.id, color: /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : '#c9a27a', pos: Array.from(m.pos, q), tri: Array.from(m.idx) };
  }).filter(p => p.tri.length);
  const base = nombreArchivo(D.nombre), nombre = D.nombre || 'Mol3D';
  if (plano) { descargar(base + '.json', JSON.stringify(documentoSolidcraft(ps, nombre, base + '.json')), 'application/json'); return ps.length; }
  const enc = new TextEncoder(), blobs = [], datos = new Map();
  ps.forEach(p => { const b = blobSCMESH(p.pos, p.tri), ruta = 'blobs/' + sha256(b) + '.mesh'; blobs.push(ruta); datos.set(ruta, b); });
  const doc = documentoSolidcraft(ps, nombre, base + '.sc', blobs);
  descargar(base + '.sc', zipSinComprimir([
    { nombre: 'container.json', datos: enc.encode(JSON.stringify({ format: 'solidcraft-container/1' })) },
    { nombre: 'document.json', datos: enc.encode(JSON.stringify(doc)) },
    ...[...datos.entries()].map(([n, d]) => ({ nombre: n, datos: d })),
  ]));
  return ps.length;
}

/* ===================== EJEMPLOS ===================== */
function op(tipo, id, nombre, p) { return Object.assign({ id, tipo, nombre, oculto: false, suprimida: false }, TIPOS[tipo].nuevo(), p); }
const EJEMPLOS = [
  { nombre: 'Jarrón torneado', icono: '⟳', txt: 'Medio perfil con puntos de curva, revolución y vaciado. Mueve los puntos del boceto: el jarrón cambia y sigue hueco.',
    doc: () => [
      op('boceto', 'b1', 'Perfil del jarrón', { oculto: true, plano: { base: 'XZ', desfase: 0, giro: 0 }, curvas: [
        { tipo: 'polilinea', cerrada: true, pts: [[0, 0], [32, 0], [46, 38], [40, 72], [22, 102], [27, 128], [0, 128]], suaves: [false, false, true, true, true, false, false] }] }),
      op('revolucion', 'r1', 'Torneado', { boceto: 'b1', eje: 'Y', angulo: 360, color: '#5f9bd0' }),
      op('vaciado', 'v1', 'Hueco', { cuerpo: 'r1', grosor: 2.5, caras: [{ p: [0, 0, 128], r: [0.5, 0.5, 1] }] }),
    ] },
  { nombre: 'Pieza mecanizada', icono: '⚙', txt: 'Placa con taladros, cajera y esquinas redondas, toda definida con variables: cambia «ancho» o «grueso» y la pieza se ajusta.',
    variables: [{ nombre: 'ancho', expr: '80', nota: 'Largo de la pieza (X)' }, { nombre: 'fondo', expr: '50', nota: 'Fondo (Y)' }, { nombre: 'grueso', expr: '15', nota: 'Grueso de la placa' },
      { nombre: 'taladro', expr: '12', nota: 'Diámetro de los taladros' }, { nombre: 'margen', expr: '13', nota: 'Del centro del taladro al borde' }, { nombre: 'radio', expr: '8', nota: 'Redondeo de las esquinas' }],
    doc: () => [
      op('primitiva', 'p1', 'Base', { forma: 'caja', ancho: 80, fondo: 50, alto: 15, apoyo: 'base', color: '#a9b4c0', expr: { ancho: 'ancho', fondo: 'fondo', alto: 'grueso' } }),
      op('boceto', 'b1', 'Agujeros', { oculto: true, plano: { base: 'XY', desfase: 15, giro: 0 }, curvas: [
        { tipo: 'circulo', pts: [[-27, 0], [-21, 0]] }, { tipo: 'circulo', pts: [[27, 0], [33, 0]] }],
        expr: { 'plano.desfase': 'grueso', 'curvas.0.pts.0.0': '-(ancho/2 - margen)', 'curvas.0.pts.1.0': '-(ancho/2 - margen) + taladro/2', 'curvas.1.pts.0.0': 'ancho/2 - margen', 'curvas.1.pts.1.0': 'ancho/2 - margen + taladro/2' } }),
      op('extrusion', 'e1', 'Taladros', { boceto: 'b1', distancia: 15, sentido: 'inverso', op: 'restar', objetivo: 'p1', expr: { distancia: 'grueso' } }),
      op('boceto', 'b2', 'Cajeado', { oculto: true, plano: { base: 'XY', desfase: 15, giro: 0 }, curvas: [
        { tipo: 'polilinea', cerrada: true, pts: [[-12, -14], [12, -14], [12, 14], [-12, 14]] }], expr: { 'plano.desfase': 'grueso' } }),
      op('extrusion', 'e2', 'Cajera', { boceto: 'b2', distancia: 6, sentido: 'inverso', op: 'restar', objetivo: 'p1', expr: { distancia: 'grueso*0.4' } }),
      op('redondeo', 'f1', 'Esquinas redondas', { cuerpo: 'p1', radio: 8, aristas: [{ p: [40, 25, 7.5], r: [1, 1, 0.5] }, { p: [-40, 25, 7.5], r: [0, 1, 0.5] }, { p: [40, -25, 7.5], r: [1, 0, 0.5] }, { p: [-40, -25, 7.5], r: [0, 0, 0.5] }], expr: { radio: 'radio' } }),
    ] },
  { nombre: 'Lámpara (loft torcido)', icono: '⧉', txt: 'Tres perfiles a distinta altura unidos con un loft (círculo, estrella de spline y círculo) y torcidos 60°.',
    doc: () => {
      const estrella = []; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, r = i % 2 ? 40 : 56; estrella.push([+(r * Math.cos(a)).toFixed(2), +(r * Math.sin(a)).toFixed(2)]); }
      return [
        op('boceto', 'b1', 'Base', { oculto: true, plano: { base: 'XY', desfase: 0, giro: 0 }, curvas: [{ tipo: 'circulo', pts: [[0, 0], [40, 0]] }] }),
        op('boceto', 'b2', 'Estrella', { oculto: true, plano: { base: 'XY', desfase: 70, giro: 0 }, curvas: [{ tipo: 'spline', cerrada: true, pts: estrella }] }),
        op('boceto', 'b3', 'Boca', { oculto: true, plano: { base: 'XY', desfase: 150, giro: 0 }, curvas: [{ tipo: 'circulo', pts: [[0, 0], [22, 0]] }] }),
        op('loft', 'l1', 'Pantalla', { bocetos: ['b1', 'b2', 'b3'], solido: true, color: '#e3c27a' }),
        op('deformar', 'd1', 'Torsión', { cuerpo: 'l1', deformacion: 'torcer', eje: 'Z', cantidad: 60, detalle: 3 }),
      ];
    } },
  { nombre: 'Muelle (barrido en hélice)', icono: '↝', txt: 'Un círculo barrido a lo largo de una curva 3D en hélice. Cambia la hélice o el radio del círculo.',
    doc: () => {
      const pts = []; const n = 48; for (let i = 0; i <= n; i++) { const a = i / n * 4 * Math.PI * 2; pts.push([+(25 * Math.cos(a)).toFixed(3), +(25 * Math.sin(a)).toFixed(3), +(i / n * 4 * 18).toFixed(3)]); }
      return [
        op('curva3d', 'c1', 'Hélice', { curva: 'spline', cerrada: false, pts }),
        op('boceto', 'b1', 'Sección', { oculto: true, plano: { base: 'XY', desfase: 0, giro: 0 }, curvas: [{ tipo: 'circulo', pts: [[0, 0], [4, 0]] }] }),
        op('barrido', 's1', 'Muelle', { perfil: 'b1', trayectoria: 'c1', colocar: true, modo: 'frenet', color: '#b9bec4' }),
      ];
    } },
  { nombre: 'Ratón (malla de subdivisión)', icono: '◈', txt: 'Una caja de pocos vértices suavizada. Entra a editar y arrastra los vértices: la simetría mueve también el otro lado.',
    doc: () => {
      const o = op('jaula', 'j1', 'Carcasa', { base: 'caja', ancho: 60, fondo: 100, alto: 30, sx: 2, sy: 3, sz: 1, niveles: 3, simetria: true, pos: [0, 0, 15], color: '#4f5b6b' });
      const V = jaulaBase(o).V, mov = {};
      V.forEach((p, i) => {
        let d = [0, 0, 0];
        if (p[2] > 0) d[2] += p[1] < -40 ? -6 : p[1] > 40 ? -10 : 6;          // lomo alto en el centro
        if (p[2] > 0 && Math.abs(p[0]) < 1) d[2] += 4;                       // cresta en el medio
        if (p[1] > 40) { d[0] -= p[0] * 0.15; }                               // estrecho delante
        if (p[2] < 0) d[2] += 0;
        if (d[0] || d[1] || d[2]) mov[i] = d.map(v => +v.toFixed(2));
      });
      o.mov = mov;
      return [o];
    } },
  { nombre: 'Pájaro de plastilina (SDF)', icono: '☁', txt: 'Esferas y cápsulas que se funden con uniones suaves; los ojos restan. Mueve los puntos de cada elemento.',
    doc: () => [
      op('sdf', 's1', 'Pájaro', { detalle: 1.2, color: '#e0835a', elementos: [
        { tipo: 'esfera', c: [0, 0, 36], r: 24, op: 'unir', suave: 0 },
        { tipo: 'esfera', c: [22, 0, 60], r: 15, op: 'unir', suave: 10 },
        { tipo: 'capsula', c: [-16, 0, 40], c2: [-46, 0, 56], r: 10, r2: 3, op: 'unir', suave: 8 },
        { tipo: 'capsula', c: [34, 0, 60], c2: [48, 0, 57], r: 4.5, r2: 1, op: 'unir', suave: 2 },
        { tipo: 'esfera', c: [31, 9, 65], r: 3, op: 'restar', suave: 1 },
        { tipo: 'esfera', c: [31, -9, 65], r: 3, op: 'restar', suave: 1 },
        { tipo: 'caja', c: [0, 0, 6], t: [34, 26, 12], redondeo: 4, op: 'unir', suave: 7 },
      ] }),
    ] },
];
function cargarEjemplo(i) {
  const e = EJEMPLOS[i];
  salirEdicion(true);
  cargarDocumento({ nombre: e.nombre, operaciones: e.doc(), variables: clonar(e.variables || []) });
  guardarPaso(); UI.sucio = false;
  actualizarTodo(); alTerminar(() => camara('encuadrar'));
}

/* ===================== DIÁLOGOS ===================== */
function dialogo(titulo, html, ancho) {
  cerrarDialogo();
  const m = document.createElement('div'); m.className = 'modal'; m.id = 'modal';
  m.innerHTML = '<div class="caja' + (ancho ? ' ancha' : '') + '"><div class="cab"><b>' + titulo + '</b><button class="x" id="mCerrar">✕</button></div><div class="cuerpo">' + html + '</div></div>';
  document.body.appendChild(m);
  $('#mCerrar').onclick = cerrarDialogo;
  m.addEventListener('pointerdown', ev => { if (ev.target === m) cerrarDialogo(); });
  return m;
}
function cerrarDialogo() { const m = $('#modal'); if (m) m.remove(); }
function dialogoInicio(primera) {
  const auto = lsGet('mol3d_auto', null);
  let rec = '';
  if (primera && auto) { try { const a = JSON.parse(auto); if (a.operaciones && a.operaciones.length) rec = '<button class="tarjeta recuperar" id="iRecuperar"><span class="ic">↺</span><b>Seguir con lo último</b><span>«' + esc(a.nombre) + '», ' + a.operaciones.length + ' operaciones</span></button>'; } catch (e) { /* nada */ } }
  const m = dialogo(primera ? 'Mol3D — modelador 3D con historial' : 'Ejemplos', '<p class="nota">Cada modelo guarda su historial de operaciones: puedes volver a cualquier boceto o curva, mover sus puntos y todo lo que viene después se recalcula.</p>' +
    '<div class="tarjetas">' + rec + (primera ? '<button class="tarjeta" id="iVacio"><span class="ic">＋</span><b>Empezar vacío</b><span>Añade un boceto o una primitiva</span></button>' : '') +
    EJEMPLOS.map((e, i) => '<button class="tarjeta con-img" data-ej="' + i + '"><img class="mini" src="assets/miniaturas/ej_' + i + '.jpg" alt="" onerror="this.remove()"><b><span class="ic-mini">' + e.icono + '</span> ' + esc(e.nombre) + '</b><span>' + esc(e.txt) + '</span></button>').join('') + '</div>', true);
  m.querySelectorAll('[data-ej]').forEach(b => b.onclick = () => { cerrarDialogo(); cargarEjemplo(+b.dataset.ej); });
  const v = $('#iVacio'); if (v) v.onclick = () => cerrarDialogo();
  const r = $('#iRecuperar'); if (r) r.onclick = () => { cerrarDialogo(); try { cargarDocumento(JSON.parse(auto)); guardarPaso(); actualizarTodo(); alTerminar(() => camara('encuadrar')); } catch (e) { aviso('No se ha podido recuperar'); } };
}

/* ===================== INICIO ===================== */
function menuHerramientas() {
  return [
    { txt: '📏 Medir (distancias, radios, ángulos)', fn: modoMedir },
    { txt: '◧ Vista en sección', fn: () => alternarCorte(true) },
    { txt: '▶ Reproducir el historial paso a paso', fn: reproducirHistorial },
    '-',
    { txt: '🎓 Crear un ejercicio con este modelo…', fn: dialogoCrearEjercicio, titulo: 'Enunciado, imagen y medidas para el alumnado, con comprobación automática' },
    '-',
    { txt: '📐 Plano en MUEBLECAD 2D (alzado, planta y perfil)', fn: planoEnMueblecad, titulo: 'Vistas de los sólidos visibles con aristas vistas y ocultas, para acotarlas y sacar el plano en PDF o DXF' },
    { txt: '🪚 G-code 3D: desbaste y acabado (Suite CNC)…', fn: dialogoCNC, titulo: 'Desbaste por capas con fresa plana, acabado en zigzag con fresa de bola y mapa de alturas, para el Simulador 3D' },
    { txt: '✂ Sección a DXF…', fn: dialogoSeccionDXF, titulo: 'Corta los cuerpos con un plano y guarda el contorno en DXF para la Suite CNC' },
    { txt: '▭ Cara a DXF (pincha una cara plana)', fn: modoCaraDXF, titulo: 'Guarda en DXF el contorno de una cara plana, con sus agujeros' },
  ];
}
function enlazarBarra() {
  $('#bNuevo').onclick = () => {
    if (UI.sucio && D.operaciones.length && !confirm('¿Empezar un modelo nuevo? Los cambios sin guardar se pierden.')) return;
    salirEdicion(true); cargarDocumento(documentoNuevo()); guardarPaso(); UI.sucio = false; actualizarTodo(); camara('iso');
  };
  $('#bAbrir').onclick = abrirProyecto;
  $('#bGuardar').onclick = guardarProyecto;
  $('#bEjemplos').onclick = () => dialogoInicio(false);
  $('#bDeshacer').onclick = deshacer;
  $('#bRehacer').onclick = rehacer;
  $('#bExportar').onclick = ev => menu(ev.currentTarget, [
    { txt: '🧊 STL (impresión 3D, mallas)', fn: () => exportar('stl'), titulo: 'Todos los cuerpos visibles en un STL binario (mm)' },
    { txt: '🧊 OBJ (Blender y otros)', fn: () => exportar('obj') },
    { txt: '🖨 3MF (impresoras modernas, con color y nombre)', fn: exportar3MF, titulo: 'Cada cuerpo con su nombre y su color, en mm' },
    { txt: '📐 STEP (CAD: Fusion, FreeCAD, SolidWorks, SolidCraft)', fn: () => exportar('step'), titulo: 'Solo los sólidos exactos, con sus caras exactas; las mallas no van en el STEP' },
    '-',
    { txt: '◆ SolidCraft (.sc)', fn: () => exportar('sc'), titulo: 'El diseño listo para abrir en SolidCraft: cada cuerpo con su nombre y color (como malla)' },
    { txt: '◆ SolidCraft (JSON plano)', fn: () => exportar('scjson'), titulo: 'El mismo documento de SolidCraft en texto, con las mallas dentro' },
  ]);
  $('#bImagen').onclick = imagenPNG;
  $('#bVars').onclick = dialogoVariables;
  $('#bMedir').onclick = () => UI.herramientaGlobal === 'medir' ? salirMedir() : modoMedir();
  $('#bCorte').onclick = () => alternarCorte();
  $('#bRepro').onclick = reproducirHistorial;
  $('#calcParar').onclick = () => pararMotor(true);
  $('#bHerr').onclick = ev => menu(ev.currentTarget, menuHerramientas());
  $('#bTema').onclick = () => tema(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  $('#bAyuda').onclick = () => window.open('ayuda/manual.html', '_blank');
  $$('[data-cam]').forEach(b => b.onclick = () => camara(b.dataset.cam));
  $('#modoVista').onchange = ev => { G.modo = ev.target.value; construirEscena(); };
  const n = $('#nombreDoc');
  n.onchange = () => { D.nombre = n.value.trim() || 'Modelo'; guardarPaso(); };
  window.addEventListener('keydown', teclaVista);
  window.addEventListener('beforeunload', ev => { if (UI.sucio && D.operaciones.length) { ev.preventDefault(); ev.returnValue = ''; } });
}
async function iniciar() {
  tema(lsGet('mol3d_tema', 'light'));
  UI.rejilla = lsGet('mol3d_iman', '1') === '1';
  UI.paso = parseFloat(lsGet('mol3d_paso', '1')) || 1;
  $('#version').textContent = 'v' + VERSION;
  D = documentoNuevo();
  iniciar3D();
  pintarAnadir();
  enlazarBarra();
  const carga = $('#carga'), barra = $('#cargaBarra'), txt = $('#cargaTxt');
  try {
    await iniciarMotores((t, p) => { txt.textContent = t; barra.style.width = p + '%'; });
    if (MOTOR.remoto) iniciarVigilanciaMemoria();
  } catch (e) {
    txt.innerHTML = '<b>No se han podido cargar los motores 3D.</b><br>' + esc(textoError(e)) + '<br>Usa Chrome, Edge o Firefox actualizados y copia la carpeta completa del programa.';
    carga.classList.add('error');
    return;
  }
  carga.classList.add('oculto');
  guardarPaso(); UI.sucio = false;
  actualizarTodo();
  camara('iso');
  dialogoInicio(true);
}
if (ENTORNO === 'pagina') window.Mol3D = { esperar: () => esperarRegen(), MOTOR, pararMotor, llamarMotor, _dbg: { aristasB: (...a) => aristasB(...a), cajaB: (...a) => cajaB(...a), puntosArista: (...a) => puntosArista(...a), explorar: (...a) => explorar(...a), unicas: (...a) => unicas(...a), jaulaMovida: (...a) => jaulaMovida(...a), vistasHLR: (...a) => vistasHLR(...a), explorarA: s => explorar(s, 'TopAbs_EDGE'), leerSVG: t => leerSVG(t), leerDXF: t => leerDXF(t), cargarDocumento: x => { cargarDocumento(x); actualizarTodo(); } }, get D() { return D; }, get ESTADO() { return ESTADO; }, K, cargarEjemplo, regenerar, actualizarTodo, entrarEdicion, salirEdicion, nuevaOperacion, exportar, camara, UI, G, TIPOS, CACHE };
if (ENTORNO === 'worker') iniciarTrabajador();
else document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', iniciar) : iniciar();
};
window.MOL3D_APP('pagina');
