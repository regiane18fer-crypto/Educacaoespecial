const abrir = () => chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
chrome.action.onClicked.addListener(abrir);
chrome.runtime.onMessage.addListener(m => {
  if (!m) return;
  if (m.acao === 'abrir-dashboard') abrir();
  if (m.acao === 'abrir-url' && typeof m.url === 'string' && m.url.startsWith('https://sed.educacao.sp.gov.br/')) chrome.tabs.create({ url: m.url });
});
