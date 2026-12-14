# Genera las miniaturas de assets/miniaturas abriendo el propio programa en Chrome (Playwright):
#   ej_0.jpg … ej_5.jpg  ejemplos (ventana de inicio)
#   prim_*.jpg           formas de la primitiva
#   jaula_*.jpg          formas de partida de la malla de subdivisión (con su jaula)
# Uso: pip install playwright pillow && playwright install chromium
#      python miniaturas.py            (desde esta carpeta)
import asyncio, os, sys, io
from pathlib import Path
from playwright.async_api import async_playwright
from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
SALIDA = RAIZ / 'assets' / 'miniaturas'
CHROME = os.environ.get('CHROME')  # opcional: ruta a Chrome

PRIMITIVAS = ['caja', 'cilindro', 'esfera', 'cono', 'toro']
JAULAS = ['caja', 'esfera', 'cilindro', 'toro', 'plano']

async def foto(pg, nombre, tam):
    await pg.wait_for_timeout(250)
    el = await pg.query_selector('.vista')
    im = Image.open(io.BytesIO(await el.screenshot(type='png'))).convert('RGB')
    w, h = im.size; r = tam[0] / tam[1]
    if w / h > r: nw = int(h * r); im = im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    else: nh = int(w / r); im = im.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
    im.resize(tam, Image.LANCZOS).save(SALIDA / nombre, quality=82)
    print('  ', nombre)

async def main():
    SALIDA.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width': 1500, 'height': 900})
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto((RAIZ / 'Mol3D.html').as_uri() + '?motor=local')
        await pg.wait_for_function("document.getElementById('carga').classList.contains('oculto')", timeout=180000)
        await pg.evaluate("document.getElementById('modal') && document.getElementById('modal').remove()")
        await pg.add_style_tag(content='.barra-edicion,.ayuda-raton{display:none!important}')
        oculta = "Mol3D.G.rejilla.visible=false; Mol3D.G.ejes.visible=false;"
        alejar = "(()=>{const G=Mol3D.G; G.cam.position.sub(G.ctl.target).multiplyScalar(1.3).add(G.ctl.target); G.ctl.update();})();"
        for i in range(6):
            await pg.evaluate(f"Mol3D.cargarEjemplo({i}); {oculta} Mol3D.camara('iso'); {alejar}")
            await foto(pg, f'ej_{i}.jpg', (480, 270))
        async def nuevo():
            await pg.click('#bNuevo'); await pg.wait_for_timeout(150)
        for f in PRIMITIVAS:
            await nuevo()
            await pg.evaluate(f"(()=>{{const o=Mol3D.nuevaOperacion('primitiva'); Mol3D.salirEdicion(true); o.forma='{f}'; o.radio2={'12' if f=='cono' else '8'}; Mol3D.actualizarTodo(); {oculta} Mol3D.camara('iso');}})()")
            await foto(pg, f'prim_{f}.jpg', (240, 160))
        for f in JAULAS:
            await nuevo()
            await pg.evaluate(f"(()=>{{const o=Mol3D.nuevaOperacion('jaula'); Mol3D.salirEdicion(true); o.base='{f}'; o.pos=[0,0,0]; Mol3D.actualizarTodo(); Mol3D.entrarEdicion(o.id); {oculta} Mol3D.camara('iso');}})()")
            await foto(pg, f'jaula_{f}.jpg', (240, 160))
        await b.close()

asyncio.run(main())
