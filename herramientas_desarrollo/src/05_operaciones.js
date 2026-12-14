
/* ===================== OPERACIONES DEL HISTORIAL =====================
   Cada operación: { id, tipo, nombre, oculto, suprimida, ...parámetros }
   Los cuerpos se identifican con el id de la operación que los creó. */
const COLORES = ['#c9a27a', '#7aa6c9', '#9cc77a', '#c97a8f', '#b49ad6', '#d6c35e', '#7ac9bd', '#d68f5e'];
const OPS_CREAN = [['nuevo', 'Cuerpo nuevo'], ['unir', 'Unir a un cuerpo'], ['restar', 'Restar de un cuerpo'], ['intersecar', 'Intersecar con un cuerpo']];
const CAMPOS_OP = [
  { k: 'op', t: 'sel', et: 'Resultado', op: OPS_CREAN, ayuda: 'Crear un cuerpo nuevo o combinar el resultado con un cuerpo que ya existe' },
  { k: 'objetivo', t: 'cuerpo', et: 'Cuerpo', si: o => o.op !== 'nuevo' },
  { k: 'color', t: 'color', et: 'Color', si: o => o.op === 'nuevo' },
];
const v3campo = (k, et, u = 'mm') => ({ k, t: 'vec3', et, u });

const TIPOS = {
  boceto: {
    nombre: 'Boceto', icono: '✎', grupo: 'Curvas', edita: 'boceto',
    ayuda: 'Curvas 2D en un plano: polilíneas, splines, NURBS, arcos y círculos. Las cerradas se pueden extruir, girar, unir en loft…',
    nuevo: () => ({ plano: { base: 'XY', desfase: 0, giro: 0 }, curvas: [] }),
    campos: [
      { k: 'plano.base', t: 'sel', et: 'Plano', op: Object.keys(PLANOS).map(k => [k, PLANOS[k].nombre]).concat([['CARA', 'Sobre una cara de un sólido']]) },
      { k: 'plano.cara', t: 'accion', et: o => o.plano.cuerpo ? '▭ Elegir otra cara…' : '▭ Elegir la cara en la vista…', fn: 'elegirCaraBoceto', si: o => o.plano.base === 'CARA' },
      { k: 'plano.desfase', t: 'num', et: 'Desfase', u: 'mm', ayuda: 'Distancia del plano al origen (o a la cara), en la dirección de su normal' },
      { k: 'plano.giro', t: 'num', et: 'Inclinación', u: '°', ayuda: 'Gira el plano alrededor de su eje horizontal', si: o => o.plano.base !== 'CARA' },
    ],
    evaluar(o, ctx) {
      const fr = resolverMarco(o, ctx), fl = ctx.flecha;
      let restrMal = false;
      if (RESTR_MAL) { if (RESTR_MAL[o.id]) { restrMal = true; ctx.aviso('Las cotas y restricciones no se pueden cumplir todas a la vez'); } }   // en el worker: ya resueltas en la página
      else if (o.restr && o.restr.length) {
        const arr = ED.arrastre && ED.arrastre.tipo === 'boceto' && UI.edita === o.id ? ED.arrastre : null;
        const rr = resolverRestricciones(o, arr);
        if (!rr.ok) { restrMal = true; ctx.aviso('Las cotas y restricciones no se pueden cumplir todas a la vez'); }
      }
      const curvas = o.curvas.map(c => {
        try { return { pts3: puntosCurva(c, fr, fl), cerrada: esCerrada(c), ctrl: c.pts.map(p => a3d(fr, p)), tipo: c.tipo }; }
        catch (e) { return { pts3: [], cerrada: false, ctrl: c.pts.map(p => a3d(fr, p)), tipo: c.tipo, error: textoError(e) }; }
      });
      ctx.datos.set(o.id, { tipo: 'boceto', fr, curvas: o.curvas });
      const errs = curvas.filter(c => c.error);
      if (errs.length) ctx.aviso('Curva no válida: ' + errs[0].error);
      return { guia: { tipo: 'boceto', fr, curvas }, restrMal };
    },
  },
  curva3d: {
    nombre: 'Curva 3D', icono: '〰', grupo: 'Curvas', edita: 'puntos',
    ayuda: 'Una curva en el espacio (spline o polilínea) para usarla como trayectoria de un barrido. Se puede generar una hélice.',
    nuevo: () => ({ curva: 'spline', cerrada: false, pts: [[0, 0, 0], [40, 0, 40], [0, 40, 80], [-40, 0, 120]] }),
    campos: [
      { k: 'curva', t: 'sel', et: 'Tipo', op: [['spline', 'Spline (pasa por los puntos)'], ['polilinea', 'Polilínea'], ['nurbs', 'NURBS (puntos de control)']] },
      { k: 'cerrada', t: 'bool', et: 'Cerrada' },
      { k: 'helice', t: 'accion', et: 'Hacer una hélice…', fn: 'helice' },
    ],
    evaluar(o, ctx) {
      const c = { tipo: o.curva, pts: o.pts, cerrada: o.cerrada };
      const fr = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] };
      const aristas = aristas3d(c);
      const pts3 = []; aristas.forEach(e => pts3.push(...puntosArista(e, ctx.flecha)));
      ctx.datos.set(o.id, { tipo: 'curva3d', alambre: alambreDeAristas(aristas), pts3 });
      return { guia: { tipo: 'curva3d', curvas: [{ pts3, ctrl: o.pts, cerrada: o.cerrada, tipo: o.curva }], fr } };
    },
  },
  primitiva: {
    nombre: 'Primitiva', icono: '▣', grupo: 'Sólidos', edita: 'mover',
    ayuda: 'Caja, cilindro, esfera, cono o toro, con medidas y posición editables.',
    nuevo: () => ({ forma: 'caja', ancho: 60, fondo: 40, alto: 30, radio: 20, radio2: 8, apoyo: 'base', pos: [0, 0, 0], rot: [0, 0, 0], op: 'nuevo', objetivo: '', color: '' }),
    campos: [
      { k: 'forma', t: 'selimg', img: 'prim', et: 'Forma', op: [['caja', 'Caja'], ['cilindro', 'Cilindro'], ['esfera', 'Esfera'], ['cono', 'Cono / tronco de cono'], ['toro', 'Toro (rosco)']] },
      { k: 'ancho', t: 'num', et: 'Ancho (X)', u: 'mm', min: 0.01, si: o => o.forma === 'caja' },
      { k: 'fondo', t: 'num', et: 'Fondo (Y)', u: 'mm', min: 0.01, si: o => o.forma === 'caja' },
      { k: 'alto', t: 'num', et: 'Alto (Z)', u: 'mm', min: 0.01, si: o => ['caja', 'cilindro', 'cono'].includes(o.forma) },
      { k: 'radio', t: 'num', et: o => o.forma === 'cono' ? 'Radio abajo' : o.forma === 'toro' ? 'Radio mayor' : 'Radio', u: 'mm', min: 0.01, si: o => o.forma !== 'caja' },
      { k: 'radio2', t: 'num', et: o => o.forma === 'cono' ? 'Radio arriba' : 'Radio del tubo', u: 'mm', min: 0, si: o => o.forma === 'cono' || o.forma === 'toro' },
      { k: 'apoyo', t: 'sel', et: 'Punto de apoyo', op: [['base', 'Centro de la base'], ['centro', 'Centro'], ['esquina', 'Esquina']], si: o => o.forma !== 'esfera' && o.forma !== 'toro' },
      v3campo('pos', 'Posición'), Object.assign(v3campo('rot', 'Giro', '°'), {}),
      ...CAMPOS_OP,
    ],
    evaluar(o, ctx) {
      const oc = K.oc;
      let s, dz = 0, dx = 0, dy = 0;
      const h = o.alto;
      if (o.forma === 'caja') {
        if (o.apoyo === 'base') { dx = -o.ancho / 2; dy = -o.fondo / 2; }
        else if (o.apoyo === 'centro') { dx = -o.ancho / 2; dy = -o.fondo / 2; dz = -h / 2; }
        s = new oc.BRepPrimAPI_MakeBox(gpP([dx, dy, dz]), o.ancho, o.fondo, h).Shape();
      } else if (o.forma === 'cilindro') {
        dz = o.apoyo === 'centro' ? -h / 2 : 0;
        const c = o.apoyo === 'esquina' ? [o.radio, o.radio, 0] : [0, 0, dz];
        s = new oc.BRepPrimAPI_MakeCylinder(new oc.gp_Ax2(gpP(c), gpD([0, 0, 1])), o.radio, h).Shape();
      } else if (o.forma === 'esfera') {
        s = new oc.BRepPrimAPI_MakeSphere(gpP([0, 0, 0]), o.radio).Shape();
      } else if (o.forma === 'toro') {
        s = new oc.BRepPrimAPI_MakeTorus(new oc.gp_Ax2(gpP([0, 0, 0]), gpD([0, 0, 1])), o.radio, Math.min(o.radio2, o.radio * 0.999)).Shape();
      } else if (o.forma === 'cono') {
        dz = o.apoyo === 'centro' ? -h / 2 : 0;
        const r1 = Math.max(0, o.radio), r2 = Math.max(0, o.radio2);
        const pts = [[0, 0, dz], [r1, 0, dz], [r2, 0, dz + h], [0, 0, dz + h]].filter((p, i, a) => i === 0 || v3.dist(p, a[i - 1]) > 1e-6);
        const e = []; for (let i = 0; i < pts.length; i++) e.push(aristaRecta(pts[i], pts[(i + 1) % pts.length]));
        const f = new oc.BRepBuilderAPI_MakeFace(alambreDeAristas(e), true).Face();
        s = new oc.BRepPrimAPI_MakeRevol(f, new oc.gp_Ax1(gpP([0, 0, 0]), gpD([0, 0, 1])), Math.PI * 2, false).Shape();
        if (o.apoyo === 'esquina') s = transformarB(s, trsfDe([Math.max(r1, r2), Math.max(r1, r2), 0]));
      }
      s = transformarB(s, trsfDe(o.pos, o.rot, 1, [0, 0, 0]));
      aplicarResultado(ctx, o, { tipo: 'brep', forma: s });
    },
  },
  extrusion: {
    nombre: 'Extrusión', icono: '⬆', grupo: 'Sólidos',
    ayuda: 'Levanta las curvas cerradas de un boceto en la dirección de su normal. Las curvas dentro de otras hacen agujeros.',
    nuevo: () => ({ boceto: '', distancia: 20, sentido: 'normal', ahusado: 100, op: 'nuevo', objetivo: '', color: '' }),
    campos: [
      { k: 'boceto', t: 'boceto', et: 'Boceto' },
      { k: 'distancia', t: 'num', et: 'Distancia', u: 'mm' },
      { k: 'sentido', t: 'sel', et: 'Sentido', op: [['normal', 'Hacia la normal'], ['inverso', 'Al revés'], ['simetrica', 'Simétrica (mitad a cada lado)']] },
      { k: 'ahusado', t: 'num', et: 'Escala arriba', u: '%', min: 0, ayuda: '100 % = recta. Menos de 100 estrecha la forma hacia arriba (sin agujeros)' },
      ...CAMPOS_OP,
    ],
    evaluar(o, ctx) {
      const b = datoBoceto(ctx, o.boceto);
      const d = o.distancia * (o.sentido === 'inverso' ? -1 : 1);
      const dir = v3.esc(b.fr.n, o.sentido === 'simetrica' ? Math.abs(d) : d);
      const ini = o.sentido === 'simetrica' ? v3.esc(b.fr.n, -Math.abs(d) / 2) : [0, 0, 0];
      const regs = regionesBoceto(b.curvas, b.fr, ctx.flecha);
      const solidos = [];
      for (const r of regs) {
        if (Math.abs(o.ahusado - 100) < 1e-6) {
          let f = caraRegion(r);
          if (o.sentido === 'simetrica') f = transformarB(f, trsfDe(ini));
          solidos.push(new K.oc.BRepPrimAPI_MakePrism(f, gpV(dir), false, true).Shape());
        } else {
          if (r.huecos.length) ctx.aviso('Con escala arriba distinta de 100 % los agujeros se extruyen rectos');
          const ts = new K.oc.BRepOffsetAPI_ThruSections(true, true, 1e-6);
          const c2 = r.p2.reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]).map(v => v / r.p2.length);
          const c3 = a3d(b.fr, c2), k = Math.max(0.001, o.ahusado / 100);
          const w0 = transformarB(r.w, trsfDe(ini)), w1 = transformarB(r.w, trsfDe(v3.sum(ini, dir), [0, 0, 0], k, c3));
          ts.AddWire(K.oc.TopoDS.Wire(w0)); ts.AddWire(K.oc.TopoDS.Wire(w1)); ts.Build(PR());
          let s = ts.Shape();
          for (const hh of r.huecos) {
            const fh = transformarB(new K.oc.BRepBuilderAPI_MakeFace(hh.w, true).Face(), trsfDe(ini));
            s = booleanaB('restar', s, new K.oc.BRepPrimAPI_MakePrism(fh, gpV(dir), false, true).Shape());
          }
          solidos.push(s);
        }
      }
      aplicarResultado(ctx, o, { tipo: 'brep', forma: compuesto(solidos) });
    },
  },
  revolucion: {
    nombre: 'Revolución', icono: '⟳', grupo: 'Sólidos',
    ayuda: 'Gira las curvas cerradas de un boceto alrededor de uno de sus ejes (como en un torno). Dibuja medio perfil a un lado del eje.',
    nuevo: () => ({ boceto: '', eje: 'Y', angulo: 360, op: 'nuevo', objetivo: '', color: '' }),
    campos: [
      { k: 'boceto', t: 'boceto', et: 'Boceto' },
      { k: 'eje', t: 'sel', et: 'Eje de giro', op: [['Y', 'Eje vertical del boceto (v)'], ['X', 'Eje horizontal del boceto (u)']] },
      { k: 'angulo', t: 'num', et: 'Ángulo', u: '°', min: 0.1, max: 360 },
      ...CAMPOS_OP,
    ],
    evaluar(o, ctx) {
      const b = datoBoceto(ctx, o.boceto), oc = K.oc;
      const eje = new oc.gp_Ax1(gpP(b.fr.o), gpD(o.eje === 'X' ? b.fr.x : b.fr.y));
      const caras = carasBoceto(b.curvas, b.fr, ctx.flecha);
      const ang = rad(clamp(o.angulo, 0.1, 360));
      const sol = caras.map(f => new oc.BRepPrimAPI_MakeRevol(f, eje, ang, false).Shape());
      aplicarResultado(ctx, o, { tipo: 'brep', forma: compuesto(sol) });
    },
  },
  loft: {
    nombre: 'Loft (piel entre perfiles)', icono: '⧉', grupo: 'Sólidos',
    ayuda: 'Une con una superficie suave la primera curva cerrada de cada boceto, en el orden de la lista. Los bocetos suelen estar en planos paralelos a distinto desfase.',
    nuevo: () => ({ bocetos: [], solido: true, reglado: false, op: 'nuevo', objetivo: '', color: '' }),
    campos: [
      { k: 'bocetos', t: 'bocetos', et: 'Perfiles (en orden)' },
      { k: 'solido', t: 'bool', et: 'Sólido (con tapas)' },
      { k: 'reglado', t: 'bool', et: 'Reglado (caras rectas entre perfiles)' },
      ...CAMPOS_OP,
    ],
    evaluar(o, ctx) {
      if ((o.bocetos || []).length < 2) throw new Error('elige al menos dos bocetos');
      const oc = K.oc, ts = new oc.BRepOffsetAPI_ThruSections(!!o.solido, !!o.reglado, 1e-6);
      for (const id of o.bocetos) {
        const b = datoBoceto(ctx, id);
        const c = b.curvas.find(esCerrada) || b.curvas[0];
        if (!c) throw new Error('un boceto del loft está vacío');
        ts.AddWire(alambreCurva(c, b.fr));
      }
      ts.CheckCompatibility(true);
      ts.Build(PR());
      if (!ts.IsDone()) throw new Error('el loft no se puede calcular con estos perfiles');
      const r = ts.Shape();
      if (!o.solido) { aplicarSuperficie(ctx, o, r); return; }
      aplicarResultado(ctx, o, { tipo: 'brep', forma: r });
    },
  },
  barrido: {
    nombre: 'Barrido', icono: '↝', grupo: 'Sólidos',
    ayuda: 'Pasa el perfil (curva cerrada de un boceto) a lo largo de una trayectoria (curva 3D o curva de otro boceto).',
    nuevo: () => ({ perfil: '', trayectoria: '', colocar: true, modo: 'frenet', op: 'nuevo', objetivo: '', color: '' }),
    campos: [
      { k: 'perfil', t: 'boceto', et: 'Perfil' },
      { k: 'trayectoria', t: 'trayectoria', et: 'Trayectoria' },
      { k: 'colocar', t: 'bool', et: 'Llevar el perfil al inicio', ayuda: 'Mueve el origen del boceto del perfil al principio de la trayectoria, perpendicular a ella' },
      { k: 'modo', t: 'sel', et: 'Orientación', op: [['frenet', 'Sigue la curva (Frenet)'], ['fijo', 'Mantiene la vertical']] },
      ...CAMPOS_OP,
    ],
    evaluar(o, ctx) {
      const oc = K.oc, b = datoBoceto(ctx, o.perfil), tr = datoTrayectoria(ctx, o.trayectoria);
      const c = b.curvas.find(esCerrada);
      if (!c) throw new Error('el perfil necesita una curva cerrada');
      let w = alambreCurva(c, b.fr);
      if (o.colocar && tr.pts3.length > 1) {
        const p0 = tr.pts3[0], t = v3.norm(v3.res(tr.pts3[1], p0));
        w = oc.TopoDS.Wire(transformarB(w, trsfAlinear(b.fr.o, b.fr.n, p0, t)));
      }
      const ps = new oc.BRepOffsetAPI_MakePipeShell(tr.alambre);
      if (o.modo === 'fijo') ps.SetMode(gpD([0, 0, 1])); else ps.SetMode(true);
      ps.Add(w, false, true);
      ps.Build(PR());
      if (!ps.IsDone()) throw new Error('el barrido no se puede calcular (¿perfil demasiado grande para la curvatura?)');
      ps.MakeSolid();
      aplicarResultado(ctx, o, { tipo: 'brep', forma: ps.Shape() });
    },
  },
  booleana: {
    nombre: 'Booleana', icono: '⊕', grupo: 'Combinar',
    ayuda: 'Une, resta o interseca cuerpos. Las herramientas desaparecen salvo que marques «Conservar».',
    nuevo: () => ({ operacion: 'restar', objetivo: '', herramientas: [], conservar: false }),
    campos: [
      { k: 'operacion', t: 'sel', et: 'Operación', op: [['unir', 'Unir'], ['restar', 'Restar'], ['intersecar', 'Intersecar']] },
      { k: 'objetivo', t: 'cuerpo', et: 'Cuerpo' },
      { k: 'herramientas', t: 'cuerpos', et: 'Herramientas' },
      { k: 'conservar', t: 'bool', et: 'Conservar las herramientas' },
    ],
    evaluar(o, ctx) {
      const a = cuerpo(ctx, o.objetivo);
      if (!(o.herramientas || []).length) throw new Error('elige al menos una herramienta');
      let r = a;
      for (const id of o.herramientas) {
        if (id === o.objetivo) continue;
        const b = cuerpo(ctx, id);
        r = combinar(o.operacion, r, b);
        if (!o.conservar) ctx.cuerpos.delete(id);
      }
      ctx.cuerpos.set(a.id, Object.assign({}, a, r, { id: a.id }));
    },
  },
  redondeo: {
    nombre: 'Redondeo', icono: '◜', grupo: 'Modificar', edita: 'aristas',
    ayuda: 'Redondea aristas de un sólido exacto. Pulsa «Elegir aristas» y pincha las aristas en la vista 3D.',
    nuevo: () => ({ cuerpo: '', radio: 3, todas: false, aristas: [] }),
    campos: [
      { k: 'cuerpo', t: 'cuerpo', et: 'Cuerpo' },
      { k: 'radio', t: 'num', et: 'Radio', u: 'mm', min: 0.01 },
      { k: 'todas', t: 'bool', et: 'Todas las aristas' },
      { k: 'aristas', t: 'aristas', et: 'Aristas', si: o => !o.todas },
    ],
    evaluar(o, ctx) { aristasOp(o, ctx, 'redondeo'); },
  },
  chaflan: {
    nombre: 'Chaflán', icono: '◸', grupo: 'Modificar', edita: 'aristas',
    ayuda: 'Corta en bisel aristas de un sólido exacto.',
    nuevo: () => ({ cuerpo: '', distancia: 2, todas: false, aristas: [] }),
    campos: [
      { k: 'cuerpo', t: 'cuerpo', et: 'Cuerpo' },
      { k: 'distancia', t: 'num', et: 'Distancia', u: 'mm', min: 0.01 },
      { k: 'todas', t: 'bool', et: 'Todas las aristas' },
      { k: 'aristas', t: 'aristas', et: 'Aristas', si: o => !o.todas },
    ],
    evaluar(o, ctx) { aristasOp(o, ctx, 'chaflan'); },
  },
  vaciado: {
    nombre: 'Vaciado (cáscara)', icono: '▢', grupo: 'Modificar', edita: 'caras',
    ayuda: 'Deja el sólido hueco con paredes del grosor indicado, quitando las caras elegidas (por ejemplo, la de arriba de un vaso).',
    nuevo: () => ({ cuerpo: '', grosor: 2, caras: [] }),
    campos: [
      { k: 'cuerpo', t: 'cuerpo', et: 'Cuerpo' },
      { k: 'grosor', t: 'num', et: 'Grosor de pared', u: 'mm', min: 0.01 },
      { k: 'caras', t: 'caras', et: 'Caras que se quitan' },
    ],
    evaluar(o, ctx) {
      const c = cuerpo(ctx, o.cuerpo);
      if (c.tipo !== 'brep') throw new Error('el vaciado solo funciona en sólidos exactos');
      if (!o.caras.length) throw new Error('elige al menos una cara para abrir');
      const oc = K.oc, lista = carasB(c.forma), cj = cajaB(c.forma), diag = cj.diag;
      const l = new oc.NCollection_List_TopoDS_Shape(); let n = 0;
      for (const g of o.caras) {
        const i = buscarCara(lista, g, diag * 0.08, cj);
        if (i >= 0) { l.Append(lista[i].cara); n++; } else ctx.aviso('Una cara elegida ya no existe');
      }
      if (!n) throw new Error('no se encuentran las caras elegidas');
      const t = new oc.BRepOffsetAPI_MakeThickSolid();
      t.MakeThickSolidByJoin(c.forma, l, -Math.abs(o.grosor), 1e-3);
      t.Build(PR());
      if (!t.IsDone()) throw new Error('el vaciado no se puede hacer con ese grosor');
      ctx.cuerpos.set(c.id, Object.assign({}, c, { forma: t.Shape() }));
    },
  },
  transformar: {
    nombre: 'Mover / girar / escalar', icono: '✥', grupo: 'Modificar', edita: 'mover',
    ayuda: 'Mueve, gira o escala un cuerpo (o una copia). El giro y la escala son respecto al centro indicado.',
    nuevo: () => ({ cuerpo: '', mover: [0, 0, 0], rotar: [0, 0, 0], escala: 1, centro: [0, 0, 0], copia: false, color: '' }),
    campos: [
      { k: 'cuerpo', t: 'cuerpo', et: 'Cuerpo' },
      v3campo('mover', 'Mover'), v3campo('rotar', 'Girar', '°'),
      { k: 'escala', t: 'num', et: 'Escala', u: '×', min: 0.0001, paso: 0.1 },
      v3campo('centro', 'Centro de giro'),
      { k: 'copia', t: 'bool', et: 'Hacer una copia (cuerpo nuevo)' },
    ],
    evaluar(o, ctx) {
      const c = cuerpo(ctx, o.cuerpo);
      const r = transformarCuerpo(c, o.mover, o.rotar, o.escala, o.centro);
      if (o.copia) ctx.cuerpos.set(o.id, Object.assign({}, r, { id: o.id, nombre: o.nombre, color: o.color || siguienteColor(ctx) }));
      else ctx.cuerpos.set(c.id, Object.assign({}, c, r, { id: c.id }));
    },
  },
  matriz: {
    nombre: 'Matriz (repetir)', icono: '⁂', grupo: 'Modificar',
    ayuda: 'Repite un cuerpo en línea o en círculo y lo une todo en un solo cuerpo.',
    nuevo: () => ({ cuerpo: '', modo: 'circular', n: 6, paso: [30, 0, 0], angulo: 360, eje: 'Z', centro: [0, 0, 0] }),
    campos: [
      { k: 'cuerpo', t: 'cuerpo', et: 'Cuerpo' },
      { k: 'modo', t: 'sel', et: 'Tipo', op: [['lineal', 'En línea'], ['circular', 'En círculo']] },
      { k: 'n', t: 'int', et: 'Número de piezas', min: 2, max: 200 },
      Object.assign(v3campo('paso', 'Separación'), { si: o => o.modo === 'lineal' }),
      { k: 'angulo', t: 'num', et: 'Ángulo total', u: '°', si: o => o.modo === 'circular' },
      { k: 'eje', t: 'sel', et: 'Eje', op: [['Z', 'Z'], ['Y', 'Y'], ['X', 'X']], si: o => o.modo === 'circular' },
      Object.assign(v3campo('centro', 'Centro'), { si: o => o.modo === 'circular' }),
    ],
    evaluar(o, ctx) {
      const c = cuerpo(ctx, o.cuerpo), n = clamp(o.n | 0, 2, 200);
      let r = { tipo: c.tipo, forma: c.forma, malla: c.malla };
      const lleno = Math.abs(Math.abs(o.angulo) - 360) < 1e-6;
      for (let i = 1; i < n; i++) {
        let t;
        if (o.modo === 'lineal') t = transformarCuerpo(c, v3.esc(o.paso, i), [0, 0, 0], 1, [0, 0, 0]);
        else {
          const a = o.angulo / (lleno ? n : n - 1) * i, rot = { X: [a, 0, 0], Y: [0, a, 0], Z: [0, 0, a] }[o.eje];
          t = transformarCuerpo(c, [0, 0, 0], rot, 1, o.centro);
        }
        r = combinar('unir', r, t);
      }
      ctx.cuerpos.set(c.id, Object.assign({}, c, r, { id: c.id }));
    },
  },
  simetria: {
    nombre: 'Simetría', icono: '⇋', grupo: 'Modificar',
    ayuda: 'Refleja un cuerpo respecto a un plano que pasa por el origen y lo une con el original (o crea una copia reflejada).',
    nuevo: () => ({ cuerpo: '', plano: 'YZ', unir: true, color: '' }),
    campos: [
      { k: 'cuerpo', t: 'cuerpo', et: 'Cuerpo' },
      { k: 'plano', t: 'sel', et: 'Plano de simetría', op: [['YZ', 'YZ (refleja la X)'], ['XZ', 'XZ (refleja la Y)'], ['XY', 'XY (refleja la Z)']] },
      { k: 'unir', t: 'bool', et: 'Unir con el original' },
    ],
    evaluar(o, ctx) {
      const c = cuerpo(ctx, o.cuerpo), nrm = { YZ: [1, 0, 0], XZ: [0, 1, 0], XY: [0, 0, 1] }[o.plano];
      let m;
      if (c.tipo === 'brep') {
        const t = new K.oc.gp_Trsf(); t.SetMirror(new K.oc.gp_Ax2(gpP([0, 0, 0]), gpD(nrm)));
        m = { tipo: 'brep', forma: transformarB(c.forma, t) };
      } else m = { tipo: 'malla', malla: invertirM(transformarM(c.malla, p => p.map((v, i) => nrm[i] ? -v : v))) };
      if (o.unir) ctx.cuerpos.set(c.id, Object.assign({}, c, combinar('unir', c, m), { id: c.id }));
      else ctx.cuerpos.set(o.id, Object.assign({}, m, { id: o.id, nombre: o.nombre, color: o.color || c.color }));
    },
  },
  jaula: {
    nombre: 'Malla de subdivisión', icono: '◈', grupo: 'Orgánico', edita: 'jaula',
    ayuda: 'Una jaula de pocos puntos que se suaviza (Catmull-Clark). Arrastra los vértices de la jaula para modelar formas orgánicas.',
    nuevo: () => ({ base: 'caja', ancho: 60, fondo: 40, alto: 40, radio: 30, radio2: 10, sx: 2, sy: 2, sz: 2, lados: 8, niveles: 2, simetria: true, mov: {}, extrusiones: [], pos: [0, 0, 20], op: 'nuevo', objetivo: '', color: '' }),
    campos: [
      { k: 'base', t: 'selimg', img: 'jaula', et: 'Forma de partida', op: [['caja', 'Caja'], ['esfera', 'Esfera (caja redondeada)'], ['cilindro', 'Cilindro'], ['toro', 'Toro (rosco)'], ['plano', 'Plano (lámina)']] },
      { k: 'ancho', t: 'num', et: 'Ancho (X)', u: 'mm', min: 0.1, si: o => o.base === 'caja' || o.base === 'plano' },
      { k: 'fondo', t: 'num', et: 'Fondo (Y)', u: 'mm', min: 0.1, si: o => o.base === 'caja' || o.base === 'plano' },
      { k: 'alto', t: 'num', et: 'Alto (Z)', u: 'mm', min: 0.1, si: o => o.base === 'caja' || o.base === 'cilindro' },
      { k: 'radio', t: 'num', et: o => o.base === 'toro' ? 'Radio mayor' : 'Radio', u: 'mm', min: 0.1, si: o => ['esfera', 'cilindro', 'toro'].includes(o.base) },
      { k: 'radio2', t: 'num', et: 'Radio del tubo', u: 'mm', min: 0.1, si: o => o.base === 'toro' },
      { k: 'sx', t: 'int', et: 'Divisiones en X', min: 1, max: 12, si: o => ['caja', 'esfera', 'plano'].includes(o.base) },
      { k: 'sy', t: 'int', et: 'Divisiones en Y', min: 1, max: 12, si: o => ['caja', 'esfera', 'plano'].includes(o.base) },
      { k: 'sz', t: 'int', et: o => o.base === 'toro' ? 'Divisiones del tubo' : 'Divisiones en Z', min: o => o.base === 'toro' ? 3 : 1, max: 12, si: o => o.base !== 'plano' },
      { k: 'lados', t: 'int', et: 'Lados alrededor', min: 3, max: 32, si: o => o.base === 'cilindro' || o.base === 'toro' },
      { k: 'niveles', t: 'int', et: 'Suavizado (niveles)', min: 0, max: 4 },
      { k: 'simetria', t: 'bool', et: 'Simetría izquierda-derecha (X)', ayuda: 'Al mover un vértice se mueve también su simétrico' },
      v3campo('pos', 'Posición'),
      { k: 'reiniciar', t: 'accion', et: 'Deshacer los movimientos y extrusiones de la jaula', fn: 'reiniciarJaula' },
      ...CAMPOS_OP,
    ],
    evaluar(o, ctx) {
      const j = jaulaMovida(o);
      if (o.base === 'plano') ctx.aviso('El plano es una lámina abierta: no sirve para booleanas ni para imprimir sin darle grosor');
      let V = j.V, F = j.F;
      for (let i = 0; i < clamp(o.niveles | 0, 0, 4); i++) ({ V, F } = catmullClark(V, F));
      const m = triangularCaras(V, F);
      const guia = { tipo: 'jaula', V: j.V, aristas: aristasJaula(j.F) };
      if (o.base === 'plano') { aplicarSuperficie(ctx, o, null, m); return { guia }; }
      aplicarResultado(ctx, o, { tipo: 'malla', malla: m });
      return { guia };
    },
  },
  sdf: {
    nombre: 'Forma implícita (SDF)', icono: '☁', grupo: 'Orgánico', edita: 'sdf',
    ayuda: 'Esferas, cápsulas, cajas, toros y cilindros que se funden entre sí con uniones suaves (como plastilina). Cada elemento suma, resta o interseca.',
    nuevo: () => ({ elementos: [
      { tipo: 'esfera', c: [0, 0, 30], r: 25, op: 'unir', suave: 0 },
      { tipo: 'esfera', c: [28, 0, 42], r: 16, op: 'unir', suave: 12 },
      { tipo: 'capsula', c: [-10, 0, 10], c2: [-35, 0, 0], r: 8, r2: 4, op: 'unir', suave: 8 },
    ], detalle: 1.5, op: 'nuevo', objetivo: '', color: '' }),
    campos: [
      { k: 'elementos', t: 'elementos', et: 'Elementos' },
      { k: 'detalle', t: 'num', et: 'Tamaño de la malla', u: 'mm', min: 0.1, ayuda: 'Más pequeño = más detalle pero más lento' },
      ...CAMPOS_OP,
    ],
    evaluar(o, ctx) {
      const m = mallaSdf(o.elementos, o.detalle);
      aplicarResultado(ctx, o, { tipo: 'malla', malla: m });
      return { guia: { tipo: 'sdf', elementos: o.elementos } };
    },
  },
  deformar: {
    nombre: 'Deformar', icono: '〽', grupo: 'Orgánico',
    ayuda: 'Tuerce, afila, dobla, ondula o infla un cuerpo. El resultado pasa a ser una malla.',
    nuevo: () => ({ cuerpo: '', deformacion: 'torcer', eje: 'Z', cantidad: 90, onda: 40, detalle: 2 }),
    campos: [
      { k: 'cuerpo', t: 'cuerpo', et: 'Cuerpo' },
      { k: 'deformacion', t: 'sel', et: 'Deformación', op: [['torcer', 'Torcer'], ['afilar', 'Afilar (escala a lo largo)'], ['doblar', 'Doblar'], ['ondular', 'Ondular'], ['inflar', 'Inflar']] },
      { k: 'eje', t: 'sel', et: 'Eje', op: [['Z', 'Z'], ['X', 'X'], ['Y', 'Y']] },
      { k: 'cantidad', t: 'num', et: o => ({ torcer: 'Ángulo total', afilar: 'Escala al final', doblar: 'Ángulo de doblado', ondular: 'Amplitud', inflar: 'Inflado' })[o.deformacion], u: o => ({ torcer: '°', afilar: '%', doblar: '°', ondular: 'mm', inflar: '%' })[o.deformacion] },
      { k: 'onda', t: 'num', et: 'Longitud de onda', u: 'mm', min: 1, si: o => o.deformacion === 'ondular' },
      { k: 'detalle', t: 'num', et: 'Tamaño de la malla', u: 'mm', min: 0.1, ayuda: 'Se divide la malla en triángulos de este tamaño para que la deformación sea suave' },
    ],
    evaluar(o, ctx) {
      const c = cuerpo(ctx, o.cuerpo);
      let m = mallaCuerpo(c, true);
      const cj = cajaPos(m.pos);
      const l = Math.max(o.detalle || 2, cj.diag / 160);
      try { m = refinarM(m, l); } catch (e) { ctx.aviso('No se ha podido refinar la malla'); }
      m = deformarM(m, o);
      ctx.cuerpos.set(c.id, Object.assign({}, c, { tipo: 'malla', malla: m, forma: null }));
    },
  },
  suavizar: {
    nombre: 'Suavizar malla', icono: '◍', grupo: 'Orgánico',
    ayuda: 'Redondea un cuerpo convirtiéndolo en una malla suave. Las aristas más vivas que el ángulo se mantienen.',
    nuevo: () => ({ cuerpo: '', niveles: 2, angulo: 70 }),
    campos: [
      { k: 'cuerpo', t: 'cuerpo', et: 'Cuerpo' },
      { k: 'niveles', t: 'int', et: 'Niveles', min: 1, max: 4 },
      { k: 'angulo', t: 'num', et: 'Ángulo de arista viva', u: '°', min: 0, max: 180 },
    ],
    evaluar(o, ctx) {
      const c = cuerpo(ctx, o.cuerpo);
      ctx.cuerpos.set(c.id, Object.assign({}, c, { tipo: 'malla', malla: suavizarM(mallaCuerpo(c), o.niveles, o.angulo), forma: null }));
    },
  },
  importar: {
    nombre: 'Importar STEP / STL', icono: '⤓', grupo: 'Sólidos',
    ayuda: 'Trae un sólido STEP (exacto) o una malla STL de otro programa. Se guarda dentro del proyecto.',
    nuevo: () => ({ formato: '', archivo: '', datos: '', pos: [0, 0, 0], rot: [0, 0, 0], escala: 1, op: 'nuevo', objetivo: '', color: '' }),
    campos: [
      { k: 'archivo', t: 'accion', et: o => o.archivo ? 'Cambiar archivo (' + o.archivo + ')' : 'Elegir archivo STEP o STL…', fn: 'importarArchivo' },
      v3campo('pos', 'Posición'), v3campo('rot', 'Giro', '°'),
      { k: 'escala', t: 'num', et: 'Escala', u: '×', min: 0.0001, paso: 0.1 },
      ...CAMPOS_OP,
    ],
    evaluar(o, ctx) {
      if (!o.datos) throw new Error('elige un archivo');
      let c;
      if (o.formato === 'step') c = { tipo: 'brep', forma: importarSTEPB(o.datos) };
      else c = { tipo: 'malla', malla: leerSTL(base64ABytes(o.datos).buffer) };
      c = transformarCuerpo(c, o.pos, o.rot, o.escala, [0, 0, 0]);
      aplicarResultado(ctx, o, c);
    },
  },
};
const GRUPOS = ['Curvas', 'Sólidos', 'Combinar', 'Modificar', 'Orgánico'];

