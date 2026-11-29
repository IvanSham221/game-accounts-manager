const SIGN_IN = 'https://web.np.playstation.com/api/session/v1/signin?redirect_uri=https%3A%2F%2Fstore.playstation.com%2Fen-us%2F&smcid=web:store';
const locks = new Map();

chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' }).catch(() => {});

function clearRun() {
  return chrome.storage.session.remove([
    'pshubLogin',
    'pshubLoginTab',
    'pshubDeactStep',
    'pshubDeactError',
    'pshubDeactAt',
    'pshubDeactBegan',
    'pshubCrmTab'
  ]);
}

chrome.runtime.onInstalled.addListener(() => {
  clearRun();
});

function takeLock(tabId, key, ttl) {
  const id = `${tabId}:${key}`;
  const now = Date.now();
  if ((locks.get(id) || 0) > now) return false;
  locks.set(id, now + ttl);
  return true;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'PSHUB_LOCK') {
    const ttl = Math.min(Math.max(Number(message.ttl) || 4000, 500), 30000);
    sendResponse({ ok: takeLock(sender.tab?.id || 0, String(message.key || ''), ttl) });
    return false;
  }

  if (message?.type === 'PSHUB_LOGIN' || message?.type === 'PSHUB_DEACTIVATE') {
    const payload = message.payload || {};
    const mode = message.type === 'PSHUB_DEACTIVATE' ? 'deactivate' : 'login';
    chrome.storage.session.set({
      pshubLogin: {
        login: String(payload.login || ''),
        password: String(payload.password || ''),
        secret: String(payload.secret || ''),
        mode,
        accountId: payload.accountId || '',
        createdAt: Date.now()
      },
      pshubCrmTab: sender.tab?.id || 0,
      pshubDeactStep: 'start',
      pshubDeactError: '',
      pshubDeactBegan: Date.now()
    }).then(() => chrome.storage.session.get('pshubLoginTab'))
      .then(async (data) => {
        const existing = data.pshubLoginTab;
        if (existing) {
          try {
            await chrome.tabs.get(existing);
            for (const key of locks.keys()) {
              if (key.startsWith(`${existing}:`)) locks.delete(key);
            }
            await chrome.tabs.update(existing, { url: SIGN_IN, active: mode !== 'deactivate' });
            sendResponse({ ok: true });
            return;
          } catch (error) {
            chrome.storage.session.remove('pshubLoginTab');
          }
        }
        const tab = await chrome.tabs.create({ url: SIGN_IN, active: mode !== 'deactivate' });
        await chrome.storage.session.set({ pshubLoginTab: tab.id });
        sendResponse({ ok: true });
      })
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === 'PSHUB_LOGIN_GET') {
    chrome.storage.session.get('pshubLogin').then((data) => {
      const creds = data.pshubLogin;
      const limit = creds?.mode === 'deactivate' ? 8 * 60 * 1000 : 3 * 60 * 1000;
      if (!creds || Date.now() - Number(creds.createdAt) > limit) {
        sendResponse(null);
        return;
      }
      sendResponse(creds);
    });
    return true;
  }

  if (message?.type === 'PSHUB_DEACT_GET') {
    chrome.storage.session.get(['pshubDeactStep', 'pshubDeactError', 'pshubDeactAt']).then((data) => {
      sendResponse({
        step: data.pshubDeactStep || 'start',
        error: data.pshubDeactError || '',
        at: Number(data.pshubDeactAt) || 0,
        began: Number(data.pshubDeactBegan) || 0
      });
    });
    return true;
  }

  if (message?.type === 'PSHUB_DEACT_SET') {
    const next = {
      pshubDeactStep: String(message.step || 'start'),
      pshubDeactError: String(message.error || '')
    };
    if (message.touch) next.pshubDeactAt = Date.now();
    chrome.storage.session.set(next).then(() => sendResponse({ ok: true }));
    return true;
  }

  if (message?.type === 'PSHUB_DEACTIVATE_RESULT') {
    chrome.storage.session.get(['pshubCrmTab', 'pshubLogin']).then((data) => {
      const crmTab = data.pshubCrmTab;
      const accountId = data.pshubLogin?.accountId || '';
      if (crmTab) {
        Promise.resolve(chrome.tabs.sendMessage(crmTab, {
          type: 'PSHUB_DEACTIVATE_RESULT',
          ok: Boolean(message.ok),
          error: String(message.error || ''),
          accountId
        })).catch(() => {});
      }
      clearRun();
      sendResponse({ ok: true });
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
