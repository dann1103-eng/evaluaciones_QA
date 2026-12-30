// Pestaña Revisión: el supervisor arma su checklist, lo recorre punto por punto y guarda el resultado con su nota.
const Revision = k => {
  const { $, esc, L, yo, admin, soloAdmin, opts, plural, fecha, store, toast, write, put, openDlg, dlg, main, db, areas, areaF, f, ambito, textoAmbito, fillFilters, without, bajar, activa } = k;
  const CADA = { 7: 'Cada semana', 15: 'Cada 15 días', mes: 'Cada mes', '': 'Sin fecha fija' };
  const MARCA = { si: ['Cumple', 'ok'], no: ['No cumple', 'rec'], na: ['No aplica', ''] };
  let listas = null, revs = null, falla = false, ocupado = false;
  // Lo que está a medias se guarda en el dispositivo: si se cierra la app en pleno recorrido, no se pierde.
  let rv = store.get('evq-rev'), lx = store.get('evq-lista'), modo = 'inicio';
  const gRev = () => store.set('evq-rev', rv), gLista = () => store.set('evq-lista', lx);
  const marcados = () => rv ? rv.items.filter(i => i.s).length : 0;
  const puedeLista = l => admin || l.area === yo.area, puedeRev = r => admin || Datos.esMia('revisiones', r.id) && r.area === yo.area;
  const enArea = x => !areaF() || x.area === areaF();
  const visRev = () => (revs || []).filter(r => enArea(r) && (f.period === 'todo' || r.date.startsWith(f.period))).sort(L.byDate);
  const hallazgos = r => [...r.items.filter(i => i.s === 'no').map(i => ({ t: i.q, o: i.obs, id: i.id })), ...r.extra.map(t => ({ t }))];
  const nota = n => `<span class="tag ${L.result(n)}"><b>${n}</b>de 100</span>`;
  const nuevoId = () => crypto.randomUUID().slice(0, 8);
  const poner = m => { modo = m; ver(); scrollTo(0, 0); };

  function ver() { modo === 'lista' && lx ? vLista() : modo === 'hacer' && rv ? vHacer() : modo === 'resumen' && rv ? vResumen() : vInicio(); }

  // ---------- Inicio: checklists y revisiones hechas ----------
  function vInicio() {
    modo = 'inicio';
    main.innerHTML = `<section class="glass"><div class="head"><div style="display:block"><h2>Checklists de revisión</h2><p class="soft">Lo que se revisa en cada recorrido por el centro comercial.</p></div><button class="go" data-a="rlnueva">Crear checklist</button></div>
      <div class="bar"><label>Área<select id="f-area"></select></label></div><div id="r-medias"></div><div id="r-listas"></div></section>
      <section class="glass"><div class="head"><h2>Revisiones hechas</h2></div><div class="bar"><label>Período<select id="f-period"></select></label><div class="acts"><button data-a="rexcel">Descargar en Excel</button></div></div><div id="r-hist"></div></section>`;
    refrescar();
  }
  function refrescar() {
    if (modo !== 'inicio' || !$('#r-listas')) return;
    fillFilters();
    $('#r-medias').innerHTML = (rv ? `<div class="hecho medias"><p><b>${rv.edit ? 'Estás corrigiendo' : 'Quedó a medias'}: ${esc(rv.name)}</b><br>${marcados()} de ${plural(rv.items.length, 'punto marcado', 'puntos marcados')}.</p><div class="acts"><button class="go" data-a="rseguir">Continuar</button><button data-a="rdescartar">Descartar</button></div></div>` : '')
      + (lx ? `<div class="hecho medias"><p><b>Checklist sin guardar: ${esc(lx.name || 'sin nombre')}</b><br>${plural(lx.items.length, 'punto', 'puntos')}.</p><div class="acts"><button class="go" data-a="rlseguir">Continuar</button><button data-a="rlcancelar">Descartar</button></div></div>` : '');
    if (falla) { $('#r-listas').innerHTML = '<p>No se pudieron abrir las revisiones. Revisá tu internet y volvé a abrir la app.</p>'; return; }
    if (!listas || !revs) { $('#r-listas').innerHTML = '<p>Cargando</p>'; return; }
    const ls = listas.filter(enArea).sort((a, b) => a.area.localeCompare(b.area, 'es') || a.name.localeCompare(b.name, 'es'));
    $('#r-listas').innerHTML = ls.map(l => {
      const ult = revs.filter(r => r.lista === l.id).sort(L.byDate)[0], t = ult && L.proxima(ult.date, l.cada), hoy = L.today();
      const est = !ult ? '<span class="tag none">Sin hacer</span>' : !t ? '' : t < hoy ? `<span class="tag rec">Atrasada, tocaba el ${fecha(t)}</span>` : t === hoy ? '<span class="tag ref">Toca hoy</span>' : `<span class="tag ok">Al día, toca el ${fecha(t)}</span>`;
      return `<div class="line rlista"><span><b>${esc(l.name)}</b><br><small>${esc([l.area, plural(l.items.length, 'punto', 'puntos'), CADA[l.cada]].filter(Boolean).join('. '))}.${ult ? ` Última: ${fecha(ult.date)}, nota ${ult.nota}.` : ''}</small>${est ? `<br>${est}` : ''}</span><div class="acts"><button class="go" data-a="rempezar" data-id="${esc(l.id)}">Empezar</button>${puedeLista(l) ? `<button data-a="rleditar" data-id="${esc(l.id)}">Editar</button>` : ''}</div></div>`;
    }).join('') || `<div class="empty"><h3>Todavía no hay checklists${areaF() ? ` de ${esc(areaF())}` : ''}</h3><p>Creá uno con las cosas que se revisan en el recorrido. Después solo se abre y se marca punto por punto.</p></div>`;
    const v = visRev(), abiertos = [...document.querySelectorAll('#r-hist details[open]')].map(d => d.dataset.k);
    $('#r-hist').innerHTML = (v.length ? `<p class="soft">${ambito()}. ${plural(v.length, 'revisión', 'revisiones')}, nota promedio ${Math.round(v.reduce((s, r) => s + r.nota, 0) / v.length)}.</p>` : '') + v.map(r => {
      const h = hallazgos(r);
      return `<details data-k="${esc(r.id)}" ${abiertos.includes(r.id) ? 'open' : ''}><summary><div class="m"><b>${esc(r.name)}</b>${nota(r.nota)}<small>${esc([fecha(r.date), r.area, 'revisó ' + r.revisor, plural(h.length, 'hallazgo', 'hallazgos')].join(', '))}.</small></div></summary>
        <div class="names"><ul>${listaH(h) || '<li>Sin hallazgos.</li>'}</ul><div class="acts"><button class="txt" data-a="rcompleta" data-id="${esc(r.id)}">Ver completa</button>${puedeRev(r) ? `<button class="txt" data-a="rcorregir" data-id="${esc(r.id)}">Corregir</button>` : ''}${soloAdmin(`<button class="txt" data-a="rborrar" data-id="${esc(r.id)}">Borrar</button>`)}</div></div></details>`;
    }).join('') || '<p>Todavía no hay revisiones en este período.</p>';
  }
  const listaH = h => h.map(x => `<li><span><b>${esc(x.t)}</b>${x.o ? `<br><small>${esc(x.o)}</small>` : ''}</span></li>`).join('');

  // ---------- Crear o editar un checklist ----------
  function vLista() {
    const zonas = [...new Set([...areas(), ...(lx.area ? [lx.area] : [])])], l = lx.id && listas?.find(l => l.id === lx.id);
    main.innerHTML = `<section class="glass narrow"><h2 tabindex="-1">${lx.id ? 'Editar checklist' : 'Crear checklist'}</h2>
      <label>Nombre<input id="rl-name" maxlength="120" value="${esc(lx.name)}" placeholder="Por ejemplo: Recorrido de baños" autocomplete="off"></label>
      <div class="bar">${admin ? `<label>Área<select id="rl-area">${opts([['', 'Elegí un área'], ...zonas], lx.area)}</select></label>` : ''}<label>Cada cuánto se hace<select id="rl-cada">${opts([['7', CADA[7]], ['15', CADA[15]], ['mes', CADA.mes], ['', CADA['']]], lx.cada)}</select></label></div>
      <div><h3>Qué se va a revisar</h3><p class="soft">El criterio es opcional: dice cómo tiene que estar ese punto para que cumpla.</p></div>
      <ol id="rl-items"></ol>
      <label>Agregar puntos<textarea id="rl-mas" placeholder="Escribí uno, o pegá varios: uno por renglón">${esc(lx.mas)}</textarea></label>
      <div><button data-a="rlmas">Agregar a la lista</button></div>
      <p class="err" id="rl-err" role="alert" hidden></p>
      <div class="foot"><button class="go big" data-a="rlguardar">Guardar checklist</button><button data-a="rlcancelar">Cancelar</button>${l && (admin || Datos.esMia('listas', l.id)) ? `<button class="txt" data-a="rlborrar">Eliminar checklist</button>` : ''}</div></section>`;
    pItems();
  }
  function pItems() {
    $('#rl-items').innerHTML = lx.items.map((i, n) => `<li class="punto"><b>${n + 1}</b><div><input data-rq="${n}" maxlength="300" value="${esc(i.q)}" aria-label="Punto ${n + 1}" placeholder="Qué se revisa" autocomplete="off"><input data-rc="${n}" maxlength="500" value="${esc(i.c)}" aria-label="Criterio del punto ${n + 1}" placeholder="Criterio (opcional)" autocomplete="off">
      <div class="acts"><button class="txt" data-a="rlsube" data-n="${n}" ${n ? '' : 'disabled'}>Subir</button><button class="txt" data-a="rlbaja" data-n="${n}" ${n < lx.items.length - 1 ? '' : 'disabled'}>Bajar</button><button class="txt" data-a="rlquita" data-n="${n}">Quitar</button></div></div></li>`).join('') || '<li class="soft">Todavía no hay puntos.</li>';
  }
  function sumar() {
    const l = lx.mas.split('\n').map(t => t.replace(/^\s*(?:[-•*·]|\d+[.)])\s+/, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
    l.forEach(q => lx.items.push({ id: nuevoId(), q: q.slice(0, 300), c: '' })); lx.mas = ''; gLista(); return l.length;
  }
  const mover = (n, d) => { const [i] = lx.items.splice(n, 1); lx.items.splice(n + d, 0, i); gLista(); pItems(); $(`[data-a="${d < 0 ? 'rlsube' : 'rlbaja'}"][data-n="${n + d}"]`)?.focus(); };

  // ---------- Hacer la revisión ----------
  const tarjeta = (i, n) => `<div class="meta"><span>Punto ${n + 1} de ${rv.items.length}</span></div><h3>${esc(i.q)}</h3>${i.c ? `<p class="soft">${esc(i.c)}</p>` : ''}
    <div class="ans marcas" role="group" aria-label="${esc(i.q)}">${[['si', 'y'], ['no', 'n'], ['na', 'x']].map(([v, c]) => `<button class="${c}" data-a="rmarca" data-n="${n}" data-v="${v}" aria-pressed="${i.s === v}"><b>${MARCA[v][0]}</b></button>`).join('')}</div>
    ${i.s === 'no' || i.obs || i.abre ? `<label>Observación<textarea data-ro="${n}" maxlength="1000" placeholder="${i.s === 'no' ? 'Qué encontraste y dónde' : 'Opcional'}">${esc(i.obs)}</textarea></label>` : `<div><button class="txt" data-a="robs" data-n="${n}">Agregar observación</button></div>`}`;
  function vHacer() {
    main.innerHTML = `<section class="glass narrow"><div><h2 tabindex="-1">${esc(rv.name)}</h2><p class="soft">${esc(rv.area)}. Marcá cada punto mientras hacés el recorrido. Lo que marcás queda guardado en este dispositivo.</p></div>
      <label>Fecha de la revisión<input id="rv-date" type="date" max="${L.today()}" value="${esc(rv.date)}"></label>
      <div class="avance" id="rv-av" role="status"></div><ol id="rv-items">${rv.items.map((i, n) => `<li class="q" id="rp-${n}">${tarjeta(i, n)}</li>`).join('')}</ol>
      <div class="foot"><button class="go big" data-a="rresumen">Ver resumen</button><button data-a="rsalir">Seguir después</button></div></section>`;
    avance();
  }
  function avance() { const m = marcados(), t = rv.items.length; $('#rv-av').innerHTML = `<b>${m} de ${t}</b><span><i style="width:${m / t * 100}%"></i></span>`; }
  function irA(n) { if (modo !== 'hacer') poner('hacer'); const li = $('#rp-' + n); li?.scrollIntoView({ block: 'center' }); li?.querySelector('button')?.focus({ preventScroll: true }); }

  // ---------- Resumen ----------
  function vResumen() {
    const c = L.cuenta(rv.items), h = hallazgos(rv), obs = rv.items.filter(i => i.s && i.s !== 'no' && i.obs.trim());
    main.innerHTML = `<section class="glass narrow"><div><h2 tabindex="-1">Resumen de la revisión</h2><p class="soft">${esc(rv.name)}, ${esc(rv.area)}, ${fecha(rv.date)}.</p></div>
      ${c.faltan ? `<div class="alert"><p>${c.faltan === 1 ? 'Falta 1 punto' : `Faltan ${c.faltan} puntos`} por marcar. Si alguno no se pudo revisar, marcalo como «No aplica».</p></div><div><button data-a="rfalta">Ir al que falta</button></div>` : ''}
      ${c.nota == null ? '<p>La nota sale cuando haya al menos un punto que cumple o no cumple.</p>' : `<div class="score ${L.result(c.nota)}"><div class="ring" style="--p:${c.nota}"><b>${c.nota}</b></div><div><h3>${c.si} de ${plural(c.si + c.no, 'punto cumple', 'puntos cumplen')}</h3><p class="soft">La nota es el porcentaje que cumple. Los que no aplican no cuentan.</p></div></div>`}
      <div class="totales">${[['Cumplen', c.si], ['No cumplen', c.no], ['No aplican', c.na], ['Hallazgos', h.length]].map(([t, n]) => `<div><b>${n}</b><span>${t}</span></div>`).join('')}</div>
      <div><h3>Hallazgos</h3><p class="soft">Los puntos que no cumplen entran solos. Podés agregar otros que viste en el recorrido: se cuentan, pero no bajan la nota.</p></div>
      <ul class="hallazgos">${rv.items.map((i, n) => i.s === 'no' ? `<li class="line"><span><b>${esc(i.q)}</b>${i.obs ? `<br><small>${esc(i.obs)}</small>` : ''}</span><button class="txt" data-a="rver" data-n="${n}">Cambiar</button></li>` : '').join('')}${rv.extra.map((t, n) => `<li class="line"><span><b>${esc(t)}</b><br><small>Fuera de la lista</small></span><button class="txt" data-a="rhquita" data-n="${n}">Quitar</button></li>`).join('')}${h.length ? '' : '<li class="line">Sin hallazgos.</li>'}</ul>
      <label>Otro hallazgo<textarea id="rv-h" maxlength="1000" placeholder="Algo que viste y no está en la lista">${esc(rv.h)}</textarea></label><div><button data-a="rhmas">Agregar hallazgo</button></div>
      ${obs.length ? `<div><h3>Otras observaciones</h3><ul>${obs.map(i => `<li class="line"><span><b>${esc(i.q)}</b> (${MARCA[i.s][0].toLowerCase()})<br><small>${esc(i.obs)}</small></span></li>`).join('')}</ul></div>` : ''}
      <p class="err" id="rv-err" role="alert" hidden></p>
      <div class="foot"><button class="go big" data-a="rguardar" ${c.faltan || c.nota == null ? 'disabled' : ''}>${rv.edit ? 'Guardar cambios' : 'Guardar revisión'}</button><button data-a="rvolver">Volver a la lista</button><button class="txt" data-a="rdescartar">Descartar</button></div></section>`;
  }
  const masH = () => { const t = rv.h.replace(/\s+/g, ' ').trim(); rv.h = ''; if (t) rv.extra.push(t); gRev(); return !!t; };
  const libre = que => { if (!rv) return true; toast(`Primero terminá o descartá la revisión «${rv.name}».`); return que; };

  function excel() {
    const v = visRev().reverse(); if (!v.length) return toast('No hay revisiones en este período.');
    const c = v.map(r => L.cuenta(r.items)), col = n => ({ v: n, color: L.result(n) });
    bajar(`revisiones-${f.period}`, [{
      nombre: 'Revisiones', titulo: 'Revisiones por checklist', detalle: `${textoAmbito()}. ${plural(v.length, 'revisión', 'revisiones')}`,
      cols: [{ t: 'Checklist', w: 34 }, { t: 'Fecha', w: 13, tipo: 'fecha' }, { t: 'Área', w: 20 }, { t: 'Revisó', w: 28 }, { t: 'Nota', w: 10, tipo: 'centro' }, { t: 'Cumplen', w: 12, tipo: 'centro' }, { t: 'No cumplen', w: 12, tipo: 'centro' }, { t: 'No aplican', w: 12, tipo: 'centro' }, { t: 'Hallazgos', w: 12, tipo: 'centro' }],
      filas: v.map((r, i) => [r.name, r.date, r.area, r.revisor, col(r.nota), c[i].si, c[i].no, c[i].na, hallazgos(r).length]),
    }, {
      nombre: 'Hallazgos', titulo: 'Hallazgos', detalle: textoAmbito(),
      cols: [{ t: 'Hallazgo', w: 50 }, { t: 'Observación', w: 50 }, { t: 'Checklist', w: 32 }, { t: 'Fecha', w: 13, tipo: 'fecha' }, { t: 'Área', w: 20 }, { t: 'Revisó', w: 28 }],
      filas: v.flatMap(r => hallazgos(r).map(h => [h.t, h.o || (h.id ? '' : 'Fuera de la lista'), r.name, r.date, r.area, r.revisor])),
    }, {
      nombre: 'Punto por punto', titulo: 'Punto por punto', detalle: textoAmbito(),
      cols: [{ t: 'Qué se revisó', w: 46 }, { t: 'Criterio', w: 40 }, { t: 'Resultado', w: 14, tipo: 'centro' }, { t: 'Observación', w: 46 }, { t: 'Checklist', w: 32 }, { t: 'Fecha', w: 13, tipo: 'fecha' }, { t: 'Área', w: 20 }, { t: 'Revisó', w: 28 }],
      filas: v.flatMap(r => r.items.map(i => [i.q, i.c, i.s === 'na' ? MARCA.na[0] : { v: MARCA[i.s][0], color: MARCA[i.s][1] }, i.obs, r.name, r.date, r.area, r.revisor])),
    }]);
  }
  const una = async (b, fn) => { if (ocupado) return; ocupado = true; const t = b?.textContent; if (b) { b.disabled = true; b.textContent = 'Guardando…'; } try { return await fn(); } finally { ocupado = false; if (b?.isConnected) { b.disabled = false; b.textContent = t; } } };

  const acts = {
    rlnueva() { if (lx) { toast('Ya hay un checklist sin guardar. Seguí con ese o descartalo.'); return; } lx = { id: '', name: '', area: areaF() || '', cada: '15', items: [], mas: '' }; gLista(); poner('lista'); },
    rlseguir: () => poner('lista'),
    rleditar(d) { const l = listas.find(l => l.id === d.id); if (!l) return; if (lx && lx.id !== l.id) return toast('Ya hay un checklist sin guardar. Seguí con ese o descartalo.'); lx ||= { ...structuredClone(l), mas: '' }; gLista(); poner('lista'); },
    rlmas() { if (!sumar()) return $('#rl-mas').focus(); $('#rl-mas').value = ''; pItems(); $('#rl-mas').focus(); },
    rlsube: d => mover(+d.n, -1), rlbaja: d => mover(+d.n, 1),
    rlquita(d) { const n = +d.n, [i] = lx.items.splice(n, 1), cur = lx; gLista(); pItems(); toast('Punto quitado.', () => { if (lx !== cur) return; lx.items.splice(n, 0, i); gLista(); if (activa() && modo === 'lista') pItems(); }); },
    rlcancelar() { const old = lx; lx = null; gLista(); poner('inicio'); toast(old.id ? 'Cambios descartados.' : 'Checklist descartado.', () => { if (lx) return; lx = old; gLista(); if (activa()) poner('lista'); }); },
    rlguardar() {
      const er = $('#rl-err'), mal = t => { er.textContent = t; er.hidden = false; };
      er.hidden = true; if (sumar()) { $('#rl-mas').value = ''; pItems(); }
      const items = lx.items.map(i => ({ id: i.id, q: i.q.trim(), c: i.c.trim() })), name = lx.name.replace(/\s+/g, ' ').trim();
      if (!name) return mal('Escribí el nombre del checklist.');
      if (!lx.area) return mal('Elegí el área.');
      if (!items.length) return mal('Agregá al menos un punto para revisar.');
      if (items.some(i => !i.q)) return mal('Hay un punto vacío. Escribilo o quitalo.');
      const cur = lx, id = lx.id || (lx.nuevo ||= db.collection('listas').doc().id); gLista();
      return una($('[data-a=rlguardar]'), async () => {
        if (!await write(() => put('listas/' + id, { name, area: cur.area, cada: cur.cada, items, at: cur.at || Date.now() }), 'Checklist guardado.')) return;
        if (lx === cur) { lx = null; gLista(); if (activa()) poner('inicio'); }
      });
    },
    rlborrar() { openDlg(`<h2>¿Eliminar este checklist?</h2><p><b>${esc(lx.name)}</b></p><p class="alert">Se elimina para todos los usuarios y no se puede recuperar. Las revisiones ya hechas se conservan.</p><div class="acts"><button class="go mal" data-a="rlborrar2">Sí, eliminarlo</button><button data-a="close">Cancelar</button></div>`); },
    rlborrar2: () => una($('[data-a=rlborrar2]'), async () => { if (!await write(() => db.doc('listas/' + lx.id).delete(), 'Checklist eliminado.')) return; lx = null; gLista(); dlg.close(); poner('inicio'); }),

    rempezar(d) {
      const l = listas.find(l => l.id === d.id); if (!l) return;
      if (rv && !rv.edit && rv.lista === l.id) return poner('hacer');
      if (!libre()) return;
      rv = { lista: l.id, name: l.name, area: l.area, date: L.today(), items: l.items.map(i => ({ ...i, s: null, obs: '' })), extra: [], h: '', edit: '' }; gRev(); poner('hacer');
    },
    rseguir: () => poner(marcados() === rv.items.length ? 'resumen' : 'hacer'), rsalir: () => poner('inicio'), rvolver: () => poner('hacer'),
    rdescartar() { const old = rv; rv = null; gRev(); poner('inicio'); toast(old.edit ? 'Cambios descartados.' : 'Revisión descartada.', () => { if (rv) return; rv = old; gRev(); if (activa()) poner('hacer'); }); },
    rmarca(d) { const i = rv.items[d.n]; i.s = i.s === d.v ? null : d.v; gRev(); $('#rp-' + d.n).innerHTML = tarjeta(i, +d.n); avance(); $(`#rp-${d.n} [data-v="${d.v}"]`).focus({ preventScroll: true }); },
    robs(d) { rv.items[d.n].abre = 1; $('#rp-' + d.n).innerHTML = tarjeta(rv.items[d.n], +d.n); $(`[data-ro="${d.n}"]`).focus(); },
    rresumen() { if (!rv.date || rv.date > L.today()) { $('#rv-date').focus(); return toast('Revisá la fecha: no puede ir vacía ni ser futura.'); } poner('resumen'); },
    rfalta: () => irA(rv.items.findIndex(i => !i.s)), rver: d => irA(+d.n),
    rhmas() { if (!masH()) return $('#rv-h').focus(); const y = scrollY; vResumen(); scrollTo(0, y); $('#rv-h').focus({ preventScroll: true }); },
    rhquita(d) { rv.extra.splice(+d.n, 1); gRev(); const y = scrollY; vResumen(); scrollTo(0, y); },
    rguardar() {
      masH();
      const cur = rv, old = rv.edit && revs?.find(r => r.id === rv.edit), c = L.cuenta(rv.items), id = rv.edit || (rv.nuevo ||= db.collection('revisiones').doc().id); gRev();
      const doc = { lista: rv.lista, name: rv.name, area: rv.area, date: rv.date, revisor: old?.revisor || yo.nombre, nota: c.nota, items: rv.items.map(({ id, q, c, s, obs }) => ({ id, q, c, s, obs: obs.trim() })), extra: rv.extra, at: old?.at || Date.now() };
      const n = hallazgos(doc).length;
      return una($('[data-a=rguardar]'), async () => {
        if (!await write(() => put('revisiones/' + id, doc), `Revisión guardada. Nota ${c.nota}, ${plural(n, 'hallazgo', 'hallazgos')}.`)) return;
        if (rv === cur) { rv = null; gRev(); if (f.period !== 'todo') f.period = doc.date.slice(0, 7); if (activa()) poner('inicio'); }
      });
    },
    rcorregir(d) { const r = revs.find(r => r.id === d.id); if (!r || !libre()) return; dlg.close(); rv = { ...structuredClone(without(r)), h: '', edit: r.id }; gRev(); poner('hacer'); },
    rborrar(d) { const r = revs.find(r => r.id === d.id); if (r) write(() => db.doc('revisiones/' + r.id).delete(), 'Revisión borrada.', () => write(() => db.doc('revisiones/' + r.id).set(without(r)), 'Revisión recuperada.')); },
    rcompleta(d) {
      const r = revs.find(r => r.id === d.id); if (!r) return; const c = L.cuenta(r.items);
      openDlg(`<h2>${esc(r.name)}</h2><p class="soft">${esc([r.area, fecha(r.date), 'revisó ' + r.revisor].join(', '))}.</p><div class="acts">${nota(r.nota)}<span class="tag">${c.si} cumplen</span><span class="tag">${c.no} no cumplen</span>${c.na ? `<span class="tag">${c.na} no aplican</span>` : ''}</div>
        <ol>${r.items.map((i, n) => `<li class="line"><span><b>${n + 1}. ${esc(i.q)}</b>${i.obs ? `<br><small>${esc(i.obs)}</small>` : ''}</span><span class="tag ${MARCA[i.s][1]}" style="flex:none">${MARCA[i.s][0]}</span></li>`).join('')}</ol>
        ${r.extra.length ? `<div><h3>Hallazgos fuera de la lista</h3><ul>${r.extra.map(t => `<li class="line">${esc(t)}</li>`).join('')}</ul></div>` : ''}<div class="acts"><button data-a="close">Cerrar</button></div>`);
    },
    rexcel: excel,
  };
  function input(t) {
    const v = t.value;
    if (lx && modo === 'lista') {
      if (t.id === 'rl-name') lx.name = v; else if (t.id === 'rl-area') lx.area = v; else if (t.id === 'rl-cada') lx.cada = v; else if (t.id === 'rl-mas') lx.mas = v; else if (t.dataset.rq) lx.items[t.dataset.rq].q = v; else if (t.dataset.rc) lx.items[t.dataset.rc].c = v; else return false;
      gLista(); return true;
    }
    if (rv && modo !== 'inicio') { if (t.id === 'rv-date') rv.date = v; else if (t.id === 'rv-h') rv.h = v; else if (t.dataset.ro) rv.items[t.dataset.ro].obs = v; else return false; gRev(); return true; }
    return false;
  }
  function conectar(confirmar) {
    const sub = (n, poner) => db.collection(n).onSnapshot(s => { confirmar(n, s.docs); poner(s.docs.map(d => ({ ...d.data(), id: d.id }))); if (activa()) refrescar(); }, () => { falla = true; if (activa()) refrescar(); });
    sub('listas', v => listas = v); sub('revisiones', v => revs = v);
  }
  return { ver, refrescar, acts, input, conectar, fechas: () => (revs || []).map(r => r.date), pendiente: () => rv && marcados() ? `la revisión «${rv.name}»` : lx ? 'un checklist' : '' };
};
