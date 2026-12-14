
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
