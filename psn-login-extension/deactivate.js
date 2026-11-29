const HOME = 'https://id.sonyentertainmentnetwork.com/id/management_ca/#/p';
const DEVICES = 'https://id.sonyentertainmentnetwork.com/id/management_ca/#/p/device_management';
const CONSOLES = 'https://id.sonyentertainmentnetwork.com/id/management_ca/#/p/device_management/list/ps_game';
const CONFIRM = 'https://id.sonyentertainmentnetwork.com/id/management_ca/#/p/device_management/list/ps_game/deactivate';
const HISTORY = 'https://id.sonyentertainmentnetwork.com/id/management_ca/#/p/commerce/content/transaction_history';
const SIGNOUT = 'https://id.sonyentertainmentnetwork.com/id/management_ca/#/p/signout';

function getCreds() {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 1500);
    try {
      chrome.runtime.sendMessage({ type: 'PSHUB_LOGIN_GET' }, (creds) => {
        clearTimeout(timer);
        if (chrome.runtime.lastError) resolve(null);
        else resolve(creds || null);
      });
    } catch (error) {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

function readState() {
  return new Promise((resolve) => {
    chrome.storage.session.get(['pshubDeactStep', 'pshubDeactError', 'pshubDeactAt'], (data) => {
      resolve({
        step: data.pshubDeactStep || 'start',
        error: data.pshubDeactError || '',
        at: Number(data.pshubDeactAt) || Date.now()
      });
    });
  });
}

function writeState(step, error) {
  return readState().then((current) => new Promise((resolve) => {
    const next = { pshubDeactStep: step };
    if (error !== undefined) next.pshubDeactError = error;
    if (current.step !== step) next.pshubDeactAt = Date.now();
    chrome.storage.session.set(next, () => resolve());
  }));
}

function loginBusy() {
  const email = document.getElementById('signin-entrance-input-signinId');
  const password = document.getElementById('signin-password-input-password');
  const text = ((document.body && document.body.innerText) || '').toLowerCase();
  return Boolean(email || password)
    || text.includes('код подтверждения')
    || text.includes('напомнить позже')
    || text.includes('remind me later');
}

function errorBanner() {
  const nodes = document.querySelectorAll('[role="alert"], [class*="error"]');
  const text = [...nodes].map((node) => node.innerText || '').join(' ').toLowerCase();
  return /не удалось|ошибк|unable to|cannot deactivate|already deactivated|уже деактив/.test(text);
}

function clickText(words) {
  const nodes = document.querySelectorAll('button, a, [role="button"]');
  for (const node of nodes) {
    const text = (node.innerText || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!words.includes(text) || node.disabled) continue;
    const rect = node.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) continue;
    node.click();
    return true;
  }
  return false;
}

function go(url) {
  if (location.href.split('?')[0] === url) return;
  location.assign(url);
}

let working = false;
let finished = false;

async function finish(ok, error) {
  if (finished) return;
  finished = true;
  await writeState('done', error || '');
  chrome.runtime.sendMessage({ type: 'PSHUB_DEACTIVATE_RESULT', ok, error: error || '' });
}

async function tick() {
  if (working || finished || window !== window.top) return;
  working = true;
  try {
    const creds = await getCreds();
    if (!creds || creds.mode !== 'deactivate') return;
    if (loginBusy()) return;

    const state = await readState();
    if (state.step === 'done') return;
    const hash = location.hash || '';
    if (!['start', 'home', 'signout', 'done'].includes(state.step) && Date.now() - state.at > 25000) {
      await writeState('signout', state.error || 'Деактивация не прошла');
      go(SIGNOUT);
      return;
    }

    if (state.step === 'start' || state.step === 'home') {
      go(HOME);
      await writeState('devices');
      return;
    }

    if (state.step === 'devices') {
      if (!hash.includes('/device_management')) {
        go(DEVICES);
        return;
      }
      await writeState('consoles');
      return;
    }

    if (state.step === 'consoles') {
      if (!hash.includes('/list/ps_game')) {
        go(CONSOLES);
        return;
      }
      if (clickText(['deactivate all devices', 'деактивировать все устройства', 'деактивировать все'])) {
        await writeState('yes');
        return;
      }
      go(CONFIRM);
      await writeState('yes');
      return;
    }

    if (state.step === 'yes') {
      if (!hash.includes('/deactivate')) {
        go(CONFIRM);
        return;
      }
      if (clickText(['yes', 'да', 'да, деактивировать', 'yes, deactivate'])) {
        await writeState('result');
      }
      return;
    }

    if (state.step === 'result') {
      if (errorBanner()) {
        await writeState('signout', 'Деактивация не прошла');
        go(SIGNOUT);
        return;
      }
      if (hash.includes('/completed/')) {
        await writeState('history');
        go(HISTORY);
      }
      return;
    }

    if (state.step === 'history') {
      if (!hash.includes('transaction_history')) {
        go(HISTORY);
        return;
      }
      await writeState('signout', state.error);
      go(SIGNOUT);
      return;
    }

    if (state.step === 'signout') {
      if (!hash.includes('/signout')) {
        go(SIGNOUT);
        return;
      }
      clickText(['sign out', 'выйти', 'выход']);
      await finish(!state.error, state.error);
    }
  } finally {
    working = false;
  }
}

setInterval(tick, 900);
tick();
