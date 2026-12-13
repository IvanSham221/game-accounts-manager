const crypto = require('crypto');

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  if (!a.length || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function avitoSecret() {
  return String(process.env.AVITO_WEBHOOK_SECRET || '').trim();
}

function assertAvitoSecret(secret) {
  if (!secret) return;
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(secret)) {
    throw new Error('AVITO_WEBHOOK_SECRET: только латиница, цифры, _ и -, длина 8–128');
  }
}

function avitoWebhookUrl() {
  const publicUrl = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
  const base = (process.env.BASE_PATH || '/inbox').replace(/\/$/, '');
  const secret = avitoSecret();
  assertAvitoSecret(secret);
  if (!secret) return `${publicUrl}${base}/api/avito/webhook`;
  return `${publicUrl}${base}/api/avito/webhook/${secret}`;
}

function avitoWebhookStatus({ paramsSecret = '', queryToken = '' } = {}) {
  const secret = avitoSecret();
  if (!secret) return { accept: true, verified: false };
  const provided = String(paramsSecret || queryToken || '');
  if (safeEqual(secret, provided)) return { accept: true, verified: true };
  return { accept: false, verified: false };
}

function shouldScheduleAi({ isNew, direction, verified }) {
  return Boolean(isNew) && direction === 'in' && verified === true;
}

module.exports = {
  safeEqual,
  avitoWebhookUrl,
  avitoWebhookStatus,
  shouldScheduleAi
};
