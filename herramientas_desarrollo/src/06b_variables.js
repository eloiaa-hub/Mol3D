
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
