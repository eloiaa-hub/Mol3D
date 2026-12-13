# Novedades de Mol3D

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
