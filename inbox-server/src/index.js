require('dotenv').config();

const express = require('express');
const cors = require('cors');
const avito = require('./avito');
const chats = require('./chats');
const telegram = require('./telegram');
const deliver = require('./deliver');
const webhookAuth = require('./webhook-auth');
const { wireDefaults } = require('./ai-runner');

const aiRunner = wireDefaults();

function scheduleAi(result, parsed, verified) {
  if (!webhookAuth.shouldScheduleAi({ isNew: result?.isNew, direction: result?.direction, verified })) return;
  aiRunner.onIncoming({
    chatId: result.chatId,
    messageId: result.messageId,
    text: parsed.text || '',
    mediaKind: parsed.mediaKind || '',
    createdAt: parsed.createdAt,
    direction: 'in',
    isNew: true,
    verified: true
  });
}

const app = express();
const PORT = Number(process.env.PORT || 3010);
const BASE = (process.env.BASE_PATH || '/inbox').replace(/\/$/, '') || '';

app.use(cors({ origin: true }));
app.use(express.json({ limit: '15mb' }));

function requireApiKey(req, res, next) {
  const key = process.env.INBOX_API_KEY || '';
  const got = req.header('X-Inbox-Key') || req.query.key || '';
  if (!key || got !== key) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }
  return next();
}

function managerInChat(chat, manager) {
  if (!chat || !manager?.id) return false;
  if (String(chat.assigneeId || '') === String(manager.id)) return true;
  const mates = chat.mates && typeof chat.mates === 'object' ? Object.values(chat.mates) : [];
  return mates.some((mate) => mate && String(mate.id) === String(manager.id));
}

function assertCanReply(chat, manager) {
  if (manager.role === 'admin') return;
  if (chat.status === 'assigned' && managerInChat(chat, manager)) return;
  const err = new Error('Сначала примите диалог в «Мои»');
  err.status = 403;
  throw err;
}

function managerFromBody(body = {}) {
  return {
    id: String(body.managerId || '').trim(),
    name: String(body.managerName || body.managerId || '').trim(),
    role: String(body.managerRole || 'worker')
  };
}

app.get(`${BASE}/health`, (_req, res) => {
  res.json({
    ok: true,
    service: 'pshub-inbox',
    time: new Date().toISOString(),
    avitoUser: Boolean(process.env.AVITO_USER_ID)
  });
});

async function handleAvitoWebhook(req, res) {
  const gate = webhookAuth.avitoWebhookStatus({
    paramsSecret: req.params.secret,
    queryToken: req.query.token || req.query.secret
  });
  if (!gate.accept) return res.status(401).json({ ok: false });
  try {
    res.status(200).json({ ok: true });

    const parsed = chats.parseAvitoWebhook(req.body);
    if (!parsed) {
      console.log('Avito webhook: unparsed', JSON.stringify(req.body).slice(0, 500));
      return;
    }

    try {
      const meta = await avito.enrichChatMeta(parsed.chatId);
      Object.assign(parsed, {
        buyerName: meta.buyerName || parsed.buyerName,
        itemTitle: meta.itemTitle || parsed.itemTitle,
        itemUrl: meta.itemUrl || '',
        itemPrice: meta.itemPrice || '',
        itemImage: meta.itemImage || '',
        itemId: meta.itemId || '',
        buyerProfileUrl: meta.buyerProfileUrl || '',
        buyerAvatar: meta.buyerAvatar || ''
      });
    } catch (e) {
      console.warn('enrich soft fail', parsed.chatId, e.message);
    }

    const result = await chats.upsertIncomingMessage(parsed);
    scheduleAi(result, parsed, gate.verified);
    console.log('Avito msg saved', result.chatId, parsed.itemTitle || '-', result.direction, result.isNew ? 'new' : 'dup');
  } catch (e) {
    console.error('Avito webhook handler error', e.message || e);
  }
}

app.post(`${BASE}/api/avito/webhook`, handleAvitoWebhook);
app.post(`${BASE}/api/avito/webhook/:secret`, handleAvitoWebhook);

