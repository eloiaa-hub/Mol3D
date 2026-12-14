# Novedades de Mol3D

## v1.8.1 — Reinicio automático del motor

- La memoria de OpenCascade crece un poco con cada cálculo y no se devuelve. Ahora, cuando el motor pasa de **300 MB** y el programa lleva unos segundos sin usarse, Mol3D **arranca un motor nuevo y recalcula el mismo modelo** («⏳ Liberando memoria del motor…»). No se pierde nada ni se vuelve atrás, y nunca pasa mientras se trabaja. Pensado para ordenadores con poca memoria en sesiones largas.

## v1.8 — Cálculo en segundo plano

- **La ventana ya no se queda parada mientras se calcula.** OpenCascade y Manifold trabajan aparte (en un *worker* del navegador): se puede girar la vista, mirar el historial o cambiar otra medida mientras el modelo se recalcula.
- **⏹ Parar**: si un cálculo tarda, arriba sale «⏳ Calculando…» con el botón ⏹ Parar. Corta el cálculo y vuelve al modelo de antes del último cambio; con ↷ Rehacer se recupera el cambio.
- Los motores se cargan **una sola vez** (solo en segundo plano): el programa no gasta más memoria que antes.
- Si el navegador no deja trabajar en segundo plano, Mol3D calcula en la propia ventana, como hasta ahora.
- El plano en MUEBLECAD, la sección y la cara a DXF, medir, el G-code y las exportaciones funcionan igual, pidiendo al motor lo que necesitan.

## v1.7 — Tangencia, importar DXF y SVG, desbaste por capas

- **Restricción de tangencia** ⌒ en el boceto: pincha un tramo recto y después un círculo o un arco; la recta queda tocando la curva (la distancia del centro a la recta es igual al radio). La **cota de radio** sirve ahora también para los **arcos**.
- **Importar DXF o SVG en un boceto** (botón «⤓ Importar DXF o SVG…» en las propiedades del boceto): trae los contornos de LibreCAD, QCAD, AutoCAD, Inkscape, Illustrator… con escala, llevar al origen, líneas abiertas y simplificación. Entiende LINE, ARC, CIRCLE, ELLIPSE, LWPOLYLINE/POLYLINE con bulge y SPLINE en DXF; path con curvas y arcos, rect, circle, ellipse, polygon, polyline, line y transform en SVG. Los contornos llegan como polilíneas editables (lectores de Made-rebanadas).
- **Desbaste por capas** en el G-code 3D (🛠 Herramientas): antes del acabado, una fresa plana baja de pasada en pasada quitando el grueso y dejando un sobremetal; solo recorre donde queda material y sube entre zonas separadas. Después cambia a la fresa de bola (`T102 M06` → `T101 M06`) para el acabado. Un único archivo `_desbaste_acabado.nc` para el Simulador 3D de la Suite.

## v1.6 — CNC, 3MF, texto, jaula y ejercicios

- **G-code de acabado 3D** (🛠 Herramientas): acabado en zigzag con fresa de bola de los cuerpos visibles, con las convenciones de la Suite CNC (N de 10 en 10, G71, T101 M06, bajada con avance reducido, M05 + M30), para el Simulador 3D. También guarda el **mapa de alturas** en PNG.
- **Exportar 3MF**: cada cuerpo con su nombre y su color, para impresoras modernas.
- **Texto en el boceto** (herramienta T): el texto, con cualquier fuente del ordenador, se convierte en contornos cerrados (con los huecos de las letras) para extruir rótulos y placas.
- **Jaula: extruir caras** (modo «▣ Caras» al editar una malla de subdivisión): elige caras y súbelas para sacar patas, brazos o asas; con simetría se extruye también la cara gemela. Los vértices nuevos se mueven como los demás.
- **Ejercicios guiados** (🛠 Herramientas → Crear un ejercicio): título, enunciado, imagen y medidas; archivo para el alumnado sin el historial y hoja imprimible. El alumno pulsa «✓ Comprobar» y Mol3D compara tamaño, volumen y número de operaciones.
- Si el modelo tarda en recalcular, aparece «⏳ Calculando…» al cambiar una medida.

## v1.5 — Bocetos en cara, cotas y restricciones

- **Boceto en cara** (grupo Curvas): pincha una cara plana de un sólido y dibuja encima. El boceto **sigue a la cara** si la pieza cambia de medida (también con variables). En un boceto existente: Plano → «Sobre una cara de un sólido» → «Elegir la cara».
- **Cotas y restricciones** en el boceto (segunda fila de la barra azul): horizontal ↔, vertical ↕, coincidente ⊙, cota de distancia ⟷ (de un tramo o entre dos puntos), cota de radio R, paralelo ∥, perpendicular ⊥, igual longitud = y fijar 📌. Las cotas admiten **variables y expresiones**. Se resuelven al momento (al arrastrar un punto, el resto se recoloca) y avisan si se contradicen. Se ven como etiquetas en la vista y en una lista en Propiedades.
- Las caras elegidas (vaciado, boceto en cara) se reconocen mejor cuando la pieza cambia: se tiene en cuenta su posición absoluta y su posición relativa en el cuerpo a la vez.

## v1.4 — Medir, sección y reproducir

