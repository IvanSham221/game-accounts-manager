function botToken() {
  const value = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!value) throw new Error('TELEGRAM_BOT_TOKEN не задан');
  return value;
}

async function callTelegram(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${botToken()}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {})
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) {
    throw new Error(data.description || `Telegram ${method} не ответил`);
  }
  return data.result;
}

async function sendMessage(chatId, text) {
  return callTelegram('sendMessage', { chat_id: chatId, text });
}

async function sendPhoto(chatId, buffer, filename, mime, caption) {
  const boundary = `pshub${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
  const safeName = String(filename || 'photo.jpg').replace(/["\r\n]/g, '') || 'photo.jpg';
  const parts = [
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="chat_id"\r\n\r\n${chatId}\r\n`
    )
  ];
  if (caption) {
    parts.push(
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="caption"\r\n\r\n`),
      Buffer.from(String(caption)),
      Buffer.from('\r\n')
    );
  }
  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="photo"; filename="${safeName}"\r\nContent-Type: ${mime || 'image/jpeg'}\r\n\r\n`
    ),
    buffer,
    Buffer.from(`\r\n--${boundary}--\r\n`)
  );
  const res = await fetch(`https://api.telegram.org/bot${botToken()}/sendPhoto`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
    body: Buffer.concat(parts)
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) throw new Error(data.description || 'Telegram не принял фото');
  const photos = Array.isArray(data.result?.photo) ? data.result.photo : [];
  const fileId = photos.length ? photos[photos.length - 1].file_id : '';
  return { messageId: data.result?.message_id, fileId };
}

async function setWebhook(url) {
  const secret = String(process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  const body = { url, allowed_updates: ['message'] };
  if (secret) body.secret_token = secret;
  return callTelegram('setWebhook', body);
}

async function getProfilePhotoFileId(userId) {
  const id = String(userId || '').trim();
  if (!/^\d+$/.test(id)) return '';
  const result = await callTelegram('getUserProfilePhotos', { user_id: Number(id), limit: 1 });
  const sizes = Array.isArray(result?.photos?.[0]) ? result.photos[0] : [];
  if (!sizes.length) return '';
  return sizes[sizes.length - 1].file_id || '';
}

async function getFileStream(fileId) {
  const file = await callTelegram('getFile', { file_id: fileId });
  if (!file?.file_path) throw new Error('Файл Telegram не найден');
  const res = await fetch(`https://api.telegram.org/file/bot${botToken()}/${file.file_path}`);
  if (!res.ok) throw new Error('Не удалось скачать файл Telegram');
  return {
    contentType: res.headers.get('content-type') || 'application/octet-stream',
    body: Buffer.from(await res.arrayBuffer())
  };
}

function parseUpdate(update) {
  const message = update?.message;
  if (!message || message.chat?.type !== 'private') return null;
  const from = message.from || {};
  const name =
    [from.first_name, from.last_name].filter(Boolean).join(' ') ||
    (from.username ? `@${from.username}` : '') ||
    'Покупатель Telegram';
  let mediaKind = '';
  let mediaFileId = '';
  const text = String(message.text || message.caption || '').trim();
  if (Array.isArray(message.photo) && message.photo.length) {
    mediaKind = 'image';
    mediaFileId = message.photo[message.photo.length - 1].file_id || '';
  } else if (message.voice?.file_id || message.audio?.file_id || message.video_note?.file_id) {
    mediaKind = 'voice';
    mediaFileId = message.voice?.file_id || message.audio?.file_id || message.video_note?.file_id;
  }
  if (!text && !mediaKind) return null;
  const telegramChatId = String(message.chat.id);
  return {
    chatId: `tg_${telegramChatId}`,
    telegramChatId,
    messageId: `tg_${telegramChatId}_${message.message_id}`,
    text,
    direction: 'in',
    buyerName: name,
    buyerUsername: from.username || '',
    authorName: name,
    authorId: String(from.id || ''),
    createdAt: new Date((Number(message.date) || Math.floor(Date.now() / 1000)) * 1000).toISOString(),
    channel: 'telegram',
    mediaKind,
    mediaFileId
  };
}

module.exports = { sendMessage, sendPhoto, setWebhook, getFileStream, getProfilePhotoFileId, parseUpdate };
