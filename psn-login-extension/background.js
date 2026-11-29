const SIGN_IN = 'https://web.np.playstation.com/api/session/v1/signin?redirect_uri=https%3A%2F%2Fstore.playstation.com%2Fen-us%2F&smcid=web:store';

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'PSHUB_LOGIN') {
    const payload = message.payload || {};
    chrome.storage.session.set({
      pshubLogin: {
        login: String(payload.login || ''),
        password: String(payload.password || ''),
        secret: String(payload.secret || ''),
        createdAt: Date.now()
      }
    }).then(() => chrome.tabs.create({ url: SIGN_IN, active: true }))
      .then((tab) => {
        chrome.storage.session.set({ pshubLoginTab: tab.id });
        sendResponse({ ok: true });
      })
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === 'PSHUB_LOGIN_GET') {
    chrome.storage.session.get('pshubLogin').then((data) => {
      const creds = data.pshubLogin;
      if (!creds || Date.now() - Number(creds.createdAt) > 3 * 60 * 1000) {
        sendResponse(null);
        return;
      }
      sendResponse(creds);
    });
    return true;
  }

  if (message?.type === 'PSHUB_LOGIN_CLEAR') {
    chrome.storage.session.remove(['pshubLogin', 'pshubLoginTab']).then(() => sendResponse({ ok: true }));
    return true;
  }

  return false;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.get('pshubLoginTab').then((data) => {
    if (data.pshubLoginTab === tabId) {
      chrome.storage.session.remove(['pshubLogin', 'pshubLoginTab']);
    }
  });
});
