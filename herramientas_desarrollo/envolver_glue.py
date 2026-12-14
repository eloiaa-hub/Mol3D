# Envuelve occ-glue.js y manifold-glue.js en una función (window.MOL3D_SRC_OCC / MOL3D_SRC_MANIFOLD).
# Así el programa puede pasar su texto (fn.toString()) al worker sin leer archivos (con doble clic no se puede usar fetch).
# Se ejecuta después de «npm run occ» y «npm run manifold». No hace nada si ya están envueltos.
import os
aqui = os.path.dirname(os.path.abspath(__file__))
for nombre, var in (('occ-glue.js', 'MOL3D_SRC_OCC'), ('manifold-glue.js', 'MOL3D_SRC_MANIFOLD')):
    p = os.path.join(aqui, '..', 'assets', 'js', nombre)
    s = open(p, encoding='utf-8').read()
    if s.startswith('window.' + var):
        print(nombre, 'ya estaba envuelto'); continue
    s = 'window.%s = function () {\n%s\n};\n' % (var, s.rstrip())
    open(p, 'w', encoding='utf-8').write(s)
    print(nombre, 'envuelto en window.' + var)
