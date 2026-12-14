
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
