
/* ===================== VISTA 3D (Three.js, Z hacia arriba) ===================== */
const G = { renderer: null, scene: null, cam: null, ctl: null, tc: null, cuerpos: null, guias: null, edicion: null, rejilla: null, ejes: null,
  pend: false, cacheGeo: new WeakMap(), modo: 'sombreado', tam: 200, mallasPick: [], texPunto: null };
function texturaPunto() {
  if (G.texPunto) return G.texPunto;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  x.beginPath(); x.arc(32, 32, 26, 0, Math.PI * 2); x.fillStyle = '#fff'; x.fill();
  x.lineWidth = 7; x.strokeStyle = 'rgba(0,0,0,.55)'; x.stroke();
  G.texPunto = new T.CanvasTexture(c); G.texPunto.colorSpace = T.SRGBColorSpace;
  return G.texPunto;
}
function iniciar3D() {
  const cv = $('#c3d');
  const r = G.renderer = new T.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true });
  r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.0; r.outputColorSpace = T.SRGBColorSpace;
  r.localClippingEnabled = true;
  const s = G.scene = new T.Scene();
  const pm = new T.PMREMGenerator(r);
  s.environment = pm.fromScene(new T.RoomEnvironment(), 0.04).texture;
  s.environmentIntensity = 0.6;
  T.Object3D.DEFAULT_UP.set(0, 0, 1);
  G.cam = new T.PerspectiveCamera(35, 1, 0.5, 200000);
  G.cam.up.set(0, 0, 1);
  G.cam.position.set(260, -320, 220);
  G.ctl = new T.OrbitControls(G.cam, cv);
  G.ctl.enableDamping = false; G.ctl.screenSpacePanning = true; G.ctl.zoomToCursor = true;
  G.ctl.addEventListener('change', pedirRender);
  const hemi = new T.HemisphereLight(0xffffff, 0xcfc8bc, 0.7); hemi.position.set(0, 0, 1); s.add(hemi);
  const luz = G.luz = new T.DirectionalLight(0xffffff, 1.7); luz.position.set(-300, -400, 700); s.add(luz);
  const luz2 = new T.DirectionalLight(0xffffff, 0.5); luz2.position.set(400, 300, 200); s.add(luz2);
  G.cuerpos = new T.Group(); s.add(G.cuerpos);
  G.guias = new T.Group(); s.add(G.guias);
  G.edicion = new T.Group(); G.edicion.renderOrder = 10; s.add(G.edicion);
  G.tc = new T.TransformControls(G.cam, cv);
  G.tc.setSize(0.8);
  G.tc.addEventListener('change', pedirRender);
  G.tc.addEventListener('dragging-changed', e => { G.ctl.enabled = !e.value; });
  s.add(G.tc.getHelper());
  new ResizeObserver(() => ajustar3D()).observe(cv.parentElement);
  colores3D();
  iniciarEventosVista(cv);
}
function colores3D() {
  if (!G.scene) return;
  const oscuro = document.documentElement.dataset.theme === 'dark';
  G.scene.background = new T.Color(oscuro ? '#1a1f25' : '#eef0f2');
  if (G.rejilla) { G.scene.remove(G.rejilla); G.rejilla.traverse(o => o.geometry && o.geometry.dispose()); }
  if (G.ejes) { G.scene.remove(G.ejes); }
  const tam = Math.max(100, Math.pow(10, Math.ceil(Math.log10(G.tam * 3))));
  const paso = tam / 20;
  const g = new T.GridHelper(tam, tam / paso * 5, oscuro ? 0x2c343e : 0xdadde2, oscuro ? 0x232930 : 0xe6e8eb);
  g.rotation.x = Math.PI / 2;
  const g2 = new T.GridHelper(tam, tam / paso, oscuro ? 0x3a4450 : 0xc4c8ce, oscuro ? 0x3a4450 : 0xc4c8ce);
  g2.rotation.x = Math.PI / 2; g2.position.z = 0.01;
  [g, g2].forEach(x => { x.material.transparent = true; x.material.opacity = 0.9; x.material.depthWrite = false; });
  G.rejilla = new T.Group(); G.rejilla.add(g, g2); G.rejilla.renderOrder = -1; G.scene.add(G.rejilla);
  const L = tam / 4;
  const eg = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, L, 0, 0, 0, 0, 0, 0, L, 0, 0, 0, 0, 0, 0, L], 3));
  eg.setAttribute('color', new T.Float32BufferAttribute([0.85, 0.2, 0.2, 0.85, 0.2, 0.2, 0.2, 0.65, 0.2, 0.2, 0.65, 0.2, 0.2, 0.4, 0.9, 0.2, 0.4, 0.9], 3));
  G.ejes = new T.LineSegments(eg, new T.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8 }));
  G.ejes.renderOrder = 1; G.scene.add(G.ejes);
  pedirRender();
}
function ajustar3D() {
  const cv = $('#c3d'), r = cv.parentElement.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return;
  G.renderer.setSize(r.width, r.height, false);
  G.cam.aspect = r.width / r.height; G.cam.updateProjectionMatrix(); pedirRender();
}
function pedirRender() {
  if (G.pend) return; G.pend = true;
  requestAnimationFrame(() => { G.pend = false; G.renderer.render(G.scene, G.cam); });
}
function vaciar(grupo) {
  for (const o of grupo.children.slice()) {
    grupo.remove(o);
    o.traverse(x => { if (x.userData.propio) { if (x.geometry) x.geometry.dispose(); if (x.material && x.material.dispose) x.material.dispose(); } });
  }
}