- **📏 Medir** (barra de la vista o 🛠 Herramientas): pincha una arista (largo; radio y diámetro si es un círculo), una cara (tipo, radio si es cilíndrica o esférica, área) o dos puntos (distancia, ΔX ΔY ΔZ; con dos caras planas, el ángulo entre ellas y la separación si son paralelas). Se engancha a vértices, puntos medios y centros de círculos.
- **◧ Vista en sección**: un plano de corte en X, Y o Z que se mueve con un deslizador; el material cortado se ve en rojo.
- **▶ Reproducir el historial** (botón del historial): construye el modelo paso a paso, con pausa regulable, para explicar en clase cómo se hizo.

## v1.3 — Variables

- **Variables** (panel de la izquierda, «𝑥 Editar»): medidas con nombre (`ancho = 80`, `taladro = ancho/4`) que se pueden usar en **cualquier campo numérico** y en las **coordenadas de los puntos del boceto**. Se admiten + − × ÷ ^ %, paréntesis, sin, cos, tan (grados), sqrt, abs, round, min, max y pi. Los campos con expresión se ven en cursiva azul.
- Las aristas de los redondeos y chaflanes y las caras del vaciado se guardan también por su **posición relativa en el cuerpo**: siguen encontrándose aunque la pieza cambie mucho de medida.
- El ejemplo «Pieza mecanizada» está hecho con variables: cambia `ancho` o `grueso` y la placa, los taladros, la cajera y los redondeos se ajustan.

## v1.2 — MUEBLECAD 2D dentro de Mol3D

- **Editar un boceto en MUEBLECAD 2D** (botón «▱ Editar en MUEBLECAD 2D» del boceto o «▱ MUEBLECAD» de la barra azul): se abre encima con todas sus herramientas (cotas que cambian la medida, recortar, desfase, empalme, chaflán, alargar, imanes, DXF…). Al pulsar «✓ Usar en Mol3D» las curvas vuelven al boceto y el modelo se recalcula. El dibujo de MUEBLECAD (con sus cotas) se guarda dentro del boceto y se recupera al volver a abrirlo, mientras no se cambien las curvas en Mol3D.
- Las polilíneas de Mol3D admiten **arcos entre puntos** (abombamiento, como en MUEBLECAD y en el DXF) y las NURBS su **vector de nudos**: las curvas de MUEBLECAD llegan exactas.
- **Plano en MUEBLECAD 2D** (🛠 Herramientas): alzado, planta y perfil izquierdo de los sólidos visibles, con aristas vistas y ocultas calculadas por OpenCascade, en una lámina con rótulo y cotas generales, lista para acotar y sacar en PDF o DXF.
- **Sección a DXF** y **Cara a DXF** (🛠 Herramientas) para la Suite CNC: las rectas, arcos y círculos salen como LINE, ARC y CIRCLE (en mm). La cara se lleva al origen.
- La copia de MUEBLECAD va en `assets/mueblecad/` con su manual; el puente es `assets/mueblecad/mol3d-puente.js` (una sola línea añadida a `mueblecad.html`).

## v1.1

- **Exportar a SolidCraft**: `.sc` (su archivo de siempre) y JSON plano, con cada cuerpo con su nombre y su color (como malla, el mismo formato que Made-rebanadas). Para conservar las caras exactas en SolidCraft, sigue sirviendo el STEP.
- **Miniaturas**: los ejemplos de la ventana de inicio llevan su imagen, y la forma de la primitiva y la forma de partida de la malla de subdivisión se eligen con dibujos.
- `herramientas_desarrollo/miniaturas.py` vuelve a generar las miniaturas desde el propio programa.

## v1.0

Primera versión.

- **Historial de operaciones** editable: cambiar cualquier operación (o los puntos de un boceto) recalcula todo lo que viene después; solo se rehace desde la operación que cambia. Reordenar arrastrando, suprimir, duplicar, borrar (con las que dependen de ella), **final del historial** para insertar en medio, deshacer y rehacer.
- **Bocetos** en XY, XZ, YZ con desfase e inclinación: polilínea con puntos de curva o esquina, spline, NURBS con pesos y grado, arco, círculo, rectángulo y polígono. Arrastrar puntos con regeneración al momento, doble clic para añadir puntos, Supr para borrar, imán a la rejilla y a los puntos del boceto. Agujeros automáticos y unión de curvas abiertas encadenadas.
- **Curva 3D** con puntos movibles con el gizmo, y generador de hélices.
- Sólidos exactos con **OpenCascade**: primitivas, extrusión (con escala arriba y simétrica), revolución, loft, barrido, booleanas, redondeo y chaflán (aristas elegidas con el ratón y reconocidas tras los cambios), vaciado, mover/girar/escalar, matriz y simetría.
- Orgánico con **Manifold**: malla de subdivisión con jaula editable (caja, esfera, cilindro, toro o plano) y simetría X, forma implícita (SDF) con uniones suaves, deformar y suavizar.
- Exportar STL, OBJ y STEP; importar STEP y STL; imagen PNG. Proyecto en JSON y copia automática en el navegador.
- Seis ejemplos: jarrón torneado, pieza mecanizada, lámpara de loft torcido, muelle, ratón de subdivisión y pájaro de plastilina.
