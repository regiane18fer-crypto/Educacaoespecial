(() => {
  const $ = id => document.getElementById(id);
  const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const semZeros = s => String(s || '').replace(/\D/g, '').replace(/^0+/, '');
  const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let registros = [], fila = [];

  const pendencias = r => r.docs.filter(d => d.essencial && !d.ok).map(d => d.nome);
  const chave = r => (semZeros(r.ra) || norm(r.aluno)) + '|' + norm(r.escola);
  const escolaDe = r => r.escola || '(sem escola)';

  function carregar() {
    chrome.storage.local.get({ registros: [], fila: [] }, o => { registros = o.registros; fila = o.fila; render(); });
  }
  const salvar = () => chrome.storage.local.set({ registros, fila });

  function nomesDocs(lista) {
    const mapa = new Map();
    lista.forEach(r => r.docs.forEach(d => { if (!mapa.has(d.nome)) mapa.set(d.nome, !!d.essencial); }));
    return [...mapa.entries()].map(([nome, essencial]) => ({ nome, essencial })).sort((a, b) => b.essencial - a.essencial);
  }

  function filtroBase(nome, escola) {
    const q = norm($('busca').value), esc = $('f-escola').value;
    if (q && !norm(nome + ' ' + (escola || '')).includes(q)) return false;
    if (esc && (escola || '(sem escola)') !== esc) return false;
    return true;
  }
  function filtrados() {
    const st = $('f-status').value;
    return registros.map((r, i) => ({ ...r, i })).filter(r => {
      if (!filtroBase(r.aluno, r.escola)) return false;
      const p = pendencias(r).length;
      return !(st === 'completos' && p) && !(st === 'pendentes' && !p);
    });
  }
  const aguardando = () => fila.filter(f => !f.feito && !registros.some(r => semZeros(r.ra) === semZeros(f.ra)) && filtroBase(f.nome, f.escola));

  function opcoesEscola() {
    const sel = $('f-escola'), atual = sel.value;
    const escolas = [...new Set([...registros.map(escolaDe), ...fila.map(escolaDe)])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    sel.innerHTML = '<option value="">Todas as escolas</option>' + escolas.map(e => `<option${e === atual ? ' selected' : ''}>${h(e)}</option>`).join('');
  }
  const kpi = (v, l, c = '') => `<div class="kpi ${c}"><b>${h(v)}</b><span>${h(l)}</span></div>`;

  const ESS = ['Estudo de Caso', 'PAEE', 'PEI', 'Relatório de Acolhimento', 'Laudo (qualquer tipo)'];
  function renderEscolas(lista, aguard) {
    const escolas = [...new Set([...lista.map(escolaDe), ...aguard.map(escolaDe)])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    if (!escolas.length) { $('t-escola').innerHTML = ''; $('pend-escola').innerHTML = '<div class="vazio">Sem dados.</div>'; return; }
    let t = '<thead><tr><th>Escola</th><th>Na lista</th><th>Verificados</th><th>Essenciais completos</th><th>Com pendências</th>' + ESS.map(n => `<th>${h(n)}<small>inseridos / pendentes</small></th>`).join('') + '</tr></thead><tbody>';
    let pend = '';
    escolas.forEach(e => {
      const rs = lista.filter(r => escolaDe(r) === e), nv = aguard.filter(f => escolaDe(f) === e);
      const comp = rs.filter(r => !pendencias(r).length).length;
      t += `<tr><td><b>${h(e)}</b></td><td>${rs.length + nv.length}</td><td>${rs.length}</td><td class="ok">${comp}</td><td class="falta">${rs.length - comp}</td>` +
        ESS.map(n => { const q = rs.filter(r => r.docs.some(d => d.nome === n && d.ok)).length; return `<td class="c"><span class="ok">${q}</span> / <span class="${rs.length - q ? 'falta' : 'ok'}">${rs.length - q}</span></td>`; }).join('') + '</tr>';
      ESS.forEach(n => {
        const sem = rs.filter(r => !r.docs.some(d => d.nome === n && d.ok)).map(r => r.aluno);
        if (sem.length) pend += `<div class="pe"><b>${h(e)} – sem ${h(n)} (${sem.length})</b><small>${h(sem.join('; '))}</small></div>`;
      });
      if (nv.length) pend += `<div class="pe"><b>${h(e)} – ainda não verificados (${nv.length})</b><small>${h(nv.map(f => f.nome).join('; '))}</small></div>`;
    });
    $('t-escola').innerHTML = t + '</tbody>';
    $('pend-escola').innerHTML = pend || '<div class="vazio ok">Nenhuma pendência nos documentos essenciais.</div>';
  }

  function render() {
    opcoesEscola();
    const lista = filtrados(), aguard = aguardando();
    const total = lista.length, comp = lista.filter(r => !pendencias(r).length).length, pen = total - comp;
    const cont = {};
    lista.forEach(r => pendencias(r).forEach(n => { cont[n] = (cont[n] || 0) + 1; }));
    const top = Object.entries(cont).sort((a, b) => b[1] - a[1])[0];
    $('kpis').innerHTML =
      kpi(total + aguard.length, 'Alunos na lista') +
      kpi(total, 'Verificados') +
      kpi(comp + (total ? ` (${Math.round(comp / total * 100)}%)` : ''), 'Essenciais completos', 'ok') +
      kpi(pen, 'Com pendências', pen ? 'falta' : '') +
      kpi(top ? top[0] : '—', top ? `Pendência mais comum (${top[1]})` : 'Pendência mais comum');

    const mostrarAguard = aguard.length && !$('f-status').value;
    $('c-aguardando').hidden = !mostrarAguard;
    $('t-aguardando').innerHTML = mostrarAguard
      ? '<thead><tr><th>Aluno</th><th>RA</th><th>Escola</th><th>Série/Ano</th><th>Situação</th></tr></thead><tbody>' +
        aguard.map(f => `<tr><td>${h(f.nome)}</td><td>${h(f.ra)}</td><td>${h(f.escola)}</td><td>${h(f.serie)}</td><td>${f.pulado ? 'Pulado' : 'Pendente'}</td></tr>`).join('') + '</tbody>'
      : '';

    renderEscolas(lista, aguard);
    if (!total) {
      const msg = registros.length ? 'Nenhum aluno verificado com esses filtros.' :
        'Ainda não há alunos verificados. No painel da SED: 1) capture a lista no relatório, 2) preencha o RA na Ficha do Aluno e 3) leia a ficha.';
      $('grafico').innerHTML = `<div class="vazio">${h(msg)}</div>`;
      $('tabela').innerHTML = '';
      return;
    }
    const nomes = nomesDocs(lista);
    $('grafico').innerHTML = nomes.map(n => {
      const q = lista.filter(r => r.docs.some(d => d.nome === n.nome && d.ok)).length, pct = Math.round(q / total * 100);
      return `<div class="linha${n.essencial ? ' ess' : ''}"><span class="nome">${h(n.nome)}</span><div class="trilho"><i style="width:${pct}%"></i></div><span class="val">${q}/${total} (${pct}%)</span></div>`;
    }).join('');

    const ess = nomes.filter(n => n.essencial);
    let t = '<thead><tr><th>Aluno</th><th>Escola</th><th>Deficiência</th>' + ess.map(n => `<th>${h(n.nome)}</th>`).join('') +
      '<th>Outros cadastrados</th><th>Pendências</th><th></th></tr></thead><tbody>';
    lista.sort((a, b) => pendencias(b).length - pendencias(a).length);
    t += lista.map(r => {
      const mapa = Object.fromEntries(r.docs.map(d => [d.nome, d]));
      const outros = r.docs.filter(d => d.ok && !d.essencial).map(d => d.nome).concat(r.outros || []).join(', ');
      return `<tr><td>${h(r.aluno)}<small>RA ${h(r.ra || '')}${r.serie ? ' · ' + h(r.serie) : ''}</small></td><td>${h(r.escola || '')}</td><td>${h(r.deficiencia || '')}</td>` +
        ess.map(n => { const d = mapa[n.nome]; return `<td class="c ${d && d.ok ? 'ok' : 'falta'}">${d && d.ok ? '✔' : '✖'}${d && d.ok && d.ultima ? `<small>${h(d.ultima)}${d.qtd > 1 && n.nome !== 'Laudo (qualquer tipo)' ? ' (' + d.qtd + 'x)' : ''}</small>` : ''}</td>`; }).join('') +
        `<td class="outros">${h(outros)}</td><td class="pend">${h(pendencias(r).join(', '))}</td><td><button data-i="${r.i}" title="Remover">✕</button></td></tr>`;
    }).join('') + '</tbody>';
    $('tabela').innerHTML = t;
  }

  function baixar(nome, conteudo, tipo) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
    a.download = nome; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const hoje = () => new Date().toISOString().slice(0, 10);
  const cel = v => '"' + String(v ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""') + '"';

  $('b-xlsx').onclick = () => {
    const lista = filtrados(), aguard = $('f-status').value ? [] : aguardando();
    if (!lista.length && !aguard.length) return alert('Não há dados para baixar.');
    VSED_XLSX.baixar(`documentos_educacao_especial_${hoje()}.xlsx`, VSED_XLSX.planilhaDocumentos(lista, aguard));
  };
  $('b-csv').onclick = () => {
    const lista = filtrados(), aguard = $('f-status').value ? [] : aguardando();
    if (!lista.length && !aguard.length) return alert('Não há dados para baixar.');
    const nomes = nomesDocs(registros).map(n => n.nome);
    const cab = ['Escola', 'Aluno', 'RA', 'Série/Ano', 'Deficiência', 'Data da verificação', ...nomes, 'Laudo médico marcado', 'Detalhes (datas)', 'Pendências'];
    const linhas = lista.map(r => {
      const mapa = Object.fromEntries(r.docs.map(d => [d.nome, d]));
      const det = r.docs.filter(d => d.ok && d.datas && d.datas.length && d.nome !== 'Laudo (qualquer tipo)').map(d => `${d.nome}: ${d.datas.join(', ')}`).join(' | ');
      const lm = r.laudoMarcado === true ? 'Sim' : r.laudoMarcado === false ? 'Não' : '';
      return [r.escola || '', r.aluno, r.ra || '', r.serie || '', r.deficiencia || '', r.data, ...nomes.map(n => (mapa[n] && mapa[n].ok ? 'Sim' : 'Não')), lm, det, pendencias(r).join(' | ')].map(cel).join(';');
    });
    aguard.forEach(f => linhas.push([f.escola, f.nome, f.ra, f.serie, f.deficiencia, '', ...nomes.map(() => ''), '', '', 'NÃO VERIFICADO'].map(cel).join(';')));
    baixar(`documentos_educacao_especial_${hoje()}.csv`, '\ufeff' + [cab.map(cel).join(';'), ...linhas].join('\r\n'), 'text/csv;charset=utf-8');
  };

  $('b-json').onclick = () => {
    if (!registros.length && !fila.length) return alert('Não há dados para salvar.');
    baixar(`backup_verificador_sed_${hoje()}.json`, JSON.stringify({ versao: 2, registros, fila }, null, 2), 'application/json');
  };
  $('b-import').onclick = () => $('arquivo').click();
  $('arquivo').onchange = e => {
    const f = e.target.files[0];
    if (!f) return;
    f.text().then(txt => {
      try {
        const o = JSON.parse(txt);
        const novos = Array.isArray(o) ? o : o.registros, novaFila = Array.isArray(o) ? [] : (o.fila || []);
        if (!Array.isArray(novos) || novos.some(r => !r || !r.aluno || !Array.isArray(r.docs))) throw new Error('formato');
        const m = new Map(registros.map(r => [chave(r), r]));
        novos.forEach(r => m.set(chave(r), r));
        registros = [...m.values()];
        const mf = new Map(fila.map(x => [semZeros(x.ra) + '|' + norm(x.escola), x]));
        novaFila.forEach(x => mf.set(semZeros(x.ra) + '|' + norm(x.escola), x));
        fila = [...mf.values()];
        salvar();
        alert(`${novos.length} registro(s) importado(s).`);
      } catch (err) { alert('Arquivo inválido. Use um backup gerado por este dashboard.'); }
      e.target.value = '';
    });
  };
  $('b-print').onclick = () => window.print();
  $('b-limpar').onclick = () => { if ((registros.length || fila.length) && confirm('Apagar TODOS os registros e a lista? Baixe um backup antes, se precisar.')) { registros = []; fila = []; salvar(); } };
  $('b-limpar-fila').onclick = () => { if (fila.length && confirm('Apagar a lista de alunos capturada do relatório? Os alunos já verificados continuam salvos.')) { fila = []; salvar(); } };
  $('tabela').onclick = e => {
    const b = e.target.closest('button[data-i]');
    if (b && confirm('Remover este aluno do relatório?')) {
      const [r] = registros.splice(+b.dataset.i, 1);
      fila.forEach(f => { if (semZeros(f.ra) === semZeros(r.ra)) { f.feito = false; } });
      salvar();
    }
  };
  ['busca', 'f-escola', 'f-status'].forEach(id => $(id).addEventListener('input', render));
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== 'local') return;
    if (c.registros) registros = c.registros.newValue || [];
    if (c.fila) fila = c.fila.newValue || [];
    render();
  });
  carregar();
})();
