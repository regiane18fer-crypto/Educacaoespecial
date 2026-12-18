// Gerador mínimo de .xlsx (sem bibliotecas): ZIP sem compressão + XML do Excel.
(function (g) {
  const enc = new TextEncoder();
  const T = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; }
  const crc = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const u16 = n => [n & 255, (n >> 8) & 255];
  const u32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];

  function zip(files) {
    const parts = [], cen = []; let off = 0;
    const dosD = ((2026 - 1980) << 9) | (1 << 5) | 1;
    files.forEach(f => {
      const name = enc.encode(f.name), data = enc.encode(f.data), c = crc(data);
      const lh = new Uint8Array([0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(dosD), ...u32(c), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)]);
      parts.push(lh, name, data);
      cen.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(dosD), ...u32(c), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), name);
      off += lh.length + name.length + data.length;
    });
    const cenLen = cen.reduce((s, a) => s + a.length, 0);
    const end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(cenLen), ...u32(off), 0, 0]);
    const all = [...parts, ...cen, end];
    const out = new Uint8Array(all.reduce((s, a) => s + a.length, 0));
    let p = 0; all.forEach(a => { out.set(a, p); p += a.length; });
    return out;
  }

  const col = n => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const esc = s => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

  // estilos: 1 cabeçalho, 2 texto, 3 Sim (verde), 4 Não (vermelho), 5 neutro (cinza), 6 negrito
  const ST = { cab: 1, txt: 2, sim: 3, nao: 4, neu: 5, neg: 6 };

  function folha(linhas, larguras, congelarX) {
    const nCol = Math.max(...linhas.map(l => l.length));
    let x = HEAD + `<worksheet ${NS}><dimension ref="A1:${col(nCol - 1)}${linhas.length}"/>`;
    x += congelarX > 0
      ? `<sheetViews><sheetView workbookViewId="0"><pane xSplit="${congelarX}" ySplit="1" topLeftCell="${col(congelarX)}2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>`
      : '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>';
    x += '<sheetFormatPr defaultRowHeight="15"/><cols>' + larguras.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols><sheetData>';
    linhas.forEach((l, r) => {
      x += `<row r="${r + 1}"${r === 0 ? ' ht="34" customHeight="1"' : ''}>`;
      l.forEach((c, i) => {
        const o = c !== null && typeof c === 'object' ? c : { v: c, s: ST.txt };
        const ref = col(i) + (r + 1);
        if (o.v === '' || o.v == null) x += `<c r="${ref}" s="${o.s || 0}"/>`;
        else if (typeof o.v === 'number') x += `<c r="${ref}" s="${o.s || 0}"><v>${o.v}</v></c>`;
        else x += `<c r="${ref}" s="${o.s || 0}" t="inlineStr"><is><t xml:space="preserve">${esc(o.v)}</t></is></c>`;
      });
      x += '</row>';
    });
    return x + `</sheetData><autoFilter ref="A1:${col(nCol - 1)}${linhas.length}"/></worksheet>`;
  }

  const fill = rgb => `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
  const bd = '<border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom><diagonal/></border>';
  const xf = (font, fl, al) => `<xf numFmtId="0" fontId="${font}" fillId="${fl}" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment ${al}/></xf>`;
  const STYLES = HEAD + `<styleSheet ${NS}>
