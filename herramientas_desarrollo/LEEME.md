# Herramientas de desarrollo

No hacen falta para usar el programa: solo para cambiarlo.

| Archivo | Para qué |
|---|---|
| `src/01_base.js` … `src/09z_inicio.js` | El código del programa en partes. `assets/js/app.js` es su unión, en orden |
| `construir.bat` / `construir.sh` | Une las partes en `../assets/js/app.js` (Windows / Linux o Mac) |
| `package.json` + `entry_*.js` | Reconstruyen las librerías sin módulos: `npm install` y `npm run todo` (o `three`, `occ`, `manifold` por separado) |
| `miniaturas.py` | Vuelve a generar `../assets/miniaturas` (ejemplos, primitivas y jaulas) abriendo el programa en Chrome con Playwright |
| `empaquetar_wasm.py` | Convierte un `.wasm` en un `.js` (gzip + base64) que se carga con `<script>`. Así el programa funciona con doble clic: con `file://` el navegador no deja leer archivos con `fetch()` |

## Librerías (en `assets/js`)

| Archivo | Qué es | Licencia |
|---|---|---|
| `three-bundle.js` | Three.js r187 con OrbitControls, TransformControls, RoomEnvironment y BufferGeometryUtils, en `window.THREE` | MIT |
| `occ-glue.js` + `occ-wasm.js` | OpenCascade (compilación de [replicad-opencascadejs](https://github.com/sgenoud/replicad) 1.2.1): sólidos exactos B-rep, booleanas, redondeos, STEP | LGPL-2.1 |
| `manifold-glue.js` + `manifold-wasm.js` | [Manifold](https://github.com/elalish/manifold) 4.0: booleanas de mallas, formas implícitas (levelSet), suavizado | Apache-2.0 |

El `.wasm` de OpenCascade va en un archivo aparte, como pide la LGPL: se puede cambiar por otra compilación con `empaquetar_wasm.py` sin tocar el programa.

## Partes del código

| Parte | Contenido |
|---|---|
| `01_base.js` | Utilidades, vectores 3D, estado de la interfaz |
| `02_motores.js` | Carga de OpenCascade y Manifold desde los `.js` comprimidos; mensajes de error de OpenCascade |
| `03_brep.js` | Planos de boceto (`marcoPlano`), curvas → aristas (polilínea con puntos de curva, spline, NURBS con pesos, arco, círculo), regiones con agujeros y cadenas de curvas abiertas, mallado, aristas y caras con su punto medio / centro (para reconocerlas tras regenerar), booleanas, transformaciones, STEP |
| `04_malla.js` | Mallas con Manifold, subdivisión Catmull-Clark, jaulas (caja, esfera, cilindro, toro, plano) y simetría, formas implícitas (SDF con uniones suaves), deformadores, suavizado, STL y OBJ |
| `05_operaciones.js` | Catálogo de operaciones (`TIPOS`): campos del panel y función `evaluar` de cada una |
| `06b_variables.js` | Variables y expresiones (analizador propio, sin eval), panel y ventana de variables |
| `06_documento.js` | Documento, regeneración con caché (solo se recalcula desde la primera operación que cambia), deshacer/rehacer, añadir/borrar/mover operaciones, guardar y abrir |
| `07_vista.js` | Vista 3D (Z arriba), geometría de los cuerpos en caché por forma, guías, proyección y cámara |
| `08_edicion.js` | Edición en la vista: herramientas de boceto, imán, gizmo (TransformControls), jaula, SDF, aristas y caras, teclado |
| `08b_restricciones.js` | Cotas y restricciones del boceto: residuos, resolvedor Levenberg-Marquardt con pasadas recentradas, etiquetas en la vista, herramientas y panel |
| `08c_texto.js` | Texto en el boceto: lienzo, marching squares y Douglas-Peucker |
| `09_interfaz.js` | Historial, panel de propiedades generado desde los campos, paneles de curvas / puntos / jaula / elementos, exportar, menús |
| `09m_mueblecad.js` | MUEBLECAD dentro de Mol3D: editar el boceto (mensajes con `assets/mueblecad/mol3d-puente.js`), plano con vistas HLR, sección y cara a DXF (`escribirDXF`) |
| `09n_herramientas.js` | Medir, vista en sección (plano de corte), reproducir el historial y boceto en cara |
| `09p_cnc.js` | Mapa de alturas, compensación de fresa de bola, G-code de acabado en zigzag y exportación 3MF |
| `09q_ejercicios.js` | Ejercicios guiados: crear, archivo del alumnado, hoja imprimible y comprobación |
| `09y_solidcraft.js` | Exportar a SolidCraft (`.sc` con blobs SCMESH01 y JSON plano), el mismo formato que Made-rebanadas |
| `09z_inicio.js` | Ejemplos, diálogos e inicio |

## Cómo añadir una operación

1. Añade una entrada a `TIPOS` en `05_operaciones.js` con `nombre`, `icono`, `grupo`, `ayuda`, `nuevo()` (valores por defecto), `campos` (lo que sale en el panel) y `evaluar(o, ctx)`.
2. En `evaluar`, lee los cuerpos con `cuerpo(ctx, id)` y los bocetos con `datoBoceto(ctx, id)`; guarda el resultado con `aplicarResultado(ctx, o, { tipo: 'brep', forma })` o `{ tipo: 'malla', malla }`.
3. Si referencia otras operaciones con un campo nuevo, añádelo en `refsDe` (para comprobar el orden del historial).
4. `./construir.sh` y abre `Mol3D.html`.

## MUEBLECAD 2D

`assets/mueblecad/` es una copia de MUEBLECAD 2D (repositorio Boceto-Render-3D). Solo lleva una línea añadida al final de `mueblecad.html`:

```html
<script src="mol3d-puente.js"></script>
```

Para actualizarlo, copia de nuevo `mueblecad.html` y su manual y vuelve a añadir esa línea. El puente usa las funciones globales de MUEBLECAD (`D`, `nueva`, `spInterp`, `arc3`, `prims`, `jsonDoc`…) y solo actúa con `?modo=mol3d`. El plano usa el modo que ya tenía para Boceto (`?desde=boceto`, mensaje `boceto-mueble-envio`).
