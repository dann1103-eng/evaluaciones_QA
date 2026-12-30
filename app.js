Entrada.lista.then(yo => {
  // El supervisor solo evalúa a su área. Esto acomoda la pantalla; el permiso lo aplica la base.
  const admin = yo.rol === 'admin', soloAdmin = html => admin ? html : '';
  const L = Logic, $ = s => document.querySelector(s), main = $('#main'), dlg = $('#dlg'), dlgBody = $('#dlgBody');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const mesTxt = p => p === 'todo' ? 'todo el historial' : `${MES[+p.slice(5) - 1]} de ${p.slice(0, 4)}`;
  const ambito = () => { const t = (areaF() ? areaF() + ', ' : '') + mesTxt(f.period); return esc(t[0].toUpperCase() + t.slice(1)); };
  const fecha = d => `${+d.slice(8)} ${MES[+d.slice(5, 7) - 1].slice(0, 3)} ${d.slice(0, 4)}`;
  const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const CAUSAS = ['No sabe', 'Falta el recurso', 'Carga de trabajo'];
  const TIPOS = ['Mensual', 'Inicial', 'Reevaluación'];

  const db = Datos.db;
  let people = [], evals = [], over = [], grupos = null, draft = store.get('evq-draft'), busy = false, listo = null, rsec = 'faltan';
  const ready = { people: false, evals: false, questions: false };
  const f = Object.assign({ area: '', q: '', estado: '', period: '' }, store.get('evq-filtros') || {});
  f.period = L.today().slice(0, 7); f.q = ''; f.estado = '';
  const pick = { q: '' };
  const bf = { q: '', area: '', solo: '' };

  const bank = () => over.filter(q => !q.borrada);
  const areas = () => [...new Set(['Administración', 'Estacionamiento', 'Limpieza', 'Mantenimiento', 'Seguridad', 'Servicio al cliente', ...people.flatMap(L.areasOf)])].sort((a, b) => a.localeCompare(b, 'es'));
  const areaTxt = p => L.areasOf(p).join(' y ');
  const temas = () => [...new Set(bank().map(q => q.tema))].sort((a, b) => a.localeCompare(b, 'es'));
  // Vista de un supervisor: solo el personal, los reportes y las preguntas del área que cubre.
  let vista = store.get('evq-vista') || '';
  const supers = () => people.filter(p => p.cubre && !p.baja).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const jefe = () => supers().find(p => p.id === vista);
  const mio = () => admin ? jefe()?.cubre || '' : yo.area;
  const areaF = () => mio() || f.area;
  function vistaBar() {
    const el = $('#vista'), s = supers(), sel = $('#v-sel');
    el.hidden = !admin || !s.length || (view === 'evaluar' && step() !== 1);
    if (document.activeElement !== sel) sel.innerHTML = opts([['', 'Todas las áreas'], ...s.map(p => [p.id, `${p.cubre}, ${p.name}`])], jefe() ? vista : '');
  }
  const allReady = () => Object.values(ready).every(Boolean);
  const person = id => people.find(p => p.id === id);
  const opts = (list, sel) => list.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(t)}</option>`; }).join('');
  const periods = () => { const s = new Set([L.today().slice(0, 7), f.period, ...evals.map(e => e.date.slice(0, 7)), ...(grupos || []).map(g => g.date.slice(0, 7)), ...R.fechas().map(d => d.slice(0, 7))]); s.delete('todo'); return [...[...s].sort().reverse().map(p => [p, mesTxt(p)]), ['todo', 'Todo el historial']]; };
  const tag = (nota) => { const r = L.result(nota); return `<span class="tag ${r}"><b>${nota}</b>${L.RES[r].t}</span>`; };

  // ---------- avisos ----------
  let tt; function toast(msg, undo) {
    const t = $('#toast'); (dlg.open ? dlg : document.body).append(t); t.textContent = msg; clearTimeout(tt);
    if (undo) { const b = document.createElement('button'); b.textContent = 'Deshacer'; b.onclick = () => { t.hidden = true; undo(); }; t.append(b); }
    t.hidden = false; tt = setTimeout(() => t.hidden = true, undo ? 9000 : 4000);
  }
  const status = m => { const s = $('#status'); s.textContent = m || ''; s.hidden = !m; };
  async function write(fn, okMsg, undo) {
    if (!db) { toast('Todavía no hay conexión con los datos. No se guardó.'); return false; }
    try { await fn(); if (okMsg) toast(okMsg, undo); return true; }
    catch (e) {
      toast(e?.code === 'invalid_argument' ? 'No tenés permiso para guardar en esta app.' : e?.code === 'quota_exceeded' ? 'Se llenó el espacio de la app. No se guardó.' : 'No se pudo guardar. Revisá la conexión e intentá de nuevo.');
      return false;
    }
  }
  // El guardado queda confirmado cuando responde la base o cuando el dato ya vuelve de ella, lo que pase primero.
  const espera = [], orden = o => JSON.stringify(o, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v);
  function put(path, doc) {
    const w = { path, want: orden(doc) }, visto = new Promise(ok => { w.ok = ok; }); espera.push(w);
    return Promise.race([db.doc(path).set(doc), visto]).finally(() => espera.splice(espera.indexOf(w), 1));
  }
  const confirmar = (name, docs) => espera.slice().forEach(w => { const d = docs.find(d => `${name}/${d.id}` === w.path); if (d && d.metadata?.hasPendingWrites === false && orden(d.data()) === w.want) w.ok(); });
  const rowsNow = () => L.roster(people, evals, f.period).filter(r => !areaF() || L.areasOf(r.p).includes(areaF())).sort((a, b) => a.p.name.localeCompare(b.p.name, 'es'));

  // ---------- Personal ----------
  function vPersonal() {
    main.innerHTML = `<section class="glass" id="floor"></section><section class="glass">
      <div class="bar">
        <label class="wide">Buscar por nombre<input id="f-q" type="search" value="${esc(f.q)}" placeholder="Nombre o puesto" autocomplete="off"></label>
        <label>Área<select id="f-area"></select></label>
        <label>Estado<select id="f-estado">${opts([['', 'Todos'], ['falta', 'Sin evaluar'], ['hecha', 'Ya evaluados'], ['ok', 'Conforme'], ['ref', 'Refuerzo'], ['rec', 'Recapacitación']], f.estado)}</select></label>
        <label>Período<select id="f-period"></select></label>
      </div>
      <div class="head"><p class="soft" id="count"></p>${soloAdmin('<div><button data-a="import">Pegar lista de Excel</button><button data-a="person">Agregar persona</button></div>')}</div>
      <ul class="rows" id="list"></ul></section>`;
    fillFilters(); pList();
  }
  function fillFilters() {
    const a = $('#f-area'), p = $('#f-period');
    if (a && document.activeElement !== a) { a.innerHTML = opts(mio() ? [mio()] : [['', 'Todas'], ...areas()], areaF()); a.disabled = !!mio(); }
    if (p && document.activeElement !== p) p.innerHTML = opts(periods(), f.period);
  }
  // Quien está en un área con divisiones muestra las suyas.
  const divCorta = k => L.divTxt(k).split(' (')[0];
  const casillas = (area, sel) => L.divsDe(area).map(([k, t]) => `<label class="chk"><input type="checkbox" value="${k}" ${sel.includes(k) ? 'checked' : ''}>${t}</label>`).join('');
  const divP = p => L.areasOf(p).filter(a => L.divsDe(a).length).map(a => `<small>${esc(L.divsOf(p, a).map(divCorta).join(' y ') || 'Todas las divisiones')}</small>`).join('');
  function pList() {
    const rows = rowsNow(), done = rows.filter(r => r.ev), n = k => done.filter(r => L.result(r.ev.nota) === k).length;
    $('#floor').innerHTML = !allReady() ? `<h2>Cargando el personal</h2>` : rows.length ? `
      <h2>${done.length} de ${plural(rows.length, 'persona evaluada', 'personas evaluadas')}</h2>
      <p>${ambito()}. Cada cuadro es una persona; tocalo para ver su historial.</p>
      <div class="tiles">${[...rows].sort((a, b) => (a.ev ? 0 : 1) - (b.ev ? 0 : 1) || (a.ev && b.ev ? b.ev.nota - a.ev.nota : 0)).map(r => { const l = `${r.p.name}: ${r.ev ? r.ev.nota : 'sin evaluar'}`; return `<button class="${r.ev ? L.result(r.ev.nota) : ''}" data-a="hist" data-id="${esc(r.p.id)}" title="${esc(l)}" aria-label="${esc(l)}">${r.ev ? r.ev.nota : ''}</button>`; }).join('')}</div>
      <div class="key"><span style="--c:#12808a">${n('ok')} conforme (85 o más)</span><span style="--c:#f2b705">${n('ref')} refuerzo (70 a 84)</span><span style="--c:#d9482f">${n('rec')} recapacitación (menos de 70)</span><span style="--c:#c3d3d8">${rows.length - done.length} sin evaluar</span></div>`
      : `<h2>${people.length ? 'Nadie en este filtro' : 'Agregá a tu equipo para empezar'}</h2><p>${people.length ? 'Cambiá el área o el período.' : 'Vas a ver un cuadro por persona, con su nota.'}</p>`;
    const q = norm(f.q).trim();
    const vis = rows.filter(r => (!q || norm(r.p.name + ' ' + (r.p.puesto || '')).includes(q)) &&
      (!f.estado || (f.estado === 'falta' ? !r.ev : f.estado === 'hecha' ? r.ev : r.ev && L.result(r.ev.nota) === f.estado)));
    $('#count').textContent = allReady() && people.length ? plural(vis.length, 'persona', 'personas') : '';
    const ul = $('#list');
    if (!allReady()) { ul.innerHTML = ''; return; }
    if (!people.length && !admin) { ul.innerHTML = '<li><span>Todavía no hay personal cargado en tu área.</span></li>'; return; }
    if (!people.length) {
      ul.innerHTML = `<div class="empty"><h3>Todavía no hay personal cargado</h3><p>Copiá de Excel las columnas nombre, área y puesto, y pegalas de una vez. También podés agregar a cada persona a mano.</p><button class="go" data-a="import">Pegar lista de Excel</button></div>`; return;
    }
    ul.innerHTML = vis.map(r => `<li>
      <button class="who" data-a="hist" data-id="${esc(r.p.id)}"><b>${esc(r.p.name)}</b><small>${esc([r.p.puesto, r.p.sup && !/supervis/i.test(r.p.puesto || '') ? 'supervisión' : ''].filter(Boolean).join(', ') || 'Ver historial')}</small></button>
      <span class="c-area">${esc(areaTxt(r.p))}${divP(r.p)}</span>
      <span class="c-res">${r.ev ? `${tag(r.ev.nota)} <small>${fecha(r.ev.date)}</small>` : `<span class="tag none">Sin evaluar</span>${r.last ? ` <small>Última: ${r.last.nota}, ${fecha(r.last.date)}</small>` : ''}`}${r.ev && L.critFails(r.ev.items).length ? ` <span class="crit">Falla crítica</span>` : ''}</span>
      <span class="c-act">${r.p.baja ? '<small>De baja</small>' : `<button class="${r.ev ? '' : 'go'}" data-a="start" data-id="${esc(r.p.id)}">${r.ev ? 'Repetir' : 'Evaluar'}</button>`}</span></li>`).join('') || `<li><span>Nadie coincide con esa búsqueda.</span></li>`;
  }

  // ---------- Evaluar ----------
  const toItem = q => ({ id: q.id, q: q.q, r: q.r, tema: q.tema, comp: q.comp, crit: !!q.crit, s: null, causa: '', nota: '' });
  const saveDraft = () => store.set('evq-draft', draft);
  function start(id, force) {
    const p = person(id); if (!p) return;
    if (!ready.questions) { toast('El banco de preguntas todavía está cargando.'); return; }
    if (draft && !force) {
      if (draft.person === id && !draft.edit) { listo = null; dlg.close(); return go('evaluar'); }
      if (draft.edit || L.answered(draft.items).length) {
        return openDlg(`<h2>Hay una evaluación sin guardar</h2><p>Es la de ${esc(draft.name)}. Si empezás la de ${esc(p.name)}, se pierde lo que marcaste.</p><div class="acts"><button class="go" data-a="resume">Continuar la de ${esc(draft.name)}</button><button data-a="force" data-id="${esc(id)}">Descartarla y empezar</button></div>`);
      }
    }
    listo = null;
    const mode = store.get('evq-modo') === 'completa' ? 'completa' : 'preguntas';
    const prev = evals.filter(e => e.person === id), tipo = prev.length ? 'Mensual' : 'Inicial';
    draft = { person: id, name: p.name, mode, tipo, evaluador: admin ? jefe()?.name || store.get('evq-quien') || yo.nombre : yo.nombre, date: '', obs: '', step: 2, cur: 0, items: L.draw(bank(), p, mode, prev, tipo).map(toItem) };
    saveDraft(); dlg.close(); go('evaluar');
  }
  const PASOS = ['Persona', 'Preparar', 'Preguntas', 'Resultado'];
  const step = () => listo ? 5 : draft ? (draft.step ||= 2) : 1;
  function vEvaluar() {
    const n = step(); vistaBar();
    main.innerHTML = `<ol class="steps" aria-label="Pasos">${PASOS.map((t, i) => `<li class="${i + 1 < n ? 'done' : i + 1 === n ? 'now' : ''}" ${i + 1 === n ? 'aria-current="step"' : ''}><i>${i + 1 < n ? '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 5"/></svg>' : i + 1}</i><span>${t}</span></li>`).join('')}</ol><div id="paso"></div>`;
    [, sPersona, sPreparar, sPregunta, sResultado, sListo][n]();
  }
  const paso = html => { $('#paso').innerHTML = html; };
  const goStep = n => { if (!$('#toast button')) $('#toast').hidden = true; draft.step = n; saveDraft(); vEvaluar(); scrollTo(0, 0); };
  const quien = () => { const p = person(draft.person); return `<p class="soft">${esc([p && areaTxt(p), p?.puesto].filter(Boolean).join(', '))}</p>`; };
  const salir = () => `<button class="txt" data-a="discard">${draft.edit ? 'Cancelar corrección' : 'Descartar evaluación'}</button>`;

  function sPersona() {
    paso(`<section class="glass"><h2>¿A quién vas a evaluar?</h2><p class="soft">Tocá su nombre para empezar. Primero salen quienes faltan este mes.</p>
      <label class="find"><span class="sr">Buscar por nombre</span><input id="s-q" type="search" value="${esc(pick.q)}" placeholder="Buscar por nombre" autocomplete="off"></label>
      <div class="seg" id="chips"></div><ul class="people" id="s-list"></ul></section>`);
    pPick();
  }
  function pPick() {
    if (!$('#s-list')) return;
    if (!allReady()) { $('#s-list').innerHTML = '<li>Cargando el personal</li>'; return; }
    const act = document.activeElement?.dataset?.a === 'chip' ? document.activeElement.dataset.v : null;
    $('#chips').innerHTML = people.length && !mio() ? ['', ...areas()].map(a => `<button data-a="chip" data-v="${esc(a)}" aria-pressed="${f.area === a}">${esc(a || 'Todas las áreas')}</button>`).join('') : '';
    if (act != null) [...document.querySelectorAll('#chips button')].find(b => b.dataset.v === act)?.focus();
    const q = norm(pick.q).trim(), mes = L.today().slice(0, 7);
    const rows = L.roster(people.filter(p => !p.baja), evals, mes).filter(r => (!areaF() || L.areasOf(r.p).includes(areaF())) && norm(r.p.name).includes(q))
      .sort((a, b) => !!a.ev - !!b.ev || a.p.name.localeCompare(b.p.name, 'es'));
    $('#s-list').innerHTML = !people.length && !admin ? '<li>Todavía no hay personal cargado en tu área.</li>' : !people.length ? `<li class="empty"><h3>Primero cargá a tu equipo</h3><p>Copiá de Excel las columnas nombre, área y puesto, y pegalas de una vez.</p><button class="go" data-a="import">Pegar lista de Excel</button></li>`
      : rows.map(r => `<li><button data-a="start" data-id="${esc(r.p.id)}"><i class="ini" aria-hidden="true">${esc(r.p.name.split(' ').map(x => x[0]).slice(0, 2).join('').toUpperCase())}</i><span><b>${esc(r.p.name)}</b><small>${esc([areaTxt(r.p), r.p.puesto].filter(Boolean).join(', '))}</small></span>${r.ev ? tag(r.ev.nota) : '<span class="tag none">Sin evaluar</span>'}</button></li>`).join('') || '<li>Nadie coincide con esa búsqueda.</li>';
  }
  function sPreparar() {
    const p = person(draft.person), n = p && draft.tipo === 'Inicial' ? L.fijas(bank(), p).length : 0;
    const o = (v, t, d) => `<button class="opt" data-a="mode" data-v="${v}" aria-pressed="${draft.mode === v}"><b>${t}</b><small>${d}</small></button>`;
    paso(`<section class="glass narrow"><h2>Evaluación de ${esc(draft.name)}</h2>${quien()}
      ${draft.edit || L.answered(draft.items).length ? '' : `<fieldset><legend>¿Cómo la vas a evaluar?</legend><div class="opts">${o('preguntas', `${Math.max(10, n)} preguntas`, 'Conversás con la persona y calificás lo que responde.')}${o('completa', `5 de práctica y ${Math.max(5, n)} preguntas`, 'También la observás haciendo su trabajo.')}</div></fieldset>`}
      <label>¿Quién evalúa?<input id="e-eval" value="${esc(draft.evaluador)}" placeholder="Tu nombre" autocomplete="off" ${admin ? '' : 'readonly'}></label>
      <div class="bar"><label>Tipo<select id="e-tipo">${opts(TIPOS, draft.tipo)}</select></label><label>Fecha<input id="e-date" type="date" max="${L.today()}" value="${esc(draft.date || L.today())}"></label></div>
      ${draft.edit || L.answered(draft.items).length || !n ? '' : `<p class="soft">Es su evaluación inicial: ${n === 1 ? 'una pregunta sale' : n + ' preguntas salen'} siempre, para medir el punto de partida. Las demás salen al azar.</p>`}
      <div class="foot"><button data-a="back1">Elegir a otra persona</button><button class="go big" data-a="begin">${draft.edit || L.answered(draft.items).length ? 'Continuar' : 'Empezar'}</button></div></section>`);
  }
  function sPregunta() {
    const t = draft.items.length; if (!t) return goStep(4);
    const n = draft.cur = Math.min(Math.max(draft.cur || 0, 0), t - 1), i = draft.items[n], fail = i.s === 0 || i.s === 1;
    const b = (s, txt, c, d) => `<button class="${c}" data-a="ans" data-s="${s}" aria-pressed="${i.s === s}"><b>${txt}</b><small>${d}</small></button>`, prac = i.comp === 'prac';
    paso(`<section class="glass narrow ask"><div class="head"><p><b>${esc(draft.name)}</b></p><p class="soft">Pregunta ${n + 1} de ${t}</p></div>
      <div class="dots">${draft.items.map((x, k) => `<button data-a="jump" data-n="${k}" class="${x.s === 2 ? 'y' : x.s === 1 ? 'p' : x.s === 0 ? 'n' : ''}" ${k === n ? 'aria-current="true"' : ''} aria-label="Pregunta ${k + 1}, ${x.s == null ? 'sin calificar' : ['No', 'Parcial', 'Sí'][x.s]}"></button>`).join('')}</div>
      <div class="meta"><span class="tag">${esc(i.tema)}</span>${prac ? '<span class="tag">Observá en el puesto</span>' : ''}${i.crit ? '<span class="tag rec">Crítica: solo sí o no</span>' : ''}</div>
      <h2 id="ask" tabindex="-1">${esc(i.q)}</h2>
      <div class="exp"><b>${prac ? 'Qué tenés que ver' : 'Lo que debería responder'}</b><p>${esc(i.r || 'Sin respuesta escrita')}</p></div>
      <div class="ans" role="group" aria-label="Calificación">${b(2, 'Sí', 'y', prac ? 'Lo hace bien' : 'Respondió bien')}${i.crit ? '' : b(1, 'Parcial', 'p', 'Le faltó algo')}${b(0, 'No', 'n', prac ? 'No lo hace' : 'No supo')}</div>
      ${fail ? `<div class="why"><fieldset><legend>¿Por qué falló?</legend><div class="seg">${CAUSAS.map(c => `<button data-a="causa" data-v="${c}" aria-pressed="${i.causa === c}">${c}</button>`).join('')}</div></fieldset><label>${prac ? 'Qué hizo' : 'Qué respondió'} (opcional)<input id="n${n}" data-note="${n}" value="${esc(i.nota)}" autocomplete="off"></label></div>` : ''}
      <div class="foot"><button data-a="prev">Atrás</button><button class="go big" data-a="next">${n + 1 < t ? 'Siguiente' : 'Ver resultado'}</button></div>
      <div class="mini"><button class="txt" data-a="swap">Cambiar pregunta</button><button class="txt" data-a="delq">Quitar pregunta</button><button class="txt" data-a="addq">Agregar otra</button>${salir()}</div></section>`);
  }
  function sResultado() {
    const it = draft.items, nota = L.pct(it), r = L.result(nota), cf = L.critFails(it).length, open = it.filter(i => i.s == null).length;
    const li = (i, n) => `<li><button data-a="jump" data-n="${n}"><span>${esc(i.q)}${i.causa ? `<small>${esc(i.causa)}</small>` : ''}</span><b class="tag ${i.s == null ? 'none' : ['rec', 'ref', 'ok'][i.s]}">${i.s == null ? 'Sin calificar' : ['No', 'Parcial', 'Sí'][i.s]}</b></button></li>`;
    paso(`<section class="glass narrow"><div class="score ${r || ''}"><div class="ring" style="--p:${nota || 0}"><b>${nota ?? '–'}</b></div><div><h2>${open ? `Falta calificar ${plural(open, 'pregunta', 'preguntas')}` : r ? L.RES[r].t : 'Sin preguntas'}</h2><p>${esc(draft.name)}. ${r && !open ? L.RES[r].que + '.' : 'La nota todavía es parcial.'}</p></div></div>
      ${cf ? `<p class="alert"><b>Falla crítica.</b> Detené la tarea y corregilo hoy, sin importar la nota.</p>` : ''}
      <h3>Respuestas</h3><p class="soft">Tocá una para corregirla.</p><ol class="review">${it.map(li).join('')}</ol>
      <button data-a="addq">Agregar otra pregunta</button>
      <label>Observaciones (opcional)<textarea id="e-obs">${esc(draft.obs)}</textarea></label>
      <div class="foot"><button data-a="back3">Volver a las preguntas</button>${open ? `<button class="go big" data-a="missing">Calificar lo que falta</button>` : `<button class="go big" data-a="save" ${busy ? 'disabled' : ''}>Guardar evaluación</button>`}</div>
      <div class="mini"><button class="txt" data-a="back2">Cambiar fecha o evaluador</button>${salir()}</div></section>`);
  }
  function sListo() {
    const r = L.result(listo.nota);
    paso(`<section class="glass narrow end"><div class="score ${r}"><div class="ring" style="--p:${listo.nota}"><b>${listo.nota}</b></div><div><h2>Evaluación guardada</h2><p>${esc(listo.name)} quedó en ${L.RES[r].t.toLowerCase()}. ${L.RES[r].que}.</p></div></div>
      <div class="foot"><button data-a="hist" data-id="${esc(listo.id)}">Ver su historial</button><button class="go big" data-a="otra">Evaluar a otra persona</button></div></section>`);
  }

  async function save() {
    if (busy) return;
    if (!draft.items.length) return toast('Agregá al menos una pregunta.');
    if (draft.items.some(i => i.s == null)) return;
    if (!draft.evaluador.trim()) { goStep(2); $('#e-eval').focus(); return toast('Escribí quién hace la evaluación.'); }
    const date = draft.date || L.today();
    if (date > L.today()) return toast('La fecha no puede ser futura.');
    const nota = L.pct(draft.items), old = draft.edit && evals.find(e => e.id === draft.edit);
    const doc = { person: draft.person, date, tipo: draft.tipo, mode: draft.mode, evaluador: draft.evaluador.trim(), obs: draft.obs.trim(), nota, at: old ? old.at || Date.now() : Date.now(), items: draft.items.map(({ r, ...i }) => ({ ...i, causa: i.s < 2 ? i.causa : '', nota: i.s < 2 ? i.nota.trim() : '' })) };
    // Mismo id si se reintenta, para no duplicar la evaluación.
    draft.id ||= draft.edit || db?.collection('evals').doc().id; saveDraft();
    busy = true; vEvaluar();
    const id = draft.person, name = draft.name;
    const ok = await write(() => put('evals/' + draft.id, doc));
    busy = false;
    if (!ok) { if (view === 'evaluar') vEvaluar(); return; }
    store.set('evq-quien', doc.evaluador); draft = null; saveDraft();
    f.period = f.period === 'todo' ? 'todo' : date.slice(0, 7);
    listo = { id, name, nota }; go('evaluar'); scrollTo(0, 0);
  }

  // ---------- Historial ----------
  function openDlg(html) { dlgBody.innerHTML = html; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
  let histOpen = null;
  function hist(id) {
    const p = person(id); if (!p) return; histOpen = id;
    const mine = evals.filter(e => e.person === id).sort(L.byDate), gs = (grupos || []).filter(g => g.asistentes.includes(id)).sort(L.byDate);
    openDlg(`<div><h2>${esc(p.name)}</h2><p class="soft">${esc([areaTxt(p), p.puesto, p.baja ? 'de baja desde ' + fecha(p.baja) : ''].filter(Boolean).join(', '))}</p></div>
      <div class="acts">${p.baja ? '' : `<button class="go" data-a="start" data-id="${esc(id)}">Evaluar</button>`}${soloAdmin(`<button data-a="person" data-id="${esc(id)}">Editar datos</button>`)}<button data-a="close">Cerrar</button></div>
      <div><h3>${mine.length ? plural(mine.length, 'evaluación', 'evaluaciones') : 'Todavía no tiene evaluaciones'}</h3>
      ${mine.map((e, k) => { const bad = e.items.filter(i => i.s < 2); return `<details ${k ? '' : 'open'}><summary>${tag(e.nota)} ${fecha(e.date)}, ${esc((e.tipo || '').toLowerCase())}${L.critFails(e.items).length ? ' <span class="crit">Falla crítica</span>' : ''}</summary>
        <div class="names"><p class="soft">Evaluó ${esc(e.evaluador)}. ${plural(e.items.length, 'punto', 'puntos')} de revisión.</p>
        ${bad.length ? `<ul>${bad.map(i => `<li><span>${esc(i.q)}<br><small>${esc([i.tema, i.causa, i.nota].filter(Boolean).join('. '))}</small></span><b>${i.s ? 'Parcial' : 'No'}</b></li>`).join('')}</ul>` : '<p>Respondió todo bien.</p>'}
        ${e.obs ? `<p><b>Observaciones:</b> ${esc(e.obs)}</p>` : ''}<div class="acts">${admin || Datos.esMia('evals', e.id) ? `<button class="txt" data-a="edit" data-id="${esc(e.id)}">Corregir</button>` : ''}${soloAdmin(`<button class="txt" data-a="delev" data-id="${esc(e.id)}">Borrar</button>`)}</div></div></details>`; }).join('')}</div>${gs.length ? `<div><h3>${plural(gs.length, 'grupo de enfoque', 'grupos de enfoque')}</h3>${gs.map(g => `<div class="line"><span>${esc(g.tema)}</span><small>${fecha(g.date)}</small></div>`).join('')}</div>` : ''}`);
  }
  dlg.addEventListener('close', () => { histOpen = null; document.body.append($('#toast')); });

  function personForm(id) {
    const p = id ? person(id) : { name: '', area: areaF() || 'Limpieza', puesto: '', sup: false };
    const has = id && (evals.some(e => e.person === id) || (grupos || []).some(g => g.asistentes.includes(id))); histOpen = null;
    openDlg(`<h2>${id ? 'Editar datos' : 'Agregar persona'}</h2><form id="pf" data-id="${esc(id || '')}">
      <label>Nombre completo<input id="p-name" required value="${esc(p.name)}" autocomplete="off"></label>
      <label>Área<input id="p-area" required list="areas" value="${esc(p.area)}" autocomplete="off"><small>Elegí una o escribí una nueva.</small></label><datalist id="areas">${opts(areas())}</datalist>
      <label>Segunda área (opcional)<select id="p-area2">${opts([['', 'Ninguna'], ...areas()], p.area2 || '')}</select></label>
      <label>Puesto<input id="p-puesto" value="${esc(p.puesto)}" autocomplete="off"></label>
      <fieldset id="p-divs"></fieldset>
      <label class="chk"><input id="p-sup" type="checkbox" ${p.sup ? 'checked' : ''}>Es supervisor o jefatura (suma preguntas de indicadores)</label>
      <label>Área que supervisa (opcional)<select id="p-cubre">${opts([['', 'Ninguna'], ...areas()], p.cubre || '')}</select><small>Le da su propia vista y le suma preguntas de esa área.</small></label>
      <p class="err" id="p-err" hidden></p>
      <div class="acts"><button class="go">Guardar</button><button type="button" data-a="close">Cancelar</button>${id ? `<button type="button" class="txt" data-a="baja" data-id="${esc(id)}">${p.baja ? 'Reactivar' : 'Dar de baja'}</button>${has ? '' : `<button type="button" class="txt" data-a="delp" data-id="${esc(id)}">Borrar</button>`}` : ''}</div></form>`);
    pDiv(p);
  }
  // Mientras nadie toque las casillas, siguen lo que diga el puesto.
  function pDiv(p) {
    const area = [$('#p-area').value, $('#p-area2').value].map(a => areas().find(x => norm(x) === norm(a).trim())).find(a => L.divsDe(a).length), box = $('#p-divs');
    if (box.dataset.area === area && box.dataset.mano) return;
    box.hidden = !area; box.dataset.area = area || ''; delete box.dataset.mano;
    if (!area) { box.innerHTML = ''; return; }
    if (p?.divs || p?.div) box.dataset.mano = 1;
    const sel = L.divsOf({ ...p, puesto: $('#p-puesto').value }, area);
    box.innerHTML = `<legend>Divisiones de ${esc(area)}</legend><p class="soft">Podés marcar varias. Si no marcás ninguna, le tocan las preguntas de todas.</p>${casillas(area, sel)}`;
  }
  function importForm() {
    openDlg(`<h2>Pegar lista de Excel</h2><p>Tres columnas en este orden: nombre, área y puesto. Una persona por fila.</p><form id="if">
      <label>Lista<textarea id="i-text" rows="8" style="min-height:190px" placeholder="Nombre	Limpieza	Operador"></textarea></label><p id="i-prev" class="soft"></p>
      <div class="acts"><button class="go">Agregar personal</button><button type="button" data-a="close">Cancelar</button></div></form>`);
  }
  const without = ({ id, ...d }) => d;

  // ---------- Reportes ----------
  function vReportes() {
    main.innerHTML = `<section class="glass"><div class="bar"><label>Área<select id="f-area"></select></label><label>Período<select id="f-period"></select></label><div class="acts" id="dl"><button data-a="csv">Descargar notas</button><button data-a="csv2">Descargar respuestas</button>${soloAdmin('<button class="txt" data-a="purga">Borrar evaluaciones</button>')}</div></div><div id="figs"></div></section><div class="seg tabs" id="rtabs"></div><section class="glass" id="rep"></section>`;
    fillFilters(); rep();
  }
  function rep() {
    const rows = rowsNow(), R = L.report(rows), openT = [...document.querySelectorAll('#rep details[open]')].map(d => d.dataset.k);
    $('#figs').innerHTML = !allReady() ? '<h2>Cargando los reportes</h2>' : `<h2>${!rows.length ? 'Sin personal en este filtro' : R.miss.length ? `${R.miss.length === 1 ? 'Falta' : 'Faltan'} ${plural(R.miss.length, 'persona', 'personas')} por evaluar` : 'Ya están todas las evaluaciones'}</h2>
      <p>${ambito()}. Cuenta la última evaluación de cada persona en el período.</p>
      <div class="figs">${[['faltan', `${R.done.length} de ${rows.length}`, 'evaluados'], ['areas', R.avg ?? '–', 'nota promedio, la meta es 85'], ['apoyo', R.rec.length, 'en recapacitación'], ['apoyo', R.crit.length, 'con falla crítica']].map(([v, n, t]) => `<button data-a="rsec" data-v="${v}"><b>${n}</b><span>${t}</span></button>`).join('')}</div>`;
    $('#rtabs').innerHTML = [['faltan', 'Quiénes faltan'], ['apoyo', 'Quiénes necesitan apoyo'], ['temas', 'Por tema'], ['areas', 'Por área'], ['preguntas', 'Preguntas que más fallan']].map(([v, t]) => `<button data-a="rsec" data-v="${v}" aria-pressed="${rsec === v}">${t}</button>`).join('');
    if (!allReady()) { $('#rep').innerHTML = ''; return; }
    const nm = r => `<button class="who" data-a="hist" data-id="${esc(r.p.id)}"><b>${esc(r.p.name)}</b><small>${esc([areaTxt(r.p), r.p.puesto].filter(Boolean).join(', '))}</small></button>`;
    const none = '<p>Todavía no hay evaluaciones en este período.</p>', D = R.done.length;
    const sec = { faltan: () => `<div><h2>Quiénes faltan</h2><p class="soft">Sin evaluación en ${mesTxt(f.period)}.</p>
        ${R.miss.sort((a, b) => a.p.area.localeCompare(b.p.area, 'es')).map(r => `<div class="line">${nm(r)}${r.p.baja ? '' : `<button data-a="start" data-id="${esc(r.p.id)}">Evaluar</button>`}</div>`).join('') || (rows.length ? '<p>No falta nadie.</p>' : '<p>Agregá personal en la pestaña Personal.</p>')}</div>`, apoyo: () => `<div><h2>Quiénes necesitan apoyo</h2><p class="soft">Nota menor de 85 o una falla crítica, de menor a mayor.</p>
        ${R.weak.map(r => { const t = r.temas.filter(t => t.pct < L.MINIMO).sort((a, b) => a.pct - b.pct); return `<div class="line"><div>${nm(r)}${t.length ? `<div class="soft">Reforzar: ${esc(t.map(x => x.tema).join(', '))}</div>` : ''}${L.critFails(r.ev.items).length ? '<div class="crit">Falla crítica</div>' : ''}</div>${tag(r.ev.nota)}</div>`; }).join('') || (D ? '<p>Nadie. Todos están en 85 o más.</p>' : none)}</div>`, temas: () => `<div><h2>Por tema</h2><p class="soft">Porcentaje de puntos ganados, del más débil al más fuerte. La línea marca la meta de 85.</p>
        ${R.temas.map(t => `<details class="${t.weak.length ? '' : 'zero'}" data-k="${esc(t.tema)}"><summary><div class="m"><b>${esc(t.tema)}</b><b>${t.pct} %</b><div class="track"><i style="width:${t.pct}%"></i></div><small>${t.weak.length ? `${t.weak.length} de ${plural(t.people, 'persona', 'personas')} por debajo de 70 %.` : `Nadie por debajo de 70 %.`}</small></div></summary><ul class="names">${t.weak.map(w => `<li><span>${esc(w.r.p.name)}<br><small>${esc(areaTxt(w.r.p))}</small></span><b>${w.pts} de ${w.max} puntos</b></li>`).join('') || '<li>Nadie está deficiente en este tema.</li>'}</ul></details>`).join('') || none}</div>`, areas: () => `<div><h2>Por área</h2><p class="soft">Nota promedio de cada área. Quien está en dos áreas cuenta en ambas.</p>
        ${R.areas.filter(a => !mio() || a.area === mio()).map(a => `<div class="m" style="border-top:1px solid var(--line);padding:12px 0"><b>${esc(a.area)}</b><b>${a.avg ?? 'Sin notas'}</b><div class="track"><i style="width:${a.avg || 0}%"></i></div><small>${a.done} de ${plural(a.total, 'evaluado', 'evaluados')}.${a.worst && a.worst.pct < L.META ? ` Tema más débil: ${esc(a.worst.tema)} (${a.worst.pct} %).` : ''}</small></div>`).join('') || none}
        ${R.causas.length ? `<h2 style="margin-top:36px">Por qué fallan</h2><p class="soft">Solo «No sabe» se resuelve capacitando.</p>${R.causas.map(([c, n]) => `<div class="line"><span>${esc(c)}</span><b>${plural(n, 'respuesta', 'respuestas')}</b></div>`).join('')}` : ''}</div>`, preguntas: () => `
      ${R.questions.length ? `<div><h2>Preguntas que más fallan</h2><p class="soft">Sirven para escoger el tema del repaso semanal.</p>${R.questions.slice(0, 10).map(q => `<details data-k="${esc(q.id)}"><summary><div class="m"><b>${esc(q.q)}</b><b>${q.pct} %</b><small>${esc(q.tema)}. Fallaron ${q.who.length} de ${q.items.length}.</small></div></summary><ul class="names">${q.who.map(w => `<li><span>${esc(w.r.p.name)}<br><small>${esc([areaTxt(w.r.p), w.i.causa, w.i.nota].filter(Boolean).join('. '))}</small></span><b>${w.i.s ? 'Parcial' : 'No'}</b></li>`).join('')}</ul></details>`).join('')}</div>` : none}` };
    $('#rep').innerHTML = sec[rsec]();
    document.querySelectorAll('#rep details').forEach(d => { if (openT.includes(d.dataset.k)) d.open = true; });
  }
  function bajar(nombre, hojas) { try { Datos.descargar(nombre + '.xlsx', Excel.libro(hojas)); } catch { toast('No se descargó el archivo.'); } }
  const textoAmbito = () => `${areaF() || 'Todas las áreas'}, ${mesTxt(f.period)}`;
  function download(detail, rows = rowsNow(), name = f.period, detalle = textoAmbito()) {
    const sino = v => v ? 'Sí' : 'No';
    bajar(`${detail ? 'respuestas' : 'notas'}-${name}`, [detail ? {
      nombre: 'Respuestas', titulo: 'Respuestas de las evaluaciones', detalle,
      cols: [{ t: 'Nombre', w: 32 }, { t: 'Área', w: 20 }, { t: 'Fecha', w: 13, tipo: 'fecha' }, { t: 'Pregunta', w: 55 }, { t: 'Tema', w: 24 }, { t: 'Crítica', w: 11, tipo: 'centro' }, { t: 'Calificación', w: 15, tipo: 'centro' }, { t: 'Puntos', w: 11, tipo: 'centro' }, { t: 'Causa', w: 18 }, { t: 'Qué respondió', w: 40 }, { t: 'Evaluó', w: 26 }],
      filas: rows.flatMap(({ p, ev }) => ev ? ev.items.map(i => [p.name, areaTxt(p), ev.date, i.q, i.tema, sino(i.crit), { v: ['No', 'Parcial', 'Sí'][i.s], color: ['rec', 'ref', 'ok'][i.s] }, i.s, i.causa, i.nota, ev.evaluador]) : []),
    } : {
      nombre: 'Notas', titulo: 'Notas de las evaluaciones', detalle,
      cols: [{ t: 'Nombre', w: 32 }, { t: 'Área', w: 20 }, { t: 'Puesto', w: 24 }, { t: 'Nota', w: 10, tipo: 'centro' }, { t: 'Resultado', w: 17, tipo: 'centro' }, { t: 'Falla crítica', w: 14, tipo: 'centro' }, { t: 'Fecha', w: 13, tipo: 'fecha' }, { t: 'Tipo', w: 15 }, { t: 'Evaluó', w: 26 }, { t: 'Observaciones', w: 45 }],
      filas: rows.map(({ p, ev }) => ev ? [p.name, areaTxt(p), p.puesto, { v: ev.nota, color: L.result(ev.nota) }, L.RES[L.result(ev.nota)].t, sino(L.critFails(ev.items).length), ev.date, ev.tipo, ev.evaluador, ev.obs] : [p.name, areaTxt(p), p.puesto, '', 'Sin evaluar', '', '', '', '', '']),
    }]);
  }

  // ---------- Grupos de enfoque ----------
  let gx = null;
  const gVis = () => (grupos || []).filter(g => L.inPeriod(g, f.period) && (!areaF() || g.area === areaF())).sort(L.byDate);
  const gPuede = g => admin || Datos.esMia('grupos', g.id) && g.area === yo.area;
  function vGrupos() {
    main.innerHTML = `<section class="glass"><div class="bar"><label>Área<select id="f-area"></select></label><label>Período<select id="f-period"></select></label><div class="acts"><button class="go" data-a="gform">Registrar grupo</button><button data-a="gcsv">Descargar asistencia</button>${soloAdmin('<button class="txt" data-a="purgag">Borrar grupos</button>')}</div></div><div id="g-res"></div></section><section class="glass" id="g-lista"></section><section class="glass" id="g-gente"></section>`;
    fillFilters(); pGrupos();
  }
  function pGrupos() {
    if (!$('#g-res')) return;
    const espera = !grupos || !ready.people, abiertos = [...document.querySelectorAll('#g-lista details[open]')].map(d => d.dataset.k);
    $('#g-lista').hidden = $('#g-gente').hidden = espera;
    if (espera) { $('#g-res').innerHTML = '<h2>Cargando los grupos</h2>'; return; }
    const v = gVis(), n = {}; v.forEach(g => g.asistentes.forEach(a => { n[a] = (n[a] || 0) + 1; }));
    const gente = L.roster(people, [], f.period).map(r => r.p).filter(p => !areaF() || L.areasOf(p).includes(areaF())).sort((a, b) => a.name.localeCompare(b.name, 'es'));
    const van = gente.filter(p => n[p.id]).sort((a, b) => n[b.id] - n[a.id]), faltan = gente.filter(p => !n[p.id]);
    const porArea = areaF() ? [] : [...new Set([...supers().map(p => p.cubre), ...v.map(g => g.area)])].sort((a, b) => a.localeCompare(b, 'es'));
    $('#g-res').innerHTML = `<h2>${v.length ? plural(v.length, 'grupo de enfoque', 'grupos de enfoque') : 'Sin grupos de enfoque'}</h2><p>${ambito()}.${gente.length ? ` Han asistido ${van.length} de ${plural(gente.length, 'persona', 'personas')}.` : ''}</p>
      ${porArea.map(a => `<div class="line"><span><b>${esc(a)}</b><br><small>${esc(supers().filter(p => p.cubre === a).map(p => p.name).join(' y '))}</small></span><b>${plural(v.filter(g => g.area === a).length, 'grupo', 'grupos')}</b></div>`).join('')}`;
    $('#g-lista').innerHTML = `<h2>Reuniones</h2>${v.map(g => `<details data-k="${esc(g.id)}" ${abiertos.includes(g.id) ? 'open' : ''}><summary><div class="m"><b>${esc(g.tema)}</b><b>${plural(g.asistentes.length, 'asistente', 'asistentes')}</b><small>${esc([fecha(g.date), g.area, 'dirigió ' + g.dirige].join(', '))}.</small></div></summary>
      <div class="names"><ul>${g.asistentes.map(a => person(a)).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'es')).map(p => `<li><span>${esc(p.name)}<br><small>${esc([areaTxt(p), p.puesto].filter(Boolean).join(', '))}</small></span></li>`).join('')}${(k => k ? `<li>${plural(k, 'persona que ya no aparece', 'personas que ya no aparecen')} en esta lista.</li>` : '')(g.asistentes.filter(a => !person(a)).length)}</ul>
      ${g.notas ? `<p><b>Notas:</b> ${esc(g.notas)}</p>` : ''}${gPuede(g) ? `<div class="acts"><button class="txt" data-a="gform" data-id="${esc(g.id)}">Corregir</button>${soloAdmin(`<button class="txt" data-a="delg" data-id="${esc(g.id)}">Borrar</button>`)}</div>` : ''}</div></details>`).join('') || '<p>Todavía no hay reuniones en este período.</p>'}`;
    const fila = (p, t) => `<div class="line"><button class="who" data-a="hist" data-id="${esc(p.id)}"><b>${esc(p.name)}</b><small>${esc([areaTxt(p), p.puesto].filter(Boolean).join(', '))}</small></button>${t}</div>`;
    $('#g-gente').hidden = !v.length || !gente.length;
    $('#g-gente').innerHTML = `<h2>Asistencia por persona</h2><details data-k="van" open><summary><div class="m"><b>Han asistido</b><b>${van.length}</b></div></summary>${van.map(p => fila(p, `<b>${plural(n[p.id], 'vez', 'veces')}</b>`)).join('')}</details><details data-k="faltan"><summary><div class="m"><b>No han asistido</b><b>${faltan.length}</b></div></summary>${faltan.map(p => fila(p, '')).join('')}</details>`;
  }
  function gForm(id) {
    const g = id && grupos.find(g => g.id === id); if (id && !g) return;
    gx = g ? { ...g, sel: new Set(g.asistentes) } : { id: '', date: L.today(), tema: '', area: areaF() || '', dirige: yo.nombre, notas: '', sel: new Set() };
    histOpen = null;
    openDlg(`<h2>${g ? 'Corregir grupo de enfoque' : 'Registrar grupo de enfoque'}</h2><form id="gf">
      <label>Fecha<input id="g-date" type="date" required max="${L.today()}" value="${esc(gx.date)}"></label>
      <label>Tema<input id="g-tema" required maxlength="200" list="temas" value="${esc(gx.tema)}" placeholder="De qué hablaron" autocomplete="off"></label><datalist id="temas">${opts(temas())}</datalist>
      ${admin ? `<label>Área<select id="g-area">${opts([['', 'Elegí un área'], ...new Set([...areas(), ...(gx.area ? [gx.area] : [])])], gx.area)}</select></label><label>Quién dirigió<input id="g-dirige" required value="${esc(gx.dirige)}" autocomplete="off"></label>` : ''}
      <fieldset><legend>Quiénes asistieron</legend><div id="g-asis"></div></fieldset>
      <label>Notas o acuerdos (opcional)<textarea id="g-notas" maxlength="4000">${esc(gx.notas)}</textarea></label>
      <p class="err" id="g-err" role="alert" hidden></p><div class="acts"><button class="go">Guardar</button><button type="button" data-a="close">Cancelar</button></div></form>`);
    gAsis();
  }
  function gAsis() {
    const ps = people.filter(p => L.areasOf(p).includes(gx.area) && !p.baja || gx.sel.has(p.id)).sort((a, b) => a.name.localeCompare(b.name, 'es')), on = ps.filter(p => gx.sel.has(p.id)).length;
    $('#g-asis').innerHTML = ps.length ? `<label class="chk all"><input type="checkbox" id="g-all" ${on === ps.length ? 'checked' : ''}><span>Marcar a todos<small>${on} de ${ps.length}</small></span></label><ul class="borrar">${ps.map(p => `<li><label class="chk"><input type="checkbox" data-g="${esc(p.id)}" ${gx.sel.has(p.id) ? 'checked' : ''}><span>${esc(p.name)}<small>${esc(p.puesto || areaTxt(p))}</small></span></label></li>`).join('')}</ul>` : `<p class="soft">${gx.area ? 'Esa área no tiene personal cargado.' : 'Elegí primero el área.'}</p>`;
    $('#g-all') && ($('#g-all').indeterminate = on > 0 && on < ps.length);
  }
  // Una hoja de control con una columna por reunión, y otra con el detalle de cada reunión.
  function gExcel(v = gVis(), name = f.period, detalle = textoAmbito()) {
    if (!v.length) return toast('No hay reuniones en este período.');
    v = [...v].reverse();
    const van = new Set(v.flatMap(g => g.asistentes)), corta = d => d.split('-').reverse().join('/');
    const gente = [...new Set([...rowsNow().map(r => r.p.id), ...van])].map(id => person(id) || { id, name: 'Persona que ya no aparece', area: '', puesto: '' }).sort((a, b) => !a.area - !b.area || a.area.localeCompare(b.area, 'es') || a.name.localeCompare(b.name, 'es'));
    const nombres = g => g.asistentes.map(a => person(a)?.name || 'Persona que ya no aparece').sort((a, b) => a.localeCompare(b, 'es'));
    bajar(`grupos-de-enfoque-${name}`, [{
      nombre: 'Asistencia', titulo: 'Asistencia a grupos de enfoque', detalle: `${detalle}. ${plural(v.length, 'reunión', 'reuniones')}, asistieron ${van.size} de ${plural(gente.length, 'persona', 'personas')}`,
      cols: [{ t: 'Nombre', w: 34 }, { t: 'Área', w: 20 }, { t: 'Puesto', w: 26 }, { t: 'Veces', w: 11, tipo: 'centro' }, ...v.map(g => ({ t: `${corta(g.date)}\n${g.tema}`, w: 20, tipo: 'centro' }))],
      filas: gente.map(p => { const si = v.map(g => g.asistentes.includes(p.id)), n = si.filter(Boolean).length; return [p.name, areaTxt(p), p.puesto, n || { v: 0, color: 'rec' }, ...si.map(x => x ? { v: 'Asistió', color: 'ok' } : '')]; }),
      pie: ['Total de asistentes', '', '', van.size, ...v.map(g => g.asistentes.length)],
    }, {
      nombre: 'Reuniones', titulo: 'Reuniones de grupos de enfoque', detalle,
      cols: [{ t: 'Fecha', w: 13, tipo: 'fecha' }, { t: 'Tema', w: 32 }, { t: 'Área', w: 20 }, { t: 'Dirigió', w: 28 }, { t: 'Asistentes', w: 14, tipo: 'centro' }, { t: 'Quiénes asistieron', w: 40 }, { t: 'Notas o acuerdos', w: 50 }],
      filas: v.map(g => [g.date, g.tema, g.area, g.dirige, g.asistentes.length, nombres(g).join('\n'), g.notas]),
    }]);
  }

  // ---------- Usuarios (solo administrador) ----------
  let usus = [];
  async function usuarios(aviso) {
    openDlg(`<h2>Usuarios</h2><p id="u-lista">Cargando</p>`);
    let html;
    try {
      usus = (await Datos.usuarios('listar')).sort((a, b) => (a.nombre || a.usuario).localeCompare(b.nombre || b.usuario, 'es'));
      html = usus.map(u => `<div class="line"><span><b>${esc(u.nombre || u.usuario)}</b><br><small>${esc(u.usuario)}. ${u.rol === 'admin' ? 'Administrador' : u.rol ? 'Supervisor de ' + esc(u.area) : 'Sin permiso todavía'}</small></span><button data-a="uform" data-id="${esc(u.id)}">Editar</button></div>`).join('');
    } catch (x) { html = `<p class="err">${uTexto(x)}</p>`; }
    if (!dlg.open || !$('#u-lista')) return;
    openDlg(`<h2>Usuarios</h2>${typeof aviso === 'string' ? `<p class="hecho" role="status">${esc(aviso)}</p>` : ''}<div>${html}</div><div class="acts"><button class="go" data-a="uform">Crear usuario</button><button data-a="close">Cerrar</button></div>`);
  }
  const uTexto = x => ({ usuario_repetido: 'Ya existe alguien con ese usuario.', clave_debil: 'La contraseña debe tener entre 10 y 72 caracteres y no ser muy común.', usuario: 'El usuario lleva de 3 a 30 letras o números, sin espacios ni ñ.', datos: 'Revisá el nombre, el rol y el área.', no_existe: 'Ese usuario ya no existe.', uno_mismo: 'No podés quitarte el permiso a vos mismo.', sin_permiso: 'Solo un administrador puede hacer esto.', sin_sesion: 'Tu sesión venció. Volvé a entrar.' }[x.codigo] || 'No se pudo completar. Revisá tu internet e intentá de nuevo.');
  const uError = x => { const er = $('#uf-err'); if (er) { er.textContent = uTexto(x); er.hidden = false; } };
  function uForm(id) {
    const u = id ? usus.find(u => u.id === id) : { nombre: '', usuario: '', rol: 'supervisor', area: '' }, soyYo = id === yo.id;
    openDlg(`<h2>${id ? 'Editar usuario' : 'Crear usuario'}</h2><form id="uf" data-id="${esc(id || '')}">
      <label>Nombre completo<input id="uf-nombre" required maxlength="100" value="${esc(u.nombre)}" autocomplete="off"><small>Sale como quien evaluó.</small></label>
      <label>Usuario<input id="uf-usuario" required value="${esc(u.usuario)}" ${id ? 'readonly' : ''} autocomplete="off" autocapitalize="none" spellcheck="false"><small>${id ? 'No se puede cambiar.' : 'Con esto entra a la app. Sin espacios.'}</small></label>
      ${soyYo ? '' : `<label>Rol<select id="uf-rol">${opts([['supervisor', 'Supervisor'], ['admin', 'Administrador']], u.rol || 'supervisor')}</select><small>El supervisor evalúa solo a su área. El administrador ve y cambia todo, también los usuarios.</small></label>
      <label id="uf-larea" ${u.rol === 'admin' ? 'hidden' : ''}>Área<select id="uf-area">${opts([['', 'Elegí un área'], ...new Set([...areas(), ...(u.area ? [u.area] : [])])], u.area)}</select></label>`}
      <label>${id ? 'Contraseña nueva (opcional)' : 'Contraseña'}<input id="uf-clave" minlength="10" maxlength="72" ${id ? '' : 'required'} autocomplete="off" autocapitalize="none" spellcheck="false"><small>${id ? 'Dejala vacía para no cambiarla.' : 'Al menos 10 caracteres. Después puede cambiarla tocando su nombre.'}</small></label>
      <p class="err" id="uf-err" role="alert" hidden></p>
      <div class="acts"><button class="go">${id ? 'Guardar' : 'Crear usuario'}</button><button type="button" data-a="usuarios">Volver</button>${id && !soyYo ? `<button type="button" class="txt" data-a="delu" data-id="${esc(id)}">Quitar acceso</button>` : ''}</div></form>`);
  }

  // ---------- Borrar evaluaciones o grupos (solo administrador) ----------
  // Se filtra para encontrar lo que sobra y se borra solo lo marcado, después de confirmar.
  let bx = null;
  const BORRA = {
    evals: {
      lista: () => evals, titulo: 'Borrar evaluaciones', cuantos: n => plural(n, 'evaluación', 'evaluaciones'), o: 'a', buscar: 'Nombre', pista: 'Buscar por nombre', resto: 'El personal y las preguntas no se tocan.',
      area: e => { const p = person(e.person); return p ? L.areasOf(p) : []; }, texto: e => person(e.person)?.name,
      fila: e => { const p = person(e.person); return `<span><b>${esc(p?.name || 'Persona borrada')}</b><small>${esc([fecha(e.date), p && areaTxt(p), 'evaluó ' + e.evaluador].filter(Boolean).join(', '))}</small></span>${tag(e.nota)}`; },
      copia: s => download(true, s.map(ev => ({ p: person(ev.person) || { name: 'Persona borrada', area: '' }, ev })), 'borradas-' + L.today(), 'Copia antes de borrar'),
    },
    grupos: {
      lista: () => grupos, titulo: 'Borrar grupos de enfoque', cuantos: n => plural(n, 'grupo', 'grupos'), o: 'o', buscar: 'Tema o persona', pista: 'Tema, quien dirigió o quien asistió', resto: 'El personal y las evaluaciones no se tocan.',
      area: g => [g.area], texto: g => [g.tema, g.dirige, ...g.asistentes.map(a => person(a)?.name)].join(' '),
      fila: g => `<span><b>${esc(g.tema)}</b><small>${esc([fecha(g.date), g.area, 'dirigió ' + g.dirige].join(', '))}</small></span><small>${plural(g.asistentes.length, 'asistente', 'asistentes')}</small>`,
      copia: s => gExcel(s, 'borrados-' + L.today(), 'Copia antes de borrar'),
    },
  };
  const bt = () => BORRA[bx.tipo], bxSel = () => bt().lista().filter(e => bx.sel.has(e.id)).sort(L.byDate);
  function abrirBorrar(tipo) {
    const l = BORRA[tipo].lista(); if (!admin || !l || !allReady()) return;
    bx = { tipo, per: f.period === 'todo' || !l.some(e => e.date.startsWith(f.period)) ? '' : f.period, area: areaF(), q: '', de: '', a: '', sel: new Set() }; purga();
  }
  function purga() {
    const T = bt(), l = T.lista(), n = {}; l.forEach(e => { const m = e.date.slice(0, 7); n[m] = (n[m] || 0) + 1; });
    openDlg(`<h2>${T.titulo}</h2><p class="soft">Filtrá para encontrarl${T.o}s y marcá l${T.o}s que querés borrar. ${T.resto}</p>
      <div class="bar"><label>Período<select id="x-per">${opts([['', `Todas las fechas (${l.length})`], ...Object.keys(n).sort().reverse().map(m => [m, `${mesTxt(m)} (${n[m]})`]), ['rango', 'Entre dos fechas']], bx.per)}</select></label>
      <label>Área<select id="x-area">${opts([['', 'Todas las áreas'], ...areas()], bx.area)}</select></label></div>
      <div class="bar" id="x-rango" ${bx.per === 'rango' ? '' : 'hidden'}><label>Desde<input id="x-de" type="date" value="${esc(bx.de)}"></label><label>Hasta<input id="x-a" type="date" value="${esc(bx.a)}"></label></div>
      <label>${T.buscar}<input id="x-q" type="search" value="${esc(bx.q)}" placeholder="${T.pista}" autocomplete="off"></label>
      <div id="x-list"></div><div class="acts"><button class="mal" data-a="purga2" id="x-go"></button><button data-a="close">Cancelar</button></div>`);
    bxList();
  }
  const bxVis = () => { const T = bt(), q = norm(bx.q).trim(); return T.lista().filter(e =>
    (!bx.per || (bx.per === 'rango' ? (!bx.de || e.date >= bx.de) && (!bx.a || e.date <= bx.a) : e.date.startsWith(bx.per))) && (!bx.area || T.area(e).includes(bx.area)) && (!q || norm(T.texto(e)).includes(q))).sort(L.byDate); };
  function bxList() {
    const T = bt(), v = bxVis(), on = v.filter(e => bx.sel.has(e.id)).length, t = bxSel().length;
    $('#x-list').innerHTML = v.length ? `<label class="chk all"><input type="checkbox" id="x-all" ${on === v.length ? 'checked' : ''}>${v.length === 1 ? `Marcar ${T.o === 'a' ? 'la' : 'el'} que aparece` : `Marcar l${T.o}s ${v.length} que aparecen`}</label>
      <ul class="borrar">${v.map(e => `<li><label class="chk"><input type="checkbox" data-x="${esc(e.id)}" ${bx.sel.has(e.id) ? 'checked' : ''}>${T.fila(e)}</label></li>`).join('')}</ul>${t > on ? `<p class="soft">También hay ${plural(t - on, `marcad${T.o} que no aparece`, `marcad${T.o}s que no aparecen`)} con estos filtros.</p>` : ''}` : `<p>${T.lista().length ? `No hay ${T.cuantos(0).slice(2)} con estos filtros.` : `No hay ${T.cuantos(0).slice(2)} guardad${T.o}s.`}</p>`;
    $('#x-all') && ($('#x-all').indeterminate = on > 0 && on < v.length);
    $('#x-go').disabled = !t; $('#x-go').textContent = t ? `Borrar ${T.cuantos(t)}` : `Marcá al menos un${T.o}`;
  }
  function purga2() {
    const T = bt(), s = bxSel(), todas = s.length === T.lista().length && s.length > 1; if (!s.length) return purga();
    openDlg(`<h2>¿Borrar ${T.cuantos(s.length)}?</h2><p class="alert">${todas ? `Son tod${T.o}s l${T.o}s que hay guardad${T.o}s. ` : ''}Se ${s.length === 1 ? 'borra para todos los usuarios y no se puede' : 'borran para todos los usuarios y no se pueden'} recuperar.</p>
      <ul class="borrar">${s.map(e => `<li>${T.fila(e)}</li>`).join('')}</ul>
      <form id="xf">${todas ? '<label>Escribí BORRAR para confirmar<input id="x-ok" autocomplete="off" autocapitalize="characters"></label>' : ''}<p class="err" id="x-err" hidden></p>
      <div class="acts"><button class="go mal">Sí, borrarl${T.o}${s.length === 1 ? '' : 's'}</button><button type="button" data-a="purgacsv">Descargar una copia antes</button><button type="button" data-a="purga1">Volver</button></div></form>`);
  }

  // ---------- Preguntas ----------
  // En los filtros, cada división va debajo de su área.
  const conDivs = l => l.flatMap(a => [a, ...L.divsDe(a).map(([k, t]) => [`${a}/${k}`, `${a}: ${divCorta(k)}`])]);
  const qArea = x => x.area === 'Todas' ? 'Todas las áreas' : areaTxt(x) + (x.divs?.length ? ': ' + x.divs.map(divCorta).join(', ') : '');
  function vPreguntas() {
    main.innerHTML = `<section class="glass"><div class="head"><div style="display:block"><h2>Banco de preguntas</h2><p class="soft" id="bcount"></p></div><button class="go" data-a="qform">Agregar pregunta</button></div>
      <div class="bar"><label class="wide">Buscar<input id="b-q" type="search" value="${esc(bf.q)}" placeholder="Palabra o tema" autocomplete="off"></label><label>Área<select id="b-area">${opts(mio() ? [['', `${mio()} y comunes`], ['Todas', 'Comunes a todas'], ...conDivs([mio()])] : [['', 'Todas las áreas'], ['Todas', 'Comunes a todas'], ...conDivs(areas()), 'Supervisores'], bf.area)}</select></label><label>Mostrar<select id="b-solo">${opts([['', 'Todo'], ['pend', 'Falta la respuesta'], ['crit', 'Críticas'], ['prac', 'Observación práctica'], ['off', 'Desactivadas'], ['ini', 'Siempre en la inicial'], ['autor', 'Agregadas por supervisores']], bf.solo)}</select></label></div><ul id="blist"></ul></section>`;
    bList();
  }
  function bList() {
    const [ba, bd] = bf.area.split('/'), all = bank().filter(x => !mio() || x.area === 'Todas' || L.areasOf(x).includes(mio())), q = norm(bf.q).trim(), pend = all.filter(x => x.pend).length;
    $('#bcount').textContent = ready.questions ? `${all.length} en total. ${pend ? `${pend} no salen en el sorteo hasta que completés su respuesta.` : ''}` : 'Cargando';
    $('#blist').innerHTML = all.filter(x => (!ba || L.areasOf(x).includes(ba) && L.paraDiv(x, bd ? [bd] : [])) && (!q || norm(x.q + ' ' + x.tema + ' ' + x.r).includes(q)) && (!bf.solo || (bf.solo === 'prac' ? x.comp === 'prac' : x[bf.solo])))
      .map(x => `<li class="q"><div class="meta"><span>${x.n ? 'N.º ' + x.n : x.comp === 'prac' ? 'Observación' : 'Nueva'}</span><span>${esc(qArea(x))}</span><span>${esc(x.tema)}</span>${x.crit ? '<span class="crit">Crítica</span>' : ''}${x.pend ? '<span class="tag ref">Falta la respuesta</span>' : ''}${x.ini ? '<span class="tag">Siempre en la inicial</span>' : ''}${x.off ? '<span class="tag">Desactivada</span>' : ''}</div><h3>${esc(x.q)}</h3><p class="exp">${esc(x.r)}${x.f || x.autor ? `<br><small>${esc([x.f, x.autor && 'La agregó ' + x.autor].filter(Boolean).join('. '))}</small>` : ''}</p>${admin || Datos.esMia('questions', x.id) && x.area === yo.area ? `<div><button class="txt" data-a="qform" data-id="${esc(x.id)}">Editar</button>${soloAdmin(`<button class="txt" data-a="qelim" data-id="${esc(x.id)}">Eliminar</button>`)}</div>` : ''}</li>`).join('') || '<li class="q">Ninguna pregunta coincide.</li>';
  }
  // Con enEval, la pregunta nueva también entra en la evaluación que está abierta.
  function qForm(id, enEval) {
    const x = id ? bank().find(b => b.id === id) : { q: '', r: '', tema: '', area: admin ? 'Todas' : yo.area, comp: 'tec', f: '' };
    openDlg(`<h2>${id ? 'Editar pregunta' : 'Agregar pregunta'}</h2>${enEval ? `<p class="soft">Queda en el banco y se suma a la evaluación de ${esc(draft.name)}.</p>` : ''}<form id="qf" data-id="${esc(id || '')}" data-ev="${enEval ? 1 : ''}">
      <label>Pregunta<textarea id="q-q" required>${esc(x.q)}</textarea></label><label>Respuesta esperada<textarea id="q-r" required>${esc(x.r)}</textarea></label>
      <label>Tema<input id="q-tema" required list="temas" value="${esc(x.tema)}" autocomplete="off"></label><datalist id="temas">${opts(temas())}</datalist>
      <label>A quién se le pregunta<select id="q-area">${opts(admin ? [['Todas', 'Todas las áreas'], ...areas(), ['Supervisores', 'Supervisores y jefatura']] : [yo.area], x.area)}</select></label>
      <fieldset id="q-divs"></fieldset>
      <label>Tipo<select id="q-comp">${opts([['tec', 'Conocimiento técnico'], ['eo', 'Excelencia Operativa'], ['prac', 'Observación práctica']], x.comp)}</select></label>
      <label>Fuente<input id="q-f" value="${esc(x.f)}" autocomplete="off"></label>
      <label class="chk"><input id="q-crit" type="checkbox" ${x.crit ? 'checked' : ''}>Es crítica (solo sí o no)</label>
      ${soloAdmin(`<label class="chk"><input id="q-ini" type="checkbox" ${x.ini ?? x.clave === 'politica' ? 'checked' : ''}>Sale siempre en la evaluación inicial</label>`)}
      <label class="chk"><input id="q-pend" type="checkbox" ${x.pend ? 'checked' : ''}>Falta completar la respuesta (no sale en el sorteo)</label>
      <label class="chk"><input id="q-off" type="checkbox" ${x.off ? 'checked' : ''}>Desactivada</label>
      <div class="acts"><button class="go">Guardar</button><button type="button" data-a="close">Cancelar</button>${id ? soloAdmin(`<button type="button" data-a="qelim" data-id="${esc(id)}">Eliminar</button>`) : ''}</div></form>`);
    qDivs(x.divs || []);
  }
  // Las evaluaciones guardan su propia copia de cada pregunta, así que eliminar una no cambia notas ni reportes.
  function qElim(id) {
    const x = bank().find(b => b.id === id), n = evals.filter(e => e.items.some(i => i.id === id)).length;
    if (!x) return toast('Esa pregunta ya no está en el banco.');
    openDlg(`<h2>¿Eliminar esta pregunta?</h2><p><b>${esc(x.q)}</b><br><small>${esc([x.n && 'N.º ' + x.n, qArea(x), x.tema].filter(Boolean).join('. '))}</small></p>
      <p class="alert">Se elimina para todos los usuarios y no se puede recuperar.${x.ini ?? x.clave === 'politica' ? ' Es una de las que salen siempre en la evaluación inicial.' : ''}</p>
      ${n ? `<p class="soft">Ya se usó en ${n === 1 ? '1 evaluación, que conserva' : n + ' evaluaciones, que conservan'} la pregunta y su nota.</p>` : ''}
      <div class="acts"><button class="go mal" data-a="qelim2" data-id="${esc(id)}">Sí, eliminarla</button><button data-a="close">Cancelar</button></div>`);
  }
  function qDivs(marcadas) {
    const area = $('#q-area').value, l = L.divsDe(area);
    $('#q-divs').hidden = !l.length;
    $('#q-divs').innerHTML = `<legend>¿A qué división de ${esc(area)}?</legend><p class="soft">Podés marcar varias. Si no marcás ninguna, es para toda el área.</p>${casillas(area, marcadas)}`;
  }
  function pickList() {
    const p = person(draft.person) || {}, used = draft.items.map(i => i.id), q = norm($('#k-q').value).trim();
    const el = new Set(L.eligible(bank(), p).map(x => x.id));
    $('#k-list').innerHTML = bank().filter(x => !x.off && !used.includes(x.id) && (q ? norm(x.q + ' ' + x.tema).includes(q) : el.has(x.id))).map(x => `<div class="line"><span>${esc(x.q)}<br><small>${esc(x.tema)}${x.pend ? '. Falta la respuesta' : ''}</small></span><button data-a="pick" data-id="${esc(x.id)}">Agregar</button></div>`).join('') || '<p>Ninguna pregunta coincide.</p>';
  }

  // Al cerrar la ventana, el aviso sigue a la vista en la página.
  dlg.addEventListener('close', () => document.body.append($('#toast')));

  // ---------- Revisión (en revision.js) ----------
  const R = Revision({ $, esc, L, yo, admin, soloAdmin, opts, plural, fecha, store, toast, write, put, openDlg, dlg, main, db, areas, areaF, f, ambito, textoAmbito, fillFilters, without, bajar, activa: () => view === 'revision' });

  // ---------- navegación ----------
  const views = { personal: vPersonal, grupos: vGrupos, evaluar: vEvaluar, reportes: vReportes, preguntas: vPreguntas, revision: R.ver };
  let view = '', vistaLista = false;
  const go = v => { if (location.hash !== '#' + v) location.hash = v; show(v); };
  function show(v) {
    if (!views[v]) v = 'evaluar';
    const moved = view !== v; view = v;
    document.querySelectorAll('nav a').forEach(a => a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    vistaBar(); views[v](); if (moved) scrollTo(0, 0);
  }
  addEventListener('hashchange', () => { const v = location.hash.slice(1); if (v !== view) show(v); });
  // Datos nuevos: se redibujan las listas, nunca un formulario abierto.
  function refresh() {
    if (vista && ready.people && jefe() && !vistaLista) { vistaLista = true; return show(view); }
    vistaBar();
    if (view === 'personal') { fillFilters(); pList(); } else if (view === 'grupos') { fillFilters(); pGrupos(); } else if (view === 'reportes') { fillFilters(); rep(); } else if (view === 'preguntas') bList(); else if (view === 'revision') R.refrescar(); else if (step() === 1) pPick();
    if (histOpen && dlg.open) hist(histOpen);
  }

  const acts = {
    ...R.acts,
    purga: () => abrirBorrar('evals'), purgag: () => abrirBorrar('grupos'), purga1: () => purga(), purga2, purgacsv: () => bt().copia(bxSel()),
    cuenta() {
      openDlg(`<div><h2>${esc(yo.nombre)}</h2><p class="soft">Usuario: ${esc(yo.usuario)}. ${admin ? 'Administrador' : 'Supervisor de ' + esc(yo.area)}</p></div>
        <form id="cf"><label>Contraseña nueva<input id="c-1" type="password" minlength="10" required autocomplete="new-password"><small>Al menos 10 caracteres.</small></label><p class="err" id="c-err" hidden></p><div class="acts"><button class="go">Cambiar contraseña</button></div></form>
        <div class="acts">${soloAdmin('<button data-a="usuarios">Usuarios</button>')}${Instalar.boton('')}<button data-a="salir">Cerrar sesión</button><button data-a="close">Volver</button></div>`);
    },
    gform: d => { if (!grupos || !ready.people) return toast('Los grupos todavía están cargando.'); gForm(d.id); }, gcsv: () => gExcel(), qnueva: () => qForm('', true),
    delg(d) { const g = grupos.find(g => g.id === d.id); if (g) write(() => db.doc('grupos/' + g.id).delete(), 'Grupo borrado.', () => write(() => db.doc('grupos/' + g.id).set(without(g)), 'Grupo recuperado.')); },
    usuarios, uform: d => uForm(d.id),
    async delu(d) {
      const u = usus.find(u => u.id === d.id), b = $('#dlgBody [data-a=delu]');
      if (!$('#uf .alert')) { $('#uf .acts').insertAdjacentHTML('beforebegin', `<p class="alert">${esc(u.nombre || u.usuario)} ya no va a poder entrar. Sus evaluaciones se conservan.</p>`); b.textContent = 'Sí, quitar acceso'; return; }
      b.disabled = true;
      try { await Datos.usuarios('borrar', { id: u.id }); usuarios('Acceso quitado.'); } catch (x) { uError(x); b.disabled = false; }
    },
    salir() { const rp = R.pendiente(); if (rp && !dlgBody.querySelector('.alert')) { dlgBody.insertAdjacentHTML('afterbegin', `<p class="alert">Hay algo sin guardar: ${esc(rp)}. Si cerrás sesión se pierde. Volvé a tocar «Cerrar sesión» para confirmar.</p>`); return; } if (draft && L.answered(draft.items).length && !dlgBody.querySelector('.alert')) { dlgBody.insertAdjacentHTML('afterbegin', `<p class="alert">Hay una evaluación sin guardar, la de ${esc(draft.name)}. Si cerrás sesión se pierde. Volvé a tocar «Cerrar sesión» para confirmar.</p>`); return; } Datos.salir(); },
    resume() { listo = null; dlg.close(); go('evaluar'); }, start: d => start(d.id), force: d => start(d.id, true), hist: d => hist(d.id), close: () => dlg.close(),
    person: d => personForm(d.id), import: importForm, qform: d => qForm(d.id), qelim: d => qElim(d.id),
    async qelim2(d) { const b = $('#dlgBody [data-a=qelim2]'); b.disabled = true; if (await write(() => db.doc('questions/' + d.id).delete(), 'Pregunta eliminada.')) dlg.close(); else b.disabled = false; }, save, csv: () => download(false), csv2: () => download(true),
    mode(d) { const p = person(draft.person); if (!p || draft.edit || L.answered(draft.items).length) return; draft.mode = d.v; store.set('evq-modo', d.v); draft.items = L.draw(bank(), p, d.v, evals.filter(e => e.person === p.id), draft.tipo).map(toItem); saveDraft(); vEvaluar(); },
    chip(d) { f.area = d.v; store.set('evq-filtros', { area: f.area }); pPick(); },
    rsec(d) { rsec = d.v; rep(); if (dlg.open) return; $(`#rtabs [data-v="${d.v}"]`)?.focus({ preventScroll: true }); },
    otra() { listo = null; vEvaluar(); scrollTo(0, 0); },
    back1() { if (draft.edit || L.answered(draft.items).length) return acts.discard(); draft = null; saveDraft(); vEvaluar(); }, back2: () => goStep(2), back3() { goStep(3); },
    begin() { if (!draft.evaluador.trim()) { $('#e-eval').focus(); return toast('Escribí quién evalúa para poder empezar.'); } if (draft.date > L.today()) return toast('La fecha no puede ser futura.'); store.set('evq-quien', draft.evaluador.trim()); goStep(draft.edit || draft.items.every(i => i.s != null) ? 4 : 3); },
    jump(d) { draft.cur = +d.n; goStep(3); $('#ask')?.focus({ preventScroll: true }); },
    missing() { draft.cur = draft.items.findIndex(i => i.s == null); goStep(3); },
    prev() { if (draft.cur > 0) { draft.cur--; goStep(3); } else goStep(2); },
    next() { if (draft.cur + 1 < draft.items.length) { draft.cur++; goStep(3); $('#ask')?.focus({ preventScroll: true }); } else goStep(4); },
    ans(d) {
      const i = draft.items[draft.cur], cur = draft; i.s = +d.s; saveDraft(); sPregunta(); $(`.ans [data-s="${d.s}"]`)?.focus({ preventScroll: true });
      // Un Sí no necesita más datos: pasa solo a la siguiente.
      if (i.s === 2) setTimeout(() => { if (draft === cur && view === 'evaluar' && draft.step === 3 && draft.items[draft.cur] === i && i.s === 2) acts.next(); }, 350);
    },
    causa(d) { const i = draft.items[draft.cur]; i.causa = i.causa === d.v ? '' : d.v; saveDraft(); sPregunta(); $(`[data-a="causa"][data-v="${d.v}"]`)?.focus({ preventScroll: true }); },
    swap() {
      const p = person(draft.person), cur = draft.items[draft.cur], used = draft.items.map(i => i.id); if (!p) return;
      const pool = L.eligible(bank(), p).filter(q => q.comp === cur.comp && !used.includes(q.id));
      if (!pool.length) return toast('No quedan más preguntas de ese tipo.');
      draft.items[draft.cur] = toItem(pool[Math.floor(Math.random() * pool.length)]); saveDraft(); sPregunta();
    },
    delq() { const at = draft.cur, [x] = draft.items.splice(at, 1), cur = draft; goStep(draft.items.length ? 3 : 4); toast('Pregunta quitada.', () => { if (draft !== cur) return; draft.items.splice(at, 0, x); draft.cur = at; saveDraft(); if (view === 'evaluar') goStep(3); }); },
    addq() { openDlg(`<h2>Agregar otra pregunta</h2><label>Buscar en el banco<input id="k-q" type="search" autocomplete="off"></label><div id="k-list"></div><div class="acts"><button data-a="qnueva">Escribir una nueva</button><button data-a="close">Cerrar</button></div>`); pickList(); },
    pick(d) { const q = bank().find(b => b.id === d.id); if (!q) return; draft.items.push(toItem(q)); draft.cur = draft.items.length - 1; dlg.close(); goStep(3); },
    discard() { const old = draft; draft = null; saveDraft(); go(old.edit ? 'personal' : 'evaluar'); if (!old.edit) toast('Evaluación descartada.', () => { draft = old; saveDraft(); go('evaluar'); }); },
    edit(d) {
      const e = evals.find(x => x.id === d.id), p = e && person(e.person); if (!p) return;
      if (draft && !draft.edit && L.answered(draft.items).length) return toast(`Primero guardá o descartá la evaluación de ${draft.name}.`);
      const m = new Map(bank().map(q => [q.id, q]));
      listo = null; draft = { step: 4, cur: 0, edit: e.id, person: p.id, name: p.name, mode: e.mode, tipo: e.tipo, evaluador: e.evaluador, date: e.date, obs: e.obs || '', items: e.items.map(i => ({ ...i, r: m.get(i.id)?.r || '' })) };
      saveDraft(); dlg.close(); go('evaluar');
    },
    delev(d) { const e = evals.find(x => x.id === d.id); if (e) write(() => db.doc('evals/' + e.id).delete(), 'Evaluación borrada.', () => write(() => db.doc('evals/' + e.id).set(without(e)), 'Evaluación recuperada.')); },
    async baja(d) { const p = person(d.id); if (await write(() => db.doc('people/' + p.id).set({ ...without(p), baja: p.baja ? '' : L.today() }), p.baja ? 'Persona reactivada.' : 'Dada de baja. Su historial se conserva.')) dlg.close(); },
    async delp(d) { const p = person(d.id); if (await write(() => db.doc('people/' + p.id).delete(), 'Persona borrada.', () => write(() => db.doc('people/' + p.id).set(without(p)), 'Persona recuperada.'))) dlg.close(); },
  };
  document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) acts[b.dataset.a]?.(b.dataset); });
  document.addEventListener('input', e => {
    const t = e.target, v = t.value;
    if (view === 'revision' && R.input(t)) return;
    if (t.id === 'x-q') { bx.q = v; bxList(); } else if (t.id === 's-q') { pick.q = v; pPick(); } else if (t.id === 'f-q') { f.q = v; pList(); } else if (t.id === 'b-q') { bf.q = v; bList(); } else if (t.id === 'k-q') pickList();
    else if (t.id === 'i-text') { const r = L.parsePeople(v, areas(), people); $('#i-prev').textContent = v.trim() ? `${plural(r.out.length, 'persona nueva', 'personas nuevas')}.${r.dup.length ? ` ${plural(r.dup.length, 'repetida, no se agrega', 'repetidas, no se agregan')}.` : ''}${r.bad.length ? ` ${plural(r.bad.length, 'fila', 'filas')} sin nombre o sin área.` : ''}` : ''; }
    else if (['p-area', 'p-area2', 'p-puesto'].includes(t.id)) pDiv();
    else if (draft && view === 'evaluar') {
      if (t.dataset.note) draft.items[t.dataset.note].nota = v; else if (t.id === 'e-eval') draft.evaluador = v; else if (t.id === 'e-obs') draft.obs = v; else if (t.id === 'e-date') draft.date = v; else if (t.id === 'e-tipo') { draft.tipo = v; const p = person(draft.person); if (p && !draft.edit && !L.answered(draft.items).length) { draft.items = L.draw(bank(), p, draft.mode, evals.filter(e => e.person === p.id), v).map(toItem); draft.cur = 0; saveDraft(); vEvaluar(); $('#e-tipo').focus(); } } else return;
      saveDraft();
    }
  });
  document.addEventListener('change', e => {
    if (e.target.id === 'g-area') { gx.area = e.target.value; gx.sel.clear(); return gAsis(); }
    if (e.target.id === 'g-all' || e.target.dataset.g) {
      const t = e.target, id = t.dataset.g, m = i => t.checked ? gx.sel.add(i) : gx.sel.delete(i), top = $('.borrar').scrollTop;
      id ? m(id) : document.querySelectorAll('[data-g]').forEach(i => m(i.dataset.g));
      gAsis(); $('.borrar').scrollTop = top;
      return (id ? [...document.querySelectorAll('[data-g]')].find(i => i.dataset.g === id) : $('#g-all'))?.focus({ preventScroll: true });
    }
    if (e.target.closest('#uf')) $('#uf-err').hidden = true;
    if (e.target.closest('#p-divs')) { $('#p-divs').dataset.mano = 1; return; }
    if (e.target.id === 'q-area') return qDivs([]);
    if (e.target.id === 'uf-rol') { $('#uf-larea').hidden = e.target.value === 'admin'; return; }
    const x = e.target, xk = { 'x-per': 'per', 'x-area': 'area', 'x-de': 'de', 'x-a': 'a' }[x.id];
    if (xk) { bx[xk] = x.value; $('#x-rango').hidden = bx.per !== 'rango'; return bxList(); }
    if (x.id === 'x-all' || x.dataset.x) {
      const marcar = id => x.checked ? bx.sel.add(id) : bx.sel.delete(id);
      x.dataset.x ? marcar(x.dataset.x) : bxVis().forEach(v => marcar(v.id));
      const id = x.dataset.x, top = $('.borrar').scrollTop; bxList(); $('.borrar').scrollTop = top;
      return (id ? [...document.querySelectorAll('[data-x]')].find(i => i.dataset.x === id) : $('#x-all'))?.focus({ preventScroll: true });
    }
    if (e.target.id === 'v-sel') { vista = e.target.value; store.set('evq-vista', vista || null); bf.area = ''; vistaLista = true; return show(view); }
    const k = { 'f-area': 'area', 'f-estado': 'estado', 'f-period': 'period' }[e.target.id], b = { 'b-area': 'area', 'b-solo': 'solo' }[e.target.id];
    if (k) { f[k] = e.target.value; store.set('evq-filtros', { area: f.area }); view === 'reportes' ? rep() : view === 'grupos' ? pGrupos() : view === 'revision' ? R.refrescar() : pList(); } else if (b) { bf[b] = e.target.value; bList(); }
  });
  document.addEventListener('submit', async e => {
    e.preventDefault(); const F = e.target, btn = F.querySelector('.go'), val = id => $(id).value.trim(); if (btn.disabled) return; btn.disabled = true;
    try {
      if (F.id === 'cf') {
        try { await Datos.cambiarClave($('#c-1').value); dlg.close(); toast('Contraseña cambiada.'); }
        catch (x) { const er = $('#c-err'); er.textContent = x.code === 'same_password' ? 'Es la misma contraseña de antes.' : x.code === 'weak_password' ? 'Esa contraseña es muy débil.' : 'No se pudo cambiar. Intentá de nuevo.'; er.hidden = false; }
      } else if (F.id === 'gf') {
        const er = $('#g-err'), mal = t => { er.textContent = t; er.hidden = false; }, date = $('#g-date').value, tema = val('#g-tema').replace(/\s+/g, ' ');
        er.hidden = true;
        if (date > L.today()) return mal('La fecha no puede ser futura.');
        if (!tema) return mal('Escribí el tema de la reunión.');
        if (!gx.area) return mal('Elegí el área.');
        if (!gx.sel.size) return mal('Marcá al menos a una persona que asistió.');
        const doc = { date, tema, area: gx.area, dirige: admin ? val('#g-dirige') || yo.nombre : yo.nombre, notas: val('#g-notas'), asistentes: [...gx.sel], at: gx.at || Date.now() };
        const gid = gx.id || (F.dataset.nuevo ||= db.collection('grupos').doc().id);
        btn.textContent = 'Guardando…';
        const bien = await write(() => put('grupos/' + gid, doc), gx.id ? 'Cambios guardados.' : 'Grupo registrado.');
        btn.textContent = 'Guardar';
        if (bien && F.isConnected) { if (f.period !== 'todo') f.period = date.slice(0, 7); dlg.close(); refresh(); }
      } else if (F.id === 'uf') {
        const id = F.dataset.id, rol = $('#uf-rol')?.value || 'admin', area = rol === 'supervisor' ? $('#uf-area').value : '', texto = btn.textContent;
        $('#uf-err').hidden = true;
        if (rol === 'supervisor' && !area) { $('#uf-err').textContent = 'Elegí el área que supervisa.'; $('#uf-err').hidden = false; return; }
        btn.textContent = 'Guardando…';
        try {
          await Datos.usuarios(id ? 'editar' : 'crear', { id, nombre: val('#uf-nombre'), usuario: Datos.limpiarUsuario(val('#uf-usuario')), rol, area, clave: $('#uf-clave').value });
          if (F.isConnected) usuarios(id ? 'Cambios guardados.' : 'Usuario creado.');
        } catch (x) { if (F.isConnected) { uError(x); btn.textContent = texto; } }
      } else if (F.id === 'xf') {
        const er = $('#x-err'), ids = bxSel().map(v => v.id), ok = $('#x-ok');
        if (ok && norm(ok.value).trim() !== 'borrar') { er.textContent = 'Escribí la palabra BORRAR para confirmar.'; er.hidden = false; return ok.focus(); }
        btn.textContent = 'Borrando…';
        const fuera = [], bien = await write(() => db.borrar(bx.tipo, ids, l => fuera.push(...l)));
        if (draft?.edit && fuera.includes(draft.edit)) { draft = null; saveDraft(); }
        if (!F.isConnected) return;
        const T = bt(), queda = T.lista().length;
        if (bien) { openDlg(`<div class="hecho" role="status"><h2>${T.cuantos(fuera.length)} borrad${T.o}${fuera.length === 1 ? '' : 's'}</h2><p>${queda ? `${queda === 1 ? 'Queda' : 'Quedan'} ${T.cuantos(queda)}.` : `Ya no queda ${T.o === 'a' ? 'ninguna' : 'ninguno'} guardad${T.o}.`}</p></div><div class="acts"><button class="go" data-a="close">Listo</button></div>`); $('#dlgBody .go').focus(); }
        else { btn.textContent = 'Reintentar'; er.textContent = fuera.length ? `Se borraron ${fuera.length} de ${ids.length}. Reintentá para borrar lo demás.` : 'No se borró nada. Intentá de nuevo.'; er.hidden = false; }
      } else if (F.id === 'pf') {
        const id = F.dataset.id, name = val('#p-name').replace(/\s+/g, ' '), a = val('#p-area'), er = $('#p-err');
        if (!name || !a) return;
        if (people.some(p => p.id !== id && norm(p.name) === norm(name))) { er.textContent = 'Ya hay alguien con ese nombre. Agregá el segundo apellido para distinguirlos.'; er.hidden = false; return; }
        const doc = { ...(id ? without(person(id)) : { alta: L.today(), baja: '' }), name, area: areas().find(x => norm(x) === norm(a)) || a, area2: norm($('#p-area2').value) === norm(a) ? '' : $('#p-area2').value, puesto: val('#p-puesto'), sup: $('#p-sup').checked || !!$('#p-cubre').value, cubre: $('#p-cubre').value};
        // Si nadie tocó las casillas, la división sigue saliendo del puesto.
        delete doc.div; delete doc.divs;
        if ($('#p-divs').dataset.mano) doc.divs = [...document.querySelectorAll('#p-divs :checked')].map(i => i.value);
        // Mismo id si se reintenta, para no duplicar a la persona.
        const pid = id || (F.dataset.nuevo ||= db?.collection('people').doc().id || '');
        btn.textContent = 'Guardando…';
        const lento = setTimeout(() => { er.textContent = 'Sigue guardando. No cerrés esta ventana todavía; si tarda más, revisá tu internet.'; er.hidden = false; }, 8000);
        const ok = await write(() => put('people/' + pid, doc), id ? 'Cambios guardados.' : '');
        clearTimeout(lento); er.hidden = true; btn.textContent = 'Guardar';
        if (!ok || !F.isConnected) return;
        if (id) return dlg.close();
        openDlg(`<div class="hecho" role="status"><h2>Persona guardada</h2><p><b>${esc(name)}</b> ya está en ${esc(areaTxt(doc))}.</p></div><div class="acts"><button class="go" data-a="person">Agregar a otra persona</button><button data-a="close">Listo</button></div>`);
        $('#dlgBody .go').focus();
      } else if (F.id === 'if') {
        const { out } = L.parsePeople($('#i-text').value, areas(), people); if (!out.length) return toast('No hay personas nuevas en la lista.');
        let n = 0;
        for (const p of out) { if (!await write(() => put('people/' + db.collection('people').doc().id, { ...p, alta: L.today(), baja: '' }))) break; $('#i-prev') && ($('#i-prev').textContent = `Guardando ${++n} de ${out.length}`); }
        if (n === out.length) { dlg.close(); toast(`${plural(n, 'persona agregada', 'personas agregadas')}.`); } else if ($('#i-prev')) $('#i-prev').textContent = `Se guardaron ${n} de ${out.length}. Volvé a darle a Agregar personal: las guardadas no se repiten.`;
      } else if (F.id === 'qf') {
        const id = F.dataset.id, old = id ? bank().find(b => b.id === id) : { n: null };
        const doc = { ...without(old), q: val('#q-q'), r: val('#q-r'), tema: temas().find(t => norm(t) === norm(val('#q-tema'))) || val('#q-tema'), area: $('#q-area').value, comp: $('#q-comp').value, f: val('#q-f'), crit: $('#q-crit').checked, pend: $('#q-pend').checked, off: $('#q-off').checked };
        doc.divs = L.divsDe(doc.area).length ? [...document.querySelectorAll('#q-divs :checked')].map(i => i.value) : []; if (!doc.divs.length) delete doc.divs;
        if ($('#q-ini')) doc.ini = $('#q-ini').checked;
        if (old.area2 && old.area !== doc.area) doc.area2 = '';
        if (!doc.q || !doc.r || !doc.tema) return;
        const qid = id || (F.dataset.nuevo ||= db?.collection('questions').doc().id || '');
        if (!await write(() => put('questions/' + qid, doc), 'Pregunta guardada.')) return;
        if (!F.isConnected) return;
        dlg.close();
        if (F.dataset.ev && draft && view === 'evaluar' && !draft.items.some(i => i.id === qid)) { draft.items.push(toItem({ ...doc, id: qid })); draft.cur = draft.items.length - 1; goStep(3); toast('Pregunta guardada y agregada a esta evaluación.'); }
      }
    } finally { btn.disabled = false; }
  });

  // ---------- arranque ----------
  show(location.hash.slice(1) || 'evaluar');
  const vivas = new Set(['people', 'evals', 'questions']);
  const lento = setTimeout(() => status('Todavía no se conecta con los datos guardados. Revisá tu internet.'), 10000);
  const sub = (name, set) => db.collection(name).onSnapshot(s => {
    confirmar(name, s.docs);
    set(s.docs.map(d => ({ ...d.data(), id: d.id })));
    ready[name] = true; vivas.delete(name); if (!vivas.size) { clearTimeout(lento); status(''); }
    refresh();
  }, () => { clearTimeout(lento); status('No se pudieron abrir los datos guardados. Volvé a abrir la app.'); });
  // Los grupos van aparte: si fallan, el resto de la app sigue funcionando.
  db.collection('grupos').onSnapshot(s => { confirmar('grupos', s.docs); grupos = s.docs.map(d => ({ ...d.data(), id: d.id })); if (view === 'grupos') { fillFilters(); pGrupos(); } if (histOpen && dlg.open) hist(histOpen); }, () => { if (view === 'grupos' && $('#g-res')) $('#g-res').innerHTML = '<h2>No se pudieron abrir los grupos</h2><p>Revisá tu internet y volvé a abrir la app.</p>'; });
  R.conectar(confirmar);
  sub('people', v => people = v); sub('evals', v => evals = v);
  sub('questions', v => over = v.sort((a, b) => (a.n ?? 9999) - (b.n ?? 9999) || a.id.localeCompare(b.id)));
});
