(() => {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
  }
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'esmlg-install-button';
  button.textContent = 'Instalar aplicação';
  button.setAttribute('aria-label', 'Instalar o portal ESMLG no telemóvel');
  const style = document.createElement('style');
  style.textContent = '.esmlg-install-button{position:fixed;right:16px;bottom:16px;z-index:1000;border:0;border-radius:999px;padding:12px 17px;background:#173c86;color:#fff;font:700 14px system-ui,Arial,sans-serif;box-shadow:0 5px 18px #102a5644;cursor:pointer}.esmlg-install-button:focus-visible{outline:3px solid #16844b;outline-offset:3px}';
  document.head.append(style);
  document.body.append(button);
  let installPrompt;
  const isInstalled = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (isInstalled) button.hidden = true;
  window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); installPrompt = event; });
  window.addEventListener('appinstalled', () => { button.hidden = true; installPrompt = undefined; });
  button.addEventListener('click', async () => {
    if (!installPrompt) { alert('No Android, abra o portal no Chrome, toque no menu ⋮ e escolha “Instalar aplicação” ou “Adicionar ao ecrã inicial”.'); return; }
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') button.hidden = true;
    installPrompt = undefined;
  });
})();
