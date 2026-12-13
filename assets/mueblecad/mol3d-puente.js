/* Puente MUEBLECAD 2D ⇄ Mol3D — Por Eloi A.A. (EUPL-1.2)
   Se carga al final de mueblecad.html y solo actúa con ?modo=mol3d (dentro de una ventana de Mol3D).
   Mol3D manda las curvas de un boceto (o el dibujo de MUEBLECAD guardado la vez anterior, con sus cotas);
   al pulsar «✓ Usar en Mol3D» se devuelven las curvas traducidas y el dibujo completo.
   Usa las funciones del programa principal (son globales: el script de mueblecad.html no va en un módulo). */
(function () {
  'use strict';
  if (new URLSearchParams(location.search).get('modo') !== 'mol3d') return;
  /* global D, V, nueva, docNuevo, trasDoc, encuadrar, redib, arc3, spInterp, spKnots, sweepOf, polar, prims, isClosed, entVisible, jsonDoc, enviarB, avisar, $, S, clone, elSweep */
  // sin autoguardado (no se mezcla con los dibujos de MUEBLECAD) y sin la pregunta de recuperar
  try { autoguardar = function () {}; autoguardarF = function () {}; } catch (e) { /* nada */ }
  try { const m = document.getElementById('modal'); if (m) m.classList.remove('visible'); } catch (e) { /* nada */ }
  document.documentElement.dataset.mol3d = '1';
  const st = document.createElement('style');
  st.textContent = 'html[data-mol3d="1"] .ir-portada,html[data-mol3d="1"] #bNuevo,html[data-mol3d="1"] #bAbrir,html[data-mol3d="1"] #bGuardar,html[data-mol3d="1"] #bMat,html[data-mol3d="1"] #bDesp,html[data-mol3d="1"] #bHer,html[data-mol3d="1"] #bTal,html[data-mol3d="1"] #bCom,html[data-mol3d="1"] #bPla{display:none!important}' +
    '.m3-usar{background:var(--accent)!important;color:#fff!important}.m3-info{font-size:12px;opacity:.85;white-space:nowrap;max-width:360px;overflow:hidden;text-overflow:ellipsis}';
  document.head.appendChild(st);
  const tb = document.querySelector('.top-bar-title'); if (tb && tb.firstChild) tb.firstChild.textContent = '✎ Boceto de Mol3D — MUEBLECAD 2D';
  const br = document.querySelector('.top-bar-right');
  br.insertAdjacentHTML('afterbegin', '<span class="m3-info" id="m3Info"></span><button class="btn-manual" id="m3No" title="Volver a Mol3D sin cambiar el boceto">✕ Cancelar</button><button class="btn-manual m3-usar" id="m3Si" title="Las curvas vuelven al boceto de Mol3D y el modelo se recalcula">✓ Usar en Mol3D</button>');

  const r4 = v => Math.round(v * 1e4) / 1e4;
  const xy = p => [r4(p.x), r4(p.y)];
  const P2 = a => V(+a[0], +a[1]);
  const capaGeo = () => (D.capas || []).some(c => c.n === 'VISIBLE') ? 'VISIBLE' : D.activa;

  /* ----- Mol3D → MUEBLECAD ----- */
  function splineAjuste(pts, cerrada) {
    const Q = pts.map(P2); if (cerrada) Q.push(Q[0]);
    if (Q.length < 3) return { t: 'poly', pts: Q, b: Q.map(() => 0), closed: false };
    return Object.assign({ t: 'spline' }, spInterp(Q, 3));
  }
  function entidadesDe(c) {
    const L = [];
    const pts = c.pts || [];
    if (c.tipo === 'circulo') { const ce = P2(pts[0]); L.push({ t: 'circle', c: ce, r: Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) }); }
    else if (c.tipo === 'arco') { const a = arc3(P2(pts[0]), P2(pts[1]), P2(pts[2])); if (a) L.push({ t: 'arc', c: a.c, r: a.r, a0: a.a0, a1: a.a1 }); else L.push({ t: 'line', a: P2(pts[0]), b: P2(pts[2]) }); }
    else if (c.tipo === 'spline') L.push(splineAjuste(pts, !!c.cerrada));
    else if (c.tipo === 'nurbs') {
      if (c.cerrada) L.push(splineAjuste(c.muestra || pts, true));
      else { const deg = Math.min(c.grado || 3, pts.length - 1); L.push({ t: 'spline', deg, ctrl: pts.map(P2), knots: c.nudos && c.nudos.length === pts.length + deg + 1 ? c.nudos.slice() : spKnots(pts.length, deg), w: (c.pesos || pts.map(() => 1)).slice() }); }
    } else if (c.tipo === 'polilinea') {
      const sv = c.suaves || [];
      if (!sv.some(Boolean)) L.push({ t: 'poly', pts: pts.map(P2), b: pts.map((_, i) => +((c.combas || [])[i] || 0)), closed: !!c.cerrada });
      else {
        // tramos rectos entre esquinas y splines en los tramos con puntos de curva
        const n = pts.length; let idx = pts.map((_, i) => i);
        if (c.cerrada) { const k = sv.findIndex(s => !s); if (k < 0) { L.push(splineAjuste(pts, true)); return L; } idx = idx.slice(k).concat(idx.slice(0, k)); idx.push(idx[0]); }
        let tramo = [idx[0]];
        for (let j = 1; j < idx.length; j++) {
          tramo.push(idx[j]);
          if (!sv[idx[j]] || j === idx.length - 1) {
            const q = tramo.map(i => pts[i]);
            L.push(q.length === 2 ? { t: 'line', a: P2(q[0]), b: P2(q[1]) } : splineAjuste(q, false));
            tramo = [idx[j]];
          }
        }
        void n;
      }
    }
    return L;
  }

  /* ----- MUEBLECAD → Mol3D ----- */
  function muestra(e, n) { const ps = prims(e); const r = []; ps.forEach((p, i) => { if (i === 0) r.push(xy(p.k === 'L' ? p.a : polar(p.c, p.r, p.a0))); r.push(xy(p.k === 'L' ? p.b : polar(p.c, p.r, p.a0 + p.sw))); }); if (n && r.length > n) { const k = r.length / n; return Array.from({ length: n }, (_, i) => r[Math.floor(i * k)]); } return r; }
  function curvaDe(e) {
    if (e.t === 'line') return { tipo: 'polilinea', cerrada: false, pts: [xy(e.a), xy(e.b)] };
    if (e.t === 'poly') { const c = { tipo: 'polilinea', cerrada: !!e.closed, pts: e.pts.map(xy) }; if ((e.b || []).some(x => Math.abs(x) > 1e-9)) c.combas = e.pts.map((_, i) => r4((e.b || [])[i] || 0)); return c; }
    if (e.t === 'circle') return { tipo: 'circulo', pts: [xy(e.c), [r4(e.c.x + e.r), r4(e.c.y)]] };
    if (e.t === 'arc') { const s = sweepOf(e); return { tipo: 'arco', pts: [xy(polar(e.c, e.r, e.a0)), xy(polar(e.c, e.r, e.a0 + s / 2)), xy(polar(e.c, e.r, e.a0 + s))] }; }
    if (e.t === 'spline') {
      if (isClosed(e)) { const m = muestra(e, 64); if (m.length > 3 && Math.hypot(m[0][0] - m[m.length - 1][0], m[0][1] - m[m.length - 1][1]) < 1e-3) m.pop(); return { tipo: 'spline', cerrada: true, pts: m }; }
      return { tipo: 'nurbs', cerrada: false, grado: e.deg, pts: e.ctrl.map(xy), pesos: e.ctrl.map((_, i) => e.w && e.w[i] != null ? +e.w[i] : 1), nudos: e.knots.map(Number) };
    }
    if (e.t === 'ellipse') {
      const cerr = isClosed(e), m = muestra(e, 64);
      if (cerr && m.length > 3 && Math.hypot(m[0][0] - m[m.length - 1][0], m[0][1] - m[m.length - 1][1]) < 1e-3) m.pop();
      return { tipo: 'spline', cerrada: cerr, pts: m };
    }
    return null;
  }

  let nombreBoceto = 'Boceto';
  window.addEventListener('message', ev => {
    const d = ev.data; if (!d || typeof d !== 'object' || d.tipo !== 'mol3d-boceto') return;
    try {
      nombreBoceto = d.nombre || 'Boceto';
      $('m3Info').textContent = nombreBoceto + (d.plano ? ' · plano ' + d.plano : '') + ' · u → X, v → Y (mm)';
      let cargado = false;
      if (d.mc) { try { const o = JSON.parse(d.mc); if (o && o.doc) { D = Object.assign(docNuevo(), o.doc); cargado = true; } } catch (e) { cargado = false; } }
      if (!cargado) {
        D = docNuevo(); D.ents = []; D.nid = 1;
        const capa = capaGeo();
        (d.curvas || []).forEach(c => entidadesDe(c).forEach(e => { e.capa = capa; nueva(e); }));
      }
      try { $('nombre').value = nombreBoceto; } catch (e) { /* nada */ }
      S.clear(); trasDoc(); setTimeout(encuadrar, 60);
      avisar(d.aviso || 'Dibuja, acota, recorta o empalma y pulsa «✓ Usar en Mol3D»');
    } catch (err) { console.error(err); avisar('No se ha podido leer el boceto de Mol3D'); }
  });
  $('m3No').onclick = () => enviarB({ tipo: 'mol3d-cancelar' });
  $('m3Si').onclick = () => {
    const tipos = new Set(['line', 'poly', 'circle', 'arc', 'spline', 'ellipse']);
    const curvas = D.ents.filter(e => tipos.has(e.t) && entVisible(e) && !e.tal).map(curvaDe).filter(Boolean);
    enviarB({ tipo: 'mol3d-resultado', curvas, mc: jsonDoc() });
  };
  window.addEventListener('load', () => setTimeout(() => enviarB({ tipo: 'mol3d-listo' }), 200));
  if (document.readyState === 'complete') setTimeout(() => enviarB({ tipo: 'mol3d-listo' }), 200);
})();
