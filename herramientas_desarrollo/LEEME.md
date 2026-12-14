# Herramientas de desarrollo

No hacen falta para usar el programa: solo para cambiarlo.

| Archivo | Para qué |
|---|---|
| `src/01_base.js` … `src/09z_inicio.js` | El código del programa en partes. `assets/js/app.js` es su unión, en orden |
| `construir.bat` / `construir.sh` | Une las partes en `../assets/js/app.js` (Windows / Linux o Mac) |
| `package.json` + `entry_*.js` | Reconstruyen las librerías sin módulos: `npm install` y `npm run todo` (o `three`, `occ`, `manifold` por separado) |
| `miniaturas.py` | Vuelve a generar `../assets/miniaturas` (ejemplos, primitivas y jaulas) abriendo el programa en Chrome con Playwright |
| `envolver_glue.py` | Envuelve `occ-glue.js` y `manifold-glue.js` en una función (`window.MOL3D_SRC_OCC` / `MOL3D_SRC_MANIFOLD`) para poder pasar su texto al worker. Lo llaman `npm run occ` y `npm run manifold`; si los reconstruyes a mano, ejecútalo después |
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
| `02_motores.js` | Carga de OpenCascade y Manifold desde los `.js` comprimidos (en el worker o, si no se puede, en la página); mensajes de error de OpenCascade |
| `02b_trabajador.js` | Cálculo en segundo plano: el worker, el protocolo con la página, `FormaRemota`, los datos de cada forma (`datoForma`), `llamarMotor` y ⏹ Parar |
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

## Cálculo en segundo plano (worker)

Desde la versión 1.8, OpenCascade y Manifold se cargan **solo dentro de un worker** y la página no se congela al recalcular.

- `app.js` es una función, `window.MOL3D_APP(ENTORNO)`. La página la ejecuta con `'pagina'`; el worker se crea desde un `Blob` con el texto de los dos motores (`MOL3D_SRC_*.toString()`) y de la misma función (`MOL3D_APP.toString()`), que arranca con `'worker'`. Así funciona con doble clic (`file://`), donde no se pueden leer archivos. Los `.wasm` comprimidos se le pasan como texto.
- La página tiene el documento y la interfaz; en cada cambio manda el documento al worker (`pedirRegen`), que regenera con su caché y devuelve, de las operaciones recalculadas, el resultado (`CACHE.res`) y el estado (`CACHE.estados`). Los cuerpos exactos llegan como `FormaRemota` (un número y sus datos: `caja`, `tol`, `vista`, `vol`, y bajo pedido `aristas`, `caras`, `fina`). `cajaB`, `mallaB`, `aristasB`, `carasB`, `volumenB`, `mallaCuerpo` aceptan una `FormaRemota`.
- Lo que solo se puede hacer con el sólido se pide con `llamarMotor(nombre, …)` (tabla `FN_MOTOR`: `step`, `vistas`, `seccion`, `cara`). Antes de exportar se asegura la malla fina con `asegurarDatos`.
- Las expresiones y las restricciones del boceto se resuelven en la página antes de mandar el documento (el punto que se arrastra manda); el worker no las vuelve a resolver.
- **⏹ Parar** tira el worker, arranca otro y vuelve al último documento calculado.
- Si el navegador no deja crear el worker (o no saluda en 10 s), los motores se cargan en la página como antes. Con `Mol3D.html?motor=local` se fuerza este modo (útil para depurar).
- **Reinicio automático**: el worker manda con cada resultado el tamaño de su memoria `.wasm` (`MOTOR.mem`). Si pasa del límite (300 MB; `localStorage` `mol3d_limiteMotor` en MB, 0 = nunca, o `?limiteMotor=`) y ha crecido desde que arrancó, tras 15 s sin ratón ni teclado (`?reposo=` en ms) se reinicia con `reiniciarMotor()` sin volver atrás.
- Para pruebas: `await Mol3D.esperar()` se cumple cuando no queda nada por calcular.

## Cómo añadir una operación

1. Añade una entrada a `TIPOS` en `05_operaciones.js` con `nombre`, `icono`, `grupo`, `ayuda`, `nuevo()` (valores por defecto), `campos` (lo que sale en el panel) y `evaluar(o, ctx)`.
2. En `evaluar`, lee los cuerpos con `cuerpo(ctx, id)` y los bocetos con `datoBoceto(ctx, id)`; guarda el resultado con `aplicarResultado(ctx, o, { tipo: 'brep', forma })` o `{ tipo: 'malla', malla }`.
3. Si referencia otras operaciones con un campo nuevo, añádelo en `refsDe` (para comprobar el orden del historial).
4. `evaluar` se ejecuta en el worker: no puede tocar la ventana (`document`, `$`, `aviso`); usa `ctx.aviso`. Lo que guarde en `ctx.datos` tiene que poder copiarse (los objetos de OpenCascade se quitan al mandarlo a la página).
5. `./construir.sh` y abre `Mol3D.html`.

## MUEBLECAD 2D

`assets/mueblecad/` es una copia de MUEBLECAD 2D (repositorio Boceto-Render-3D). Solo lleva una línea añadida al final de `mueblecad.html`:

```html
<script src="mol3d-puente.js"></script>
```

Para actualizarlo, copia de nuevo `mueblecad.html` y su manual y vuelve a añadir esa línea. El puente usa las funciones globales de MUEBLECAD (`D`, `nueva`, `spInterp`, `arc3`, `prims`, `jsonDoc`…) y solo actúa con `?modo=mol3d`. El plano usa el modo que ya tenía para Boceto (`?desde=boceto`, mensaje `boceto-mueble-envio`).
