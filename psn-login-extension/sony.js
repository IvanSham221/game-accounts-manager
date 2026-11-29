let stage = 'email';

function usable(el) {
  if (!el || el.disabled) return false;
  if (el.getAttribute('aria-hidden') === 'true') return false;
  if (el.closest('[class*="hidden-password"]')) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 8 && rect.height > 8;
}

function byId(id) {
  if (!id) return null;
  return document.getElementById(id) || document.querySelector(`[id$="${CSS.escape(id)}"]`);
}

function setValue(input, value) {
  input.focus();
  const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const tracker = input._valueTracker;
  if (tracker) tracker.setValue('');
  proto.set.call(input, value);
  input.dispatchEvent(new InputEvent('input', { bubbles: true, data: value, inputType: 'insertText' }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function reallyDisabled(button) {
  if (!button || button.disabled) return true;
  if (button.getAttribute('aria-disabled') === 'true') return true;
  return button.classList.contains('psw-is-disabled');
}

function findButton(id, words) {
  const by = byId(id);
  if (by && usable(by) && !reallyDisabled(by)) return by;
  const buttons = document.querySelectorAll('button, [role="button"]');
  for (const button of buttons) {
    if (!usable(button) || reallyDisabled(button)) continue;
    const text = (button.innerText || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (words.some((word) => text === word)) return button;
  }
  return null;
}

function findRemind() {
  const marked = document.querySelector('[qa="remind-later"], [data-qa="remind-later"]');
  if (marked && usable(marked) && !reallyDisabled(marked)) return marked;
  return findButton('', ['напомнить позже', 'remind me later']);
}

const clickCount = new Map();

function clickOnce(step, id, words) {
  if ((clickCount.get(step) || 0) >= 1) return false;
  const button = findButton(id, words);
  if (!button || reallyDisabled(button)) return false;
  clickCount.set(step, 1);
  button.click();
  return true;
}

function base32ToBytes(base32) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = String(base32 || '').replace(/=+$/, '').replace(/\s+/g, '').toUpperCase();
  const bytes = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of clean) {
    const value = alphabet.indexOf(ch);
    if (value < 0) return new Uint8Array(0);
    buffer = (buffer << 5) | value;
    bits += 5;
    if (bits >= 8) {
      bytes.push((buffer >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(bytes);
}

async function totp(secret) {
  const keyBytes = base32ToBytes(secret);
  if (!keyBytes.length) return '';
  const counter = Math.floor(Date.now() / 30000);
  const counterBytes = new Uint8Array(8);
  let rest = counter;
  for (let i = 7; i >= 0; i--) {
    counterBytes[i] = rest & 255;
    rest = Math.floor(rest / 256);
  }
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, counterBytes));
  const offset = signature[signature.length - 1] & 15;
  const binary = ((signature[offset] & 127) << 24)
    | ((signature[offset + 1] & 255) << 16)
    | ((signature[offset + 2] & 255) << 8)
    | (signature[offset + 3] & 255);
  return String(binary % 1000000).padStart(6, '0');
}

function secondsLeft() {
  return 30 - (Math.floor(Date.now() / 1000) % 30);
}

function getCreds() {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: 'PSHUB_LOGIN_GET' }, (creds) => {
      if (chrome.runtime.lastError) resolve(null);
      else resolve(creds || null);
    });
  });
}

let ticking = false;
let otpSentAt = 0;

async function tick() {
  if (stage === 'done' || ticking) return;
  if (!/sony/.test(location.hostname)) return;
  ticking = true;
  try {
    const later = findRemind();
    if (later) {
      if ((clickCount.get('passkey-later') || 0) < 1) {
        clickCount.set('passkey-later', 1);
        later.click();
      }
      stage = 'done';
      chrome.runtime.sendMessage({ type: 'PSHUB_LOGIN_CLEAR' });
      return;
    }

    const creds = await getCreds();
    if (!creds?.login || !creds.password || !creds.secret) return;

    const email = byId('signin-entrance-input-signinId');
    const password = byId('signin-password-input-password');
    const otp = [...document.querySelectorAll('input[maxlength="16"]')].find(usable);

    if (otpSentAt && !usable(email) && !usable(password) && !otp) {
      if (Date.now() - otpSentAt < 12000) return;
      stage = 'done';
      chrome.runtime.sendMessage({ type: 'PSHUB_LOGIN_CLEAR' });
      return;
    }

    if (usable(email)) {
      stage = 'email';
      if (email.value !== creds.login) setValue(email, creds.login);
      else clickOnce('email', 'signin-entrance-button', ['далее', 'next']);
      return;
    }

    if (usable(password)) {
      stage = 'password';
      if (password.value !== creds.password) setValue(password, creds.password);
      else clickOnce('password', 'signin-password-button', ['вход', 'войти', 'sign in']);
      return;
    }

    if (!otp) return;
    const code = await totp(creds.secret);
    if (!code || !usable(otp)) return;
    if (otp.value !== code) {
      setValue(otp, code);
      return;
    }
    if (secondsLeft() < 12) return;
    if (clickOnce(`otp:${code}`, '', ['проверить', 'подтвердить', 'verify'])) {
      otpSentAt = Date.now();
    }
  } finally {
    ticking = false;
  }
}

setInterval(tick, 400);
tick();