// Refresh listing title/url and the buyer avatar for one chat (or all missing)
async function enrichChatRecord(id, chat) {
  const current = chat || (await chats.getChat(id)) || { id };
  const channel = current.channel || (String(id).startsWith('tg_') ? 'telegram' : 'avito');
  const checkedAt = new Date().toISOString();
  const patch = {};
  if (channel === 'telegram') {
    const userId = String(current.telegramChatId || String(id).replace(/^tg_/, '')).trim();
    if (!/^\d+$/.test(userId)) return false;
    const fileId = await telegram.getProfilePhotoFileId(userId);
    if (fileId) patch.buyerAvatarFileId = fileId;
    else patch.avatarCheckedAt = checkedAt;
  } else {
    const meta = await avito.enrichChatMeta(id);
    if (meta.itemId) patch.itemId = meta.itemId;
    if (meta.itemTitle) patch.itemTitle = meta.itemTitle;
    if (meta.itemUrl) patch.itemUrl = meta.itemUrl;
    if (meta.itemPrice) patch.itemPrice = meta.itemPrice;
    if (meta.itemImage) patch.itemImage = meta.itemImage;
    if (meta.buyerName) patch.buyerName = meta.buyerName;
    if (meta.buyerProfileUrl) patch.buyerProfileUrl = meta.buyerProfileUrl;
    if (meta.buyerAvatar) patch.buyerAvatar = meta.buyerAvatar;
    else patch.avatarCheckedAt = checkedAt;
  }
  if (!Object.keys(patch).length) return false;
  await require('./firebase').update(`inboxChats/${chats.safeKey(id)}`, patch);
  return Boolean(patch.buyerAvatar || patch.buyerAvatarFileId);
}

async function repairChatTimes() {
  const fb = require('./firebase');
  const all = (await fb.get('inboxChats')) || {};
  let fixed = 0;
  for (const id of Object.keys(all)) {
    const stamp = Date.parse(all[id]?.updatedAt || '');
    if (!stamp) continue;
    let latest = 0;
    let latestIso = '';
    try {
      const msgs = (await fb.get(`inboxMessages/${id}`)) || {};
      Object.values(msgs).forEach((msg) => {
        const time = Date.parse(msg?.createdAt || '');
        if (time > latest) {
          latest = time;
          latestIso = msg.createdAt;
        }
      });
    } catch (_) {
      continue;
    }
    if (latestIso && stamp - latest > 2 * 60 * 1000) {
      await fb.update(`inboxChats/${id}`, { updatedAt: latestIso });
      fixed += 1;
    }
  }
  console.log('chat times restored', fixed);
}

