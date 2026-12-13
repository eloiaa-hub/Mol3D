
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
