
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
async function iniciarMotores(progreso) {
  const v = '?v=' + VERSION;
  progreso('Cargando Manifold (mallas)…', 5);
  if (!window.Mol3D_Manifold_Module) await cargarScript('assets/js/manifold-glue.js' + v);
  if (!window.MOL3D_MANIFOLD_WASM) await cargarScript('assets/js/manifold-wasm.js' + v);
  const bm = await b64gzABytes(window.MOL3D_MANIFOLD_WASM);
  K.mf = await window.Mol3D_Manifold_Module({
    locateFile: () => 'manifold.wasm',
    instantiateWasm(imp, ok) { WebAssembly.instantiate(bm, imp).then(r => ok(r.instance, r.module)); return {}; },
  });
  K.mf.setup();
  window.MOL3D_MANIFOLD_WASM = null;
  progreso('Cargando OpenCascade (sólidos exactos, 10 MB)…', 25);
  if (!window.Mol3D_OCC_Module) await cargarScript('assets/js/occ-glue.js' + v);
  if (!window.MOL3D_OCC_WASM) await cargarScript('assets/js/occ-wasm.js' + v);
  progreso('Descomprimiendo OpenCascade…', 65);
  const bo = await b64gzABytes(window.MOL3D_OCC_WASM);
  window.MOL3D_OCC_WASM = null;
  progreso('Arrancando OpenCascade…', 85);
  K.oc = await window.Mol3D_OCC_Module({
    print: () => {}, printErr: () => {},
    instantiateWasm(imp, ok) { WebAssembly.instantiate(bo, imp).then(r => ok(r.instance, r.module)); return {}; },
  });
  progreso('Listo', 100);
}
// mensaje legible de un error de OpenCascade (a veces lanza un número: puntero a la excepción C++)
function textoError(e) {
  if (typeof e === 'number') {
    try { if (K.oc && K.oc.OCJS && K.oc.OCJS.getStandard_FailureData) return K.oc.OCJS.getStandard_FailureData(e).GetMessageString(); } catch (x) { /* nada */ }
    return 'la geometría no es válida para esta operación (OpenCascade)';
  }
  return (e && e.message) || String(e);
}
