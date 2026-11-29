window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  const type = event.data?.type;
  if (type !== 'PSHUB_LOGIN' && type !== 'PSHUB_DEACTIVATE') return;
  chrome.runtime.sendMessage({ type, payload: event.data.payload }, (response) => {
    const failed = Boolean(chrome.runtime.lastError);
    window.postMessage({
      type: type === 'PSHUB_DEACTIVATE' ? 'PSHUB_DEACTIVATE_ACK' : 'PSHUB_LOGIN_ACK',
      ok: !failed && Boolean(response?.ok)
    }, '*');
  });
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type !== 'PSHUB_DEACTIVATE_RESULT') return;
  window.postMessage({
    type: 'PSHUB_DEACTIVATE_RESULT',
    ok: Boolean(message.ok),
    error: message.error || '',
    accountId: message.accountId || ''
  }, '*');
});
