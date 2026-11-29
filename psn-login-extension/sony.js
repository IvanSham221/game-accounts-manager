let stage = 'email';

function usable(el) {
  if (!el || el.disabled) return false;
  if (el.getAttribute('aria-hidden') === 'true') return false;
  if (el.closest('[class*="hidden-password"]')) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 8 && rect.height > 8;
}

function byId(id) {
  return document.getElementById(id) || document.querySelector(`[id$="${id}"]`);
}

function setValue(input, value) {
  input.focus();
  const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  proto.set.call(input, value);
  input.dispatchEvent(new InputEvent('input', { bubbles: true, data: value, inputType: 'insertText' }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function clickLabel(words) {
  const buttons = document.querySelectorAll('button, [role="button"]');
  for (const button of buttons) {
    if (button.disabled || !usable(button)) continue;
    const text = (button.innerText || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (words.some((word) => text === word)) {
      button.click();
      return true;
    }
  }
  return false;
}

function clickStep(id, words) {
  const button = byId(id);
  if (button && !button.disabled && usable(button)) {
    button.click();
    return true;
  }
  return clickLabel(words);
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

async function tick() {
  if (stage === 'done') return;
  const creds = await getCreds();
  if (!creds?.login || !creds.password || !creds.secret) return;

  const email = byId('signin-entrance-input-signinId');
  const password = byId('signin-password-input-password');
  const otp = [...document.querySelectorAll('input[maxlength="16"]')].find(usable);

  if (usable(email)) {
    stage = 'email';
    if (email.value !== creds.login) setValue(email, creds.login);
    else clickStep('signin-entrance-button', ['далее', 'next']);
    return;
  }

  if (usable(password)) {
    stage = 'password';
    if (password.value !== creds.password) setValue(password, creds.password);
    else clickStep('signin-password-button', ['вход', 'войти', 'sign in']);
    return;
  }

  if (otp) {
    if (secondsLeft() < 8) return;
    const code = await totp(creds.secret);
    if (!code) return;
    if (otp.value !== code) setValue(otp, code);
    else if (clickLabel(['проверить', 'подтвердить', 'verify', 'далее', 'next', 'продолжить', 'continue'])) {
      stage = 'done';
      chrome.runtime.sendMessage({ type: 'PSHUB_LOGIN_CLEAR' });
    }
  }
}

setInterval(tick, 700);
tick();
