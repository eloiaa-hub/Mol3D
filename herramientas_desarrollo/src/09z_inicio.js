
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
