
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
