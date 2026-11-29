const STEP = { email: false, password: false, otp: false };

function visible(el) {
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && getComputedStyle(el).visibility !== 'hidden';
}

function firstVisible(selectors) {
  for (const selector of selectors) {
    const nodes = document.querySelectorAll(selector);
    for (const node of nodes) {
      if (visible(node) && !node.disabled && !node.readOnly) return node;
    }
  }
  return null;
}

function setValue(input, value) {
  const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  proto.set.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function clickPrimary(from) {
  const root = from?.closest('form') || document;
  const button = root.querySelector('button[type="submit"], button[data-dqa-button="primary"], input[type="submit"]')
    || document.querySelector('button[type="submit"], button[data-dqa-button="primary"]');
  if (button && visible(button) && !button.disabled) button.click();
}

function clickPasswordFallback() {
  if (firstVisible(['input[type="password"]'])) return false;
  const nodes = document.querySelectorAll('button, a');
  for (const node of nodes) {
    const text = (node.innerText || node.textContent || '').toLowerCase();
    if (!visible(node)) continue;
    if (text.includes('парол') || text.includes('password')) {
      node.click();
      return true;
    }
  }
  return false;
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
  const creds = await getCreds();
  if (!creds?.login || !creds.password || !creds.secret) return;

  const password = firstVisible(['input[type="password"]', 'input[name="password"]']);
  const email = firstVisible([
    'input[name="signinId"]',
    '#signin-entrance-input-signinId',
    'input[type="email"]',
    'input[autocomplete="username"]'
  ]);
  const otp = firstVisible([
    'input[name="verificationCode"]',
    'input[autocomplete="one-time-code"]',
    'input[name*="otp" i]',
    'input[id*="otp" i]',
    'input[id*="code" i][maxlength="6"]',
    'input[maxlength="6"][inputmode="numeric"]'
  ]);

  if (otp && !STEP.otp) {
    if (secondsLeft() < 8) return;
    const code = await totp(creds.secret);
    if (code.length !== 6) return;
    setValue(otp, code);
    STEP.otp = true;
    clickPrimary(otp);
    chrome.runtime.sendMessage({ type: 'PSHUB_LOGIN_CLEAR' });
    return;
  }

  if (password && !STEP.password) {
    setValue(password, creds.password);
    STEP.password = true;
    clickPrimary(password);
    return;
  }

  if (email && !STEP.email && !password) {
    setValue(email, creds.login);
    STEP.email = true;
    clickPrimary(email);
    return;
  }

  if (!password && !otp) clickPasswordFallback();
}

setInterval(tick, 700);
tick();