function startAvatarBackfill() {
  setTimeout(async () => {
    try {
      await repairChatTimes();
    } catch (error) {
      console.warn('chat time repair failed', error.message);
    }
    try {
      const all = (await require('./firebase').get('inboxChats')) || {};
      const ids = Object.keys(all).filter((id) => {
        const chat = all[id] || {};
        if (chat.status === 'closed') return false;
        if (chat.buyerAvatar || chat.buyerAvatarFileId) return false;
        const checked = new Date(chat.avatarCheckedAt || 0).getTime();
        if (checked && Date.now() - checked < 12 * 60 * 60 * 1000) return false;
        return true;
      });
      console.log('avatar backfill queued', ids.length);
      for (const id of ids) {
        try {
          await enrichChatRecord(id, all[id]);
        } catch (error) {
          console.warn('avatar backfill', id, error.message);
        }
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
    } catch (error) {
      console.warn('avatar backfill failed', error.message);
    }
  }, 4000);
}

app.post(`${BASE}/api/inbox/enrich`, requireApiKey, async (req, res) => {
  try {
    const oneId = String(req.body?.chatId || '').trim();
    const all = oneId
      ? { [oneId]: (await chats.getChat(oneId)) || { id: oneId } }
      : (await require('./firebase').get('inboxChats')) || {};
    const ids = Object.keys(all);
    let updated = 0;
    for (const id of ids) {
      try {
        const gotAvatar = await enrichChatRecord(id, all[id]);
        if (gotAvatar) updated += 1;
      } catch (e) {
        console.warn('enrich one fail', id, e.message);
      }
    }
    res.json({ ok: true, updated, total: ids.length });
  } catch (e) {
    res.status(500).json({ ok: false, message: e.message });
  }
});

app.post(`${BASE}/api/inbox/claim`, requireApiKey, async (req, res) => {
  try {
    const manager = managerFromBody(req.body);
    if (!manager.id) return res.status(400).json({ ok: false, message: 'Нужен managerId' });
    const chat = await chats.claimChat(req.body.chatId, manager);
    res.json({ ok: true, chat });
  } catch (e) {
    res.status(e.status || 500).json({ ok: false, message: e.message });
  }
});

app.post(`${BASE}/api/inbox/release`, requireApiKey, async (req, res) => {
  try {
    const manager = managerFromBody(req.body);
    if (!manager.id) return res.status(400).json({ ok: false, message: 'Нужен managerId' });
    const chat = await chats.releaseChat(req.body.chatId, manager);
    res.json({ ok: true, chat });
  } catch (e) {
    res.status(e.status || 500).json({ ok: false, message: e.message });
  }
});

app.post(`${BASE}/api/inbox/close`, requireApiKey, async (req, res) => {
  try {
    const manager = managerFromBody(req.body);
    if (!manager.id) return res.status(400).json({ ok: false, message: 'Нужен managerId' });
    const chat = await chats.closeChat(req.body.chatId, manager);
    res.json({ ok: true, chat });
  } catch (e) {
    res.status(e.status || 500).json({ ok: false, message: e.message });
  }
});

function messageIdFrom(sent, fallback) {
  return String(
    sent?.id ||
      sent?.result?.id ||
      sent?.message_id ||
      sent?.message?.id ||
      sent?.result?.message_id ||
      fallback
  );
}

app.post(`${BASE}/api/inbox/reply-image`, requireApiKey, async (req, res) => {
  try {
    const manager = managerFromBody(req.body);
    const chatId = String(req.body.chatId || '').trim();
    const text = String(req.body.text || '').trim();
    const mime = String(req.body.mime || '').toLowerCase();
    const filename = String(req.body.filename || 'photo.jpg').slice(0, 80);
    const raw = String(req.body.imageBase64 || '').replace(/^data:[^,]*,/, '');
    const allowed = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/heic', 'image/bmp'];
    if (!manager.id || !chatId || !raw) {
      return res.status(400).json({ ok: false, message: 'Нужны диалог и фото' });
    }
    if (!allowed.includes(mime)) {
      return res.status(400).json({ ok: false, message: 'Нужно фото JPEG, PNG, GIF или WEBP' });
    }
    const buffer = Buffer.from(raw, 'base64');
    if (!buffer.length || buffer.length > 8 * 1024 * 1024) {
      return res.status(400).json({ ok: false, message: 'Фото пустое или больше 8 МБ' });
    }
    const existing = await chats.getChat(chatId);
    if (!existing) return res.status(404).json({ ok: false, message: 'Чат не найден' });
    try {
      assertCanReply(existing, manager);
    } catch (error) {
      return res.status(error.status || 403).json({ ok: false, message: error.message });
    }

    let textError = '';
    if (existing.channel === 'telegram') {
      const telegramChatId = existing.telegramChatId || String(existing.id || chatId).replace(/^tg_/, '');
      const sent = await telegram.sendPhoto(telegramChatId, buffer, filename, mime, text);
      await chats.appendOutbound(
        chatId,
        text,
        `tg_${telegramChatId}_${sent.messageId || Date.now()}`,
        manager,
        { mediaKind: 'image', mediaFileId: sent.fileId || '' }
      );
    } else {
      const uploaded = await avito.uploadImage(buffer, filename, mime);
      const sent = await avito.sendImage(chatId, uploaded.imageId);
      await chats.appendOutbound(chatId, '', messageIdFrom(sent, `out_img_${Date.now()}`), manager, {
        mediaKind: 'image',
        mediaUrl: uploaded.mediaUrl || ''
      });
      if (text) {
        try {
          const textSent = await avito.sendMessage(chatId, text);
          await chats.appendOutbound(chatId, text, messageIdFrom(textSent, `out_${Date.now()}`), manager);
        } catch (error) {
          textError = error.message || 'Подпись не ушла';
        }
      }
    }
    await chats.clearUnread(chatId);
    res.json({ ok: true, textError });
  } catch (e) {
    console.error('reply image error', e.message || e);
    res.status(e.status || 500).json({ ok: false, message: e.message });
  }
});

app.post(`${BASE}/api/inbox/reply`, requireApiKey, async (req, res) => {
  try {
    const manager = managerFromBody(req.body);
    const chatId = String(req.body.chatId || '').trim();
    const text = String(req.body.text || '').trim();
    if (!manager.id || !chatId || !text) {
      return res.status(400).json({ ok: false, message: 'Нужны managerId, chatId, text' });
    }
    const existing = await chats.getChat(chatId);
    if (!existing) return res.status(404).json({ ok: false, message: 'Чат не найден' });
    try {
      assertCanReply(existing, manager);
    } catch (error) {
      return res.status(error.status || 403).json({ ok: false, message: error.message });
    }
    let messageId = `out_${Date.now()}`;
    if (existing.channel === 'telegram') {
      const telegramChatId = existing.telegramChatId || String(existing.id || chatId).replace(/^tg_/, '');
      const sent = await telegram.sendMessage(telegramChatId, text);
      messageId = `tg_${telegramChatId}_${sent?.message_id || Date.now()}`;
    } else {
      const sent = await avito.sendMessage(chatId, text);
      messageId = messageIdFrom(sent, messageId);
    }
    await chats.appendOutbound(chatId, text, messageId, manager);
    await chats.clearUnread(chatId);
    res.json({ ok: true });
  } catch (e) {
    console.error('reply error', e.message || e);
    res.status(e.status || 500).json({ ok: false, message: e.message });
  }
});

app.post(`${BASE}/api/inbox/read`, requireApiKey, async (req, res) => {
  try {
    const chatId = String(req.body.chatId || '').trim();
    if (!chatId) return res.status(400).json({ ok: false, message: 'Нужен chatId' });
    await chats.clearUnread(chatId);
    try {
      await avito.markRead(chatId);
    } catch (_) {}
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, message: e.message });
  }
});