/* ----- geometría de los cuerpos (en caché por forma: si no cambia, no se vuelve a triangular) ----- */
function geometriaCuerpo(c) {
  const clave = c.tipo === 'brep' ? c.forma : c.malla;
  let g = G.cacheGeo.get(clave);
  if (g) return g;
  if (c.tipo === 'brep') {
    const tol = tolMalla(c.forma, false);
    const m = mallaB(c.forma, tol, 0.25);
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(m.pos, 3));
    geo.setAttribute('normal', new T.BufferAttribute(m.nor, 3));
    geo.setIndex(new T.BufferAttribute(m.idx, 1));
    let lin = null;
    try {
      const oc = K.oc, d = oc.ReplicadEdgeMeshExtractor.extract(c.forma, tol, 0.25);
      const p = new Float32Array(oc.wasmMemory.buffer, d.getLinesPtr(), d.getLinesSize()).slice();
      const gr = new Int32Array(oc.wasmMemory.buffer, d.getEdgeGroupsPtr(), d.getEdgeGroupsSize()).slice();
      d.delete();
      // cada grupo es una polilínea: se pasa a segmentos sueltos
      const seg = [];
      for (let i = 0; i + 2 < gr.length; i += 3) {
        const a = gr[i], n = gr[i + 1];
        for (let k = a; k < a + n - 1; k++) seg.push(p[k * 3], p[k * 3 + 1], p[k * 3 + 2], p[k * 3 + 3], p[k * 3 + 4], p[k * 3 + 5]);
      }
      lin = new T.BufferGeometry(); lin.setAttribute('position', new T.Float32BufferAttribute(seg, 3));
    } catch (e) { lin = null; }
    g = { geo, lin, grupos: m.grupos, tris: m.idx.length / 3 };
  } else {
    let geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(c.malla.pos, 3));
    geo.setIndex(new T.BufferAttribute(c.malla.idx, 1));
    geo = T.toCreasedNormals(geo, rad(50));
    const lin = null;
    g = { geo, lin, tris: c.malla.idx.length / 3 };
  }
  G.cacheGeo.set(clave, g);
  return g;
}
function materialCuerpo(color, abierta, sel) {
  const m = new T.MeshStandardMaterial({ color: new T.Color(color), roughness: 0.55, metalness: 0.05, side: abierta ? T.DoubleSide : T.FrontSide,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, emissive: sel ? new T.Color(cssVar('--acento') || '#1f6fd1') : new T.Color(0), emissiveIntensity: sel ? 0.12 : 0 });
  if (G.modo === 'rayos') { m.transparent = true; m.opacity = 0.35; m.depthWrite = false; }
  if (G.modo === 'alambre') m.wireframe = true;
  m.userData.propio = true;
  return m;
}
function construirEscena() {
  vaciar(G.cuerpos); vaciar(G.guias);
  G.mallasPick = [];
  const caja = new T.Box3();
  const editando = UI.edita && opPorId(UI.edita);
  for (const c of ESTADO.cuerpos.values()) {
    const op = opPorId(c.id);
    if (op && op.oculto) continue;
    let g;
    try { g = geometriaCuerpo(c); } catch (e) { console.warn(e); continue; }
    const sel = UI.cuerpoSel === c.id;
    const m = new T.Mesh(g.geo, materialCuerpo(c.color, c.abierta, sel));
    m.userData = { cuerpo: c.id, propio: false };
    m.material.userData.propio = true;
    if (editando && ['aristas', 'caras'].includes(TIPOS[editando.tipo].edita)) { m.material.transparent = true; m.material.opacity = 0.55; }
    G.cuerpos.add(m); G.mallasPick.push(m);
    if (CORTE.activo) {
      // el interior cortado se ve en rojo (caras de detrás), como el rayado de una sección
      m.material.clippingPlanes = [planoCorte()];
      const atras = new T.Mesh(g.geo, new T.MeshBasicMaterial({ color: 0xc8463a, side: T.BackSide, clippingPlanes: [planoCorte()] }));
      atras.material.userData.propio = true; atras.userData.propio = false; G.cuerpos.add(atras);
    }
    if (g.lin && G.modo !== 'alambre' && c.tipo === 'brep') {
      const l = new T.LineSegments(g.lin, new T.LineBasicMaterial({ color: sel ? 0x0b3d80 : 0x1d232b, transparent: true, opacity: c.tipo === 'brep' ? 0.75 : 0.25 }));
      l.material.userData.propio = true; l.userData.propio = false;
      if (CORTE.activo) l.material.clippingPlanes = [planoCorte()];
      G.cuerpos.add(l);
    }
    g.geo.computeBoundingBox(); caja.union(g.geo.boundingBox);
  }
  // guías: bocetos, curvas 3D, jaulas y elementos implícitos
  const fin = finActivo();
  D.operaciones.slice(0, fin).forEach(o => {
    const res = CACHE.res[o.id]; if (!res || !res.guia || o.suprimida) return;
    const ed = o.id === UI.edita;
    if (o.oculto && !ed) return;
    if ((o.tipo === 'jaula' || o.tipo === 'sdf') && !ed && UI.sel !== o.id) return;
    dibujarGuia(o, res.guia, ed, caja);
  });
  if (!caja.isEmpty()) {
    const t = caja.getSize(new T.Vector3()).length();
    if (Math.abs(t - G.tam) / G.tam > 0.6) { G.tam = Math.max(50, t); colores3D(); }
  }
  G.cajaEscena = caja;
  construirEdicion();
  pedirRender();
}
function lineaDe(pts3, color, opac = 1, cerrada = false, sobre = false, discontinua = false) {
  const arr = []; pts3.forEach(p => arr.push(p[0], p[1], p[2]));
  if (cerrada && pts3.length > 2) arr.push(pts3[0][0], pts3[0][1], pts3[0][2]);
  const geo = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(arr, 3));
  const mat = discontinua ? new T.LineDashedMaterial({ color, dashSize: G.tam / 150, gapSize: G.tam / 220, transparent: true, opacity: opac, depthTest: !sobre })
    : new T.LineBasicMaterial({ color, transparent: true, opacity: opac, depthTest: !sobre });
  const l = new T.Line(geo, mat);
  if (discontinua) l.computeLineDistances();
  l.userData.propio = true; if (sobre) l.renderOrder = 5;
  return l;
}
function puntosDe(pts3, colores, tam = 11) {
  const arr = [], col = [];
  pts3.forEach((p, i) => { arr.push(p[0], p[1], p[2]); const c = new T.Color(colores[i] || colores[0]); col.push(c.r, c.g, c.b); });
  const geo = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(arr, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  const p = new T.Points(geo, new T.PointsMaterial({ size: tam, sizeAttenuation: false, vertexColors: true, map: texturaPunto(), alphaTest: 0.4, depthTest: false, transparent: true }));
  p.userData.propio = true; p.renderOrder = 12;
  return p;
}
function dibujarGuia(o, g, ed, caja) {
  const colCurva = ed ? 0x1f6fd1 : 0x3d7fd6;
  if (g.tipo === 'boceto' || g.tipo === 'curva3d') {
    g.curvas.forEach((c, i) => {
      if (c.pts3.length > 1) {
        const selc = ed && i === UI.curva;
        G.guias.add(lineaDe(c.pts3, c.error ? 0xd04030 : selc ? 0xe07b00 : colCurva, ed ? 1 : 0.85, false, ed));
        c.pts3.forEach(p => caja.expandByPoint(new T.Vector3(p[0], p[1], p[2])));
      }
      if (ed && c.tipo === 'nurbs' && c.ctrl.length > 1) G.guias.add(lineaDe(c.ctrl, 0x8a94a3, 0.9, c.cerrada, true, true));
    });
  } else if (g.tipo === 'jaula' && ed) {
    const seg = [];
    g.aristas.forEach(([a, b]) => seg.push(...g.V[a], ...g.V[b]));
    const geo = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(seg, 3));
    const l = new T.LineSegments(geo, new T.LineBasicMaterial({ color: 0x2a6fd6, transparent: true, opacity: 0.9, depthTest: false }));
    l.userData.propio = true; l.renderOrder = 6; G.guias.add(l);
  } else if (g.tipo === 'sdf' && ed) {
    g.elementos.forEach((e, i) => {
      if (e.tipo === 'capsula') G.guias.add(lineaDe([e.c, e.c2], i === UI.elemento ? 0xe07b00 : 0x2a6fd6, 0.9, false, true));
    });
  }
}

