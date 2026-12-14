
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
