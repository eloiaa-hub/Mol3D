# Mol3D — Por Eloi A.A.

**Versión 1.8.1** · novedades en [NOVEDADES.md](NOVEDADES.md)

**Portada en línea:** <https://eloiaa-hub.github.io/Mol3D/>

Modelador 3D **con historial de operaciones**: cada modelo recuerda cómo se hizo. Puedes volver a cualquier boceto o curva, mover sus puntos, y todo lo que viene después (extrusiones, loft, booleanas, redondeos, vaciados…) se recalcula al momento.
Funciona en el navegador (Chrome, Edge o Firefox), sin instalar nada y **sin conexión a internet**.

## Cómo se usa

1. Descarga el repositorio (**Code → Download ZIP**) y descomprímelo.
2. Abre **`index.html`** (la portada) o directamente **`Mol3D.html`**, con doble clic.
3. Manual en HTML y PDF en `ayuda/` (también en el botón ❓ Ayuda).

> Copia siempre **la carpeta completa**: el programa necesita `assets/` y `ayuda/`.

## Qué hace

- **Historial paramétrico**: lista de operaciones que se puede editar, reordenar (arrastrando), suprimir, duplicar y cortar con el **final del historial** (para insertar operaciones en medio). Deshacer y rehacer.
- **Variables**: medidas con nombre y expresiones (`ancho/2 + 5`) en cualquier campo y en los puntos del boceto.
- **Bocetos 2D** en los planos XY, XZ, YZ (con desfase e inclinación): polilíneas con **puntos de curva o de esquina**, **splines** que pasan por los puntos, **NURBS** con puntos de control y pesos, arcos por 3 puntos, círculos, rectángulos y polígonos. Imán a la rejilla y a los puntos. Las curvas dentro de otras hacen agujeros; las curvas abiertas que se tocan forman contornos.
- **Importar DXF y SVG** en un boceto.
- **Cotas y restricciones** en el boceto (horizontal, vertical, coincidente, distancia, radio, tangente, paralelo, perpendicular, igual, fijo), con variables; **bocetos sobre una cara** que siguen a la cara.
- **Curvas 3D** (spline, polilínea o NURBS, también hélices) para barridos.
- **Sólidos exactos (OpenCascade)**: primitivas (caja, cilindro, esfera, cono, toro), **extrusión** (recta, simétrica o ahusada), **revolución**, **loft** entre perfiles, **barrido**, **booleanas**, **redondeos** y **chaflanes** eligiendo las aristas con el ratón, **vaciado** (cáscara), mover / girar / escalar, **matriz** lineal o circular y **simetría**.
- **Formas orgánicas**: **mallas de subdivisión** (Catmull-Clark) con jaula de vértices editable y simetría, **formas implícitas (SDF)** con esferas, cápsulas, cajas, toros y cilindros que se funden con uniones suaves, **deformadores** (torcer, afilar, doblar, ondular, inflar) y **suavizado** de mallas.
- **MUEBLECAD 2D integrado**: editar los bocetos con sus herramientas y cotas, plano de alzado, planta y perfil con aristas ocultas, y sección o cara a DXF para la Suite CNC.
- Sólidos exactos y mallas se pueden combinar en booleanas (con Manifold).
- **Cálculo en segundo plano**: la ventana no se para mientras se recalcula y un cálculo largo se corta con **⏹ Parar**.
- **Medir** distancias, radios, áreas y ángulos; **vista en sección**; **reproducir el historial** paso a paso.
- **Suite CNC**: G-code ISO 3D con desbaste por capas (fresa plana) y acabado con fresa de bola, mapa de alturas; sección y cara a DXF.
- **Ejercicios guiados** con comprobación automática (tamaño, volumen, operaciones) y hoja imprimible.
- **Texto** en el boceto para rótulos; **extruir caras** en las mallas de subdivisión.
- **Exportar**: **STL** (impresión 3D), **3MF**, **OBJ** (Blender), **STEP** (Fusion, FreeCAD, SolidWorks, SolidCraft) y **SolidCraft** (`.sc` o JSON plano). **Importar** STEP y STL. Imagen PNG.
- Proyecto en **JSON** con todo el historial; se guarda una copia automática en el navegador.

## Archivos

| Archivo / carpeta | Qué es |
|---|---|
| `Mol3D.html` | El programa |
| `index.html` | Portada |
| `assets/js/app.js` | Código del programa (se genera uniendo las partes de `herramientas_desarrollo/src`) |
| `assets/js/three-bundle.js` | [Three.js](https://threejs.org) empaquetado sin módulos, para funcionar con doble clic |
| `assets/js/occ-*.js` | [OpenCascade](https://dev.opencascade.org) (compilación de [replicad](https://replicad.xyz)), comprimido en un `.js` |
| `assets/js/manifold-*.js` | [Manifold](https://github.com/elalish/manifold), comprimido en un `.js` |
| `assets/miniaturas/` | Imágenes de los ejemplos y de las formas de partida |
| `assets/css/estilo.css` | Estilos (los de la Suite) |
| `assets/mueblecad/` | Copia de MUEBLECAD 2D (de Boceto a Render 3D) con su manual y el puente `mol3d-puente.js` |
| `ayuda/` | Manual (`manual.html`, `manual.pdf`) y capturas |
| `herramientas_desarrollo/` | Solo para cambiar el programa (ver su `LEEME.md`) |

## Licencias

- Programa: **EUPL-1.2** (`LICENSE`) · Manual: **CC BY-SA 4.0** (`LICENCIA-MANUAL.txt`)
- Three.js: MIT · OpenCascade: LGPL-2.1 (el `.wasm` va aparte y se puede sustituir) · Manifold: Apache-2.0 (textos en `assets/js/*-LICENSE.txt`)