/* ----- proyección y selección en pantalla ----- */
function aPantalla(p) {
  const v = new T.Vector3(p[0], p[1], p[2]).project(G.cam);
  const r = G.renderer.domElement.getBoundingClientRect();
  return [(v.x + 1) / 2 * r.width, (1 - v.y) / 2 * r.height, v.z];
}
function posRaton(ev) { const r = G.renderer.domElement.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }
function rayoDe(ev) {
  const r = G.renderer.domElement.getBoundingClientRect(), ray = new T.Raycaster();
  ray.setFromCamera(new T.Vector2((ev.clientX - r.left) / r.width * 2 - 1, -(ev.clientY - r.top) / r.height * 2 + 1), G.cam);
  return ray;
}
// punto del plano del boceto bajo el ratón (coordenadas u, v del boceto)
function puntoEnPlano(ev, fr) {
  const ray = rayoDe(ev);
  const pl = new T.Plane().setFromNormalAndCoplanarPoint(new T.Vector3(...fr.n), new T.Vector3(...fr.o));
  const q = new T.Vector3();
  if (!ray.ray.intersectPlane(pl, q)) return null;
  return a2d(fr, [q.x, q.y, q.z]);
}
function masCercano(ev, pts3, maxPx = 10) {
  const m = posRaton(ev); let mejor = -1, dm = maxPx;
  pts3.forEach((p, i) => { const s = aPantalla(p); if (s[2] > 1) return; const d = Math.hypot(s[0] - m[0], s[1] - m[1]); if (d < dm) { dm = d; mejor = i; } });
  return mejor;
}
function distPantallaPolilinea(m, pts3) {
  let dm = Infinity, seg = -1;
  const S = pts3.map(aPantalla);
  for (let i = 0; i < S.length - 1; i++) {
    const a = S[i], b = S[i + 1], ab = [b[0] - a[0], b[1] - a[1]], l2 = ab[0] * ab[0] + ab[1] * ab[1];
    const t = l2 ? clamp(((m[0] - a[0]) * ab[0] + (m[1] - a[1]) * ab[1]) / l2, 0, 1) : 0;
    const d = Math.hypot(m[0] - a[0] - ab[0] * t, m[1] - a[1] - ab[1] * t);
    if (d < dm) { dm = d; seg = i; }
  }
  return { d: dm, seg };
}
function cuerpoBajoRaton(ev) {
  const hit = rayoDe(ev).intersectObjects(G.mallasPick, false)[0];
  return hit ? hit.object.userData.cuerpo : null;
}

