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

function ask(message) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 1500);
    try {
      chrome.runtime.sendMessage(message, (data) => {
        clearTimeout(timer);
        if (chrome.runtime.lastError) resolve(null);
        else resolve(data || null);
      });
    } catch (error) {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

function readState() {
  return ask({ type: 'PSHUB_DEACT_GET' }).then((data) => data && data.step ? data : null);
}

function writeState(step, error) {
  return readState().then((current) => ask({
    type: 'PSHUB_DEACT_SET',
    step,
    error: error === undefined ? (current && current.error) || '' : error,
    touch: !current || current.step !== step
  }));
}

function shown(el) {
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 8 && rect.height > 8;
}

function pageText() {
  return ((document.body && document.body.innerText) || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function stillSigningIn() {
  const host = location.hostname;
  const path = location.pathname + location.search;
  if (shown(document.getElementById('signin-entrance-input-signinId'))) return true;
  if (shown(document.getElementById('signin-password-input-password'))) return true;
  if (host.includes('account.sony.com')) return true;
  if (/signin|oauth|authorize/.test(path)) return true;
  const text = pageText();
  return text.includes('напомнить позже') || text.includes('remind me later') || text.includes('ключом доступа');
}

function settled() {
  return pageText().length > 80;
}

function alreadyUsed() {
  const text = pageText();
  return /function once every 6 months/.test(text)
    || /функци.{0,80}раз в 6 месяц/.test(text)
    || /использовать только раз в 6 месяц/.test(text);
}

function clickText(words) {
  const nodes = document.querySelectorAll('button, a, [role="button"]');
  for (const node of nodes) {
    const text = (node.innerText || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const key = 'pshubClick:' + words[0];
    if (sessionStorage.getItem(key)) return false;
    if (!words.includes(text) || node.disabled) continue;
    const rect = node.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) continue;
    sessionStorage.setItem(key, '1');
    node.click();
    return true;
  }
  return false;
}

function hashPath() {
  return (location.hash || '').split('?')[0];
}

function go(url) {
  const target = '#' + String(url.split('#')[1] || '').split('?')[0];
  if (hashPath() === target) return false;
  const key = 'pshubWent:' + target;
  if (Date.now() - Number(sessionStorage.getItem(key) || 0) < 8000) return false;
  sessionStorage.setItem(key, String(Date.now()));
  location.assign(url);
  return true;
}

let working = false;
let finished = false;
const pageOpened = Date.now();

function stop(error) {
  if (finished) return;
  finished = true;
  chrome.runtime.sendMessage({
    type: 'PSHUB_DEACTIVATE_RESULT',
    ok: false,
    error: error || 'Деактивация остановлена'
  });
}

async function finish(ok, error) {
  if (finished) return;
  finished = true;
  sessionStorage.setItem('pshubLeave', 'done');
  chrome.runtime.sendMessage({ type: 'PSHUB_DEACTIVATE_RESULT', ok, error: error || '' });
}

function markLeave(error) {
  if (sessionStorage.getItem('pshubLeave') === 'done') return;
  if (!sessionStorage.getItem('pshubLeave')) sessionStorage.setItem('pshubLeave', 'close');
  if (error && !sessionStorage.getItem('pshubLeaveError')) sessionStorage.setItem('pshubLeaveError', error);
}

async function runLeave() {
  if (finished || sessionStorage.getItem('pshubLeave') === 'done') return;
  const error = sessionStorage.getItem('pshubLeaveError') || '';
  const phase = sessionStorage.getItem('pshubLeave');

  if (phase === 'close') {
    if ((alreadyUsed() || hashPath().includes('/deactivate')) && clickText(['no', 'нет'])) return;
    sessionStorage.setItem('pshubLeave', 'out');
    sessionStorage.setItem('pshubLeaveNav', '1');
    if (!hashPath().includes('/signout')) location.replace(SIGNOUT);
    return;
  }

  if (!hashPath().includes('/signout')) {
    if (!sessionStorage.getItem('pshubLeaveNav')) {
      sessionStorage.setItem('pshubLeaveNav', '1');
      location.replace(SIGNOUT);
      return;
    }
    if (Date.now() - pageOpened > 6000) await finish(!error, error);
    return;
  }

  if (!settled()) return;
  if (!sessionStorage.getItem('pshubOutAt')) sessionStorage.setItem('pshubOutAt', String(Date.now()));
  if (clickText(['sign out', 'выйти', 'выход', 'ok', 'ок'])) {
    await finish(!error, error);
    return;
  }
  if (Date.now() - Number(sessionStorage.getItem('pshubOutAt')) > 4000) await finish(!error, error);
}

async function tick() {
  if (working || finished || window !== window.top) return;
  working = true;
  try {
    const creds = await getCreds();
    if (!creds || creds.mode !== 'deactivate') return;
    if (stillSigningIn()) return;

    if (sessionStorage.getItem('pshubLeave')) {
      await runLeave();
      return;
    }

    const state = await readState();
    if (!state || state.step === 'done') return;
    if (alreadyUsed()) {
      markLeave('Аккаунт уже деактивирован');
      await runLeave();
      return;
    }
    if (state.began && Date.now() - state.began > 180000) {
      markLeave('Деактивация не прошла');
      await runLeave();
      return;
    }
    const hash = hashPath();
    if (!['start', 'home', 'signout', 'done'].includes(state.step) && state.at && Date.now() - state.at > 30000) {
      markLeave(state.error || 'Деактивация не прошла');
      await runLeave();
      return;
    }

    if (state.step === 'start' || state.step === 'home') {
      if (location.hostname.endsWith('playstation.com') && Date.now() - pageOpened < 4000) return;
      go(HOME);
      await writeState('devices');
      return;
    }

    if (!settled()) return;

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
      const text = pageText();
      if (text.includes('консол') || text.includes('console') || text.includes('деактивир') || text.includes('deactivate')) {
        go(CONFIRM);
        await writeState('yes');
      }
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
      if (/не удалось|unable to deactivate|cannot deactivate|уже деактив/.test(pageText())) {
        markLeave('Деактивация не прошла');
        await runLeave();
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
      markLeave(state.error || '');
      await runLeave();
      return;
    }

    if (state.step === 'signout') {
      markLeave(state.error || '');
      await runLeave();
    }
  } finally {
    working = false;
  }
}

setInterval(tick, 900);
tick();