app.post(`${BASE}/api/avito/subscribe`, requireApiKey, async (req, res) => {
  try {
    let url = req.body?.url;
    if (!url) {
      try {
        url = webhookAuth.avitoWebhookUrl();
      } catch (error) {
        return res.status(400).json({ ok: false, message: error.message });
      }
    }
    if (!url.startsWith('https://')) {
      return res.status(400).json({ ok: false, message: 'Нужен https URL webhook' });
    }
    const result = await avito.subscribeWebhook(url);
    res.json({ ok: true, url, result });
  } catch (e) {
    res.status(500).json({ ok: false, message: e.message });
  }
});

app.post(`${BASE}/api/inbox/refresh-media`, requireApiKey, async (req, res) => {
  try {
    const chatId = String(req.body?.chatId || '').trim();
    if (!chatId) return res.status(400).json({ ok: false, message: 'Нужен chatId' });
    const chat = await chats.getChat(chatId);
    if (!chat || chat.channel === 'telegram') return res.json({ ok: true, updated: 0 });
    const raw = await avito.getMessages(chatId, 100);
    const list = Array.isArray(raw?.messages) ? raw.messages : Array.isArray(raw) ? raw : [];
    const voiceIds = [];
    const rows = list.map((msg) => {
      const media = chats.extractAvitoMedia(msg, msg.content || msg);
      if (media.voiceId) voiceIds.push(media.voiceId);
      return { msg, media };
    });
    let voices = {};
    if (voiceIds.length) {
      try {
        const data = await avito.getVoiceFiles(voiceIds);
        voices = data?.voices_urls || data?.voicesUrls || {};
      } catch (error) {
        console.warn('voice urls', error.message);
      }
    }
    let updated = 0;
    for (const { msg, media } of rows) {
      const messageId = msg.id || msg.message_id;
      if (!messageId || !media.mediaKind) continue;
      const key = chats.safeKey(messageId);
      const prev = await require('./firebase').get(`inboxMessages/${chats.safeKey(chatId)}/${key}`);
      if (!prev) continue;
      const patch = {};
      if (media.mediaKind && prev.mediaKind !== media.mediaKind) patch.mediaKind = media.mediaKind;
      if (media.mediaUrl && prev.mediaUrl !== media.mediaUrl) patch.mediaUrl = media.mediaUrl;
      if (media.voiceId && prev.voiceId !== media.voiceId) patch.voiceId = media.voiceId;
      if ((prev.text === '[сообщение без текста]' || !String(prev.text || '').trim()) && media.mediaKind) {
        patch.text = media.text || '';
      }
      if (!Object.keys(patch).length) continue;
      await require('./firebase').update(`inboxMessages/${chats.safeKey(chatId)}/${key}`, patch);
      updated += 1;
    }
    if (updated && (chat.lastMessage === '[сообщение без текста]' || !chat.lastMessage)) {
      await require('./firebase').update(`inboxChats/${chats.safeKey(chatId)}`, {
        lastMessage: 'Фото'
      });
    }
    res.json({ ok: true, updated, voices: Object.keys(voices).length });
  } catch (e) {
    res.status(500).json({ ok: false, message: e.message });
  }
});

