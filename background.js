const abrir = () => chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
chrome.action.onClicked.addListener(abrir);

function baixarXlsx(m, sendResponse) {
  if (!chrome.downloads) return sendResponse({ ok: false, erro: 'Permissão "downloads" não ativa. Recarregue a extensão.' });
  if (typeof m.base64 !== 'string' || typeof m.nome !== 'string') {
    return sendResponse({ ok: false, erro: 'Dados do Excel inválidos.' });
  }
  let bytes;
  try {
    const bin = atob(m.base64);
    bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  } catch (e) {
    return sendResponse({ ok: false, erro: e.message });
  }

  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const iniciar = url => {
    chrome.downloads.download({ url, filename: m.nome, conflictAction: 'overwrite', saveAs: false }, id => {
      const erro = chrome.runtime.lastError && chrome.runtime.lastError.message;
      if (erro || !id) sendResponse({ ok: false, erro: erro || 'O navegador não iniciou o download.' });
      else sendResponse({ ok: true, id });
    });
  };

  try {
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    iniciar(url);
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) { /* ignora */ } }, 60000);
  } catch (e) {
    iniciar('data:' + mime + ';base64,' + m.base64);
  }
}

chrome.runtime.onMessage.addListener((m, sender, sendResponse) => {
  if (!m) return;
  if (m.acao === 'abrir-dashboard') abrir();
  if (m.acao === 'abrir-url' && typeof m.url === 'string' && m.url.startsWith('https://sed.educacao.sp.gov.br/')) {
    chrome.tabs.create({ url: m.url });
  }
  if (m.acao === 'baixar-xlsx') {
    baixarXlsx(m, sendResponse);
    return true; // mantém o canal aberto para a resposta assíncrona
  }
});
