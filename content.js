(() => {
  if (window.__verificadorSED) return;
  window.__verificadorSED = true;

  // ====== CONFIGURAÇÃO ======
  const DOCUMENTOS = [
    { nome: 'Estudo de Caso', termos: ['estudo de caso'] },
    { nome: 'PAEE', termos: ['plano de atendimento educacional especializado'] },
    { nome: 'PEI', termos: ['plano educacional individualizado'] },
    { nome: 'Relatório de Acolhimento', termos: ['relatorio de acolhimento'] },
    { nome: 'Laudo Deficiência', termos: ['laudo deficiencia'] },
    { nome: 'Laudo TEA/TGD', termos: ['laudo tea'] },
    { nome: 'Laudo Altas Habilidades/Superdotação', termos: ['laudo altas habilidade'] },
    { nome: 'Em investigação – Hipótese Diagnóstica', termos: ['em investigacao'] },
    { nome: 'Justificativa da não matrícula no AEE', termos: ['justificativa da nao matricula'] },
    { nome: 'Atendimento hospitalar', termos: ['atendimento hospitalar'] },
    { nome: 'Ação judicial', termos: ['acao judicial'] },
    { nome: 'Documentos p/ Profissional de Apoio', termos: ['documentos exigidos'] },
    { nome: 'Avaliação Biopsicossocial', termos: ['avaliacao biopsicossocial'] }
  ];
  const LAUDO_GERAL = 'Laudo (qualquer tipo)';
  const ESSENCIAIS = ['Estudo de Caso', 'PAEE', 'PEI', 'Relatório de Acolhimento', LAUDO_GERAL];
  // ==========================

  const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // RA da SED: 8 dígitos + dígito verificador (ex.: 12345678-0).
  // Compara apenas a base, senão "12345678" (ficha) != "12345678-0" (lista).
  const semZeros = s => {
    const base = String(s || '').split('-')[0].replace(/\D/g, '').replace(/^0+/, '');
    return base.length > 8 ? base.slice(0, 8) : base;
  };
  const esperar = ms => new Promise(r => setTimeout(r, ms));
  const visivel = el => !!el && el.getClientRects().length > 0;
  const dt = s => { const m = (s || '').match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? +m[3] * 10000 + +m[2] * 100 + +m[1] : 0; };
  const ler = (k, def) => new Promise(r => chrome.storage.local.get({ [k]: def }, o => r(o[k])));
  const gravar = (k, v) => new Promise(r => chrome.storage.local.set({ [k]: v }, r));
  const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const b64 = bytes => {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  };
  const SEG = Node.DOCUMENT_POSITION_FOLLOWING;

  function docs() {
    const l = [document];
    document.querySelectorAll('iframe').forEach(f => { try { if (f.contentDocument && f.contentDocument.body) l.push(f.contentDocument); } catch (e) { /* outro domínio */ } });
    return l;
  }

  // ---------- Paginação (DataTables) ----------
  const botaoPag = (wrapper, nomes) => {
    let els = [...wrapper.querySelectorAll('.dataTables_paginate a, .dataTables_paginate button')];
    if (!els.length) els = [...wrapper.querySelectorAll('.paginate_button')];
    return els.find(e => nomes.includes(norm(e.textContent).trim()));
  };
  const desabilitado = e => {
    const li = e.closest('li');
    return e.classList.contains('disabled') || (li && li.classList.contains('disabled')) || e.getAttribute('aria-disabled') === 'true';
  };
  async function lerTodasPaginas(wrapper, lerPagina) {
    for (let i = 0; i < 200; i++) {
      const b = botaoPag(wrapper, ['anterior', 'previous']);
      if (!b || desabilitado(b)) break;
      b.click(); await esperar(250);
    }
    const out = []; let ultima = null;
    for (let i = 0; i < 200; i++) {
      const pagina = lerPagina(), ass = JSON.stringify(pagina);
      if (ass === ultima) break;
      ultima = ass; out.push(...pagina);
      const b = botaoPag(wrapper, ['seguinte', 'next', 'proximo']);
      if (!b || desabilitado(b)) break;
      b.click(); await esperar(350);
    }
    return out;
  }
  const corpoDaTabela = wrapper => [...wrapper.querySelectorAll('table')].find(t => t.tBodies.length && t.tBodies[0].rows.length);

  // ---------- Relatório: capturar a lista de alunos ----------
  function acharThRelatorio() {
    for (const d of docs()) {
      const th = [...d.querySelectorAll('th')].find(t => norm(t.textContent).trim() === 'nome do aluno' && visivel(t));
      if (th && [...th.closest('tr').children].some(c => norm(c.textContent).trim().startsWith('nome escola'))) return th;
    }
    return null;
  }
  async function capturarLista() {
    const th = acharThRelatorio();
    if (!th) { msg('Não encontrei o relatório. Gere "Relatório de Alunos com Necessidades Especiais" e clique de novo.', true); return false; }
    const wrapper = th.closest('.dataTables_wrapper') || th.closest('table').parentElement;
    const cab = [...th.closest('tr').children].map(c => norm(c.textContent).trim());
    const iN = cab.indexOf('nome do aluno'), iR = cab.indexOf('ra'), iE = cab.findIndex(c => c.startsWith('nome escola'));
    const iS = cab.findIndex(c => c.startsWith('serie')), iD = cab.findIndex(c => c.startsWith('deficiencia'));
    if (iN < 0 || iR < 0) { msg('Não consegui identificar as colunas Nome e RA.', true); return false; }
    msg('Lendo a lista do relatório…');
    const linhas = await lerTodasPaginas(wrapper, () => {
      const c = corpoDaTabela(wrapper);
      if (!c) return [];
      return [...c.tBodies[0].rows].filter(r => r.cells.length > iR).map(r => {
        const t = i => (i >= 0 && r.cells[i] ? r.cells[i].textContent.trim() : '');
        return { nome: t(iN), ra: t(iR), escola: t(iE), serie: t(iS), deficiencia: t(iD) };
      }).filter(x => semZeros(x.ra));
    });
    const grupos = new Map();
    linhas.forEach(l => {
      const k = semZeros(l.ra) + '|' + norm(l.escola);
      if (!grupos.has(k)) grupos.set(k, { ra: l.ra, nome: l.nome, escola: l.escola, series: new Set(), defs: new Set() });
      if (l.serie) grupos.get(k).series.add(l.serie);
      if (l.deficiencia) grupos.get(k).defs.add(l.deficiencia);
    });
    const fila = await ler('fila', []), registros = await ler('registros', []);
    const mapa = new Map(fila.map(x => [semZeros(x.ra) + '|' + norm(x.escola), x]));
    grupos.forEach((g, k) => {
      const ex = mapa.get(k);
      mapa.set(k, {
        ra: g.ra, nome: g.nome, escola: g.escola, serie: [...g.series].join('; '), deficiencia: [...g.defs].join('; '),
        feito: (ex && ex.feito) || registros.some(r => semZeros(r.ra) === semZeros(g.ra) && norm(r.escola || '') === norm(g.escola || '')), pulado: ex ? !!ex.pulado : false, motivo: ex ? ex.motivo : undefined
      });
    });
    await gravar('fila', [...mapa.values()]);
    msg(`${grupos.size} aluno(s) na lista (${linhas.length} linhas do relatório; alunos repetidos foram unificados).`);
    atualizarFila();
    return true;
  }

  // ---------- Ficha do Aluno: campos da busca ----------
  function setValor(input, v) {
    input.focus(); input.value = v;
    ['input', 'change', 'keyup'].forEach(t => input.dispatchEvent(new Event(t, { bubbles: true })));
  }
  // Encontrar campo (input/select) que vem depois de um rótulo com determinado texto
  function campoPorRotulo(rotulos, filtro) {
    for (const d of docs()) {
      for (const rot of rotulos) {
        const lab = [...d.querySelectorAll('label, td, span, div, b, strong, th')]
          .find(e => e.children.length === 0 && norm(e.textContent).includes(rot));
        if (!lab) continue;
        const campos = [...d.querySelectorAll('input[type=text], input:not([type]), select')]
          .filter(x => visivel(x) && (lab.compareDocumentPosition(x) & SEG));
        const campo = filtro ? campos.find(filtro) : campos[0];
        if (campo) return campo;
      }
    }
    return null;
  }
  function campoCaptcha() {
    return campoPorRotulo(['digite o codigo', 'codigo da imagem', 'digite o codigo da imagem', 'captcha'],
      x => x.tagName === 'INPUT');
  }
  function acharCampoRA() {
    for (const d of docs()) {
      const lab = [...d.querySelectorAll('label, td, span, div, b, strong, th')]
        .find(e => e.children.length === 0 && /ra\s*(do\s*)?aluno/.test(norm(e.textContent)));
      if (!lab) continue;
      const cap = campoCaptcha();
      const ins = [...d.querySelectorAll('input[type=text], input:not([type])')]
        .filter(x => x !== cap && visivel(x) && (lab.compareDocumentPosition(x) & SEG));
      if (ins.length) return ins.slice(0, 3);
    }
    return null;
  }
  // Preencher "Ano letivo" e "Tipo de pesquisa" que a SED exige antes da busca
  async function preencherFiltrosBusca() {
    const ano = String(new Date().getFullYear());
    const campoAno = campoPorRotulo(['ano letivo', 'ano-letivo'], null);
    if (campoAno) {
      if (campoAno.tagName === 'SELECT') {
        const opts = [...campoAno.options];
        const alvo = opts.find(o => o.text.trim() === ano) || opts.find(o => o.text.includes(ano)) || opts[opts.length - 1];
        if (alvo) setValor(campoAno, alvo.value ?? alvo.text.trim());
      } else {
        setValor(campoAno, ano);
      }
    }
    const campoTipo = campoPorRotulo(['tipo de pesquisa', 'tipo de busca'], x => x.tagName === 'SELECT');
    if (campoTipo) {
      const alvo = [...campoTipo.options].find(o => /(^|\W)ra(\W|$)/.test(norm(o.text)) || norm(o.text).includes('ra do aluno'));
      if (alvo) setValor(campoTipo, alvo.value);
    }
  }
  function preencherRA(ra) {
    const ins = acharCampoRA();
    if (!ins) return false;
    setValor(ins[0], ra);
    if (ins[1]) setValor(ins[1], ''); // dígito
    if (ins[2]) setValor(ins[2], ''); // UF
    return true;
  }
  function clicarPesquisar() {
    for (const d of docs()) {
      const b = [...d.querySelectorAll('button, a.btn, input[type=button], input[type=submit]')]
        .find(x => !x.closest('.modal') && visivel(x) && norm(x.textContent || x.value).trim() === 'pesquisar');
      if (b) { b.click(); return true; }
    }
    return false;
  }
  function acharLinhaResultado(ra) {
    for (const d of docs()) {
      const thV = [...d.querySelectorAll('th')].find(t => norm(t.textContent).trim() === 'visualizar' && visivel(t));
      if (!thV) continue;
      const cabs = [...thV.closest('tr').children].map(c => norm(c.textContent).trim());
      const iV = cabs.indexOf('visualizar'), iR = cabs.indexOf('ra');
      const wrapper = thV.closest('.dataTables_wrapper') || thV.closest('table').parentElement;
      const c = corpoDaTabela(wrapper);
      if (!c || iR < 0) continue;
      const row = [...c.tBodies[0].rows].find(r => r.cells[iR] && semZeros(r.cells[iR].textContent) === semZeros(ra));
      if (row && row.cells[iV]) return row.cells[iV].querySelector('a, button') || row.cells[iV].querySelector('i, span') || row.cells[iV];
    }
    return null;
  }
  function tabelaVazia() {
    return docs().some(d => [...d.querySelectorAll('.dataTables_empty')].some(visivel));
  }
  function dialogoCaptcha() {
    for (const d of docs()) {
      const c = [...d.querySelectorAll('.modal, .alert, .bootbox, .swal2-popup, .sweet-alert, [role=dialog], [role=alert], .noty_body, .ui-pnotify')]
        .find(e => visivel(e) && !e.querySelector('[id=vsed-painel]') && e.id !== 'vsed-painel' && (() => {
          const t = norm(e.textContent);
          return t.includes('codigo') && /(invalid|incorret|errad|nao confere|nao conferem|preench|informe|obrigat)/.test(t);
        })());
      if (c) return c;
    }
    return null;
  }
  function fecharDialogo(el) {
    const b = [...el.querySelectorAll('button, a')].find(x => ['ok', 'fechar', 'voltar', 'close', 'confirmar'].includes(norm(x.textContent).trim())) || el.querySelector('.close');
    if (b) b.click();
  }

  // ---------- Ficha do Aluno (janela): ler tabela de documentos ----------
  function acharCabecalho() {
    for (const d of docs()) {
      const w = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) {
        if (!n.nodeValue.includes('Dados do Aluno:') || !visivel(n.parentElement)) continue;
        let el = n.parentElement;
        for (let i = 0; i < 3 && el; i++, el = el.parentElement) {
          const m = el.textContent.replace(/\s+/g, ' ').match(/Dados do Aluno:\s*(.+?)\s+-\s+RA:\s*(\d+)(?:-(\w+))?/i);
          if (m) return { doc: d, el, nome: m[1].trim(), ra: m[2], dig: m[3] || '' };
        }
      }
    }
    return null;
  }
  async function abrirAbaDeficiencia(doc) {
    const a = [...doc.querySelectorAll('.nav-tabs a, .nav-tabs button, ul.nav a')].find(x => norm(x.textContent).trim() === 'deficiencia' && visivel(x));
    if (a) { a.click(); await esperar(700); }
  }
  const acharThInfo = doc => [...doc.querySelectorAll('th')].find(t => norm(t.textContent).trim().startsWith('tipo de informacao') && visivel(t));
  function laudoMarcado(doc) {
    const w = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      if (!norm(n.nodeValue).includes('laudo medico') || !visivel(n.parentElement)) continue;
      let el = n.parentElement;
      for (let i = 0; i < 4 && el; i++, el = el.parentElement) {
        const cbs = [...el.querySelectorAll('input[type=checkbox]')];
        if (cbs.length) return (cbs.find(c => n.compareDocumentPosition(c) & SEG) || cbs[0]).checked;
      }
    }
    return null;
  }
  function montarDocs(linhas) {
    const lista = DOCUMENTOS.map(d => {
      const l = linhas.filter(x => d.termos.some(t => norm(x.tipo).includes(t)));
      const datas = l.map(x => x.data).filter(Boolean).sort((a, b) => dt(a) - dt(b));
      return { nome: d.nome, ok: l.length > 0, qtd: l.length, datas, ultima: datas.length ? datas[datas.length - 1] : '' };
    });
    const lau = lista.filter(x => x.nome.startsWith('Laudo') && x.ok);
    lista.push({ nome: LAUDO_GERAL, ok: lau.length > 0, qtd: lau.reduce((s, x) => s + x.qtd, 0), datas: [],
      ultima: lau.map(x => x.ultima).sort((a, b) => dt(a) - dt(b)).pop() || '' });
    return lista.map(x => ({ ...x, essencial: ESSENCIAIS.includes(x.nome) }));
  }
  async function lerFichaAberta(cab, alvo) {
    await abrirAbaDeficiencia(cab.doc);
    let th = null;
    for (let i = 0; i < 8 && !th; i++) { th = acharThInfo(cab.doc); if (!th) await esperar(500); }
    if (!th) return { ok: false, erro: 'tabela "Tipo de Informação" não encontrada na aba Deficiência' };
    await esperar(300);
    const wrapper = th.closest('.dataTables_wrapper') || th.closest('table').parentElement;
    const linhas = await lerTodasPaginas(wrapper, () => {
      const c = corpoDaTabela(wrapper);
      if (!c) return [];
      return [...c.tBodies[0].rows].filter(r => r.cells.length >= 2).map(r => ({ tipo: r.cells[0].textContent.trim(), data: r.cells[1].textContent.trim() }))
        .filter(x => x.tipo && !norm(x.tipo).includes('nenhum registro'));
    });
    const lista = montarDocs(linhas);
    const outros = [...new Set(linhas.filter(x => !DOCUMENTOS.some(d => d.termos.some(t => norm(x.tipo).includes(t)))).map(x => x.tipo))];
    const fila = await ler('fila', []);
    // No lote usamos o alvo da fila (RA + escola). No modo manual, cai no primeiro RA compatível.
    const item = alvo
      ? fila.find(x => semZeros(x.ra) === semZeros(alvo.ra) && norm(x.escola || '') === norm(alvo.escola || ''))
      : fila.find(x => semZeros(x.ra) === semZeros(cab.ra));
    const escola = item ? item.escola : '';
    const reg = {
      aluno: cab.nome, ra: cab.ra, escola, serie: item ? item.serie : '', deficiencia: item ? item.deficiencia : '',
      data: new Date().toLocaleDateString('pt-BR'), docs: lista, laudoMarcado: laudoMarcado(cab.doc), outros, linhas
    };
    let registros = await ler('registros', []);
    registros = registros.filter(r => !(semZeros(r.ra) === semZeros(cab.ra) && norm(r.escola || '') === norm(escola)));
    registros.push(reg);
    await gravar('registros', registros);
    if (item) { item.feito = true; item.pulado = false; delete item.motivo; await gravar('fila', fila); }
    return { ok: true, reg, n: linhas.length };
  }
  async function fecharFicha() {
    for (let t = 0; t < 3; t++) {
      const cab = acharCabecalho();
      if (!cab) return true;
      const modal = cab.el.closest('.modal') || cab.doc;
      const b = modal.querySelector('button.close, .close, [data-dismiss="modal"]') ||
        [...modal.querySelectorAll('button, a.btn')].find(x => ['voltar', 'fechar', 'close'].includes(norm(x.textContent).trim()));
      if (b) b.click();
      for (let i = 0; i < 10; i++) { await esperar(300); if (!acharCabecalho()) return true; }
    }
    return false;
  }

  // ---------- Modo manual (uma ficha por vez) ----------
  let lendo = false, ultimaLida = null;
  async function lerFicha() {
    if (lendo || loteRodando) return;
    lendo = true;
    try {
      const cab = acharCabecalho();
      if (!cab) return msg('Abra a ficha do aluno (lupa em "Visualizar") antes de ler.', true);
      ultimaLida = cab.ra;
      msg('Lendo a ficha de ' + cab.nome + '…');
      const r = await lerFichaAberta(cab);
      if (!r.ok) return msg('Erro: ' + r.erro, true);
      mostrarResultado(r.reg); await atualizarFila();
      msg(`Salvo (${r.n} registro(s) lido(s)).`);
    } catch (e) { msg('Erro ao ler a ficha: ' + e.message, true); } finally { lendo = false; }
  }

  // ---------- MODO LOTE: verificar a lista inteira ----------
  let loteRodando = false, ultimoCaptcha = '', forcarContinuar = false;
  const loteAtivo = async () => !!((await ler('lote', { ativo: false })) || {}).ativo;

  async function pararLote(motivo) {
    await gravar('lote', { ativo: false });
    msg(motivo, true);
    await atualizarFila();
    return 'parou';
  }
  async function garantirCaptcha(exigirNovo) {
    let ultimoVal = '', desde = 0, avisou = false;
    while (await loteAtivo()) {
      const inp = campoCaptcha();
      if (!inp) return true; // sem captcha na tela, segue
      if (forcarContinuar) { forcarContinuar = false; return true; }
      let v = inp.value.trim();
      const salvo = (await ler('captcha', '')) || '';
      // Reaproveita o último código digitado. Só pede outro se a SED rejeitar.
      if (!exigirNovo && salvo.length >= 3 && v !== salvo) {
        setValor(inp, salvo);
        v = salvo;
      }
      if (v.length >= 3 && (!exigirNovo || v !== ultimoCaptcha)) {
        if (v !== ultimoVal) {
          ultimoVal = v; desde = Date.now();
          await gravar('captcha', v); // registra para os próximos alunos/execuções
        }
        if (v === salvo || Date.now() - desde >= 600) return true;
      } else {
        ultimoVal = '';
        if (!avisou) {
          avisou = true;
          msg(exigirNovo ? 'A SED não aceitou o código. Digite um novo código da imagem: a verificação continua sozinha.'
            : 'Digite o código da imagem (captcha): ele será salvo e reaproveitado nos próximos alunos.', true);
          try { inp.focus(); } catch (e) { /* ignora */ }
        }
      }
      await esperar(400);
    }
    return false;
  }
  async function aguardarResultado(ra) {
    const t0 = Date.now();
    while (Date.now() - t0 < 20000) {
      await esperar(400);
      if (!(await loteAtivo())) return { tipo: 'parou' };
      const d = dialogoCaptcha();
      if (d) { fecharDialogo(d); return { tipo: 'captcha' }; }
      const alvo = acharLinhaResultado(ra);
      if (alvo) return { tipo: 'linha', alvo };
    }
    return { tipo: tabelaVazia() ? 'vazio' : 'tempo' };
  }
  async function aguardarCabecalho(ra) {
    for (let i = 0; i < 30; i++) {
      const cab = acharCabecalho();
      if (cab && semZeros(cab.ra) === semZeros(ra)) return cab;
      await esperar(400);
    }
    return null;
  }
  async function processarAluno(alvo) {
    let captchaRejeitado = false;
    for (let tent = 0; tent < 4; tent++) {
      if (!(await loteAtivo())) return 'parou';
      if (acharCabecalho()) await fecharFicha();
      await preencherFiltrosBusca();
      if (!preencherRA(alvo.ra)) return 'campo RA não encontrado';
      if (!(await garantirCaptcha(captchaRejeitado))) return 'parou';
      captchaRejeitado = false;
      const inp = campoCaptcha();
      ultimoCaptcha = inp ? inp.value.trim() : '';
      if (!clicarPesquisar()) return 'botão Pesquisar não encontrado';
      const res = await aguardarResultado(alvo.ra);
      if (res.tipo === 'parou') return 'parou';
      if (res.tipo === 'captcha') {
        captchaRejeitado = true;
        await gravar('captcha', ''); // código recusado: não reaproveita
        msg('A SED não aceitou o código da imagem. Digite um novo código para continuar.', true);
        ultimoCaptcha = ultimoCaptcha || '__invalido__';
        continue;
      }
      if (res.tipo === 'vazio') return 'não encontrado na pesquisa';
      if (res.tipo === 'tempo') {
        if (campoCaptcha() && !campoCaptcha().value.trim()) {
          msg('Digite o código da imagem para continuar.', true);
          continue;
        }
        return 'sem resposta da SED';
      }
      res.alvo.click();
      const cab = await aguardarCabecalho(alvo.ra);
      if (!cab) return 'a ficha não abriu';
      const r = await lerFichaAberta(cab, alvo);
      if (r.ok) mostrarResultado(r.reg);
      await fecharFicha();
      return r.ok ? 'ok' : r.erro;
    }
    return 'código da imagem não aceito após várias tentativas';
  }
  async function rodarLote() {
    if (loteRodando) return;
    loteRodando = true;
    atualizarFila();
    let errosSeguidos = 0;
    const tentativas = new Map(); // chave -> nº de tentativas nesta execução (evita loop infinito)
    const chave = x => semZeros(x.ra) + '|' + norm(x.escola || '');
    try {
      while (await loteAtivo()) {
        const fila = await ler('fila', []);
        let alvo = fila.find(x => !x.feito && !x.pulado && (tentativas.get(chave(x)) || 0) < 2);
        // Segunda passagem: retenta os que falharam, no máximo 2 vezes cada
        if (!alvo) alvo = fila.find(x => !x.feito && x.pulado && (tentativas.get(chave(x)) || 0) < 2);
        if (!alvo) break;
        const k = chave(alvo);
        tentativas.set(k, (tentativas.get(k) || 0) + 1);
        const feitos = fila.filter(x => x.feito).length;
        msg(`Verificando ${alvo.nome} (${feitos + 1} de ${fila.length})…`);
        const r = await processarAluno(alvo);
        if (r === 'parou') { msg('Verificação pausada pelo usuário.'); break; }
        const f2 = await ler('fila', []);
        const it = f2.find(x => chave(x) === k);
        if (r === 'ok') {
          errosSeguidos = 0;
          if (it) { it.feito = true; it.pulado = false; delete it.motivo; }
        } else {
          errosSeguidos++;
          if (it) { it.pulado = true; it.motivo = r; }
        }
        await gravar('fila', f2);
        await atualizarFila();
        // Se muitos erros seguidos (provável problema de interface), pausa para não travar
        if (errosSeguidos >= 5) {
          msg('Vários alunos seguidos falharam. Verifique a tela da SED e clique em "Verificar lista inteira" para retomar.', true);
          break;
        }
        await esperar(1000);
      }
    } catch (e) {
      msg('Erro no modo lote: ' + e.message, true);
    } finally {
      // SEMPRE encerra o lote e gera o relatório com o que foi verificado
      await gravar('lote', { ativo: false });
      const fila = await ler('fila', []);
      const ok = fila.filter(x => x.feito).length;
      const falhas = fila.filter(x => !x.feito).length;
      msg(`Concluído! ${ok} aluno(s) verificado(s)` + (falhas ? `, ${falhas} não verificados (veja no dashboard).` : '.') + ' Gerando o Excel…');
      await baixarExcel();
      loteRodando = false;
      atualizarFila();
    }
  }
  function urlPeloMenu() {
    for (const d of docs()) {
      const a = [...d.querySelectorAll('a[href]')].find(x => norm(x.textContent).trim() === 'ficha do aluno' && /^https:\/\/sed\.educacao\.sp\.gov\.br\//.test(x.href));
      if (a) return a.href;
    }
    return '';
  }
  async function comandoLote() {
    if (acharThRelatorio()) { if (!(await capturarLista())) return; }
    let fila = await ler('fila', []);
    if (!fila.length) return msg('Nenhuma lista encontrada. Abra o relatório de Alunos com Necessidades Especiais e clique de novo.', true);
    fila.forEach(x => {
      if ($('vsed-refazer').checked) { x.feito = false; x.pulado = false; delete x.motivo; }
      else if (x.pulado && !x.feito) { x.pulado = false; delete x.motivo; }
    });
    await gravar('fila', fila);
    if (!fila.some(x => !x.feito)) { msg('Todos os alunos da lista já estão verificados. Baixando o Excel…'); return baixarExcel(); }
    await gravar('lote', { ativo: true, inicio: Date.now() });
    if (acharCampoRA()) return rodarLote();
    const url = (await ler('urlFicha', '')) || urlPeloMenu();
    if (!url) {
      await gravar('lote', { ativo: false });
      return msg('Abra uma vez a Ficha do Aluno (Gestão Escolar > Cadastro de Alunos > Informações dos Alunos > Ficha do Aluno) para a extensão memorizar o endereço. Depois volte aqui e clique de novo.', true);
    }
    chrome.runtime.sendMessage({ acao: 'abrir-url', url });
    msg('Abrindo a Ficha do Aluno em outra aba. A verificação continua lá.');
  }
  async function baixarExcel() {
    const registros = await ler('registros', []), fila = await ler('fila', []);
    const nao = fila.filter(f => !registros.some(r =>
      semZeros(r.ra) === semZeros(f.ra) && norm(r.escola || '') === norm(f.escola || '')));
    if (!registros.length && !nao.length) return msg('Não há dados para o Excel ainda.', true);
    const nome = `documentos_educacao_especial_${new Date().toISOString().slice(0, 10)}.xlsx`;
    const bytes = VSED_XLSX.planilhaDocumentos(registros, nao);
    // O download é feito pelo service worker: um clique sintético da página é bloqueado pelo Chrome.
    try {
      const resp = await new Promise(resolve => {
        chrome.runtime.sendMessage({ acao: 'baixar-xlsx', nome, base64: b64(bytes) }, r => resolve(r));
      });
      if (resp && resp.ok) msg(`Excel "${nome}" baixado com sucesso.`);
      else throw new Error((resp && resp.erro) || 'O navegador não iniciou o download');
    } catch (e) {
      // Fallback para versões antigas da extensão (sem permissão "downloads").
      try {
        VSED_XLSX.baixar(nome, bytes);
        msg(`Excel "${nome}" gerado. Se o navegador bloquear, clique em ⬇ Baixar Excel no painel.`, true);
      } catch (e2) {
        msg('Não foi possível baixar o Excel: ' + e.message, true);
      }
    }
  }

  // ---------- Interface ----------
  const botao = document.createElement('button');
  botao.id = 'vsed-botao';
  botao.textContent = '📋 Verificador de documentos';
  document.body.appendChild(botao);

  const painel = document.createElement('div');
  painel.id = 'vsed-painel';
  painel.hidden = true;
  painel.innerHTML = `
    <div class="vsed-topo"><b>Documentos – Educação Especial</b><span id="vsed-fechar">✕</span></div>
    <div id="vsed-fila">Fila vazia.</div>
    <button id="vsed-lote" class="vsed-grande">▶ Verificar lista inteira (gera Excel)</button>
    <div class="vsed-acoes">
      <button id="vsed-pausa">⏸ Pausar</button>
      <button id="vsed-cont" title="Use se o código da imagem já está digitado e a extensão não seguiu">⏩ Continuar</button>
      <button id="vsed-cap-limpar" title="Apaga o código salvo para que ele seja digitado novamente">🗑 Limpar captcha salvo</button>
    </div>
    <label class="vsed-auto"><input type="checkbox" id="vsed-refazer"> Verificar de novo também os já verificados</label>
    <div id="vsed-status"></div>
    <ul id="vsed-lista"></ul>
    <div id="vsed-resumo"></div>
    <div class="vsed-acoes">
      <button id="vsed-xlsx">⬇ Baixar Excel</button>
      <button id="vsed-dash">📊 Abrir dashboard</button>
    </div>
    <details><summary>Modo manual</summary>
      <div class="vsed-acoes">
        <button id="vsed-cap">📋 Capturar lista do relatório</button>
        <button id="vsed-ler">📥 Ler ficha aberta</button>
      </div>
    </details>
    <small id="vsed-info">O código da imagem (captcha) é sempre digitado por você. Nada sai do seu computador.</small>`;
  document.body.appendChild(painel);
  const $ = id => document.getElementById(id);

  function msg(t, erro) {
    const el = $('vsed-status');
    el.textContent = t; el.className = erro ? 'erro' : '';
    painel.hidden = false;
  }
  async function atualizarFila() {
    const fila = await ler('fila', []);
    if (!fila.length) { $('vsed-fila').textContent = 'Fila vazia. Abra o relatório de Alunos com Necessidades Especiais e clique em "Verificar lista inteira".'; return; }
    const feitos = fila.filter(x => x.feito).length, pul = fila.filter(x => x.pulado && !x.feito).length;
    $('vsed-fila').innerHTML = `<b>${feitos} de ${fila.length}</b> verificados` + (pul ? ` · ${pul} com problema` : '') + (loteRodando ? ' · ⏳ em andamento' : '');
  }
  function mostrarResultado(reg) {
    const ord = [...reg.docs].sort((a, b) => b.essencial - a.essencial);
    $('vsed-lista').innerHTML = `<li><b>${h(reg.aluno)}</b></li>` + ord.filter(d => d.essencial || d.ok).map(d =>
      `<li class="${d.ok ? 'ok' : 'falta'}${d.essencial ? ' ess' : ''}">${d.ok ? '✔' : '✖'} ${h(d.nome)}${d.ok ? ` <small>(${d.qtd}x${d.ultima ? ', últ. ' + d.ultima : ''})</small>` : ''}</li>`).join('');
    const faltam = reg.docs.filter(d => d.essencial && !d.ok).map(d => d.nome);
    $('vsed-resumo').textContent = faltam.length ? 'Pendências: ' + faltam.join(', ') : 'Documentos essenciais completos.';
  }

  botao.onclick = () => { painel.hidden = !painel.hidden; if (!painel.hidden) atualizarFila(); };
  $('vsed-fechar').onclick = () => { painel.hidden = true; };
  $('vsed-lote').onclick = comandoLote;
  $('vsed-pausa').onclick = async () => { await gravar('lote', { ativo: false }); msg('Pausado. Clique em "Verificar lista inteira" para continuar de onde parou.'); atualizarFila(); };
  $('vsed-cont').onclick = () => { forcarContinuar = true; };
  $('vsed-cap-limpar').onclick = async () => { await gravar('captcha', ''); msg('Captcha salvo removido. Digite o código na próxima verificação.'); };
  $('vsed-xlsx').onclick = baixarExcel;
  $('vsed-dash').onclick = () => chrome.runtime.sendMessage({ acao: 'abrir-dashboard' });
  $('vsed-cap').onclick = capturarLista;
  $('vsed-ler').onclick = lerFicha;

  // ---------- Início: memorizar endereço da Ficha, retomar lote e modo manual automático ----------
  setTimeout(async () => {
    try {
      if (acharCampoRA()) {
        await gravar('urlFicha', location.href);
        if (await loteAtivo()) rodarLote();
      }
    } catch (e) { /* ignora */ }
  }, 1500);
  setInterval(async () => {
    if (lendo || loteRodando) return;
    try {
      const cab = acharCabecalho();
      if (!cab) { ultimaLida = null; return; }
      if (ultimaLida !== cab.ra && !(await loteAtivo())) await lerFicha();
    } catch (e) { /* tenta de novo */ }
  }, 1500);
  atualizarFila();
})();