app.get(`${BASE}/api/inbox/avito-voice`, requireApiKey, async (req, res) => {
  try {
    const voiceId = String(req.query.voiceId || '').trim();
    if (!voiceId) return res.status(400).end();
    const data = await avito.getVoiceFiles([voiceId]);
    const url = data?.voices_urls?.[voiceId] || data?.voicesUrls?.[voiceId];
    if (!url) return res.status(404).end();
    const file = await fetch(url);
    if (!file.ok) return res.status(502).end();
    res.setHeader('Content-Type', file.headers.get('content-type') || 'audio/mp4');
    res.setHeader('Cache-Control', 'private, max-age=120');
    res.send(Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    res.status(500).json({ ok: false, message: e.message });
  }
});

app.get(`${BASE}/api/inbox/tg-file`, requireApiKey, async (req, res) => {
  try {
    const fileId = String(req.query.fileId || '').trim();
    if (!fileId) return res.status(400).end();
    const file = await telegram.getFileStream(fileId);
    const type = file.contentType || 'application/octet-stream';
    res.setHeader('Content-Type', type);
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(file.body);
  } catch (e) {
    res.status(500).json({ ok: false, message: e.message });
  }
});

app.post(`${BASE}/api/telegram/webhook`, async (req, res) => {
  const secret = String(process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  const header = req.header('X-Telegram-Bot-Api-Secret-Token') || '';
  if (secret && !webhookAuth.safeEqual(secret, header)) {
    return res.status(401).json({ ok: false });
  }
  const verified = Boolean(secret);
  res.status(200).json({ ok: true });
  try {
    const parsed = telegram.parseUpdate(req.body);
    if (!parsed) return;
    try {
      const existing = await chats.getChat(parsed.chatId);
      if (!existing?.buyerAvatarFileId && parsed.authorId) {
        parsed.buyerAvatarFileId = await telegram.getProfilePhotoFileId(parsed.authorId);
      }
    } catch (error) {
      console.warn('tg avatar', error.message);
    }
    const result = await chats.upsertIncomingMessage(parsed);
    scheduleAi(result, parsed, verified);
    console.log('Telegram msg saved', parsed.chatId, result.isNew ? 'new' : 'dup');
  } catch (e) {
    console.error('Telegram webhook', e.message || e);
  }
});

app.post(`${BASE}/api/telegram/subscribe`, requireApiKey, async (req, res) => {
  try {
    const publicUrl = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
    const url = req.body?.url || `${publicUrl}${BASE}/api/telegram/webhook`;
    if (!url.startsWith('https://')) {
      return res.status(400).json({ ok: false, message: 'Нужен https URL webhook' });
    }
    const result = await telegram.setWebhook(url);
    res.json({ ok: true, url, result });
  } catch (e) {
    res.status(500).json({ ok: false, message: e.message });
  }
});

function startHelpWatch() {
  const run = () => {
    chats.sweepUnanswered().catch((error) => console.warn('help sweep', error.message));
  };
  setTimeout(run, 8000);
  setInterval(run, 60 * 1000);
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`pshub-inbox on :${PORT} base=${BASE || '/'}`);
  deliver.start();
  startAvatarBackfill();
  startHelpWatch();
});
