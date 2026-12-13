const DB =
  (process.env.FIREBASE_DATABASE_URL ||
    'https://crm-pshub-default-rtdb.europe-west1.firebasedatabase.app'
  ).replace(/\/$/, '');

const API_KEY = process.env.FIREBASE_API_KEY || 'AIzaSyCYTyHQ6B6WovINxyI1R8Qnn7JXS8WnnE8';
const TOKEN_FILE = require('path').join(__dirname, '..', 'data', 'firebase-token.json');
let memoryToken = null;
let signInPausedUntil = 0;
let signInFailureLogged = false;

function readTokenFile() {
  try {
    return JSON.parse(require('fs').readFileSync(TOKEN_FILE, 'utf8'));
  } catch (_) {
    return null;
  }
}

function writeTokenFile(token) {
  const fs = require('fs');
  fs.mkdirSync(require('path').dirname(TOKEN_FILE), { recursive: true });
  fs.writeFileSync(TOKEN_FILE, JSON.stringify(token));
  memoryToken = token;
}

async function signInServer() {
  const email = process.env.FIREBASE_EMAIL || '';
  const password = process.env.FIREBASE_PASSWORD || '';
  if (!email || !password) return '';
  if (Date.now() < signInPausedUntil) return process.env.FIREBASE_AUTH || '';
  const cached = memoryToken || readTokenFile();
  if (cached && cached.idToken && Number(cached.expiresAt) > Date.now() + 120000) {
    memoryToken = cached;
    return cached.idToken;
  }
  if (cached && cached.refreshToken) {
    const refreshed = await refreshServer(cached.refreshToken);
    if (refreshed) return refreshed;
  }
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(API_KEY)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.idToken) {
    const message = data.error && data.error.message ? data.error.message : String(res.status);
    signInPausedUntil = Date.now() + 15 * 60 * 1000;
    if (!signInFailureLogged) {
      signInFailureLogged = true;
      console.warn('Вход сервера в базу не удался', message);
    }
    return process.env.FIREBASE_AUTH || '';
  }
  signInPausedUntil = 0;
  signInFailureLogged = false;
  const token = {
    idToken: data.idToken,
    refreshToken: data.refreshToken || '',
    expiresAt: Date.now() + Math.max(60, Number(data.expiresIn) || 3600) * 1000
  };
  writeTokenFile(token);
  return token.idToken;
}

async function refreshServer(refreshToken) {
  const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken });
  const res = await fetch(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(API_KEY)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id_token) return '';
  const token = {
    idToken: data.id_token,
    refreshToken: data.refresh_token || refreshToken,
    expiresAt: Date.now() + Math.max(60, Number(data.expires_in) || 3600) * 1000
  };
  writeTokenFile(token);
  return token.idToken;
}

async function authQuery() {
  const token = await signInServer();
  return token ? `?auth=${encodeURIComponent(token)}` : '';
}

async function fbFetch(path, { method = 'GET', body } = {}) {
  const url = `${DB}/${path.replace(/^\//, '')}.json${await authQuery()}`;
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body != null ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_) {
    data = text;
  }
  if (!res.ok) {
    const err = new Error(`Firebase ${res.status}: ${typeof data === 'string' ? data : JSON.stringify(data)}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function get(path) {
  return fbFetch(path, { method: 'GET' });
}

function set(path, value) {
  return fbFetch(path, { method: 'PUT', body: value });
}

function update(path, value) {
  return fbFetch(path, { method: 'PATCH', body: value });
}

function push(path, value) {
  return fbFetch(path, { method: 'POST', body: value });
}

async function readJson(res) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (_) {
    return text;
  }
}

async function createIfAbsent(path, value) {
  const url = `${DB}/${String(path || '').replace(/^\//, '')}.json${await authQuery()}`;
  const probe = await fetch(url, { method: 'GET', headers: { 'X-Firebase-ETag': 'true' } });
  const probed = await readJson(probe);
  if (!probe.ok) {
    const err = new Error(`Firebase ${probe.status}`);
    err.status = probe.status;
    throw err;
  }
  if (probed != null) return { created: false, value: probed };
  const headers = { 'Content-Type': 'application/json' };
  const etag = probe.headers.get('etag');
  if (etag) headers['if-match'] = etag;
  const put = await fetch(url, { method: 'PUT', headers, body: JSON.stringify(value) });
  if (put.status === 412) {
    return { created: false, value: await get(path) };
  }
  const written = await readJson(put);
  if (!put.ok) {
    const err = new Error(`Firebase ${put.status}`);
    err.status = put.status;
    throw err;
  }
  return { created: true, value: written == null ? value : written };
}

module.exports = { get, set, update, push, createIfAbsent, DB };
