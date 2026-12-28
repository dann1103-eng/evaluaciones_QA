// Arma un archivo de Excel (.xlsx) sin librerías: varias hojas, encabezado con filtro, fechas reales y anchos de columna.
// hoja: { nombre, titulo, detalle, cols: [{ t, w, tipo }], filas: [[valor]], pie: [valor] }. tipo: 'fecha' (AAAA-MM-DD), 'centro' o nada.
// Un valor puede ser { v, color } con color 'ok', 'ref' o 'rec'.
const Excel = (() => {
  const txt = v => String(v).replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const letra = n => { let s = ''; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
  const serie = f => { const [a, m, d] = f.split('-').map(Number); return Date.UTC(a, m - 1, d) / 864e5 + 25569; };
  const E = { titulo: 1, detalle: 2, cabeza: 3, texto: 4, fecha: 5, centro: 6, ok: 7, ref: 8, rec: 9, pie: 10, pieCentro: 11 };
  const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

  const relleno = c => `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`;
  const xf = (font, fill, border, h, num = 0) => `<xf numFmtId="${num}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="${border ? 'center' : 'bottom'}"${h ? ` horizontal="${h}"` : ''}${border ? ' wrapText="1"' : ''}/></xf>`;
  const lado = l => `<${l} style="thin"><color rgb="FFC9D6DA"/></${l}>`;
  const ESTILOS = `${XML}<styleSheet ${NS}><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="16"/><color rgb="FF12323A"/><name val="Calibri"/></font><font><sz val="11"/><color rgb="FF46626A"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="7"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${['0A6D77', 'D3F0EE', 'FFF0BF', 'FFD5CC', 'EAF1F3'].map(relleno).join('')}</fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${['left', 'right', 'top', 'bottom'].map(lado).join('')}<diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="12"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${xf(1, 0, 0)}${xf(2, 0, 0)}${xf(3, 2, 1, 'center')}${xf(0, 0, 1)}${xf(0, 0, 1, 'center', 164)}${xf(0, 0, 1, 'center')}${xf(4, 3, 1, 'center')}${xf(4, 4, 1, 'center')}${xf(4, 5, 1, 'center')}${xf(4, 6, 1)}${xf(4, 6, 1, 'center')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

  function celda(c, f, v, s) {
    const r = `r="${letra(c)}${f}" s="${s}"`;
    if (v == null || v === '') return `<c ${r}/>`;
    return typeof v === 'number' ? `<c ${r}><v>${v}</v></c>` : `<c ${r} t="inlineStr"><is><t xml:space="preserve">${txt(v)}</t></is></c>`;
  }
  function dato(c, f, x, col) {
    const { v, color } = x && typeof x === 'object' ? x : { v: x };
    if (col.tipo === 'fecha' && v) return celda(c, f, serie(v), E.fecha);
    return celda(c, f, v, color ? E[color] : col.tipo ? E.centro : E.texto);
  }
  // Excel no siempre ajusta solo el alto de las filas con texto largo, así que se calcula aquí.
  const alto = (fila, cols) => Math.max(1, ...fila.map((x, c) => String((x && typeof x === 'object' ? x.v : x) ?? '').split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / (cols[c].w - 1))), 0)));
  const px = n => Math.min(400, n * 15 + 5);
  function hoja({ titulo, detalle, cols, filas, pie }, i) {
    const f0 = 4, fin = f0 + filas.length, ult = letra(cols.length - 1);
    const fila = (n, h, celdas) => `<row r="${n}" ht="${h}" customHeight="1">${celdas}</row>`;
    return `${XML}<worksheet ${NS}><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0"${i ? '' : ' tabSelected="1"'}><pane xSplit="1" ySplit="${f0}" topLeftCell="B${f0 + 1}" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="B${f0 + 1}" sqref="B${f0 + 1}"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>
<cols>${cols.map((c, k) => `<col min="${k + 1}" max="${k + 1}" width="${c.w}" customWidth="1"/>`).join('')}</cols><sheetData>${fila(1, 24, celda(0, 1, titulo, E.titulo))}${fila(2, 18, celda(0, 2, detalle, E.detalle))}
${fila(f0, px(alto(cols.map(c => c.t), cols.map(c => ({ w: c.w - 3 })))) + 6, cols.map((c, k) => celda(k, f0, c.t, E.cabeza)).join(''))}
${filas.map((x, k) => fila(f0 + 1 + k, px(alto(x, cols)), x.map((v, c) => dato(c, f0 + 1 + k, v, cols[c])).join(''))).join('\n')}
${pie ? fila(fin + 1, 20, pie.map((v, c) => celda(c, fin + 1, v, cols[c].tipo ? E.pieCentro : E.pie)).join('')) : ''}</sheetData>${filas.length ? `<autoFilter ref="A${f0}:${ult}${fin}"/>` : ''}
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  }

  // Un .xlsx es un .zip con estos textos. Van sin comprimir.
  const TABLA = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
  const crc = b => { let c = ~0; for (const x of b) c = TABLA[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0; };
  function zip(archivos) {
    const enc = new TextEncoder(), partes = [], indice = []; let pos = 0, tam = 0;
    const nums = (...p) => { const b = new Uint8Array(p.reduce((s, [n]) => s + n, 0)), v = new DataView(b.buffer); let o = 0; for (const [n, x] of p) { n === 2 ? v.setUint16(o, x, true) : v.setUint32(o, x, true); o += n; } return b; };
    for (const [ruta, texto] of Object.entries(archivos)) {
      const n = enc.encode(ruta), d = enc.encode(texto), comun = [[2, 20], [2, 0x0800], [2, 0], [2, 0], [2, 0x21], [4, crc(d)], [4, d.length], [4, d.length], [2, n.length], [2, 0]];
      const local = nums([4, 0x04034b50], ...comun), central = nums([4, 0x02014b50], [2, 20], ...comun, [2, 0], [2, 0], [2, 0], [4, 0], [4, pos]);
      partes.push(local, n, d); indice.push(central, n); pos += local.length + n.length + d.length; tam += central.length + n.length;
    }
    const k = indice.length / 2;
    return new Blob([...partes, ...indice, nums([4, 0x06054b50], [2, 0], [2, 0], [2, k], [2, k], [4, tam], [4, pos], [2, 0])], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  function libro(hojas) {
    const T = 'application/vnd.openxmlformats-officedocument.spreadsheetml.', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006';
    const a = {
      '[Content_Types].xml': `${XML}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${T}styles+xml"/>${hojas.map((h, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${T}worksheet+xml"/>`).join('')}</Types>`,
      '_rels/.rels': `${XML}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      'xl/workbook.xml': `${XML}<workbook ${NS} xmlns:r="${R}"><sheets>${hojas.map((h, i) => `<sheet name="${txt(h.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': `${XML}<Relationships xmlns="${P}/relationships">${hojas.map((h, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`,
      'xl/styles.xml': ESTILOS,
    };
    hojas.forEach((h, i) => { a[`xl/worksheets/sheet${i + 1}.xml`] = hoja(h, i); });
    return zip(a);
  }
  return { libro };
})();
