const fb = require('./firebase');

function safeKey(id) {
  return String(id || '')
    .replace(/[.#$/\[\]]/g, '_')
    .slice(0, 120);
}

function nowIso() {
  return new Date().toISOString();
}

async function getChat(chatId) {
  return fb.get(`inboxChats/${safeKey(chatId)}`);
}

function messagePreview(text, mediaKind) {
  const raw = String(text || '').trim();
  if (raw && raw !== '[сообщение без текста]') return raw;
  if (mediaKind === 'image') return 'Фото';
  if (mediaKind === 'voice') return 'Голосовое сообщение';
  return raw || '[сообщение без текста]';
}

async function upsertIncomingMessage({
  chatId,
  messageId,
  text,
  direction = 'in',
  buyerName = '',
  itemTitle = '',
  itemUrl = '',
  itemPrice = '',
  itemImage = '',
  itemId = '',
  buyerProfileUrl = '',
  buyerAvatar = '',
  buyerAvatarFileId = '',
  authorName = '',
  authorId = '',
  createdAt,
  channel = '',
  mediaKind = '',
  mediaUrl = '',
  voiceId = '',
  mediaFileId = '',
  buyerUsername = '',
  telegramChatId = '',
  ai = false
}) {
  const id = safeKey(chatId);
  const msgId = safeKey(messageId || `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const existing = (await getChat(chatId)) || {};
  const channelName = channel || existing.channel || 'avito';
  let prevMsg = null;
  try {
    prevMsg = await fb.get(`inboxMessages/${id}/${msgId}`);
  } catch (_) {}
  const wasClosed = existing.status === 'closed';
  const assigned = existing.status === 'assigned' && existing.assigneeId;

  let status = existing.status || 'open';
  let assigneeId = existing.assigneeId || null;
  let assigneeName = existing.assigneeName || null;

  const sellerId = String(process.env.AVITO_USER_ID || '');
  const aid = String(authorId || '');
  const fromBuyer =
    channelName !== 'telegram' &&
    Boolean(aid && sellerId && aid !== sellerId && /^\d+$/.test(aid));

  const buildPatch = (prev) => {
    const msgPatch = {
      id: msgId,
      text: text || '',
      direction: fromBuyer ? 'in' : direction,
      createdAt: createdAt || nowIso(),
      channel: channelName
    };
    if (mediaKind) msgPatch.mediaKind = mediaKind;
    if (mediaUrl) msgPatch.mediaUrl = mediaUrl;
    if (voiceId) msgPatch.voiceId = voiceId;
    if (mediaFileId) msgPatch.mediaFileId = mediaFileId;
    if (fromBuyer) {
      msgPatch.authorName = buyerName || existing.buyerName || authorName || 'Покупатель';
      msgPatch.authorId = aid;
    } else if (msgPatch.direction === 'out') {
      msgPatch.authorName = authorName || 'Менеджер';
      if (aid) msgPatch.authorId = aid;
    } else if (authorName) {
      msgPatch.authorName = authorName;
      if (aid) msgPatch.authorId = aid;
    } else {
      msgPatch.authorName = buyerName || existing.buyerName || 'Покупатель';
      if (aid) msgPatch.authorId = aid;
    }
    if (fromBuyer) {
      if (prev?.createdAt) msgPatch.createdAt = prev.createdAt;
    } else if (prev) {
      if (prev.direction) msgPatch.direction = prev.direction;
      if (prev.authorName) msgPatch.authorName = prev.authorName;
      if (prev.authorId) msgPatch.authorId = prev.authorId;
      if (prev.createdAt) msgPatch.createdAt = prev.createdAt;
      if (!msgPatch.mediaKind && prev.mediaKind) msgPatch.mediaKind = prev.mediaKind;
      if (!msgPatch.mediaUrl && prev.mediaUrl) msgPatch.mediaUrl = prev.mediaUrl;
      if (!msgPatch.voiceId && prev.voiceId) msgPatch.voiceId = prev.voiceId;
      if (!msgPatch.mediaFileId && prev.mediaFileId) msgPatch.mediaFileId = prev.mediaFileId;
      if (
        authorName &&
        msgPatch.direction === 'out' &&
        (!prev.authorName || prev.authorName === 'Менеджер')
      ) {
        msgPatch.authorName = authorName;
        if (aid) msgPatch.authorId = aid;
      }
    }
    if (ai || prev?.ai || prev?.authorName === 'ИИ-ассистант') {
      msgPatch.ai = true;
      msgPatch.direction = 'out';
      msgPatch.authorName = 'ИИ-ассистант';
      msgPatch.authorId = aid || prev?.authorId || 'ai';
    }
    return msgPatch;
  };

  let patch = buildPatch(prevMsg);
  let isNew = false;
  if (!prevMsg) {
    const claim = await fb.createIfAbsent(`inboxMessages/${id}/${msgId}`, patch);
    if (!claim.created) {
      prevMsg = claim.value;
      patch = buildPatch(prevMsg);
      await fb.set(`inboxMessages/${id}/${msgId}`, patch);
    } else {
      isNew = true;
    }
  } else {
    await fb.set(`inboxMessages/${id}/${msgId}`, patch);
  }

  if (!isNew) {
    return {
      chatId: id,
      messageId: msgId,
      status: existing.status || 'open',
      isNew: false,
      direction: patch.direction
    };
  }

  const finalDirection = patch.direction;
  // New buyer message after close → back to incoming queue
  if (finalDirection === 'in' && (wasClosed || !existing.status)) {
    status = 'open';
    assigneeId = null;
    assigneeName = null;
  }

  const preview = messagePreview(text, mediaKind || prevMsg?.mediaKind || '');
  const chatPatch = {
    id,
    channel: channelName,
    status,
    assigneeId,
    assigneeName,
    buyerName: buyerName || existing.buyerName || (channelName === 'telegram' ? 'Покупатель Telegram' : 'Покупатель Авито'),
    buyerUsername: buyerUsername || existing.buyerUsername || '',
    telegramChatId: telegramChatId || existing.telegramChatId || '',
    buyerProfileUrl: buyerProfileUrl || existing.buyerProfileUrl || '',
    buyerAvatar: buyerAvatar || existing.buyerAvatar || '',
    buyerAvatarFileId: buyerAvatarFileId || existing.buyerAvatarFileId || '',
    itemId: itemId || existing.itemId || '',
    itemTitle: itemTitle || existing.itemTitle || '',
    itemUrl: itemUrl || existing.itemUrl || '',
    itemPrice: itemPrice || existing.itemPrice || '',
    itemImage: itemImage || existing.itemImage || '',
    lastMessage: preview || existing.lastMessage || '',
    lastDirection: finalDirection,
    lastFromAi: finalDirection === 'out' && Boolean(patch.ai),
    updatedAt: nowIso(),
    unread: finalDirection === 'in' ? (Number(existing.unread) || 0) + 1 : Number(existing.unread) || 0
  };
  if (finalDirection === 'out') {
    chatPatch.awaitingReplySince = null;
    chatPatch.helpAt = null;
    if (!patch.ai) chatPatch.aiStatus = null;
  } else if (finalDirection === 'in' && status === 'assigned' && !wasClosed && !existing.awaitingReplySince) {
    chatPatch.awaitingReplySince = createdAt || nowIso();
  }
  if (!existing.createdAt) chatPatch.createdAt = nowIso();
  if (wasClosed && finalDirection === 'in') {
    chatPatch.closedAt = null;
    chatPatch.closedBy = null;
    chatPatch.claimedAt = null;
    chatPatch.pinnedAt = null;
    chatPatch.pins = null;
    chatPatch.mates = null;
    chatPatch.handoffs = null;
    chatPatch.awaitingReplySince = null;
    chatPatch.helpAt = null;
  }
  if (assigned && !wasClosed) {
    chatPatch.status = 'assigned';
    chatPatch.assigneeId = existing.assigneeId;
    chatPatch.assigneeName = existing.assigneeName;
  }

  await fb.update(`inboxChats/${id}`, chatPatch);
  return {
    chatId: id,
    messageId: msgId,
    status: chatPatch.status,
    isNew: true,
    direction: finalDirection
  };
}

async function claimChat(chatId, manager) {
  const id = safeKey(chatId);
  const existing = (await getChat(chatId)) || null;
  if (!existing) {
    const err = new Error('Чат не найден');
    err.status = 404;
    throw err;
  }
  if (existing.status === 'assigned' && existing.assigneeId && existing.assigneeId !== manager.id) {
    const err = new Error(`Уже принял: ${existing.assigneeName || existing.assigneeId}`);
    err.status = 409;
    throw err;
  }
  // open → mine, or archive (closed) → mine
  const patch = {
    status: 'assigned',
    assigneeId: manager.id,
    assigneeName: manager.name || manager.id,
    claimedAt: nowIso(),
    updatedAt: nowIso(),
    closedAt: null,
    closedBy: null,
    closedByName: null
  };
  await fb.update(`inboxChats/${id}`, patch);
  return { ...existing, ...patch };
}

async function releaseChat(chatId, manager, { force = false } = {}) {
  const id = safeKey(chatId);
  const existing = (await getChat(chatId)) || null;
  if (!existing) {
    const err = new Error('Чат не найден');
    err.status = 404;
    throw err;
  }
  const isOwner = existing.assigneeId === manager.id;
  const isAdmin = manager.role === 'admin';
  if (!force && !isOwner && !isAdmin) {
    const err = new Error('Можно вернуть только свой диалог');
    err.status = 403;
    throw err;
  }
  const patch = {
    status: 'open',
    assigneeId: null,
    assigneeName: null,
    claimedAt: null,
    updatedAt: nowIso()
  };
  await fb.update(`inboxChats/${id}`, patch);
  return { ...existing, ...patch };
}

async function closeChat(chatId, manager) {
  const id = safeKey(chatId);
  const existing = (await getChat(chatId)) || null;
  if (!existing) {
    const err = new Error('Чат не найден');
    err.status = 404;
    throw err;
  }
  const isOwner = existing.assigneeId === manager.id;
  const isAdmin = manager.role === 'admin';
  if (!isOwner && !isAdmin) {
    const err = new Error('Можно завершить только свой диалог');
    err.status = 403;
    throw err;
  }
  const patch = {
    status: 'closed',
    closedAt: nowIso(),
    closedBy: manager.id,
    closedByName: manager.name || manager.id,
    updatedAt: nowIso(),
    unread: 0
  };
  await fb.update(`inboxChats/${id}`, patch);
  return { ...existing, ...patch };
}

async function clearUnread(chatId) {
  const id = safeKey(chatId);
  await fb.update(`inboxChats/${id}`, { unread: 0, updatedAt: nowIso() });
}

async function appendOutbound(chatId, text, messageId, manager = {}, media = {}) {
  return upsertIncomingMessage({
    chatId,
    messageId: messageId || `out_${Date.now()}`,
    text,
    direction: 'out',
    authorName: manager.name || manager.id || 'Менеджер',
    authorId: manager.id || '',
    mediaKind: media.mediaKind || '',
    mediaUrl: media.mediaUrl || '',
    mediaFileId: media.mediaFileId || '',
    voiceId: media.voiceId || '',
    ai: Boolean(media.ai)
  });
}

/**
 * Normalize Avito webhook payloads (formats differ by webhook version).
 */
function parseAvitoWebhook(payload) {
  const root = payload || {};
  const payloadObj = root.payload || root;
  const value = payloadObj.value || payloadObj.message || payloadObj;

  const chatId =
    value.chat_id ||
    value.chatId ||
    payloadObj.chat_id ||
    root.chat_id ||
    value.id;

  const message =
    value.content ||
    value.message ||
    value;

  const media = extractAvitoMedia(value, message);
  const text =
    (typeof message === 'string' ? message : null) ||
    message?.text ||
    message?.content?.text ||
    value.text ||
    media.text ||
    '';

  const messageId =
    value.message_id ||
    value.id ||
    message?.id ||
    `${chatId}_${value.created || Date.now()}`;

  const createdAt = value.created
    ? new Date(Number(value.created) * (Number(value.created) < 1e12 ? 1000 : 1)).toISOString()
    : nowIso();

  const directionRaw = String(
    value.direction || message?.direction || value.flow || ''
  ).toLowerCase();
  const authorId = String(
    value.author_id ||
      value.authorId ||
      value.author?.id ||
      message?.author_id ||
      ''
  );
  const sellerId = String(process.env.AVITO_USER_ID || '');
  let direction = 'in';
  // Our seller account → always outbound, even if Avito marks the echo oddly
  if (sellerId && authorId && authorId === sellerId) {
    direction = 'out';
  } else if (
    directionRaw === 'out' ||
    directionRaw === 'outgoing' ||
    directionRaw === '1'
  ) {
    direction = 'out';
  }

  const buyerName =
    direction === 'in'
      ? value.author?.name ||
        value.user?.name ||
        value.opponent?.name ||
        ''
      : '';

  // Outbound: leave author empty so upsert uses assigneeName / preserved CRM name
  // (Avito author is usually the shop account, not the manager)
  const authorName =
    direction === 'out'
      ? ''
      : value.author?.name || value.user?.name || value.opponent?.name || '';

  const itemTitle =
    value.item?.title ||
    value.context?.value?.title ||
    value.advert?.title ||
    '';

  if (!chatId) return null;
  const trimmed = String(text || '').trim();
  const visible = trimmed || (media.mediaKind ? '' : '[сообщение без текста]');
  return {
    chatId: String(chatId),
    messageId: String(messageId),
    text: visible,
    direction,
    buyerName,
    authorName,
    authorId,
    itemTitle,
    createdAt,
    channel: 'avito',
    mediaKind: media.mediaKind,
    mediaUrl: media.mediaUrl,
    voiceId: media.voiceId
  };
}

function pickLargestImage(sizes) {
  if (!sizes || typeof sizes !== 'object') return '';
  const entries = Object.entries(sizes).filter(([, url]) => typeof url === 'string' && /^https?:\/\//i.test(url));
  entries.sort((a, b) => imageArea(b[0]) - imageArea(a[0]));
  return entries[0]?.[1] || '';
}

function imageArea(key) {
  const match = String(key).match(/(\d+)\s*x\s*(\d+)/i);
  if (!match) return 0;
  return Number(match[1]) * Number(match[2]);
}

function extractAvitoMedia(value, message) {
  const content =
    message && typeof message === 'object' && message.content && typeof message.content === 'object'
      ? message.content
      : value?.content && typeof value.content === 'object'
        ? value.content
        : message && typeof message === 'object'
          ? message
          : {};
  const type = String(value?.type || message?.type || content.type || '').toLowerCase();
  const image = content.image || value?.image || message?.image;
  const sizes = image?.sizes || (image && typeof image === 'object' && !image.voice_id ? image : null);
  const imageUrl = pickLargestImage(sizes);
  if (imageUrl || type === 'image' || type === 'photo') {
    return {
      mediaKind: 'image',
      mediaUrl: imageUrl,
      voiceId: '',
      text: String(content.text || '').trim()
    };
  }
  const voice = content.voice || value?.voice || message?.voice || {};
  const voiceId = String(voice.voice_id || voice.voiceId || voice.id || '');
  if (voiceId || type === 'voice' || type === 'audio') {
    return { mediaKind: 'voice', mediaUrl: '', voiceId, text: '' };
  }
  return { mediaKind: '', mediaUrl: '', voiceId: '', text: '' };
}

async function linkAccountToChat(chatId, account) {
  const id = safeKey(chatId);
  const existing = (await getChat(chatId)) || {};
  const current = Array.isArray(existing.linkedAccounts) ? existing.linkedAccounts.filter(Boolean) : [];
  if (current.some((item) => String(item.id) === String(account.id))) return existing;
  current.push({
    id: account.id,
    psnLogin: account.psnLogin || '',
    gameName: account.gameName || '',
    email: account.email || '',
    linkedAt: nowIso(),
    linkedBy: 'payment',
    linkedByName: 'Оплата'
  });
  await fb.update(`inboxChats/${id}`, {
    linkedAccounts: current,
    updatedAt: nowIso()
  });
  return getChat(chatId);
}

async function sweepUnanswered() {
  const all = (await fb.get('inboxChats')) || {};
  const now = Date.now();
  const wait = 30 * 60 * 1000;
  let opened = 0;
  for (const [id, chat] of Object.entries(all)) {
    if (!chat || chat.status !== 'assigned') continue;
    let since = chat.awaitingReplySince || '';
    if (!since && chat.lastDirection === 'in') since = chat.updatedAt || '';
    const sinceMs = Date.parse(since || '');
    const patch = {};
    if (!sinceMs) {
      if (chat.helpAt || chat.awaitingReplySince) {
        patch.helpAt = null;
        patch.awaitingReplySince = null;
      }
    } else {
      if (!chat.awaitingReplySince) patch.awaitingReplySince = new Date(sinceMs).toISOString();
      const due = now - sinceMs >= wait;
      if (due && !chat.helpAt) patch.helpAt = new Date().toISOString();
      if (!due && chat.helpAt) patch.helpAt = null;
    }
    if (!Object.keys(patch).length) continue;
    await fb.update(`inboxChats/${id}`, patch);
    if (patch.helpAt) opened += 1;
  }
  if (opened) console.log('unanswered chats opened', opened);
}

module.exports = {
  upsertIncomingMessage,
  claimChat,
  releaseChat,
  closeChat,
  clearUnread,
  appendOutbound,
  parseAvitoWebhook,
  sweepUnanswered,
  extractAvitoMedia,
  linkAccountToChat,
  messagePreview,
  getChat,
  safeKey
};
