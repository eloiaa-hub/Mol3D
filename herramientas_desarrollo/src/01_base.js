/* Mol3D — Por Eloi A.A.
   Programa: EUPL-1.2 · Manual: CC BY-SA 4.0
   Modelador 3D con historial de operaciones (paramétrico): bocetos con curvas editables,
   extrusión, revolución, loft, barrido, booleanas, redondeos, mallas de subdivisión y formas implícitas (SDF).
   Motores: OpenCascade (sólidos exactos B-rep, compilación de replicad, LGPL-2.1) y Manifold (mallas, Apache-2.0).
   Unidades: milímetros. Ejes: Z hacia arriba (como en CNC y CAD).
   Este archivo se genera uniendo las partes de herramientas_desarrollo/src (01_base … 09_inicio). */
/* ENTORNO: 'pagina' (la ventana del programa) o 'worker' (el cálculo en segundo plano, ver 02b_trabajador.js).
   El worker ejecuta este mismo código (MOL3D_APP.toString()), sin ventana: solo usa el motor y las operaciones. */
window.MOL3D_APP = function (ENTORNO) {
'use strict';
const HAY_DOM = typeof document !== 'undefined';
const $ = s => HAY_DOM ? document.querySelector(s) : null;
const $$ = s => HAY_DOM ? Array.from(document.querySelectorAll(s)) : [];
const VERSION = '1.8.1';
const T = window.THREE;

/* ===================== UTILIDADES ===================== */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const clonar = o => JSON.parse(JSON.stringify(o));
const rad = g => g * Math.PI / 180;
const grados = r => r * 180 / Math.PI;
function fmt(v, d = 1) {
  if (!isFinite(v)) return '—';
  return Number(v).toLocaleString('es-ES', { minimumFractionDigits: 0, maximumFractionDigits: d });
}
function cssVar(n) { if (!HAY_DOM) return ''; return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
let tAviso = 0;
function aviso(msg, ms = 2800) {
  const a = $('#aviso'); if (!a) return; a.innerHTML = msg; a.classList.add('ver');
  clearTimeout(tAviso); tAviso = setTimeout(() => a.classList.remove('ver'), ms);
}
function lsGet(k, def) { try { const v = localStorage.getItem(k); return v == null ? def : v; } catch (e) { return def; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento */ } }
function descargar(nombre, contenido, tipo) {
  const blob = contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo || 'text/plain' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function nombreArchivo(s) { return (s || 'modelo').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') || 'modelo'; }
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function abrirArchivo(acepta, comoTexto = true) {
  return new Promise(ok => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = acepta;
    i.onchange = () => {
      const f = i.files[0]; if (!f) return ok(null);
      const r = new FileReader();
      r.onload = () => ok({ nombre: f.name, datos: r.result });
      if (comoTexto) r.readAsText(f); else r.readAsArrayBuffer(f);
    };
    i.click();
  });
}
function bytesABase64(u8) {
  let s = ''; const N = 0x8000;
  for (let i = 0; i < u8.length; i += N) s += String.fromCharCode.apply(null, u8.subarray(i, i + N));
  return btoa(s);
}
function base64ABytes(b64) {
  const bin = atob(b64); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

/* vectores 3D como arrays [x, y, z] */
const v3 = {
  sum: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  res: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  esc: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cruz: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  lon: a => Math.hypot(a[0], a[1], a[2]),
  norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
};
// rota un punto por ángulos en grados alrededor de X, luego Y, luego Z (ejes globales)
function rotarXYZ(p, r) {
  let [x, y, z] = p;
  if (r[0]) { const c = Math.cos(rad(r[0])), s = Math.sin(rad(r[0])); [y, z] = [y * c - z * s, y * s + z * c]; }
  if (r[1]) { const c = Math.cos(rad(r[1])), s = Math.sin(rad(r[1])); [x, z] = [x * c + z * s, -x * s + z * c]; }
  if (r[2]) { const c = Math.cos(rad(r[2])), s = Math.sin(rad(r[2])); [x, y] = [x * c - y * s, x * s + y * c]; }
  return [x, y, z];
}

/* ===================== ESTADO ===================== */
let D = null;          // documento (lo que se guarda): { nombre, operaciones: [...], fin }
const UI = {
  sel: null,           // id de la operación seleccionada en el historial
  edita: null,         // id de la operación que se edita en la vista (boceto, puntos, aristas…)
  herramienta: 'sel',  // herramienta del boceto: sel, polilinea, spline, nurbs, arco, circulo, rectangulo, poligono
  curva: -1,           // curva seleccionada del boceto
  punto: -1,           // punto seleccionado (de la curva, de la curva 3D o de la jaula)
  puntos: [],          // selección múltiple de vértices de la jaula
  elemento: -1,        // elemento seleccionado de la forma implícita
  restr: -1,           // restricción seleccionada del boceto
  cuerpoSel: null,     // cuerpo resaltado
  sucio: false,
  rejilla: true,       // imán a la rejilla en el boceto
  paso: 1,             // paso del imán (mm)
};
let contadorId = 1;
function nuevoId(pref) {
  let id;
  do { id = pref + (contadorId++); } while (D && D.operaciones.some(o => o.id === id));
  return id;
}
