window.addEventListener('message', (event) => {
  if (event.source !== window || event.data?.type !== 'PSHUB_LOGIN') return;
  chrome.runtime.sendMessage({ type: 'PSHUB_LOGIN', payload: event.data.payload }, (response) => {
    const failed = Boolean(chrome.runtime.lastError);
    window.postMessage({
      type: 'PSHUB_LOGIN_ACK',
      ok: !failed && Boolean(response?.ok)
    }, '*');
  });
});
