// Cálculos puros: nota, resultado, sorteo de preguntas y reportes. Sin DOM.
const Logic = (() => {
  const META = 85, MINIMO = 70;
  const RES = {
    ok: { t: 'Conforme', que: 'Reconocimiento; puede apoyar como tutor' },
    ref: { t: 'Refuerzo', que: 'Repasar los puntos fallados en la semana' },
    rec: { t: 'Recapacitación', que: 'Práctica acompañada y nueva evaluación en 15 días' },
  };
  const answered = items => items.filter(i => i.s === 0 || i.s === 1 || i.s === 2);
  const pct = items => {
    const a = answered(items);
    return a.length ? Math.round(a.reduce((s, i) => s + i.s, 0) / (a.length * 2) * 100) : null;
  };
  const result = nota => nota == null ? null : nota >= META ? 'ok' : nota >= MINIMO ? 'ref' : 'rec';
  const critFails = items => items.filter(i => i.crit && i.s === 0);

  const pad = n => String(n).padStart(2, '0');
  const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const shuffle = (a, rnd = Math.random) => {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };

  // Una persona puede tener una segunda área.
  const areasOf = p => [p.area, p.area2].filter(Boolean);

  // Divisiones por área. Las de cada persona salen de su puesto, salvo que se le elijan otras.
  const DIVS = {
    Limpieza: [['banos', 'Baños', /\bbanos?\b|sanitario/], ['foodcourt', 'Foodcourt', /food ?court|comidas/], ['pasillos', 'Pasillos', /pasillo|\bzona\b/], ['verticales', 'Verticales (gradas y ascensores)', /vertical|gradas|ascensor|elevador/]],
    Mantenimiento: [['ac', 'Técnicos de A/C', /\ba\/?c\b|\baires?\b/], ['jardineria', 'Jardinería', /jardin/], ['electricistas', 'Electricistas', /electric/], ['fontaneros', 'Fontaneros', /fontaner|plomer/], ['tecnicos', 'Técnicos de mantenimiento', /tecnic|mantenimiento|mmto/], ['alturas', 'Trabajo en alturas (certificados)', /altura/]],
    'Servicio al cliente': [['lider', 'Líder de proceso', /lider/], ['kiosko', 'Kiosko', /kios[ck]o/]],
  };
  const divsDe = area => DIVS[area] || [];
  const divPuesto = (p, area) => {
    const t = String(p.puesto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), l = divsDe(area).filter(d => d[2].test(t)).map(d => d[0]);
    // «Técnico» aparece en varios puestos: solo cuenta si no hay otra división más precisa.
    return l.length > 1 ? l.filter(k => k !== 'tecnicos') : l;
  };
  // Las divisiones de una persona, que pueden ser varias. Una lista vacía elegida a mano significa que le tocan todas.
  const divsOf = (p, area) => p.divs || p.div ? (p.divs || [p.div]).filter(k => divsDe(area).some(d => d[0] === k)) : divPuesto(p, area);
  const divTxt = k => Object.values(DIVS).flat().find(d => d[0] === k)?.[1] || '';
  // Una pregunta sin divisiones marcadas es para toda el área.
  const paraDiv = (q, divs) => !q.divs?.length || !divs.length || q.divs.some(k => divs.includes(k));

  // La pregunta también puede ser de dos áreas. A un supervisor le tocan todas las del área que cubre.
  const own = (q, person) => areasOf(q).some(a => a === person.cubre || areasOf(person).includes(a) && paraDiv(q, divsOf(person, a)));

  // Preguntas que le tocan a una persona según su área y si es supervisor.
  const eligible = (bank, person) => bank.filter(q => !q.off && !q.pend &&
    (q.area === 'Todas' || own(q, person) || (q.area === 'Supervisores' && person.sup)));

  // Las que salen siempre en la evaluación inicial.
  const fijas = (bank, person) => eligible(bank, person).filter(q => (q.ini ?? q.clave === 'politica') && q.comp !== 'prac').sort((a, b) => (a.n ?? 9999) - (b.n ?? 9999));

  // Sortea primero lo que menos veces se le ha preguntado.
  function draw(bank, person, mode, history, tipo = '', rnd = Math.random) {
    const times = {};
    history.forEach(e => e.items.forEach(i => { times[i.id] = (times[i.id] || 0) + 1; }));
    const pool = shuffle(eligible(bank, person), rnd).sort((a, b) => (times[a.id] || 0) - (times[b.id] || 0));
    const out = [];
    const take = (n, test) => pool.filter(q => !out.includes(q) && test(q)).slice(0, n).forEach(q => out.push(q));
    const full = mode === 'completa';
    if (full) {
      const propia = pool.some(q => q.comp === 'prac' && own(q, person));
      const prac = q => q.comp === 'prac' && (propia ? own(q, person) : q.area === 'Todas');
      take(2, q => prac(q) && q.crit);
      take(5 - out.length, prac);
    }
    // A los certificados en alturas siempre se les pregunta de eso.
    const alt = areasOf(person).some(a => divsOf(person, a).includes('alturas')) ? (full ? 1 : 2) : 0;
    const altura = q => q.comp === 'tec' && q.divs?.includes('alturas');
    const base = out.length, nTec = full ? 3 : 6, nEo = full ? 2 : 4;
    // La primera evaluación lleva todas las marcadas como fijas, para comparar a todos con el mismo punto de partida.
    const ini = tipo === 'Inicial' ? fijas(bank, person) : [];
    if (ini.length) {
      const total = base + Math.max(10 - base, ini.length + alt), falta = () => total - out.length;
      ini.forEach(q => out.push(q));
      if (person.sup) take(Math.min(1, falta()), q => q.area === 'Supervisores');
      take(Math.min(alt, falta()), altura);
      take(Math.min(1, falta()), q => q.comp === 'tec' && q.crit && own(q, person));
      take(falta(), q => q.comp === 'tec' && own(q, person));
      take(falta(), q => q.comp !== 'prac');
      return out;
    }
    if (person.sup) take(full ? 1 : 2, q => q.area === 'Supervisores');
    take(alt, altura);
    take(1, q => q.comp === 'tec' && q.crit);
    const left = () => Math.max(0, base + nTec - out.length);
    // Al menos la mitad de lo técnico es propio del área, si hay.
    take(Math.ceil(left() / 2), q => q.comp === 'tec' && own(q, person));
    take(left(), q => q.comp === 'tec');
    const eo0 = out.length;
    // La auditoría siempre pregunta cómo se aplican los pilares.
    take(1, q => q.clave === 'pilar');
    take(nEo - (out.length - eo0), q => q.comp === 'eo');
    take(Math.max(0, 10 - out.length), q => q.comp !== 'prac');
    return out;
  }

  const byDate = (a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : (b.at || 0) - (a.at || 0);
  const inPeriod = (e, period) => period === 'todo' || e.date.slice(0, 7) === period;

  // Una fila por persona: su última evaluación del período.
  function roster(people, evals, period) {
    const rows = [];
    for (const p of people) {
      const mine = evals.filter(e => e.person === p.id).sort(byDate);
      const ev = mine.find(e => inPeriod(e, period)) || null;
      if (!ev) {
        if (period === 'todo') { if (p.baja) continue; }
        else if ((p.alta || '').slice(0, 7) > period || (p.baja && p.baja.slice(0, 7) <= period)) continue;
      }
      rows.push({ p, ev, last: mine[0] || null, count: mine.length });
    }
    return rows;
  }

  const avg = a => a.length ? Math.round(a.reduce((s, x) => s + x, 0) / a.length) : null;

  function report(rows) {
    const done = rows.filter(r => r.ev), miss = rows.filter(r => !r.ev);
    const temas = {}, qs = {}, causas = {}, areas = {};
    for (const r of rows) for (const a of areasOf(r.p)) (areas[a] ||= []).push(r);
    for (const r of done) {
      const mine = {};
      for (const i of answered(r.ev.items)) {
        (mine[i.tema] ||= []).push(i);
        const q = qs[i.id] ||= { id: i.id, q: i.q, tema: i.tema, items: [], who: [] };
        q.items.push(i);
        if (i.s < 2) { q.who.push({ r, i }); const c = i.causa || 'Sin anotar'; causas[c] = (causas[c] || 0) + 1; }
      }
      r.temas = Object.entries(mine).map(([tema, items]) => ({ tema, pct: pct(items), pts: items.reduce((s, i) => s + i.s, 0), max: items.length * 2 }));
      for (const t of r.temas) {
        const x = temas[t.tema] ||= { tema: t.tema, items: [], people: 0, weak: [] };
        x.items.push(...mine[t.tema]); x.people++;
        if (t.pct < MINIMO) x.weak.push({ r, ...t });
      }
    }
    const temaRows = Object.values(temas).map(t => ({ ...t, pct: pct(t.items), weak: t.weak.sort((a, b) => a.pct - b.pct) })).sort((a, b) => a.pct - b.pct);
    return {
      done, miss, avg: avg(done.map(r => r.ev.nota)),
      rec: done.filter(r => result(r.ev.nota) === 'rec'),
      crit: done.filter(r => critFails(r.ev.items).length),
      weak: done.filter(r => r.ev.nota < META || critFails(r.ev.items).length).sort((a, b) => a.ev.nota - b.ev.nota),
      temas: temaRows,
      areas: Object.entries(areas).map(([area, rs]) => {
        const d = rs.filter(r => r.ev), t = {};
        d.forEach(r => r.ev.items.forEach(i => (t[i.tema] ||= []).push(i)));
        const worst = Object.entries(t).map(([tema, it]) => ({ tema, pct: pct(it) })).sort((a, b) => a.pct - b.pct)[0];
        return { area, total: rs.length, done: d.length, avg: avg(d.map(r => r.ev.nota)), worst };
      }).sort((a, b) => (a.avg ?? 999) - (b.avg ?? 999)),
      questions: Object.values(qs).map(q => ({ ...q, pct: pct(q.items) })).filter(q => q.who.length).sort((a, b) => a.pct - b.pct || b.who.length - a.who.length),
      causas: Object.entries(causas).sort((a, b) => b[1] - a[1]),
    };
  }

  // Revisión de un checklist: la nota es el porcentaje que cumple, sin contar lo que no aplica.
  function cuenta(items) {
    const n = v => items.filter(i => i.s === v).length, si = n('si'), no = n('no'), na = n('na');
    return { si, no, na, faltan: items.length - si - no - na, nota: si + no ? Math.round(si / (si + no) * 100) : null };
  }
  // Cuándo toca la siguiente. «mes» es el mismo día del mes que sigue, o el último si ese día no existe.
  function proxima(fecha, cada) {
    if (!cada) return '';
    const [a, m, d] = fecha.split('-').map(Number);
    return today(cada === 'mes' ? new Date(a, m, Math.min(d, new Date(a, m + 1, 0).getDate())) : new Date(a, m - 1, d + +cada));
  }

  // Lista pegada desde Excel: Nombre, Área, Puesto (tabulador, punto y coma o coma).
  function parsePeople(text, areas, existing) {
    const key = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
    const seen = new Set(existing.map(p => key(p.name))), out = [], dup = [], bad = [];
    text.split(/\r?\n/).forEach((line, idx) => {
      if (!line.trim()) return;
      const sep = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
      const [name = '', area = '', puesto = ''] = line.split(sep).map(s => s.trim().replace(/^"|"$/g, ''));
      if (idx === 0 && /^nombres?\b/.test(key(name)) && /^area/.test(key(area))) return;
      if (!name || !area) { bad.push(line.trim()); return; }
      if (seen.has(key(name))) { dup.push(name); return; }
      seen.add(key(name));
      const known = [...areas, ...out.map(o => o.area)].find(a => key(a) === key(area));
      out.push({ name: name.replace(/\s+/g, ' '), area: known || area, puesto, sup: /supervis|jef[ea]/.test(key(puesto)) });
    });
    return { out, dup, bad };
  }

  return { META, MINIMO, RES, answered, pct, result, critFails, today, areasOf, divsDe, divPuesto, divsOf, divTxt, paraDiv, eligible, fijas, draw, byDate, inPeriod, roster, report, cuenta, proxima, parsePeople };
})();
if (typeof module !== 'undefined') module.exports = Logic;