/* ----- ayudas de evaluación ----- */
function aristas3d(c) {
  const pts = c.pts, cer = !!c.cerrada && pts.length > 2;
  if (pts.length < 2) throw new Error('la curva necesita al menos 2 puntos');
  if (c.tipo === 'polilinea') { const e = []; for (let i = 0; i < pts.length - 1; i++) e.push(aristaRecta(pts[i], pts[i + 1])); if (cer) e.push(aristaRecta(pts[pts.length - 1], pts[0])); return e; }
  if (c.tipo === 'nurbs') return [aristaNurbs(pts, c.pesos, c.grado, cer)];
  return [aristaSpline(pts, cer)];
}
function trsfAlinear(o, n, p, t) {
  const oc = K.oc, tr = new oc.gp_Trsf();
  const m1 = new oc.gp_Trsf(); m1.SetTranslation(gpV(v3.esc(o, -1))); tr.PreMultiply(m1);
  const eje = v3.cruz(n, t), s = v3.lon(eje), c = v3.dot(n, t);
  if (s > 1e-9) { const r = new oc.gp_Trsf(); r.SetRotation(new oc.gp_Ax1(gpP([0, 0, 0]), gpD(eje)), Math.atan2(s, c)); tr.PreMultiply(r); }
  else if (c < 0) { const r = new oc.gp_Trsf(); r.SetRotation(new oc.gp_Ax1(gpP([0, 0, 0]), gpD(Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), Math.PI); tr.PreMultiply(r); }
  const m2 = new oc.gp_Trsf(); m2.SetTranslation(gpV(p)); tr.PreMultiply(m2);
  return tr;
}
function datoBoceto(ctx, id) {
  const d = ctx.datos.get(id);
  if (!id) throw new Error('elige un boceto');
  if (!d || d.tipo !== 'boceto') throw new Error('el boceto no existe o está después en el historial');
  return d;
}
function datoTrayectoria(ctx, id) {
  if (!id) throw new Error('elige una trayectoria');
  const d = ctx.datos.get(id);
  if (!d) throw new Error('la trayectoria no existe o está después en el historial');
  if (d.tipo === 'curva3d') return d;
  const c = d.curvas[0];
  if (!c) throw new Error('el boceto de la trayectoria está vacío');
  const aristas = aristasCurva(c, d.fr), pts3 = [];
  aristas.forEach(e => pts3.push(...puntosArista(e, ctx.flecha)));
  return { alambre: alambreDeAristas(aristas), pts3 };
}
function cuerpo(ctx, id) {
  if (!id) throw new Error('elige un cuerpo');
  const c = ctx.cuerpos.get(id);
  if (!c) throw new Error('el cuerpo elegido ya no existe (¿se usó en una booleana anterior?)');
  return c;
}
function siguienteColor(ctx) { return COLORES[ctx.cuerpos.size % COLORES.length]; }
function combinar(tipo, a, b) {
  if (a.tipo === 'brep' && b.tipo === 'brep') return { tipo: 'brep', forma: booleanaB(tipo, a.forma, b.forma), malla: null };
  return { tipo: 'malla', malla: booleanaM(tipo, mallaCuerpo(a, true), mallaCuerpo(b, true)), forma: null };
}
function aplicarResultado(ctx, o, r) {
  if (o.op === 'nuevo' || !o.op) {
    ctx.cuerpos.set(o.id, { id: o.id, nombre: o.nombre, color: o.color || siguienteColor(ctx), tipo: r.tipo, forma: r.forma || null, malla: r.malla || null });
    return;
  }
  const t = cuerpo(ctx, o.objetivo);
  ctx.cuerpos.set(t.id, Object.assign({}, t, combinar(o.op, t, r), { id: t.id }));
}
// superficies abiertas (loft sin tapas, lámina de subdivisión): cuerpo que no admite booleanas
function aplicarSuperficie(ctx, o, forma, malla) {
  if (o.op && o.op !== 'nuevo') ctx.aviso('Una superficie abierta no se puede combinar: se crea como cuerpo nuevo');
  ctx.cuerpos.set(o.id, { id: o.id, nombre: o.nombre, color: o.color || siguienteColor(ctx), tipo: forma ? 'brep' : 'malla', forma: forma || null, malla: malla || null, abierta: true });
}
function transformarCuerpo(c, mover, rotar, escala, centro) {
  if (c.tipo === 'brep') return { tipo: 'brep', forma: transformarB(c.forma, trsfDe(mover, rotar, escala, centro)), malla: null };
  const ce = centro || [0, 0, 0], e = escala || 1;
  return { tipo: 'malla', forma: null, malla: transformarM(c.malla, p => v3.sum(v3.sum(rotarXYZ(v3.esc(v3.res(p, ce), e), rotar || [0, 0, 0]), ce), mover || [0, 0, 0])) };
}
function aristasOp(o, ctx, tipo) {
  const c = cuerpo(ctx, o.cuerpo);
  if (c.tipo !== 'brep') throw new Error('solo funciona en sólidos exactos (no en mallas)');
  const oc = K.oc, diag = cajaB(c.forma).diag;
  const lista = aristasB(c.forma, diag * 0.002);
  let sel;
  if (o.todas) sel = lista;
  else {
    if (!o.aristas.length) throw new Error('elige las aristas (botón «Elegir aristas»)');
    const b = buscarAristas(lista, o.aristas, Math.max(0.05, diag * 0.03), cajaB(c.forma));
    sel = b.aristas;
    if (b.perdidas.length) ctx.aviso(b.perdidas.length + ' arista(s) elegida(s) ya no existen tras los cambios');
    if (!sel.length) throw new Error('no se encuentra ninguna de las aristas elegidas');
  }
  const mk = tipo === 'redondeo' ? new oc.BRepFilletAPI_MakeFillet(c.forma, oc.ChFi3d_FilletShape.ChFi3d_Rational) : new oc.BRepFilletAPI_MakeChamfer(c.forma);
  sel.forEach(a => mk.Add(tipo === 'redondeo' ? o.radio : o.distancia, a.arista));
  mk.Build(PR());
  if (!mk.IsDone()) throw new Error((tipo === 'redondeo' ? 'el radio' : 'la distancia') + ' es demasiado grande para alguna arista');
  ctx.cuerpos.set(c.id, Object.assign({}, c, { forma: mk.Shape() }));
}
// jaula con sus extrusiones y los movimientos de vértices (los vértices nuevos se mueven al crearse)
function topologiaJaula(o, conMov) {
  const j = jaulaBase(o), mov = conMov ? (o.mov || {}) : {};
  let V = j.V.map(p => p.slice()), F = j.F;
  const aplicar = desde => { for (let i = desde; i < V.length; i++) { const d = mov[i]; if (d) V[i] = v3.sum(V[i], d); } };
  aplicar(0);
  for (const ex of (o.extrusiones || [])) { const n0 = V.length; ({ V, F } = extruirCaras(V, F, ex.caras || [], ex.dist || 0)); aplicar(n0); }
  return { V, F };
}
function jaulaMovida(o) {
  const t = topologiaJaula(o, true), r = topologiaJaula(o, false), pos = o.pos || [0, 0, 0];
  return { V: t.V.map(p => v3.sum(p, pos)), F: t.F, base: r.V };
}
// referencias de una operación a otras (para comprobar el orden del historial)
function refsDe(o) {
  const r = [];
  ['boceto', 'perfil', 'trayectoria', 'cuerpo'].forEach(k => o[k] && r.push(o[k]));
  if (o.plano && o.plano.base === 'CARA' && o.plano.cuerpo) r.push(o.plano.cuerpo);
  if (o.objetivo && (o.op ? o.op !== 'nuevo' : true)) r.push(o.objetivo);
  (o.bocetos || []).forEach(x => r.push(x));
  (o.herramientas || []).forEach(x => r.push(x));
  return r.filter(Boolean);
}

/* ----- boceto sobre una cara: el plano sigue a la cara aunque la pieza cambie ----- */
function alinearMarco(fr) {
  // eje u lo más parecido a X (o a Y si la cara mira hacia X); origen: el punto de la cara más cercano al origen
  let u = [1, 0, 0]; if (Math.abs(v3.dot(u, fr.n)) > 0.95) u = [0, 1, 0];
  u = v3.norm(v3.res(u, v3.esc(fr.n, v3.dot(u, fr.n))));
  const v = v3.cruz(fr.n, u), o = v3.res([0, 0, 0], v3.esc(fr.n, v3.dot(v3.res([0, 0, 0], fr.o), fr.n)));
  return { o, x: u, y: v, n: fr.n };
}
function resolverMarco(o, ctx) {
  const pl = o.plano;
  if (pl.base !== 'CARA') return marcoPlano(pl);
  let fr = null;
  const c = pl.cuerpo && ctx.cuerpos.get(pl.cuerpo);
  if (c && c.tipo === 'brep' && pl.cara) {
    const lista = carasB(c.forma), cj = cajaB(c.forma), i = buscarCara(lista, pl.cara, cj.diag * 0.08, cj);
    if (i >= 0) { const f = marcoCara(lista[i].cara); if (f) { fr = alinearMarco(f); pl.marco = { o: fr.o.map(v => +v.toFixed(5)), x: fr.x.map(v => +v.toFixed(7)), y: fr.y.map(v => +v.toFixed(7)), n: fr.n.map(v => +v.toFixed(7)) }; } }
  }
  if (!fr) {
    if (!pl.cuerpo) ctx.aviso('Elige la cara con «Elegir la cara en la vista»');
    else ctx.aviso('La cara de este boceto ya no se encuentra: se usa su última posición');
    fr = pl.marco ? clonar(pl.marco) : marcoPlano({ base: 'XY' });
  }
  if (pl.desfase) fr = Object.assign({}, fr, { o: v3.sum(fr.o, v3.esc(fr.n, pl.desfase)) });
  return fr;
}
function marcoBoceto(o) { const r = CACHE.res[o.id]; return (r && r.guia && r.guia.fr) || marcoPlano(o.plano.base === 'CARA' ? Object.assign({}, o.plano, { base: 'XY' }) : o.plano); }