/* ----- cámara ----- */
function camara(tipo, marco) {
  const bb = (G.cajaEscena && !G.cajaEscena.isEmpty()) ? G.cajaEscena.clone() : new T.Box3(new T.Vector3(-50, -50, 0), new T.Vector3(50, 50, 50));
  const c = bb.getCenter(new T.Vector3()), radio = Math.max(10, bb.getSize(new T.Vector3()).length() / 2);
  const fv = G.cam.fov * Math.PI / 180, fh = 2 * Math.atan(Math.tan(fv / 2) * G.cam.aspect);
  const d = radio / Math.sin(Math.min(fv, fh) / 2) * 1.05;
  let dir = { encuadrar: [0.55, -0.7, 0.48], iso: [0.55, -0.7, 0.48], frente: [0, -1, 0.0001], lado: [1, 0, 0.0001], planta: [0, -0.0001, 1], detras: [0, 1, 0.0001], izquierda: [-1, 0, 0.0001] }[tipo];
  if (tipo === 'normal' && marco) dir = marco.n.slice();
  if (!dir) dir = [0.55, -0.7, 0.48];
  const n = Math.hypot(...dir);
  if (tipo === 'normal' && marco) { G.cam.up.set(...marco.y); c.set(...marco.o).add(new T.Vector3(...marco.x).multiplyScalar(0)); }
  else G.cam.up.set(0, 0, 1);
  if (tipo === 'normal' && marco) {
    const cb = G.cajaEscena && !G.cajaEscena.isEmpty() ? G.cajaEscena.getCenter(new T.Vector3()) : new T.Vector3(...marco.o);
    const q = a2d(marco, [cb.x, cb.y, cb.z]); const p = a3d(marco, q); c.set(p[0], p[1], p[2]);
  }
  G.cam.position.set(c.x + dir[0] / n * d, c.y + dir[1] / n * d, c.z + dir[2] / n * d);
  G.ctl.target.copy(c); G.cam.lookAt(c); G.ctl.update(); pedirRender();
}
function imagenPNG() {
  const r = G.renderer, pr = r.getPixelRatio();
  const tcv = G.tc.getHelper().visible; G.tc.getHelper().visible = false;
  r.setPixelRatio(Math.max(3, pr)); ajustar3D(); r.render(G.scene, G.cam);
  r.domElement.toBlob(b => { descargar(nombreArchivo(D.nombre) + '.png', b); r.setPixelRatio(pr); G.tc.getHelper().visible = tcv; ajustar3D(); aviso('Imagen guardada'); }, 'image/png');
}
