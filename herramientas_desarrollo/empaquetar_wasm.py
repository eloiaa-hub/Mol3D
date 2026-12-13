# Convierte un .wasm en un .js que se puede cargar con <script> (funciona con doble clic, file://)
# Uso: python3 empaquetar_wasm.py entrada.wasm salida.js NOMBRE_VARIABLE
import sys, gzip, base64
src, dst, var = sys.argv[1:4]
data = open(src, 'rb').read()
gz = gzip.compress(data, 9)
b64 = base64.b64encode(gz).decode()
with open(dst, 'w') as f:
    f.write('/* %s comprimido (gzip+base64) para cargarlo sin servidor. Original: %d bytes */\n' % (src.split('/')[-1], len(data)))
    f.write('window.%s="%s";\n' % (var, b64))
print(dst, len(data), '->', len(b64))
