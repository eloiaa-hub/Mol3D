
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