<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><sz val="11"/><color rgb="FF006100"/><name val="Calibri"/></font><font><sz val="11"/><color rgb="FF9C0006"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill('FF5B3FA0')}${fill('FFC6EFCE')}${fill('FFFFC7CE')}${fill('FFEDEDED')}</fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${bd}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${xf(1, 2, 'horizontal="center" vertical="center" wrapText="1"')}${xf(0, 0, 'vertical="center"')}${xf(2, 3, 'horizontal="center" vertical="center"')}${xf(3, 4, 'horizontal="center" vertical="center"')}${xf(0, 5, 'horizontal="center" vertical="center"')}${xf(4, 0, 'vertical="center"')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

  function xlsx(abas) {
    const n = abas.length;
    const files = [
      { name: '[Content_Types].xml', data: HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + abas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>' },
      { name: '_rels/.rels', data: HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: 'xl/workbook.xml', data: HEAD + `<workbook ${NS} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>` + abas.map((a, i) => `<sheet name="${esc(a.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>' },
      { name: 'xl/_rels/workbook.xml.rels', data: HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + abas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + `<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
      { name: 'xl/styles.xml', data: STYLES },
      ...abas.map((a, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: folha(a.linhas, a.larguras, a.congelarX || 0) }))
    ];
    return zip(files);
  }

  const ORDEM = ['Estudo de Caso', 'PAEE', 'PEI', 'Relatório de Acolhimento', 'Laudo (qualquer tipo)', 'Laudo Deficiência', 'Laudo TEA/TGD',
    'Laudo Altas Habilidades/Superdotação', 'Em investigação – Hipótese Diagnóstica', 'Justificativa da não matrícula no AEE', 'Atendimento hospitalar',
    'Ação judicial', 'Documentos p/ Profissional de Apoio', 'Avaliação Biopsicossocial'];
  const ESS = ORDEM.slice(0, 5);
  const cab = t => ({ v: t, s: ST.cab });
  const sd = s => String(s || '').replace(/\D/g, '').replace(/^0+/, '');

  // registros: alunos verificados; naoVerif: alunos da lista ainda sem verificação
  function planilhaDocumentos(registros, naoVerif) {
    const extras = [];
    registros.forEach(r => r.docs.forEach(d => { if (!ORDEM.includes(d.nome) && !extras.includes(d.nome)) extras.push(d.nome); }));
    const nomes = [...ORDEM, ...extras];
    const todos = [...registros.map(r => ({ v: r })), ...naoVerif.map(f => ({ f }))]
      .sort((a, b) => {
        const A = a.v || a.f, B = b.v || b.f;
        return (A.escola || '').localeCompare(B.escola || '', 'pt-BR') || (A.aluno || A.nome || '').localeCompare(B.aluno || B.nome || '', 'pt-BR');
      });

    const l1 = [['Escola', 'Aluno', 'RA', 'Série/Ano', 'Deficiência', ...nomes, 'Pendências (essenciais)', 'Situação'].map(cab)];
    todos.forEach(t => {
      if (t.v) {
        const r = t.v, mapa = Object.fromEntries(r.docs.map(d => [d.nome, d.ok]));
        const pend = ESS.filter(n => !mapa[n]);
        l1.push([r.escola || '', r.aluno, { v: r.ra || '', s: ST.txt }, r.serie || '', r.deficiencia || '',
          ...nomes.map(n => (mapa[n] ? { v: 'Sim', s: ST.sim } : { v: 'Não', s: ST.nao })),
          pend.length ? pend.join('; ') : 'Nenhuma', 'Verificado em ' + (r.data || '')]);
      } else {
        const f = t.f;
        l1.push([f.escola || '', f.nome, f.ra || '', f.serie || '', f.deficiencia || '', ...nomes.map(() => ({ v: '—', s: ST.neu })),
          'Não verificado', 'NÃO VERIFICADO' + (f.motivo ? ' – ' + f.motivo : '')]);
      }
    });

    const l2 = [['Escola', 'Aluno', 'RA', 'Tipo de informação cadastrada na SED', 'Data de referência'].map(cab)];
    [...registros].sort((a, b) => (a.escola || '').localeCompare(b.escola || '', 'pt-BR') || a.aluno.localeCompare(b.aluno, 'pt-BR')).forEach(r => {
      const linhas = r.linhas || r.docs.filter(d => d.ok && d.nome !== 'Laudo (qualquer tipo)').flatMap(d => (d.datas.length ? d.datas : ['']).map(x => ({ tipo: d.nome, data: x })));
      if (!linhas.length) l2.push([r.escola || '', r.aluno, r.ra || '', '(nenhum documento cadastrado)', '']);
      linhas.forEach(x => l2.push([r.escola || '', r.aluno, r.ra || '', x.tipo, x.data || '']));
    });

    const l3 = [['Escola', 'Alunos na lista', 'Verificados', 'Essenciais completos', 'Com pendências', ...ESS].map(cab)];
    const escolas = [...new Set(todos.map(t => (t.v || t.f).escola || '(sem escola)'))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    escolas.forEach(e => {
      const rs = registros.filter(r => (r.escola || '(sem escola)') === e), nv = naoVerif.filter(f => (f.escola || '(sem escola)') === e);
      const comp = rs.filter(r => ESS.every(n => r.docs.some(d => d.nome === n && d.ok))).length;
      l3.push([e, rs.length + nv.length, rs.length, comp, rs.length - comp,
        ...ESS.map(n => { const q = rs.filter(r => r.docs.some(d => d.nome === n && d.ok)).length; return rs.length ? `${q} (${Math.round(q / rs.length * 100)}%)` : '—'; })]);
    });

    const l4 = [['Escola', 'Documento essencial pendente', 'Alunos sem o documento', 'Quantidade'].map(cab)];
    escolas.forEach(e => {
      const rs = registros.filter(r => (r.escola || '(sem escola)') === e), nv = naoVerif.filter(f => (f.escola || '(sem escola)') === e);
      ESS.forEach(n => {
        const sem = rs.filter(r => !r.docs.some(d => d.nome === n && d.ok)).map(r => r.aluno);
        if (sem.length) l4.push([e, n, sem.join('; '), { v: sem.length, s: ST.txt }]);
      });
      if (nv.length) l4.push([e, '(aluno ainda não verificado)', nv.map(f => f.nome).join('; '), { v: nv.length, s: ST.txt }]);
    });

    return xlsx([
      { nome: 'Documentos', linhas: l1, larguras: [28, 38, 16, 24, 24, ...nomes.map(() => 16), 40, 36], congelarX: 3 },
      { nome: 'Pendências por escola', linhas: l4, larguras: [30, 34, 90, 12] },
      { nome: 'Resumo por escola', linhas: l3, larguras: [30, 14, 14, 16, 16, 18, 18, 18, 18, 20] },
      { nome: 'Registros na SED', linhas: l2, larguras: [28, 38, 16, 48, 18] }
    ]);
  }

  function baixar(nome, bytes) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    a.download = nome; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  g.VSED_XLSX = { planilhaDocumentos, baixar };
})(typeof window !== 'undefined' ? window : globalThis);
