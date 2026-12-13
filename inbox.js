(() => {
  const INBOX_API = 'https://147.45.149.39.sslip.io/inbox';
  // Same key for everyone; keep localStorage only as fallback for already configured browsers
  const INBOX_KEY =
    localStorage.getItem('inbox_api_key') || '67aa80dd8b6bad25640d8a95db167506';

  const state = {
    tab: 'incoming',
    composeMode: 'reply',
    query: '',
    chats: {},
    messages: {},
    notes: {},
    selectedId: null,
    unsubMessages: null,
    unsubNotes: null,
    timelineSig: '',
    timelineChatId: null,
    recentOutbound: [],
    pendingChatId: null,
    accountQuery: '',
    accountHits: [],
    accountSearchTimer: null,
    accountsReady: false,
    gamesReady: false,
    selectedGame: null,
    gameHits: [],
    accountSuggestSeq: 0,
    snippets: {},
    localSnippets: {},
    suggestHits: [],
    suggestIndex: -1,
    unsubSnippets: null,
    mediaTried: {},
    composeImage: null,
    drafts: {},
    pendingPaidTags: {},
    outbox: {},
    messagesHasMore: false,
    messagesOldest: '',
    messagesChatId: '',
    messagesLoading: false,
    feedSig: ''
  };

  const MESSAGE_PAGE = 40;
  const INFO_COMPACT = 280;
  const INFO_WIDE = 540;

  const els = {
    shell: document.querySelector('.inbox-shell'),
    tabs: document.getElementById('inboxTabs'),
    layout: document.getElementById('inboxLayout'),
    list: document.getElementById('inboxList'),
    search: document.getElementById('inboxSearch'),
    back: document.getElementById('inboxBack'),
    thread: document.getElementById('inboxThread'),
    empty: document.getElementById('inboxEmpty'),
    meta: document.getElementById('inboxMeta'),
    messages: document.getElementById('inboxMessages'),
    composer: document.getElementById('inboxComposer'),
    modeTabs: document.getElementById('inboxModeTabs'),
    composeText: document.getElementById('inboxComposeText'),
    composeHint: document.getElementById('inboxComposeHint'),
    btnComposeSend: document.getElementById('inboxComposeSend'),
    attach: document.getElementById('inboxAttach'),
    photoInput: document.getElementById('inboxPhoto'),
    photoPreview: document.getElementById('inboxPhotoPreview'),
    suggest: document.getElementById('inboxSuggest'),
    emoji: document.getElementById('inboxEmoji'),
    emojiBtn: document.getElementById('inboxEmojiBtn'),
    emojiSearch: document.getElementById('inboxEmojiSearch'),
    emojiGrid: document.getElementById('inboxEmojiGrid'),
    claimBar: document.getElementById('inboxClaimBar'),
    claimHint: document.getElementById('inboxClaimHint'),
    btnClaim: document.getElementById('inboxClaim'),
    btnDecline: document.getElementById('inboxDecline'),
    btnPin: document.getElementById('inboxPin'),
    btnInvite: document.getElementById('inboxInvite'),
    btnTransfer: document.getElementById('inboxTransfer'),
    handoff: document.getElementById('inboxHandoff'),
    handoffForm: document.getElementById('inboxHandoffForm'),
    handoffTitle: document.getElementById('inboxHandoffTitle'),
    handoffManager: document.getElementById('inboxHandoffManager'),
    handoffComment: document.getElementById('inboxHandoffComment'),
    btnRelease: document.getElementById('inboxRelease'),
    btnClose: document.getElementById('inboxClose'),
    btnRead: document.getElementById('inboxRead'),
    toggleInfo: document.getElementById('inboxToggleInfo'),
    infoEmpty: document.getElementById('inboxInfoEmpty'),
    infoBody: document.getElementById('inboxInfoBody'),
    infoAvatar: document.getElementById('inboxInfoAvatar'),
    infoName: document.getElementById('inboxInfoName'),
    infoChannel: document.getElementById('inboxInfoChannel'),
    infoStatus: document.getElementById('inboxInfoStatus'),
    tagBtn: document.getElementById('inboxTagBtn'),
    tagMenu: document.getElementById('inboxTagMenu'),
    infoAssignee: document.getElementById('inboxInfoAssignee'),
    infoPrice: document.getElementById('inboxInfoPrice'),
    infoItem: document.getElementById('inboxInfoItem'),
    infoThumb: document.getElementById('inboxInfoThumb'),
    infoTitle: document.getElementById('inboxInfoTitle'),
    infoMessenger: document.getElementById('inboxInfoMessenger'),
    infoCopyLink: document.getElementById('inboxInfoCopyLink'),
    infoCopy: document.getElementById('inboxInfoCopy'),
    accountLinked: document.getElementById('inboxAccountLinked'),
    accountSearchWrap: document.getElementById('inboxAccountSearchWrap'),
    accountSearch: document.getElementById('inboxAccountSearch'),
    gameDropdown: document.getElementById('inboxGameDropdown'),
    selectedGame: document.getElementById('inboxSelectedGame'),
    accountResults: document.getElementById('inboxAccountResults'),
    counts: {
      incoming: document.getElementById('countIncoming'),
      mine: document.getElementById('countMine'),
      closed: document.getElementById('countClosed')
    }
  };

  function formatTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) {
      return String(iso).replace('T', ' ').slice(0, 16);
    }
    return d.toLocaleString('ru-RU', {
      timeZone: 'Europe/Moscow',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatClock(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('ru-RU', {
      timeZone: 'Europe/Moscow',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatDayLabel(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('ru-RU', {
      timeZone: 'Europe/Moscow',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  }

  function dayKey(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-CA', { timeZone: 'Europe/Moscow' });
  }

  function formatListTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const now = new Date();
    const sameDay =
      d.toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' }) ===
      now.toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' });
    if (sameDay) {
      return d.toLocaleString('ru-RU', {
        timeZone: 'Europe/Moscow',
        hour: '2-digit',
        minute: '2-digit'
      });
    }
    return d.toLocaleString('ru-RU', {
      timeZone: 'Europe/Moscow',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function user() {
    return (
      (window.security && security.getCurrentUser && security.getCurrentUser()) ||
      JSON.parse(localStorage.getItem('currentUser') || 'null')
    );
  }

  function me() {
    const u = user();
    return {
      id: u?.id || u?.username || 'unknown',
      name: u?.name || u?.username || 'Менеджер',
      role: u?.role || 'worker'
    };
  }

  async function api(path, body) {
    let res;
    try {
      res = await fetch(`${INBOX_API.replace(/\/$/, '')}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Inbox-Key': INBOX_KEY
        },
        body: JSON.stringify(body || {})
      });
    } catch (_) {
      throw new Error('Сервер чатов не принял запрос. Обнови страницу и отправь фото ещё раз');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || `Ошибка ${res.status}`);
    return data;
  }

  async function saveChatPatch(chatId, patch) {
    if (!chatId || !firebase?.database) throw new Error('Нет доступа к базе');
    await firebase.database().ref(`inboxChats/${chatId}`).update(patch);
    const prev = state.chats[chatId] || { id: chatId };
    const next = { ...prev, id: chatId };
    Object.entries(patch).forEach(([key, value]) => {
      if (!key.includes('/')) {
        next[key] = value;
        return;
      }
      const [root, child] = key.split('/');
      const bag = { ...(next[root] && typeof next[root] === 'object' ? next[root] : {}) };
      if (value == null) delete bag[child];
      else bag[child] = value;
      next[root] = Object.keys(bag).length ? bag : null;
    });
    state.chats[chatId] = next;
    return next;
  }

  function toast(text, type = 'info') {
    if (typeof showNotification === 'function') showNotification(text, type);
    else console.log(text);
  }

  function chatList() {
    return Object.values(state.chats || {}).filter(Boolean);
  }

  function filtered() {
    const m = me();
    const q = state.query.trim().toLowerCase();
    return chatList()
      .filter((c) => {
        const handoff = myHandoff(c);
        if (state.tab === 'incoming') return c.status === 'open' || Boolean(handoff) || helpForMe(c);
        if (state.tab === 'mine') {
          if (handoff) return false;
          return c.status === 'assigned' && inMyChats(c, m.id);
        }
        if (state.tab === 'closed') return c.status === 'closed';
        return true;
      })
      .filter((c) => {
        if (!q) return true;
        const linked = getLinkedAccountEntries(c).flatMap((entry) => [
          entry.psnLogin,
          entry.gameName,
          entry.email
        ]);
        const hay = [c.buyerName, c.itemTitle, c.lastMessage, c.itemPrice, c.assigneeName, ...linked]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        if (state.tab === 'incoming') {
          const ah = myHandoff(a) ? 2 : helpForMe(a) ? 1 : 0;
          const bh = myHandoff(b) ? 2 : helpForMe(b) ? 1 : 0;
          if (ah !== bh) return bh - ah;
        }
        if (state.tab === 'mine') {
          const ap = pinStamp(a) ? 1 : 0;
          const bp = pinStamp(b) ? 1 : 0;
          if (ap !== bp) return bp - ap;
          if (ap && bp && pinStamp(a) !== pinStamp(b)) {
            return String(pinStamp(b)).localeCompare(String(pinStamp(a)));
          }
        }
        return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
      });
  }

  function syncMobilePane() {
    els.shell?.classList.toggle('chat-open', Boolean(state.selectedId));
  }

  function autoGrowCompose() {
    const el = els.composeText;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }

  function updateCounts() {
    const m = me();
    const all = chatList();
    if (els.counts.incoming) {
      els.counts.incoming.textContent = String(
        all.filter((c) => c.status === 'open' || myHandoff(c) || helpForMe(c)).length
      );
    }
    if (els.counts.mine) {
      els.counts.mine.textContent = String(
        all.filter((c) => c.status === 'assigned' && inMyChats(c, m.id) && !myHandoff(c)).length
      );
    }
    if (els.counts.closed) {
      els.counts.closed.textContent = String(all.filter((c) => c.status === 'closed').length);
    }
  }

  function initials(name) {
    const parts = String(name || 'П')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!parts.length) return 'П';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  function buyerAvatarSrc(chat) {
    const url = String(chat?.buyerAvatar || '').trim();
    if (/^https?:\/\//i.test(url)) return url;
    const fileId = String(chat?.buyerAvatarFileId || '').trim();
    if (!fileId || !INBOX_API || !INBOX_KEY) return '';
    return `${INBOX_API.replace(/\/$/, '')}/api/inbox/tg-file?fileId=${encodeURIComponent(
      fileId
    )}&key=${encodeURIComponent(INBOX_KEY)}`;
  }

  function avatarBox(className, name, src) {
    const letters = escapeHtml(initials(name));
    if (!src) return `<div class="${className}" aria-hidden="true">${letters}</div>`;
    return `<div class="${className} has-photo" data-initials="${letters}" aria-hidden="true"><img src="${escapeHtml(
      src
    )}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" /></div>`;
  }

  const avatarAsked = new Set();
  function requestBuyerAvatar(chat) {
    if (!chat?.id || chat.buyerAvatar || chat.buyerAvatarFileId || !INBOX_API || !INBOX_KEY) return;
    if (avatarAsked.has(chat.id)) return;
    avatarAsked.add(chat.id);
    api('/api/inbox/enrich', { chatId: chat.id }).catch(() => {});
  }

  document.addEventListener(
    'error',
    (event) => {
      const img = event.target;
      if (!img || img.tagName !== 'IMG') return;
      const box = img.closest?.('.has-photo');
      if (!box?.dataset.initials) return;
      box.classList.remove('has-photo');
      box.textContent = box.dataset.initials;
    },
    true
  );

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function selectedChat() {
    return state.selectedId ? state.chats[state.selectedId] : null;
  }

  function channelName(chat) {
    return chat?.channel === 'telegram' ? 'Telegram' : 'Авито';
  }

  function chatChannelHint() {
    const chat = selectedChat();
    return chat?.channel === 'telegram' ? 'Уйдёт клиенту в Telegram' : 'Уйдёт клиенту в Авито';
  }

  function messengerUrl(chat) {
    if (!chat?.id) return '';
    if (chat.channel === 'telegram') {
      return chat.buyerUsername ? `https://t.me/${chat.buyerUsername}` : '';
    }
    return `https://www.avito.ru/profile/messenger/channel/${encodeURIComponent(chat.id)}`;
  }

  function chatDeepLink(chatId) {
    if (!chatId) return '';
    const url = new URL(window.location.href);
    url.searchParams.set('chat', String(chatId));
    return url.toString();
  }

  function readChatIdFromUrl() {
    try {
      const q = new URLSearchParams(window.location.search).get('chat');
      if (q) return String(q);
      const hash = String(window.location.hash || '');
      const m = hash.match(/chat=([^&]+)/i);
      return m ? decodeURIComponent(m[1]) : null;
    } catch (_) {
      return null;
    }
  }

  function syncUrlWithChat(chatId) {
    try {
      const url = new URL(window.location.href);
      if (chatId) url.searchParams.set('chat', String(chatId));
      else url.searchParams.delete('chat');
      history.replaceState(null, '', `${url.pathname}${url.search}`);
    } catch (_) {}
  }

  function switchTab(tab) {
    if (!tab || state.tab === tab) return;
    state.tab = tab;
    els.tabs?.querySelectorAll('[data-tab]').forEach((b) =>
      b.classList.toggle('active', b.dataset.tab === tab)
    );
  }

  function tabForChat(chat) {
    const m = me();
    if (myHandoff(chat)) return 'incoming';
    if (helpForMe(chat)) return 'incoming';
    if (chat?.status === 'closed') return 'closed';
    if (chat?.status === 'assigned' && inMyChats(chat, m.id)) return 'mine';
    if (chat?.status === 'open') return 'incoming';
    if (chat?.status === 'assigned') return 'mine';
    return state.tab;
  }

  function tryOpenPendingChat() {
    const id = state.pendingChatId;
    if (!id) return false;
    const chat = state.chats[id];
    if (!chat) return false;
    switchTab(tabForChat(chat));
    selectChat(id);
    state.pendingChatId = null;
    return true;
  }

  const CLIENT_TAGS = [
    { id: 'new', text: 'Новый', cls: 'tag-new' },
    { id: 'done', text: 'Завершён', cls: 'tag-done' },
    { id: 'error', text: 'Ошибка', cls: 'tag-error' },
    { id: 'later', text: 'Связаться позднее', cls: 'tag-later' },
    { id: 'not_ours', text: 'Не наш клиент', cls: 'tag-other' },
    { id: 'failed', text: 'Незавершённый', cls: 'tag-fail' }
  ];

  function clientTagOf(chat) {
    return CLIENT_TAGS.find((item) => item.id === chat?.clientTag) || CLIENT_TAGS[0];
  }

  function closeTagMenu() {
    els.tagMenu?.classList.add('hidden');
  }

  function paintClientTag(chat) {
    const tag = clientTagOf(chat);
    if (els.tagBtn) {
      els.tagBtn.textContent = tag.text;
      els.tagBtn.className = `inbox-tag ${tag.cls}`;
    }
    els.tagMenu?.querySelectorAll('[data-client-tag]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.clientTag === tag.id);
    });
  }

  async function setClientTag(tagId) {
    const chat = selectedChat();
    if (!chat?.id) return;
    const known = CLIENT_TAGS.some((item) => item.id === tagId);
    if (!known) return;
    closeTagMenu();
    await saveChatPatch(chat.id, { clientTag: tagId });
    paintClientTag(state.chats[chat.id]);
  }

  async function markDealDone(chatId, stamp) {
    const id = String(chatId || '');
    const key = String(stamp || 'paid');
    if (!id) return;
    const chat = state.chats[id];
    if (!chat) {
      state.pendingPaidTags[id] = key;
      return;
    }
    if (String(chat.clientTagPaidAt || '') === key) return;
    await saveChatPatch(id, { clientTag: 'done', clientTagPaidAt: key });
    if (state.selectedId === id) paintClientTag(state.chats[id]);
  }

  function flushPaidTag(chatId) {
    const key = state.pendingPaidTags[chatId];
    if (!key) return;
    delete state.pendingPaidTags[chatId];
    markDealDone(chatId, key).catch(() => {});
  }

  function watchPaidDeals() {
    if (!firebase?.database || state.paidWatch) return;
    state.paidWatch = true;
    firebase.database().ref('paymentHolds').on('value', (snap) => {
      Object.values(snap.val() || {}).forEach((hold) => {
        if (hold?.status === 'paid' && hold.inboxChatId) {
          markDealDone(hold.inboxChatId, hold.paidAt || hold.saleId || hold.id).catch(() => {});
        }
      });
    });
  }

  function previewText(c) {
    const raw = String(c.lastMessage || '').trim();
    if (!raw) return c.status === 'open' ? 'Новое обращение' : 'Нет сообщений';
    if (raw === '[сообщение без текста]') return c.lastDirection === 'out' ? 'Вы: вложение' : 'Вложение';
    if (c.lastDirection === 'out') return `Вы: ${raw}`;
    return raw;
  }

  function waitLabel(chat) {
    if (state.tab !== 'mine' || chat?.status !== 'assigned' || chat.lastDirection !== 'in') return '';
    const since = Date.parse(chat.awaitingReplySince || chat.updatedAt || '');
    if (!since) return '';
    const mins = Math.floor((Date.now() - since) / 60000);
    if (mins < 1) return '';
    if (mins < 60) return `ждёт ${mins} мин`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `ждёт ${hours} ч`;
    return `ждёт ${Math.floor(hours / 24)} д`;
  }

  function chatBadges(c) {
    const channel = c?.channel === 'telegram' ? 'tg' : 'avito';
    const channelLabel = c?.channel === 'telegram' ? 'TG' : 'Авито';
    let status = 'queue';
    let statusText = 'Очередь';
    if (c?.status === 'closed') {
      status = 'closed';
      statusText = 'Архив';
    } else if (helpForMe(c)) {
      status = 'help';
      statusText = 'Нужна помощь';
    } else if (myHandoff(c)) {
      status = 'handoff';
      statusText = 'Вам';
    } else if (c?.status === 'assigned' && inMyChats(c, me().id)) {
      status = 'mine';
      statusText = 'Мой';
    } else if (c?.status === 'assigned') {
      status = 'taken';
      statusText = c.assigneeName || 'Занят';
    }
    return { channel, channelLabel, status, statusText };
  }

  function rowMarkup(c) {
    const unreadCount = Number(c.unread) || 0;
    const buyer = c.buyerName || 'Покупатель';
    const title = c.itemTitle || buyer;
    const handoff = myHandoff(c);
    const waiting = Object.values(c.handoffs || {})
      .filter((item) => item?.toName)
      .map((item) => item.toName);
    let sub =
      c.itemTitle && c.itemTitle !== buyer
        ? `${buyer}${c.itemPrice ? ` · ${c.itemPrice}` : ''}`
        : c.itemPrice || '';
    if (handoff) {
      const kind = handoff.type === 'transfer' ? 'Передача' : 'Приглашение';
      sub = `от ${handoff.fromName || 'менеджера'} · ${kind}${
        handoff.comment ? ` · ${handoff.comment}` : ''
      }`;
    } else if (helpForMe(c)) {
      sub = `Нет ответа 30 минут · ведёт ${c.assigneeName || 'менеджер'}`;
    } else if (state.tab === 'mine' && waiting.length) {
      sub = `${sub ? `${sub} · ` : ''}ждёт ${waiting.join(', ')}`;
    }
    const pinned = Boolean(pinStamp(c));
    const pin =
      state.tab === 'mine'
        ? `<span class="inbox-pin${pinned ? ' is-on' : ''}" data-pin="${escapeHtml(
            String(c.id)
          )}" title="${pinned ? 'Открепить' : 'Закрепить'}" role="button"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M14 4v5l2 2v2h-3v7l-1 1-1-1v-7H8v-2l2-2V4h4z"/></svg></span>`
        : '';
    const wait = waitLabel(c);
    const badge = chatBadges(c);
    const when = formatListTime(c.updatedAt);
    const unread = unreadCount > 0 ? `<span class="inbox-unread">${unreadCount}</span>` : '';
    const className = `inbox-item${c.id === state.selectedId ? ' active' : ''}${
      unreadCount > 0 ? ' has-unread' : ''
    }${state.tab === 'mine' && pinned ? ' is-pinned' : ''}`;
    const html = `
      ${avatarBox('inbox-avatar', buyer, buyerAvatarSrc(c))}
      <div class="inbox-item-body">
        <div class="inbox-item-top">
          <strong>${escapeHtml(title)}</strong>
          <span>${pin}${unread}${
            wait ? `<span class="inbox-wait" title="Клиент ждёт ответа">${escapeHtml(wait)}</span>` : ''
          }${when ? `<span class="inbox-list-time">${escapeHtml(when)}</span>` : ''}</span>
        </div>
        <div class="inbox-item-badges">
          <span class="inbox-channel is-${badge.channel}">${escapeHtml(badge.channelLabel)}</span>
          <span class="inbox-status is-${badge.status}">${escapeHtml(badge.statusText)}</span>
        </div>
        ${sub ? `<div class="inbox-item-sub">${escapeHtml(sub)}</div>` : ''}
        <div class="inbox-item-msg">${escapeHtml(previewText(c))}</div>
      </div>`;
    const sig = [className, title, sub, previewText(c), when, wait, unreadCount, badge.status, badge.channel, pinned, buyerAvatarSrc(c)].join('|');
    return { className, html, sig };
  }

  function renderList() {
    updateCounts();
    const box = els.list;
    if (!box) return;
    const list = filtered();
    if (!list.length) {
      box.innerHTML = `<div class="inbox-empty-list">${
        state.query ? 'Ничего не найдено' : 'Пока пусто'
      }</div>`;
      return;
    }
    const placeholder = box.querySelector('.inbox-empty-list');
    if (placeholder) placeholder.remove();
    const have = new Map();
    box.querySelectorAll(':scope > [data-id]').forEach((node) => have.set(node.dataset.id, node));
    const keep = new Set();
    let cursor = box.firstChild;
    list.forEach((c) => {
      const id = String(c.id);
      keep.add(id);
      const view = rowMarkup(c);
      let node = have.get(id);
      if (!node) {
        node = document.createElement('button');
        node.type = 'button';
        node.dataset.id = id;
        node.className = view.className;
        node.innerHTML = view.html;
        node.dataset.sig = view.sig;
      } else if (node.dataset.sig !== view.sig) {
        node.className = view.className;
        node.innerHTML = view.html;
        node.dataset.sig = view.sig;
      }
      if (node !== cursor) box.insertBefore(node, cursor);
      cursor = node.nextSibling;
    });
    box.querySelectorAll(':scope > [data-id]').forEach((node) => {
      if (!keep.has(node.dataset.id)) node.remove();
    });
  }

  function renderInfo(chat) {
    if (!chat) {
      els.infoEmpty?.classList.remove('hidden');
      els.infoBody?.classList.add('hidden');
      return;
    }
    els.infoEmpty?.classList.add('hidden');
    els.infoBody?.classList.remove('hidden');

    const buyer = chat.buyerName || 'Покупатель';
    const photo = buyerAvatarSrc(chat);
    if (els.infoAvatar) {
      els.infoAvatar.classList.toggle('has-photo', Boolean(photo));
      els.infoAvatar.dataset.initials = initials(buyer);
      els.infoAvatar.innerHTML = photo
        ? `<img src="${escapeHtml(photo)}" alt="" referrerpolicy="no-referrer" />`
        : escapeHtml(initials(buyer));
    }
    if (els.infoName) els.infoName.textContent = buyer;
    if (els.infoChannel) els.infoChannel.textContent = channelName(chat);
    if (els.infoAssignee) {
      els.infoAssignee.textContent =
        chat.status === 'assigned'
          ? chat.assigneeName || 'Менеджер'
          : chat.status === 'closed'
            ? chat.closedByName || chat.assigneeName || '—'
            : 'Не назначен';
    }
    paintClientTag(chat);

    const title = chat.itemTitle || (chat.channel === 'telegram' ? 'Telegram' : 'Объявление Авито');
    if (els.infoTitle) els.infoTitle.textContent = title;
    if (els.infoItem) {
      if (chat.itemUrl) {
        els.infoItem.href = chat.itemUrl;
        els.infoItem.style.pointerEvents = '';
      } else {
        els.infoItem.removeAttribute('href');
        els.infoItem.style.pointerEvents = 'none';
      }
    }
    if (els.infoThumb) {
      if (chat.itemImage) {
        els.infoThumb.src = chat.itemImage;
        els.infoThumb.classList.remove('hidden');
      } else {
        els.infoThumb.removeAttribute('src');
        els.infoThumb.classList.add('hidden');
      }
    }

    const mUrl = messengerUrl(chat);
    if (els.infoMessenger) {
      if (mUrl) {
        els.infoMessenger.href = mUrl;
        els.infoMessenger.textContent = chat.channel === 'telegram' ? 'Открыть в Telegram' : 'Открыть в Авито';
        els.infoMessenger.classList.remove('hidden');
      } else {
        els.infoMessenger.classList.add('hidden');
      }
    }

    const linkedSig = linkedPanelSig(chat);
    if (state.accountPanelChat !== chat.id || state.accountPanelSig !== linkedSig) {
      state.accountPanelChat = chat.id;
      state.accountPanelSig = linkedSig;
      renderAccountPanel(chat);
    }
  }

  function linkedPanelSig(chat) {
    const ids = linkedAccountIds(chat).map(String).filter(Boolean).sort();
    const idSet = new Set(ids);
    const list = salesForSlotsSafe();
    const marks = list
      .filter((sale) => idSet.has(String(sale.accountId)) && !sale.isTransplanted && !sale.isFreeSale)
      .map((sale) => `${sale.accountId}:${sale.positionType}:${sale.positionIndex}:${sale.id}`)
      .sort();
    return `${ids.join(',')}|${marks.join(';')}`;
  }

  function salesForSlotsSafe() {
    if (typeof salesForSlots === 'function') return salesForSlots();
    const local = (typeof sales !== 'undefined' && Array.isArray(sales)) ? sales : [];
    const shared = Array.isArray(window.sales) ? window.sales : [];
    return shared.length > local.length ? shared : (local.length ? local : shared);
  }

  function accountsList() {
    const local = (typeof accounts !== 'undefined' && Array.isArray(accounts)) ? accounts : [];
    const shared = Array.isArray(window.accounts) ? window.accounts : [];
    if (shared.length > local.length) return shared;
    return local.length ? local : shared;
  }

  function gamesList() {
    const local = (typeof games !== 'undefined' && Array.isArray(games)) ? games : [];
    const shared = Array.isArray(window.games) ? window.games : [];
    if (shared.length > local.length) return shared;
    return local.length ? local : shared;
  }

  async function ensureAccountsLoaded() {
    if (state.accountsReady && accountsList().length) return accountsList();
    if (typeof window.loadAccountsOnDemand === 'function') {
      const list = await window.loadAccountsOnDemand();
      state.accountsReady = true;
      return list || accountsList();
    }
    state.accountsReady = true;
    return accountsList();
  }

  async function ensureGamesLoaded() {
    if (state.gamesReady && gamesList().length) return gamesList();
    if (typeof window.loadGamesOnDemand === 'function') {
      const list = await window.loadGamesOnDemand();
      state.gamesReady = true;
      return list || gamesList();
    }
    state.gamesReady = true;
    return gamesList();
  }

  function findAccountById(id) {
    if (id == null || id === '') return null;
    return accountsList().find((a) => String(a.id) === String(id)) || null;
  }

  function idsEqual(a, b) {
    if (typeof sameId === 'function') return sameId(a, b);
    return String(a) === String(b);
  }

  function managerKey(id) {
    return String(id || '').replace(/[.#$/[\]]/g, '_').slice(0, 80);
  }

  function handoffFor(chat, id) {
    if (!chat?.handoffs || id == null || id === '') return null;
    const key = managerKey(id);
    const direct = chat.handoffs[key];
    if (direct && (idsEqual(direct.toId, id) || managerKey(direct.toId) === key)) return direct;
    return (
      Object.values(chat.handoffs).find(
        (item) => item && (idsEqual(item.toId, id) || managerKey(item.toId) === key)
      ) || null
    );
  }

  function myHandoff(chat) {
    return handoffFor(chat, me().id);
  }

  function isMate(chat, id) {
    return Object.values(chat?.mates || {}).some(
      (mate) => mate && (idsEqual(mate.id, id) || managerKey(mate.id) === managerKey(id))
    );
  }

  function pinStamp(chat) {
    const m = me();
    const own = chat?.pins?.[managerKey(m.id)];
    if (own) return own;
    if (chat?.pinnedAt && idsEqual(chat.assigneeId, m.id)) return chat.pinnedAt;
    return '';
  }

  function inMyChats(chat, id) {
    return idsEqual(chat?.assigneeId, id) || isMate(chat, id);
  }

  function helpForMe(chat) {
    if (!chat?.helpAt || chat.status !== 'assigned') return false;
    return !inMyChats(chat, me().id);
  }

  function isSlotSold(accountId, positionType, positionIndex) {
    if (typeof getPositionSaleInfo === 'function') {
      return !!getPositionSaleInfo(accountId, positionType, positionIndex);
    }
    const list = window.sales || (typeof sales !== 'undefined' ? sales : []) || [];
    return list.some(
      (sale) =>
        idsEqual(sale.accountId, accountId) &&
        sale.positionType === positionType &&
        Number(sale.positionIndex) === Number(positionIndex) &&
        !sale.isTransplanted
    );
  }

  function getLinkedAccountEntries(chat) {
    const raw = Array.isArray(chat?.linkedAccounts) ? chat.linkedAccounts : [];
    const list = raw.filter(Boolean).map((x) => ({
      id: x.id,
      psnLogin: x.psnLogin || '',
      gameName: x.gameName || '',
      email: x.email || '',
      linkedAt: x.linkedAt || '',
      linkedBy: x.linkedBy || '',
      linkedByName: x.linkedByName || ''
    }));
    if (!list.length && chat?.linkedAccountId) {
      list.push({
        id: chat.linkedAccountId,
        psnLogin: chat.linkedPsnLogin || '',
        gameName: chat.linkedGameName || '',
        email: chat.linkedEmail || '',
        linkedAt: chat.linkedAt || '',
        linkedBy: chat.linkedBy || '',
        linkedByName: chat.linkedByName || ''
      });
    }
    const seen = new Set();
    return list.filter((item) => {
      const key = String(item.id ?? '');
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function isAccountLinkedToChat(chat, accountId) {
    return getLinkedAccountEntries(chat).some((x) => idsEqual(x.id, accountId));
  }

  function linkedAccountsPatch(entries) {
    const first = entries[0] || null;
    return {
      linkedAccounts: entries.length ? entries : null,
      linkedAccountId: first ? first.id : null,
      linkedPsnLogin: first ? first.psnLogin || null : null,
      linkedGameName: first ? first.gameName || null : null,
      linkedEmail: first ? first.email || null : null,
      linkedAt: first ? first.linkedAt || null : null,
      linkedBy: first ? first.linkedBy || null : null,
      linkedByName: first ? first.linkedByName || null : null,
      updatedAt: new Date().toISOString()
    };
  }

  function formatCompactSaleDate(saleInfo) {
    if (!saleInfo) return '';
    const raw = saleInfo.datetime || saleInfo.date || '';
    if (!raw) return '';
    try {
      if (saleInfo.date && /^\d{4}-\d{2}-\d{2}/.test(String(saleInfo.date))) {
        const [, , m, d] = String(saleInfo.date).match(/(\d{4})-(\d{2})-(\d{2})/) || [];
        if (d && m) return `${d}.${m}`;
      }
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) return '';
      return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
    } catch (_) {
      return '';
    }
  }

  function getSlotSaleInfo(accountId, positionType, positionIndex) {
    if (typeof getPositionSaleInfo === 'function') {
      return getPositionSaleInfo(accountId, positionType, positionIndex) || null;
    }
    const list = window.sales || (typeof sales !== 'undefined' ? sales : []) || [];
    return (
      list.find(
        (sale) =>
          idsEqual(sale.accountId, accountId) &&
          sale.positionType === positionType &&
          Number(sale.positionIndex) === Number(positionIndex) &&
          !sale.isTransplanted
      ) || null
    );
  }

  function renderMiniSlots(account, positionType, label) {
    const count = Number(account?.positions?.[positionType]) || 0;
    if (!count) return '';
    const bits = [];
    for (let i = 1; i <= count; i++) {
      const saleInfo = getSlotSaleInfo(account.id, positionType, i);
      const hold =
        !saleInfo && typeof getPositionHold === 'function'
          ? getPositionHold(account.id, positionType, i)
          : null;
      const sold = !!saleInfo;
      const held = !!hold;
      const inCart =
        !sold &&
        !held &&
        typeof isInCart === 'function' &&
        isInCart(account.id, positionType, i);
      const dateStr = sold ? formatCompactSaleDate(saleInfo) : '';
      const holdText = held && typeof holdLabel === 'function' ? holdLabel(hold) : held ? 'ждёт' : '';
      const tip = sold
        ? `Продано${dateStr ? `: ${dateStr}` : ''}${
            saleInfo?.soldByName ? ` · ${saleInfo.soldByName}` : ''
          }`
        : held
          ? `Ждёт оплату · ${holdText}`
          : inCart
            ? 'В корзине. Плюс снимет'
            : 'Продать и отправить клиенту';
      const action = sold ? 'view' : held ? 'hold' : 'sell';
      const cartBtn =
        !sold && !held
          ? `<button type="button" class="inbox-mini-cart${inCart ? ' is-on' : ''}" data-cart-slot="1" data-account-id="${escapeHtml(
              String(account.id)
            )}" data-pos-type="${escapeHtml(positionType)}" data-pos-index="${i}" title="${
              inCart ? 'Убрать из корзины' : 'В корзину'
            }">+</button>`
          : '';
      const holdMark =
        held && hold.expiresAt
          ? `<span class="inbox-mini-slot-date is-hold" data-hold-until="${Number(
              hold.expiresAt
            )}" data-hold-who="${escapeHtml(
              typeof holdOwner === 'function' ? holdOwner(hold) : ''
            )}">${escapeHtml(holdText)}</span>`
          : '';
      bits.push(
        `<span class="inbox-mini-slot-wrap">
          <button type="button" class="inbox-mini-slot ${sold ? 'sold' : held ? 'held' : 'free'}"
            data-slot-action="${action}"
            data-account-id="${escapeHtml(String(account.id))}"
            data-pos-type="${escapeHtml(positionType)}"
            data-pos-index="${i}"
            title="${escapeHtml(tip)}">
            ${i}<small>${label}</small>
          </button>
          ${dateStr ? `<span class="inbox-mini-slot-date">${escapeHtml(dateStr)}</span>` : ''}
          ${holdMark}
          ${cartBtn}
        </span>`
      );
    }
    return bits.join('');
  }

  function renderMiniAccountCard(account, { linked = false, alreadyLinked = false } = {}) {
    const game =
      gamesList().find((g) => idsEqual(g.id, account.gameId)) || null;
    const cover = game?.imageUrl
      ? `<img class="inbox-mini-cover" src="${escapeHtml(game.imageUrl)}" alt="" />`
      : `<div class="inbox-mini-cover fallback">🎮</div>`;
    const ps4 =
      renderMiniSlots(account, 'p2_ps4', 'П2') +
      renderMiniSlots(account, 'p3_ps4', 'П3');
    const ps5 =
      renderMiniSlots(account, 'p2_ps5', 'П2') +
      renderMiniSlots(account, 'p3_ps5', 'П3');

    let actions = '';
    if (linked) {
      actions = `
        <a class="inbox-info-action" href="manager.html?login=${encodeURIComponent(
          account.psnLogin || ''
        )}" target="_blank" rel="noopener">Открыть в базе</a>
        <button type="button" class="inbox-info-action is-danger" data-unlink-account="${escapeHtml(
          String(account.id)
        )}">Отвязать</button>`;
    } else if (alreadyLinked) {
      actions = `<div class="inbox-mini-already">Уже привязан к диалогу</div>`;
    } else {
      actions = `
        <button type="button" class="inbox-info-action inbox-mini-link-btn" data-link-account="${escapeHtml(
          String(account.id)
        )}">Привязать к диалогу</button>
        <a class="inbox-info-action" href="manager.html?login=${encodeURIComponent(
          account.psnLogin || ''
        )}" target="_blank" rel="noopener">В базе</a>`;
    }

    return `
      <div class="inbox-mini-card ${linked ? 'is-linked' : ''}" data-account-id="${escapeHtml(
        String(account.id)
      )}">
        <div class="inbox-mini-head">
          ${cover}
          <div class="inbox-mini-head-text">
            <strong>${escapeHtml(account.psnLogin || '—')}</strong>
            <span>${escapeHtml(account.gameName || game?.name || 'Игра')}</span>
          </div>
        </div>
        <div class="inbox-mini-platforms">
          ${
            ps4
              ? `<div class="inbox-mini-platform"><div class="inbox-mini-platform-title">PS4</div><div class="inbox-mini-slots">${ps4}</div></div>`
              : ''
          }
          ${
            ps5
              ? `<div class="inbox-mini-platform"><div class="inbox-mini-platform-title">PS5</div><div class="inbox-mini-slots">${ps5}</div></div>`
              : ''
          }
          ${!ps4 && !ps5 ? `<div class="inbox-mini-empty">Нет посадок</div>` : ''}
        </div>
        <div class="inbox-mini-hint">Клик по слоту — продажа. Плюс — в корзину${
          linked || alreadyLinked ? '. Автоотправка в чат' : ''
        }</div>
        <div class="inbox-mini-actions">${actions}</div>
      </div>`;
  }

  function foldGameText(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/['’]/g, '');
  }

  function gameTokens(value) {
    return foldGameText(value)
      .split(/[^a-zа-я0-9]+/)
      .filter(Boolean);
  }

  const GAME_ALIAS_GROUPS = [
    ['gta', 'гта', 'grand theft auto'],
    ['rdr', 'рдр', 'red dead'],
    ['mk', 'мк', 'мортал', 'mortal kombat'],
    ['fifa', 'фифа', 'fc'],
    ['cod', 'код', 'call of duty'],
    ['tlou', 'last of us'],
    ['gow', 'god of war'],
    ['spider', 'спайдер', 'человек паук', 'spider man']
  ];

  function aliasHitsName(name, alias) {
    const a = foldGameText(alias);
    if (!a) return false;
    if (a.length <= 3) return gameTokens(name).includes(a);
    return foldGameText(name).includes(a);
  }

  function gameSearchNeedles(name) {
    const needles = new Set([foldGameText(name)]);
    GAME_ALIAS_GROUPS.forEach((group) => {
      if (!group.some((alias) => aliasHitsName(name, alias))) return;
      group.forEach((alias) => needles.add(foldGameText(alias)));
    });
    return [...needles];
  }

  function clientGameBoost(game, chat) {
    const title = foldGameText(chat?.itemTitle || '');
    const name = foldGameText(game?.name || '');
    const words = gameTokens(name);
    if (!title || !name || !words.length) return 0;
    if (title.includes(name)) return 700;
    const hits = words.filter((word) => title.includes(word)).length;
    if (hits === words.length) return 640;
    if (hits >= 2) return 220;
    return 0;
  }

  function queryMatchesNeedle(needle, query, qTokens) {
    if (!query || !needle) return 0;
    const nTokens = gameTokens(needle);
    if (needle === query) return 1000;
    if (needle.startsWith(query)) return 820 - Math.min(needle.length, 40);
    if (
      qTokens.length > 1 &&
      qTokens.every((token) => nTokens.some((word) => word === token || word.startsWith(token)))
    ) {
      const exact = qTokens.filter((token) => nTokens.includes(token)).length;
      return 700 + exact * 20 - Math.min(nTokens.length, 12);
    }
    let score = 0;
    let matched = 0;
    qTokens.forEach((token) => {
      if (nTokens.includes(token)) {
        score += 140;
        matched += 1;
      } else if (nTokens.some((word) => word.startsWith(token))) {
        score += token.length >= 2 ? 90 : 50;
        matched += 1;
      } else if (token.length >= 3 && needle.includes(token)) {
        score += 30;
        matched += 1;
      }
    });
    if (matched < qTokens.length) return 0;
    return score;
  }

  function matchGames(query, chat) {
    const q = foldGameText(query).trim();
    const qTokens = gameTokens(q);
    const list = gamesList();
    const linkedNames = new Set(
      getLinkedAccountEntries(chat).map((entry) => foldGameText(entry.gameName))
    );
    if (!q) {
      const boosted = list
        .map((game) => ({
          game,
          score:
            clientGameBoost(game, chat) +
            (linkedNames.has(foldGameText(game.name)) ? 80 : 0)
        }))
        .filter((row) => row.score > 0)
        .sort((a, b) => b.score - a.score);
      const seen = new Set(boosted.map((row) => String(row.game.id)));
      const rest = list.filter((game) => !seen.has(String(game.id)));
      return boosted
        .map((row) => row.game)
        .concat(rest)
        .slice(0, 8);
    }
    return list
      .map((game) => {
        const name = foldGameText(game.name || '');
        let score = 0;
        gameSearchNeedles(game.name).forEach((needle) => {
          score = Math.max(score, queryMatchesNeedle(needle, q, qTokens));
        });
        if (!score) return null;
        score += clientGameBoost(game, chat);
        if (linkedNames.has(name)) score += 40;
        return { game, score, name };
      })
      .filter(Boolean)
      .sort(
        (a, b) =>
          b.score - a.score || a.name.length - b.name.length || a.name.localeCompare(b.name, 'ru')
      )
      .slice(0, 10)
      .map((row) => row.game);
  }

  function matchAccountsByLogin(query) {
    const q = String(query || '').trim().toLowerCase();
    if (q.length < 3) return [];
    return accountsList()
      .filter((account) => {
        const login = String(account.psnLogin || '').toLowerCase();
        const email = String(account.email || '').toLowerCase();
        return (login && login.includes(q)) || (email && email.includes(q));
      })
      .sort((a, b) => {
        const al = String(a.psnLogin || a.email || '').toLowerCase();
        const bl = String(b.psnLogin || b.email || '').toLowerCase();
        const as = al.startsWith(q) ? 0 : 1;
        const bs = bl.startsWith(q) ? 0 : 1;
        return as - bs || al.length - bl.length || al.localeCompare(bl);
      })
      .slice(0, 15);
  }

  function linkedAccountIds(chat) {
    return getLinkedAccountEntries(chat || selectedChat()).map((entry) => entry.id);
  }

  async function loadSalesForAccounts(hits, seq) {
    const ids = new Set((hits || []).map((account) => String(account.id)));
    linkedAccountIds().forEach((id) => ids.add(String(id)));
    const key = [...ids].sort().join(',');
    if (!key || !firebase?.database) return;
    if (state.loginSalesKey === key) return;
    const snap = await firebase.database().ref('sales').once('value');
    if (seq != null && seq !== state.accountSuggestSeq) return;
    const all = snap.exists() ? Object.values(snap.val() || {}) : [];
    const picked = all.filter((sale) => ids.has(String(sale.accountId)));
    window.sales = picked;
    if (typeof sales !== 'undefined') sales = picked;
    state.loginSalesKey = key;
  }

  function guessGameFromChat(chat) {
    const title = String(chat?.itemTitle || '').toLowerCase();
    if (!title) return null;
    const list = gamesList();
    let best = null;
    let bestScore = 0;
    list.forEach((g) => {
      const name = String(g.name || '').toLowerCase();
      if (!name) return;
      let score = 0;
      if (title.includes(name) || name.includes(title)) score = 100 + name.length;
      else {
        const words = name.split(/\s+/).filter((w) => w.length > 2);
        const hits = words.filter((w) => title.includes(w)).length;
        if (hits) score = hits * 20 + name.length / 10;
      }
      if (score > bestScore) {
        bestScore = score;
        best = g;
      }
    });
    return bestScore >= 20 ? best : null;
  }

  function renderGameDropdown(hits) {
    if (!els.gameDropdown) return;
    if (!hits?.length) {
      els.gameDropdown.classList.add('hidden');
      els.gameDropdown.innerHTML = `<div class="inbox-game-empty">Игры не найдены</div>`;
      els.gameDropdown.classList.remove('hidden');
      return;
    }
    els.gameDropdown.classList.remove('hidden');
    els.gameDropdown.innerHTML = hits
      .map((g) => {
        const count = accountsList().filter((a) => idsEqual(a.gameId, g.id)).length;
        const img = g.imageUrl
          ? `<img src="${escapeHtml(g.imageUrl)}" alt="" />`
          : `<span class="inbox-game-fallback">🎮</span>`;
        return `<button type="button" class="inbox-game-item" data-pick-game="${escapeHtml(
          String(g.id)
        )}">
          <span class="inbox-game-thumb">${img}</span>
          <span class="inbox-game-meta">
            <strong>${escapeHtml(g.name || '—')}</strong>
            <small>${count ? `${count} акк.` : 'нет аккаунтов'}</small>
          </span>
        </button>`;
      })
      .join('');
  }

  function hideGameDropdown() {
    els.gameDropdown?.classList.add('hidden');
  }

  function renderSelectedGameBar(game) {
    if (!els.selectedGame) return;
    if (!game) {
      els.selectedGame.classList.add('hidden');
      els.selectedGame.innerHTML = '';
      return;
    }
    els.selectedGame.classList.remove('hidden');
    els.selectedGame.innerHTML = `
      <div class="inbox-selected-game-inner">
        <strong>${escapeHtml(game.name || 'Игра')}</strong>
        <button type="button" class="inbox-selected-game-clear" data-clear-game title="Сбросить">×</button>
      </div>`;
  }

  function linkedSalesKey(chat) {
    return linkedAccountIds(chat).map(String).filter(Boolean).sort().join(',');
  }

  async function ensureLinkedSales(chat) {
    const key = linkedSalesKey(chat);
    if (!key) return;
    if (state.linkedSalesKey === key) return;
    const ids = new Set(key.split(','));
    let picked = null;
    if (firebase?.database) {
      const snap = await firebase.database().ref('sales').once('value');
      const all = snap.exists() ? Object.values(snap.val() || {}) : [];
      picked = all.filter((sale) => ids.has(String(sale.accountId)));
    }
    if (!picked) return;
    const current = salesForSlotsSafe();
    const rest = current.filter((sale) => !ids.has(String(sale.accountId)));
    const merged = rest.concat(picked);
    window.sales = merged;
    if (typeof sales !== 'undefined') sales = merged;
    state.linkedSalesKey = key;
  }

  function renderAccountPanel(chat) {
    if (!els.accountLinked || !els.accountSearchWrap) return;

    const linkedEntries = getLinkedAccountEntries(chat);
    const salesKey = linkedSalesKey(chat);
    if (salesKey && state.linkedSalesKey !== salesKey && state.linkedSalesChat !== `${chat?.id}|${salesKey}`) {
      state.linkedSalesChat = `${chat?.id}|${salesKey}`;
      ensureLinkedSales(chat).then(() => {
        if (String(selectedChat()?.id || '') !== String(chat?.id || '')) return;
        state.accountPanelSig = '';
        renderAccountPanel(chat);
      }).catch(() => {});
    }
    els.accountSearchWrap.classList.remove('hidden');

    if (linkedEntries.length) {
      els.accountLinked.classList.remove('hidden');
      const cards = linkedEntries
        .map((entry) => {
          const live = findAccountById(entry.id);
          if (live) return renderMiniAccountCard(live, { linked: true });
          return `
            <div class="inbox-mini-card is-linked" data-account-id="${escapeHtml(String(entry.id))}">
              <div class="inbox-mini-head-text">
                <strong>${escapeHtml(entry.psnLogin || 'Аккаунт')}</strong>
                <span>${escapeHtml(entry.gameName || '')}</span>
              </div>
              <div class="inbox-mini-actions">
                <a class="inbox-info-action" href="manager.html?login=${encodeURIComponent(
                  entry.psnLogin || ''
                )}" target="_blank" rel="noopener">Открыть в базе</a>
                <button type="button" class="inbox-info-action is-danger" data-unlink-account="${escapeHtml(
                  String(entry.id)
                )}">Отвязать</button>
              </div>
            </div>`;
        })
        .join('');
      els.accountLinked.innerHTML = `
        <div class="inbox-linked-title">Привязано: ${linkedEntries.length}</div>
        ${cards}`;
    } else {
      els.accountLinked.classList.add('hidden');
      els.accountLinked.innerHTML = '';
    }

    renderSelectedGameBar(state.selectedGame);
    if (state.accountHits.length) renderMiniResults(state.accountHits);
  }

  function renderMiniResults(hits) {
    if (!els.accountResults) return;
    const chat = selectedChat();
    if (!hits?.length) {
      els.accountResults.classList.remove('hidden');
      els.accountResults.innerHTML = `<div class="inbox-mini-empty-list">По этой игре аккаунтов нет</div>`;
      return;
    }
    els.accountResults.classList.remove('hidden');
    els.accountResults.innerHTML = hits
      .map((acc) =>
        renderMiniAccountCard(acc, {
          alreadyLinked: isAccountLinkedToChat(chat, acc.id)
        })
      )
      .join('');
  }

  async function runGameSuggest(query) {
    state.accountQuery = query;
    state.accountSuggestSeq += 1;
    const seq = state.accountSuggestSeq;
    try {
      await Promise.all([ensureGamesLoaded(), ensureAccountsLoaded()]);
      if (seq !== state.accountSuggestSeq) return;
      state.gameHits = matchGames(query, selectedChat());
      const loginHits = matchAccountsByLogin(query);
      if (loginHits.length) {
        await loadSalesForAccounts(loginHits, seq);
        if (seq !== state.accountSuggestSeq) return;
        if (typeof compareAccountSeats === 'function') loginHits.sort(compareAccountSeats);
        state.accountHits = loginHits;
        renderAccountPanel(selectedChat());
      } else if (!state.selectedGame) {
        state.accountHits = [];
        if (els.accountResults) {
          els.accountResults.classList.add('hidden');
          els.accountResults.innerHTML = '';
        }
      }
      if (!state.gameHits.length && loginHits.length) hideGameDropdown();
      else if (!state.gameHits.length) {
        if (els.gameDropdown) {
          els.gameDropdown.innerHTML = `<div class="inbox-game-empty">Ничего не найдено</div>`;
          els.gameDropdown.classList.remove('hidden');
        }
      } else renderGameDropdown(state.gameHits);
    } catch (e) {
      toast(e.message || 'Не удалось загрузить игры', 'error');
    }
  }

  async function selectGameForInbox(gameId) {
    state.accountSuggestSeq += 1;
    const seq = state.accountSuggestSeq;
    await Promise.all([ensureGamesLoaded(), ensureAccountsLoaded()]);
    if (seq !== state.accountSuggestSeq) return;
    const game = gamesList().find((g) => idsEqual(g.id, gameId));
    if (!game) {
      toast('Игра не найдена', 'error');
      return;
    }
    state.selectedGame = game;
    hideGameDropdown();
    if (els.accountSearch) els.accountSearch.value = game.name || '';
    renderSelectedGameBar(game);
    if (els.accountResults) {
      els.accountResults.classList.remove('hidden');
      els.accountResults.innerHTML = `<div class="inbox-mini-empty-list">Загрузка аккаунтов…</div>`;
    }
    try {
      if (typeof window.loadSalesOnDemand === 'function') {
        await window.loadSalesOnDemand(game.id, linkedAccountIds());
      }
      if (seq !== state.accountSuggestSeq) return;
      state.loginSalesKey = '';
      const hits = accountsList().filter((a) => idsEqual(a.gameId, game.id));
      if (typeof compareAccountSeats === 'function') hits.sort(compareAccountSeats);
      state.accountHits = hits;
      renderAccountPanel(selectedChat());
    } catch (e) {
      toast(e.message || 'Ошибка загрузки', 'error');
    }
  }

  async function maybeAutofillGameFromChat(chat) {
    if (!chat || state.selectedGame) return;
    try {
      await Promise.all([ensureGamesLoaded(), ensureAccountsLoaded()]);
      const guessed = guessGameFromChat(chat);
      if (guessed) await selectGameForInbox(guessed.id);
    } catch (_) {}
  }

  async function linkAccountToChat(accountId, chatId) {
    let chat = chatId ? state.chats[chatId] : selectedChat();
    if (chatId && !state.chats[chatId] && firebase?.database) {
      const snap = await firebase.database().ref(`inboxChats/${chatId}`).once('value');
      chat = snap.val() || { id: chatId };
    }
    if (!chat?.id || !firebase?.database) return;
    await ensureAccountsLoaded();
    const acc = findAccountById(accountId);
    if (!acc) {
      toast('Аккаунт не найден', 'error');
      return;
    }
    const current = getLinkedAccountEntries(chat);
    if (current.some((x) => idsEqual(x.id, acc.id))) {
      toast('Этот аккаунт уже привязан', 'info');
      return;
    }
    const m = me();
    const entry = {
      id: acc.id,
      psnLogin: acc.psnLogin || '',
      gameName: acc.gameName || '',
      email: acc.email || '',
      linkedAt: new Date().toISOString(),
      linkedBy: m.id,
      linkedByName: m.name
    };
    const linkedAccounts = [...current, entry];
    const patch = linkedAccountsPatch(linkedAccounts);
    await firebase.database().ref(`inboxChats/${chat.id}`).update(patch);
    state.chats[chat.id] = { ...chat, ...patch };
    hideGameDropdown();
    if (state.accountHits.length) renderMiniResults(state.accountHits);
    renderInfo(state.chats[chat.id]);
    toast(`Аккаунт привязан (${linkedAccounts.length})`, 'success');
  }

  async function unlinkAccountFromChat(accountId) {
    const chat = selectedChat();
    if (!chat?.id || !firebase?.database) return;
    const linkedAccounts = getLinkedAccountEntries(chat).filter(
      (x) => !idsEqual(x.id, accountId)
    );
    const patch = linkedAccountsPatch(linkedAccounts);
    await firebase.database().ref(`inboxChats/${chat.id}`).update(patch);
    state.chats[chat.id] = { ...chat, ...patch };
    if (state.accountHits.length) renderMiniResults(state.accountHits);
    renderInfo(state.chats[chat.id]);
    toast(
      linkedAccounts.length ? `Отвязан · осталось ${linkedAccounts.length}` : 'Аккаунт отвязан',
      'info'
    );
  }

  function startInboxSale(accountId, positionType, positionIndex) {
    if (!state.selectedId) {
      toast('Сначала выбери диалог', 'warning');
      return;
    }
    const chat = selectedChat();
    const m = me();
    const canWrite =
      (chat?.status === 'assigned' && chat.assigneeId === m.id) || m.role === 'admin';
    if (!canWrite) {
      toast('Сначала прими диалог в «Мои»', 'warning');
      return;
    }
    if (typeof openSaleModal !== 'function') {
      toast('Модалка продажи недоступна', 'error');
      return;
    }
    const positionName =
      typeof getPositionName === 'function'
        ? getPositionName(positionType)
        : positionType;
    const chatLink = chatDeepLink(state.selectedId);
    const channel = chat?.channel === 'telegram' ? 'telegram' : 'avito';
    window.inboxSaleContext = {
      chatId: state.selectedId,
      autoSend: true,
      linkAccount: true,
      chatLink,
      marketplaceLock: channel
    };
    openSaleModal(accountId, positionType, positionName, positionIndex);
    setTimeout(() => {
      const notes = document.getElementById('saleNotes');
      if (notes && chatLink) {
        notes.value = chatLink;
        notes.placeholder = 'Ссылка на чат подставится сама';
      }
      if (typeof syncSalePaymentMethod === 'function') syncSalePaymentMethod();
    }, 30);
  }

  function handleInboxSlotClick(btn) {
    const accountId = btn.dataset.accountId;
    const positionType = btn.dataset.posType;
    const positionIndex = Number(btn.dataset.posIndex);
    if (!accountId || !positionType || !positionIndex) return;
    if (btn.dataset.slotAction === 'hold') {
      const hold =
        typeof getPositionHold === 'function'
          ? getPositionHold(accountId, positionType, positionIndex)
          : null;
      if (hold && typeof window.openPaymentHold === 'function') window.openPaymentHold(hold);
      else toast('Слот ждёт оплату', 'info');
      return;
    }
    if (btn.dataset.slotAction === 'view') {
      if (typeof handlePositionClick === 'function') {
        const name =
          typeof getPositionName === 'function'
            ? getPositionName(positionType)
            : positionType;
        handlePositionClick(accountId, positionType, name, positionIndex);
      }
      return;
    }
    startInboxSale(accountId, positionType, positionIndex);
  }

  function addInboxSlotToCart(btn) {
    const chat = selectedChat();
    const m = me();
    const canWrite =
      (chat?.status === 'assigned' && idsEqual(chat.assigneeId, m.id)) || m.role === 'admin';
    if (!canWrite) {
      toast('Сначала прими диалог в «Мои»', 'warning');
      return;
    }
    if (typeof toggleCartPosition !== 'function') {
      toast('Корзина недоступна', 'error');
      return;
    }
    const account = accountsList().find((item) => idsEqual(item.id, btn.dataset.accountId));
    if (!account) {
      toast('Аккаунт не найден', 'error');
      return;
    }
    const positionType = btn.dataset.posType;
    const positionIndex = Number(btn.dataset.posIndex);
    const positionName =
      typeof getPositionName === 'function' ? getPositionName(positionType) : positionType;
    toggleCartPosition(account.id, positionType, positionIndex, positionName);
  }

  function prepareInboxCart() {
    const chat = selectedChat();
    if (!chat || !state.selectedId) return;
    const channel = chat.channel === 'telegram' ? 'telegram' : 'avito';
    window.inboxSaleContext = {
      chatId: state.selectedId,
      autoSend: true,
      linkAccount: true,
      chatLink: chatDeepLink(state.selectedId),
      marketplaceLock: channel
    };
  }

  function syncComposeMode() {
    const mode = state.composeMode;
    els.composer?.classList.toggle('mode-note', mode === 'note');
    els.modeTabs?.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });
    if (els.composeText) {
      els.composeText.placeholder =
        mode === 'note' ? 'Внутренний комментарий…' : 'Введите ваше сообщение';
    }
    if (els.composeHint) {
      els.composeHint.textContent =
        mode === 'note'
          ? 'Только для менеджеров'
          : chatChannelHint();
    }
    if (els.btnComposeSend) {
      const label = mode === 'note' ? 'Комментарий' : 'Отправить';
      els.btnComposeSend.title = label;
      els.btnComposeSend.setAttribute('aria-label', label);
    }
  }

  function messageDirection(msg) {
    const raw = String(msg?.direction || '').toLowerCase();
    if (raw === 'out' || raw === 'outgoing' || raw === '1') return 'out';
    if (raw === 'in' || raw === 'incoming' || raw === '0') return 'in';
    if (String(msg?.id || '').startsWith('out_')) return 'out';
    return 'in';
  }

  function managerLabel(chat) {
    return (
      chat?.assigneeName ||
      chat?.closedByName ||
      me().name ||
      'Менеджер'
    );
  }

  function buildTimeline(chat) {
    const buyer = chat.buyerName || 'Покупатель';
    const mgr = managerLabel(chat);
    const msgs = Object.entries(state.messages || {}).map(([id, msg]) => {
      const aid = String(msg.authorId || '');
      const fromBuyer = /^\d+$/.test(aid) && aid !== '449045044';
      const direction = fromBuyer ? 'in' : messageDirection(msg);
      const storedAuthor = String(msg.authorName || '').trim();
      const author = direction === 'in'
        ? (fromBuyer ? buyer : storedAuthor || buyer)
        : storedAuthor || mgr;
      return {
        id: `m:${id}`,
        kind: 'message',
        createdAt: msg.createdAt || '',
        direction,
        text: msg.text || '',
        author,
        mediaKind: msg.mediaKind || '',
        mediaUrl: msg.mediaUrl || '',
        voiceId: msg.voiceId || '',
        mediaFileId: msg.mediaFileId || ''
      };
    });
    const notes = Object.entries(state.notes || {}).map(([id, note]) => ({
      id: `n:${id}`,
      kind: 'note',
      createdAt: note.createdAt || '',
      text: note.text || '',
      author: note.authorName || 'Менеджер'
    }));
    const pending = (state.outbox[chat.id] || []).map((item) => ({
      id: item.id,
      kind: 'message',
      createdAt: item.createdAt || '',
      direction: 'out',
      text: item.text || '',
      author: me().name || mgr,
      status: item.status || 'sending'
    }));
    return [...msgs, ...notes, ...pending].sort((a, b) =>
      String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
    );
  }

  function mediaSrc(item) {
    if (item.voiceId && INBOX_API && INBOX_KEY) {
      return `${INBOX_API.replace(/\/$/, '')}/api/inbox/avito-voice?voiceId=${encodeURIComponent(
        item.voiceId
      )}&key=${encodeURIComponent(INBOX_KEY)}`;
    }
    if (item.mediaFileId && INBOX_API && INBOX_KEY) {
      return `${INBOX_API.replace(/\/$/, '')}/api/inbox/tg-file?fileId=${encodeURIComponent(
        item.mediaFileId
      )}&key=${encodeURIComponent(INBOX_KEY)}`;
    }
    return item.mediaUrl || '';
  }

  function messageBodyHtml(item, eager) {
    const text = String(item.text || '').trim();
    const placeholder = !text || text === '[сообщение без текста]';
    const src = mediaSrc(item);
    let html = '';
    if (item.mediaKind === 'image' && src) {
      html += `<button type="button" class="inbox-photo-btn" data-photo="${escapeHtml(src)}"><img class="inbox-msg-photo" src="${escapeHtml(
        src
      )}" alt="Фото" loading="${eager ? 'eager' : 'lazy'}" decoding="async" /></button>`;
    } else if (item.mediaKind === 'voice' && src) {
      html += `<audio class="inbox-msg-voice" controls preload="none" src="${escapeHtml(src)}"></audio>`;
    } else if (item.mediaKind === 'image') {
      html += `<div class="inbox-msg-text">Фото</div>`;
    } else if (item.mediaKind === 'voice') {
      html += `<div class="inbox-msg-text">Голосовое сообщение</div>`;
    }
    if (!placeholder) html += `<div class="inbox-msg-text">${escapeHtml(text)}</div>`;
    if (!html) html = `<div class="inbox-msg-text">${escapeHtml(text || '[сообщение без текста]')}</div>`;
    return html;
  }

  function openInboxPhoto(src) {
    let view = document.getElementById('inboxPhotoView');
    if (!view) {
      view = document.createElement('div');
      view.id = 'inboxPhotoView';
      view.className = 'inbox-photo-view hidden';
      view.innerHTML = '<img alt="Фото" />';
      view.addEventListener('click', () => view.classList.add('hidden'));
      view.querySelector('img').addEventListener('click', (e) => e.stopPropagation());
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') view.classList.add('hidden');
      });
      document.body.appendChild(view);
    }
    view.querySelector('img').src = src;
    view.classList.remove('hidden');
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-photo]');
    if (!btn) return;
    e.preventDefault();
    const src = btn.getAttribute('data-photo');
    if (src) openInboxPhoto(src);
  });

  function sameBurst(prev, next) {
    if (!prev || !next || prev.kind !== next.kind) return false;
    if (dayKey(prev.createdAt) !== dayKey(next.createdAt)) return false;
    if (prev.author !== next.author) return false;
    if (prev.kind === 'note') return true;
    return prev.direction === next.direction;
  }

  function renderMessagesHtml(timeline, chat) {
    if (!timeline.length) {
      return '<div class="inbox-empty-list">Сообщений пока нет</div>';
    }
    const groups = [];
    timeline.forEach((item) => {
      const current = groups[groups.length - 1];
      const prev = current?.items[current.items.length - 1];
      if (prev && sameBurst(prev, item)) current.items.push(item);
      else groups.push({ items: [item] });
    });
    const photo = buyerAvatarSrc(chat);
    let lastDay = '';
    return groups
      .map((group) => {
        const first = group.items[0];
        const day = dayKey(first.createdAt);
        let dayHtml = '';
        if (day && day !== lastDay) {
          lastDay = day;
          dayHtml = `<div class="inbox-day">${escapeHtml(formatDayLabel(first.createdAt))}</div>`;
        }
        const parts = group.items
          .map((item) => {
            const body =
              item.kind === 'note'
                ? `<div class="inbox-msg-text">${escapeHtml(item.text)}</div>`
                : messageBodyHtml(item);
            return `<div class="inbox-msg-part">${body}</div>`;
          })
          .join('');
        if (first.kind === 'note') {
          return `${dayHtml}<div class="inbox-msg note">
            ${avatarBox('inbox-msg-avatar', first.author, '')}
            <div class="inbox-msg-card">
              <div class="inbox-msg-head">
                <strong>${escapeHtml(first.author)} · комментарий</strong>
                <time>${escapeHtml(formatClock(first.createdAt))}</time>
              </div>
              ${parts}
            </div>
          </div>`;
        }
        const side = first.direction === 'out' ? 'out' : 'in';
        return `${dayHtml}<div class="inbox-msg ${side}">
          ${avatarBox('inbox-msg-avatar', first.author, side === 'in' ? photo : '')}
          <div class="inbox-msg-card">
            <div class="inbox-msg-head">
              <strong>${escapeHtml(first.author)}</strong>
              <time>${escapeHtml(formatClock(first.createdAt))}</time>
            </div>
            ${parts}
          </div>
        </div>`;
      })
      .join('');
  }

  function renderThread() {
    const chat = selectedChat();
    syncMobilePane();
    renderInfo(chat);
    if (!chat) {
      els.thread?.classList.add('hidden');
      els.empty?.classList.remove('hidden');
      return;
    }
    els.empty?.classList.add('hidden');
    els.thread?.classList.remove('hidden');

    const m = me();
    const handoff = myHandoff(chat);
    const isOwner = chat.status === 'assigned' && idsEqual(chat.assigneeId, m.id);
    const isMateHere = isMate(chat, m.id);
    const isMine = isOwner || isMateHere;
    const isOpen = chat.status === 'open';
    const isClosed = chat.status === 'closed';
    const isAdmin = m.role === 'admin';
    const isAssigned = chat.status === 'assigned';
    const help = helpForMe(chat);
    const canWrite = !handoff && !help && (isMine || (isAdmin && isAssigned));
    const canClaim = !handoff && !help && (isOpen || isClosed);
    const canManage = isOwner || (isAdmin && isAssigned);
    const buyerName = chat.buyerName || 'Покупатель';
    const mUrl = messengerUrl(chat);
    const channelBits = [channelName(chat)];
    if (chat.itemTitle) channelBits.push(chat.itemTitle);
    if (chat.itemPrice) channelBits.push(chat.itemPrice);
    const mateNames = Object.values(chat.mates || {})
      .map((mate) => mate?.name)
      .filter(Boolean);
    if (isMateHere && chat.assigneeName) channelBits.push(`ведёт ${chat.assigneeName}`);
    if (mateNames.length) channelBits.push(mateNames.join(', '));

    if (els.meta) {
      els.meta.innerHTML = `
        <div class="inbox-meta-row">
          ${avatarBox('inbox-meta-avatar', buyerName, buyerAvatarSrc(chat))}
          <div class="inbox-meta-text">
            <div class="inbox-meta-title">${
              mUrl
                ? `<a href="${escapeHtml(mUrl)}" target="_blank" rel="noopener">${escapeHtml(buyerName)}</a>`
                : escapeHtml(buyerName)
            }</div>
            <div class="inbox-meta-sub">${escapeHtml(channelBits.join(' · '))}<span class="inbox-status is-${chatBadges(chat).status}">${escapeHtml(chatBadges(chat).statusText)}</span></div>
          </div>
        </div>`;
    }

    els.claimBar?.classList.toggle('hidden', !(canClaim || handoff || help));
    if (els.btnClaim) {
      els.btnClaim.textContent = handoff || help ? 'Принять' : isClosed ? 'Взять в «Мои»' : 'Принять диалог';
    }
    els.btnDecline?.classList.toggle('hidden', !handoff);
    if (els.claimHint) {
      if (handoff) {
        const kind = handoff.type === 'transfer' ? 'Передал диалог' : 'Пригласил в диалог';
        const comment = handoff.comment ? `\n${handoff.comment}` : '';
        els.claimHint.textContent = `${kind}: ${handoff.fromName || 'менеджер'}${comment}`;
        els.claimHint.classList.remove('hidden');
      } else if (help) {
        els.claimHint.textContent = `Нет ответа 30 минут. Ведёт ${chat.assigneeName || 'менеджер'}. Можно подключиться.`;
        els.claimHint.classList.remove('hidden');
      } else if (isClosed) {
        const who = chat.closedByName || chat.assigneeName;
        els.claimHint.textContent = who
          ? `В архиве · закрыл: ${who}`
          : 'Диалог в архиве — можно вернуть в работу';
        els.claimHint.classList.remove('hidden');
      } else {
        els.claimHint.textContent = '';
        els.claimHint.classList.add('hidden');
      }
    }
    els.composer?.classList.toggle('hidden', !canWrite);
    els.btnPin?.classList.toggle('hidden', !isMine);
    if (els.btnPin) {
      const pinned = Boolean(pinStamp(chat));
      els.btnPin.classList.toggle('is-on', pinned);
      els.btnPin.title = pinned ? 'Открепить' : 'Закрепить';
      els.btnPin.setAttribute('aria-label', els.btnPin.title);
    }
    els.btnInvite?.classList.toggle('hidden', !isMine || Boolean(handoff));
    els.btnTransfer?.classList.toggle('hidden', !canManage || Boolean(handoff));
    els.btnRelease?.classList.toggle('hidden', !canManage);
    els.btnClose?.classList.toggle('hidden', !canManage);
    els.btnRead?.classList.toggle('hidden', !(canWrite || isClosed || handoff));

    if (canWrite) {
      const replyTab = els.modeTabs?.querySelector('[data-mode="reply"]');
      if (replyTab) replyTab.classList.remove('hidden');
      if (state.composeMode !== 'reply' && state.composeMode !== 'note') {
        state.composeMode = 'reply';
      }
      syncComposeMode();
    } else if (isOpen) {
      state.composeMode = 'reply';
    }

    requestBuyerAvatar(chat);
    paintMessages(chat, { stick: !els.messages?.dataset.ready });
  }

  function absorbOutbox(chatId) {
    const bag = state.outbox[chatId];
    if (!bag || !bag.length) return;
    const sent = new Set(
      Object.values(state.messages || {})
        .filter((msg) => messageDirection(msg) === 'out')
        .map((msg) => String(msg.text || '').trim())
    );
    state.outbox[chatId] = bag.filter((item) => item.status === 'failed' || !sent.has(String(item.text || '').trim()));
  }

  function feedEntries(chat) {
    const timeline = buildTimeline(chat);
    const entries = [];
    if (state.messagesHasMore && state.messagesChatId === chat.id) {
      entries.push({ key: 'history', kind: 'history' });
    }
    if (!timeline.length) {
      entries.push({ key: 'empty', kind: 'empty' });
      return entries;
    }
    let lastDay = '';
    let prev = null;
    timeline.forEach((item, index) => {
      const day = dayKey(item.createdAt);
      if (day && day !== lastDay) {
        lastDay = day;
        entries.push({ key: `day:${day}`, kind: 'day', label: formatDayLabel(item.createdAt) });
      }
      entries.push({
        key: item.id || `t:${index}:${item.createdAt}`,
        kind: 'msg',
        item,
        cont: Boolean(sameBurst(prev, item)),
        eager: index >= timeline.length - 3
      });
      prev = item;
    });
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (entry.kind !== 'msg') continue;
      const next = entries[i + 1];
      entry.tail = !(next && next.kind === 'msg' && next.cont);
    }
    return entries;
  }

  function fillFeedNode(node, entry, chat) {
    if (entry.kind === 'day') {
      node.className = 'inbox-day';
      node.textContent = entry.label || '';
      return;
    }
    if (entry.kind === 'history') {
      node.className = 'inbox-history';
      node.type = 'button';
      node.textContent = state.messagesLoading ? 'Загрузка ранних сообщений…' : 'Ранние сообщения';
      return;
    }
    if (entry.kind === 'empty') {
      node.className = 'inbox-empty-list';
      node.textContent = 'Сообщений пока нет';
      return;
    }
    const item = entry.item;
    const side = item.kind === 'note' ? 'note' : item.direction === 'out' ? 'out' : 'in';
    node.className = `inbox-msg ${side}${entry.cont ? ' is-cont' : ''}${entry.tail ? ' is-tail' : ''}${
      item.status === 'sending' ? ' is-sending' : ''
    }${item.status === 'failed' ? ' is-failed' : ''}`;
    const photo = side === 'in' ? buyerAvatarSrc(chat) : '';
    const head = item.kind === 'note' ? `${item.author} · комментарий` : item.author;
    const status =
      item.status === 'sending' ? 'отправляется' : item.status === 'failed' ? 'не ушло' : '';
    const body = item.kind === 'note'
      ? `<div class="inbox-msg-text">${escapeHtml(item.text)}</div>`
      : messageBodyHtml(item, entry.eager);
    node.innerHTML = `
      ${avatarBox('inbox-msg-avatar', item.author, photo)}
      <div class="inbox-msg-card">
        <div class="inbox-msg-head">
          <strong>${escapeHtml(head)}</strong>
          <time>${escapeHtml(formatClock(item.createdAt))}</time>
        </div>
        ${body}
        ${status ? `<div class="inbox-msg-status">${status}</div>` : ''}
      </div>`;
  }

  function entrySig(entry) {
    if (entry.kind === 'day') return entry.label || '';
    if (entry.kind === 'history') return state.messagesLoading ? 'loading' : 'more';
    if (entry.kind === 'empty') return 'empty';
    const item = entry.item;
    return [
      item.text,
      item.status || '',
      item.mediaKind || '',
      item.mediaUrl || '',
      item.mediaFileId || '',
      item.voiceId || '',
      entry.cont ? '1' : '0',
      entry.tail ? '1' : '0',
      formatClock(item.createdAt)
    ].join('|');
  }

  function paintMessages(chat, opts) {
    const box = els.messages;
    if (!chat || !box) return;
    opts = opts || {};
    absorbOutbox(chat.id);
    const entries = feedEntries(chat);
    const sig = entries.map((entry) => `${entry.key}:${entrySig(entry)}`).join('~');
    if (!opts.force && !opts.reset && state.feedSig === sig && state.timelineChatId === chat.id) return;
    const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 140;
    const prevHeight = box.scrollHeight;
    const prevTop = box.scrollTop;
    const have = new Map();
    [...box.children].forEach((node) => {
      if (node.dataset.key) have.set(node.dataset.key, node);
    });
    const keep = new Set();
    let cursor = box.firstChild;
    entries.forEach((entry) => {
      keep.add(entry.key);
      const piece = entrySig(entry);
      let node = have.get(entry.key);
      if (!node || node.dataset.sig !== piece) {
        if (!node) {
          node = document.createElement(entry.kind === 'history' ? 'button' : 'div');
          node.dataset.key = entry.key;
        }
        fillFeedNode(node, entry, chat);
        node.dataset.sig = piece;
      }
      if (node !== cursor) box.insertBefore(node, cursor);
      cursor = node.nextSibling;
    });
    [...box.children].forEach((node) => {
      if (node.dataset.key && !keep.has(node.dataset.key)) node.remove();
    });
    state.feedSig = sig;
    state.timelineChatId = chat.id;
    if (opts.prepend) {
      box.scrollTop = prevTop + (box.scrollHeight - prevHeight);
    } else if (opts.reset || opts.stick || nearBottom || !box.dataset.ready) {
      box.scrollTop = box.scrollHeight;
      box.dataset.ready = '1';
    }
    if (state.animateNextThread === chat.id && entries.length) {
      box.classList.remove('is-enter');
      void box.offsetWidth;
      box.classList.add('is-enter');
      state.animateNextThread = '';
    }
  }

  async function loadOlderMessages() {
    const chatId = state.messagesChatId;
    if (!chatId || !state.messagesHasMore || state.messagesLoading || !state.messagesOldest) return;
    if (!firebase?.database) return;
    state.messagesLoading = true;
    paintMessages(selectedChat(), { force: true });
    try {
      const snap = await firebase
        .database()
        .ref(`inboxMessages/${chatId}`)
        .orderByKey()
        .endAt(state.messagesOldest)
        .limitToLast(MESSAGE_PAGE + 1)
        .once('value');
      if (state.messagesChatId !== chatId) return;
      const val = snap.val() || {};
      const older = Object.keys(val).sort().filter((key) => key < state.messagesOldest);
      older.forEach((key) => {
        state.messages[key] = val[key];
      });
      if (older.length) state.messagesOldest = older[0];
      state.messagesHasMore = older.length >= MESSAGE_PAGE;
    } catch (_) {
      state.messagesHasMore = false;
    } finally {
      state.messagesLoading = false;
      if (state.messagesChatId === chatId) paintMessages(selectedChat(), { prepend: true, force: true });
    }
  }

  function draftBucket(id) {
    if (!state.drafts[id]) state.drafts[id] = { reply: '', note: '', image: null };
    return state.drafts[id];
  }

  function rememberDraft() {
    const id = state.selectedId;
    if (!id) return;
    const bucket = draftBucket(id);
    const mode = state.composeMode === 'note' ? 'note' : 'reply';
    if (els.composeText) bucket[mode] = els.composeText.value;
    bucket.image = state.composeImage;
    if (!bucket.reply && !bucket.note && !bucket.image) delete state.drafts[id];
  }

  function applyDraft(id) {
    const bucket = state.drafts[id];
    const mode = state.composeMode === 'note' ? 'note' : 'reply';
    if (els.composeText) {
      els.composeText.value = bucket?.[mode] || '';
      autoGrowCompose();
    }
    state.composeImage = bucket?.image || null;
    renderComposeImage();
    hideSuggest();
  }

  function selectChat(id) {
    if (id === state.selectedId) return;
    rememberDraft();
    closeEmoji();
    state.selectedId = id;
    state.timelineSig = '';
    state.feedSig = '';
    state.animateNextThread = id;
    closeHandoff();
    closeTagMenu();
    state.selectedGame = null;
    state.accountHits = [];
    state.gameHits = [];
    if (els.accountSearch) els.accountSearch.value = '';
    hideGameDropdown();
    if (els.messages) {
      els.messages.innerHTML = '';
      delete els.messages.dataset.ready;
    }
    els.shell?.classList.remove('info-open');
    syncUrlWithChat(id);
    renderList();
    listenMessages(id);
    listenNotes(id);
    renderThread();
    applyDraft(id);
    maybeAutofillGameFromChat(selectedChat());
  }

  function closeChatPane() {
    rememberDraft();
    closeEmoji();
    state.selectedId = null;
    if (els.composeText) {
      els.composeText.value = '';
      autoGrowCompose();
    }
    state.composeImage = null;
    renderComposeImage();
    hideSuggest();
    state.timelineSig = '';
    state.feedSig = '';
    syncUrlWithChat(null);
    els.shell?.classList.remove('info-open');
    if (state.unsubMessages) {
      try {
        state.unsubMessages();
      } catch (_) {}
      state.unsubMessages = null;
    }
    if (state.unsubNotes) {
      try {
        state.unsubNotes();
      } catch (_) {}
      state.unsubNotes = null;
    }
    state.messages = {};
    state.notes = {};
    renderList();
    renderThread();
  }

  async function refreshChatMedia(chatId) {
    const chat = state.chats[chatId];
    if (!chatId || !chat || chat.channel === 'telegram' || state.mediaTried[chatId]) return;
    const needs = Object.values(state.messages || {}).some((msg) => {
      const text = String(msg?.text || '');
      return text === '[сообщение без текста]' || msg?.mediaKind === 'voice' || msg?.mediaKind === 'image';
    });
    if (!needs) return;
    state.mediaTried[chatId] = true;
    try {
      await api('/api/inbox/refresh-media', { chatId });
    } catch (_) {}
  }

  function listenMessages(chatId) {
    if (state.unsubMessages) {
      try {
        state.unsubMessages();
      } catch (_) {}
      state.unsubMessages = null;
    }
    state.messages = {};
    state.messagesHasMore = false;
    state.messagesOldest = '';
    state.messagesChatId = chatId || '';
    state.messagesLoading = false;
    if (!chatId || !firebase?.database) return;
    const query = firebase.database().ref(`inboxMessages/${chatId}`).orderByKey().limitToLast(MESSAGE_PAGE);
    let primed = false;
    const onAdd = (snap) => {
      if (state.messagesChatId !== chatId) return;
      const isNew = !state.messages[snap.key];
      state.messages[snap.key] = snap.val() || {};
      if (!state.messagesOldest || String(snap.key) < state.messagesOldest) state.messagesOldest = String(snap.key);
      if (!primed || !isNew) return;
      paintMessages(selectedChat(), { stick: true, force: true });
    };
    const onChange = (snap) => {
      if (state.messagesChatId !== chatId) return;
      state.messages[snap.key] = snap.val() || {};
      paintMessages(selectedChat(), { force: true });
    };
    query.on('child_added', onAdd);
    query.on('child_changed', onChange);
    query.once('value').then((snap) => {
      if (state.messagesChatId !== chatId) return;
      const count = typeof snap.numChildren === 'function' ? snap.numChildren() : 0;
      state.messagesHasMore = count >= MESSAGE_PAGE;
      primed = true;
      paintMessages(selectedChat(), { stick: true, reset: true, force: true });
      refreshChatMedia(chatId);
    }).catch(() => {});
    state.unsubMessages = () => {
      query.off('child_added', onAdd);
      query.off('child_changed', onChange);
      state.messagesChatId = '';
    };
  }

  function listenNotes(chatId) {
    if (state.unsubNotes) {
      try {
        state.unsubNotes();
      } catch (_) {}
      state.unsubNotes = null;
    }
    state.notes = {};
    if (!chatId || !firebase?.database) return;
    const ref = firebase.database().ref(`inboxNotes/${chatId}`);
    const handler = (snap) => {
      state.notes = snap.val() || {};
      const chat = selectedChat();
      if (chat) paintMessages(chat, { stick: true, force: true });
    };
    ref.on('value', handler);
    state.unsubNotes = () => ref.off('value', handler);
  }

  async function addInternalNote(text) {
    if (!text || !state.selectedId) return;
    if (!firebase?.database) {
      toast('Firebase не подключен', 'error');
      return;
    }
    const m = me();
    await firebase.database().ref(`inboxNotes/${state.selectedId}`).push({
      text,
      authorId: m.id,
      authorName: m.name,
      createdAt: new Date().toISOString(),
      internal: true
    });
    toast('Комментарий сохранён', 'success');
  }

  function normalizeSnippet(text) {
    return String(text || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 800);
  }

  function snippetKey(text) {
    const norm = normalizeSnippet(text).toLowerCase();
    let h = 2166136261;
    for (let i = 0; i < norm.length; i++) {
      h ^= norm.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `s_${(h >>> 0).toString(36)}_${norm.length}`;
  }

  function rememberSnippet(map, text, add) {
    const norm = normalizeSnippet(text);
    if (norm.length < 2 || norm.length > 220) return;
    if (/логин psn|пароль psn|код аутентификации|инструкция по активации/i.test(norm)) return;
    if (norm === '[сообщение без текста]') return;
    const key = snippetKey(norm);
    const prev = map[key];
    const count = (Number(prev?.count) || 0) + add;
    map[key] = { text: preferPhraseText(prev?.text, norm), count };
  }

  function preferPhraseText(current, next) {
    if (!current) return next;
    if (!next) return current;
    const cap = (value) => /^[A-ZА-ЯЁ]/.test(value);
    if (cap(next) && !cap(current)) return next;
    return current.length >= next.length ? current : next;
  }

  function allSnippets() {
    const map = {};
    const put = (text, count) => {
      const norm = normalizeSnippet(text);
      if (!norm) return;
      const key = snippetKey(norm);
      const prev = map[key];
      map[key] = {
        text: preferPhraseText(prev?.text, norm),
        count: Math.max(Number(prev?.count) || 0, Number(count) || 0)
      };
    };
    Object.values(state.localSnippets || {}).forEach((s) => {
      if (s?.text) put(s.text, s.count);
    });
    Object.values(state.snippets || {}).forEach((s) => {
      if (s?.text) put(s.text, s.count);
    });
    return Object.values(map);
  }

  function harvestOutboundSnippets(messages) {
    Object.values(messages || {}).forEach((msg) => {
      if (messageDirection(msg) !== 'out' || msg.internal) return;
      rememberSnippet(state.localSnippets, msg.text, 1);
    });
  }

  async function harvestAllSnippets() {
    if (state.snippetsReady || !firebase?.database) return;
    state.snippetsReady = true;
    try {
      const all = (await firebase.database().ref('inboxMessages').once('value')).val() || {};
      Object.values(all).forEach((msgs) => harvestOutboundSnippets(msgs));
      updateSuggestFromInput();
    } catch (_) {}
  }

  function listenSnippets() {
    if (state.unsubSnippets) {
      try {
        state.unsubSnippets();
      } catch (_) {}
      state.unsubSnippets = null;
    }
    if (!firebase?.database) return;
    const ref = firebase.database().ref('inboxSnippets');
    const handler = (snap) => {
      state.snippets = snap.val() || {};
      updateSuggestFromInput();
    };
    ref.on('value', handler);
    state.unsubSnippets = () => ref.off('value', handler);
  }

  async function bumpSnippet(text) {
    const norm = normalizeSnippet(text);
    if (norm.length < 2) return;
    const key = snippetKey(norm);
    if (!state.localSnippets[key]) state.localSnippets[key] = { text: norm, count: 0 };
    state.localSnippets[key].count += 1;
    if (!firebase?.database) return;
    try {
      const ref = firebase.database().ref(`inboxSnippets/${key}`);
      await ref.transaction((cur) => {
        if (!cur) {
          return { text: norm, count: 1, updatedAt: new Date().toISOString() };
        }
        return {
          text: cur.text || norm,
          count: (Number(cur.count) || 0) + 1,
          updatedAt: new Date().toISOString()
        };
      });
    } catch (_) {}
  }

  function filterSuggestHits(query) {
    const q = normalizeSnippet(query).toLowerCase();
    if (q.length < 2 || state.composeMode === 'note') return [];
    const starts = [];
    allSnippets().forEach((s) => {
      const t = String(s.text || '');
      const low = t.toLowerCase();
      if (low === q) return;
      if (low.startsWith(q)) starts.push(s);
    });
    const sortFn = (a, b) =>
      (Number(b.count) || 0) - (Number(a.count) || 0) ||
      String(a.text).length - String(b.text).length;
    return starts.sort(sortFn).slice(0, 5).reverse();
  }

  function hideSuggest() {
    state.suggestHits = [];
    state.suggestIndex = -1;
    if (els.suggest) {
      els.suggest.classList.add('hidden');
      els.suggest.innerHTML = '';
    }
  }

  function renderSuggest() {
    if (!els.suggest) return;
    const hits = state.suggestHits || [];
    if (!hits.length) {
      hideSuggest();
      return;
    }
    els.suggest.classList.remove('hidden');
    els.suggest.innerHTML = hits
      .map((item, idx) => {
        const active = idx === state.suggestIndex ? ' active' : '';
        return `<button type="button" class="inbox-suggest-item${active}" data-suggest-idx="${idx}" role="option">
          <span class="inbox-suggest-count">${escapeHtml(String(item.count || 1))}</span>
          <span class="inbox-suggest-text">${escapeHtml(item.text)}</span>
        </button>`;
      })
      .join('');
  }

  function updateSuggestFromInput() {
    if (state.composeMode === 'note') {
      hideSuggest();
      return;
    }
    const q = els.composeText?.value || '';
    state.suggestHits = filterSuggestHits(q);
    state.suggestIndex = -1;
    renderSuggest();
  }

  function applySuggest(idx) {
    const item = state.suggestHits[idx];
    if (!item || !els.composeText) return;
    els.composeText.value = item.text;
    hideSuggest();
    rememberDraft();
    autoGrowCompose();
    els.composeText.focus();
    const len = els.composeText.value.length;
    els.composeText.setSelectionRange(len, len);
  }

  function clearComposeImage() {
    if (state.composeImage?.url) URL.revokeObjectURL(state.composeImage.url);
    if (state.selectedId && state.drafts[state.selectedId]?.image === state.composeImage) {
      state.drafts[state.selectedId].image = null;
    }
    state.composeImage = null;
    if (els.photoInput) els.photoInput.value = '';
    renderComposeImage();
  }

  function renderComposeImage() {
    if (!els.photoPreview) return;
    const image = state.composeMode === 'note' ? null : state.composeImage;
    if (!image) {
      els.photoPreview.classList.add('hidden');
      els.photoPreview.innerHTML = '';
      return;
    }
    els.photoPreview.classList.remove('hidden');
    els.photoPreview.innerHTML = `<img src="${image.url}" alt="" /><button type="button" class="inbox-photo-remove" data-remove-photo>Убрать</button>`;
  }

  function setComposeImage(file) {
    if (state.composeMode === 'note') {
      toast('Фото уходит клиенту из вкладки «Чат»', 'warning');
      return;
    }
    if (!file || !String(file.type || '').startsWith('image/')) {
      toast('Нужен файл фото', 'warning');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast('Фото больше 8 МБ', 'warning');
      return;
    }
    clearComposeImage();
    state.composeImage = { file, url: URL.createObjectURL(file) };
    if (state.selectedId) draftBucket(state.selectedId).image = state.composeImage;
    renderComposeImage();
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
      reader.onerror = () => reject(reader.error || new Error('Не прочитал фото'));
      reader.readAsDataURL(file);
    });
  }

  function canvasBlob(canvas, type, quality) {
    return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  }

  async function shrinkForUpload(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Браузер не открыл это фото. Сохрани его как JPEG'));
        el.src = url;
      });
      let edge = 1600;
      let quality = 0.82;
      let blob = null;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const srcW = img.naturalWidth || img.width || 1;
        const srcH = img.naturalHeight || img.height || 1;
        const scale = Math.min(1, edge / Math.max(srcW, srcH));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(srcW * scale));
        canvas.height = Math.max(1, Math.round(srcH * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        blob = await canvasBlob(canvas, 'image/jpeg', quality);
        if (blob && blob.size <= 520000) break;
        edge = Math.round(edge * 0.75);
        quality = Math.max(0.5, quality - 0.12);
      }
      if (!blob || blob.size > 700000) throw new Error('Фото слишком большое даже после сжатия');
      return blob;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function ensureMine(chatId) {
    const id = chatId || state.selectedId;
    const chat = state.chats[id];
    const m = me();
    if (!id) throw new Error('Диалог не выбран');
    if (chat?.status === 'assigned' && (idsEqual(chat.assigneeId, m.id) || isMate(chat, m.id) || m.role === 'admin')) return;
    throw new Error('Сначала примите диалог');
  }

  async function composeSubmit() {
    const text = String(els.composeText?.value || '').trim();
    const image = state.composeImage?.file || null;
    if (!text && !image) return;
    hideSuggest();
    closeEmoji();
    try {
      els.btnComposeSend.disabled = true;
      const pendingId = `local_${Date.now()}`;
      if (state.composeMode !== 'note' && text && state.selectedId) {
        if (!state.outbox[state.selectedId]) state.outbox[state.selectedId] = [];
        state.outbox[state.selectedId].push({
          id: pendingId,
          text,
          createdAt: new Date().toISOString(),
          status: 'sending'
        });
        paintMessages(selectedChat(), { stick: true, force: true });
      }
      if (state.composeMode === 'note') {
        if (image) {
          toast('Фото уходит клиенту из вкладки «Чат»', 'warning');
          return;
        }
        await addInternalNote(text);
      } else if (image) {
        ensureMine(state.selectedId);
        const m = me();
        const packed = await shrinkForUpload(image);
        const imageBase64 = await fileToBase64(packed);
        const result = await api('/api/inbox/reply-image', {
          chatId: state.selectedId,
          text,
          imageBase64,
          mime: 'image/jpeg',
          filename: 'photo.jpg',
          managerId: m.id,
          managerName: m.name,
          managerRole: m.role
        });
        if (text) bumpSnippet(text);
        clearComposeImage();
        state.timelineSig = '';
        renderThread();
        toast(result.textError ? 'Фото ушло, подпись нет' : 'Фото отправлено', result.textError ? 'warning' : 'success');
      } else {
        ensureMine(state.selectedId);
        const m = me();
        await api('/api/inbox/reply', {
          chatId: state.selectedId,
          text,
          managerId: m.id,
          managerName: m.name,
          managerRole: m.role
        });
        bumpSnippet(text);
        state.timelineSig = '';
        renderThread();
      }
      if (state.composeMode !== 'note' && state.selectedId) {
        saveChatPatch(state.selectedId, { awaitingReplySince: null, helpAt: null }).catch(() => {});
      }
      if (els.composeText && state.composeMode !== 'note') {
        els.composeText.value = '';
        autoGrowCompose();
      } else if (els.composeText && !image) {
        els.composeText.value = '';
        autoGrowCompose();
      }
    } catch (e) {
      const bag = state.outbox[state.selectedId] || [];
      bag.forEach((item) => {
        if (item.status === 'sending') item.status = 'failed';
      });
      paintMessages(selectedChat(), { force: true });
      const msg = String(e.message || 'Ошибка');
      toast(
        image && /404/.test(msg)
          ? 'Фото пока не уходит: сервер чатов на облаке ещё старый'
          : msg,
        'error'
      );
    } finally {
      if (els.btnComposeSend) els.btnComposeSend.disabled = false;
    }
  }

  const heardUnread = {};
  let inboxSoundReady = false;
  let inboxSounds = null;
  let inboxSoundUnlocked = false;
  const inboxSoundAt = { incoming: 0, mine: 0 };

  function encodeWav(samples, rate) {
    const n = samples.length;
    const buffer = new ArrayBuffer(44 + n * 2);
    const view = new DataView(buffer);
    const writeStr = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + n * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(44 + i * 2, (s < 0 ? s * 0x8000 : s * 0x7fff) | 0, true);
    }
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return `data:audio/wav;base64,${btoa(binary)}`;
  }

  function renderNotes(notes) {
    const rate = 22050;
    const end = notes.reduce((max, note) => Math.max(max, note.at + note.len), 0);
    const samples = new Float32Array(Math.ceil((end + 0.02) * rate));
    notes.forEach((note) => {
      const from = Math.floor(note.at * rate);
      const to = Math.min(samples.length, Math.floor((note.at + note.len) * rate));
      for (let i = from; i < to; i++) {
        const t = (i - from) / rate;
        const env = Math.min(1, t / 0.012) * Math.exp(-3.2 * (t / note.len));
        samples[i] += Math.sin((2 * Math.PI * note.freq * i) / rate) * note.gain * env;
      }
    });
    return encodeWav(samples, rate);
  }

  function renderLoop() {
    const rate = 22050;
    const samples = new Float32Array(rate);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = Math.sin((2 * Math.PI * 220 * i) / rate) * 0.05;
    }
    return encodeWav(samples, rate);
  }

  function inboxAudio(kind) {
    if (!inboxSounds) {
      const clip = (src, loop) => {
        const audio = new Audio(src);
        audio.preload = 'auto';
        audio.loop = Boolean(loop);
        audio.setAttribute('playsinline', '');
        return audio;
      };
      inboxSounds = {
        incoming: clip(
          renderNotes([
            { at: 0, len: 0.1, freq: 880, gain: 0.55 },
            { at: 0.14, len: 0.1, freq: 880, gain: 0.55 },
            { at: 0.28, len: 0.18, freq: 1174, gain: 0.5 }
          ])
        ),
        mine: clip(
          renderNotes([
            { at: 0, len: 0.16, freq: 523, gain: 0.45 },
            { at: 0.14, len: 0.28, freq: 659, gain: 0.5 }
          ])
        ),
        keep: clip(renderLoop(), true)
      };
      inboxSounds.keep.volume = 0.02;
    }
    return inboxSounds[kind];
  }

  function unlockInboxSound() {
    const keep = inboxAudio('keep');
    const incoming = inboxAudio('incoming');
    const mine = inboxAudio('mine');
    if (keep.paused) keep.play().catch(() => {});
    if (inboxSoundUnlocked) return;
    inboxSoundUnlocked = true;
    [incoming, mine].forEach((audio) => {
      audio.volume = 0.001;
      audio
        .play()
        .then(() => {
          if (audio.volume > 0.01) return;
          audio.pause();
          audio.currentTime = 0;
          audio.volume = 1;
        })
        .catch(() => {
          audio.volume = 1;
          inboxSoundUnlocked = false;
        });
    });
  }

  function playInboxSound(kind) {
    const nowMs = Date.now();
    if (nowMs - (inboxSoundAt[kind] || 0) < 1200) return;
    const audio = inboxAudio(kind);
    if (!audio) return;
    const keep = inboxAudio('keep');
    if (keep.paused) keep.play().catch(() => {});
    inboxSoundAt[kind] = nowMs;
    audio.volume = 1;
    try {
      audio.currentTime = 0;
    } catch (_) {}
    audio.play().catch(() => {});
  }

  function inboxSoundKind(chat) {
    const id = me().id;
    if (chat.status === 'assigned' && inMyChats(chat, id) && !myHandoff(chat)) return 'mine';
    if (chat.status === 'open' || myHandoff(chat) || helpForMe(chat)) return 'incoming';
    return '';
  }

  function trackInboxChat(key, value, isNew) {
    const chat = { ...(value || {}), id: key };
    const unread = Number(chat.unread) || 0;
    const prev = heardUnread[key];
    heardUnread[key] = unread;
    state.chats[key] = chat;
    if (!inboxSoundReady || chat.lastDirection === 'out') return;
    const grew = isNew ? unread > 0 : unread > (Number(prev) || 0);
    if (!grew) return;
    const kind = inboxSoundKind(chat);
    if (kind) playInboxSound(kind);
  }

  function listenChats() {
    if (!firebase?.database) {
      toast('Firebase не подключен', 'error');
      return;
    }
    const unlock = () => unlockInboxSound();
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) unlockInboxSound();
    });
    let timer = null;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        renderList();
        if (state.selectedId && !state.chats[state.selectedId]) {
          state.selectedId = null;
          renderThread();
        } else if (state.selectedId) {
          renderThread();
        }
      }, 50);
    };
    const ref = firebase.database().ref('inboxChats');
    ref.on('child_added', (snap) => {
      trackInboxChat(snap.key, snap.val(), true);
      flushPaidTag(snap.key);
      tryOpenPendingChat();
      schedule();
    });
    ref.on('child_changed', (snap) => {
      trackInboxChat(snap.key, snap.val(), false);
      flushPaidTag(snap.key);
      schedule();
    });
    ref.on('child_removed', (snap) => {
      delete heardUnread[snap.key];
      delete state.chats[snap.key];
      schedule();
    });
    ref.once('value', () => {
      inboxSoundReady = true;
    });
    setInterval(() => {
      scanUnanswered().catch(() => {});
      renderList();
    }, 30000);
    setTimeout(() => {
      scanUnanswered().catch(() => {});
    }, 4000);
    watchPaidDeals();
  }

  els.tabs?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (!btn) return;
    state.tab = btn.dataset.tab;
    els.tabs.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b === btn));
    renderList();
  });

  let searchTimer = null;
  els.search?.addEventListener('input', () => {
    const value = els.search.value || '';
    clearTimeout(searchTimer);
    const run = () => {
      state.query = value;
      renderList();
    };
    if (!value.trim()) run();
    else searchTimer = setTimeout(run, 140);
  });

  els.back?.addEventListener('click', () => {
    if (els.shell?.classList.contains('info-open')) {
      els.shell.classList.remove('info-open');
      return;
    }
    closeChatPane();
  });

  els.toggleInfo?.addEventListener('click', () => {
    els.shell?.classList.toggle('info-open');
  });

  els.messages?.addEventListener('scroll', () => {
    const box = els.messages;
    if (!box || box.scrollTop >= 72) return;
    const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 140;
    if (!nearBottom) loadOlderMessages();
  }, { passive: true });
  els.messages?.addEventListener('click', (e) => {
    if (e.target.closest?.('[data-key="history"]')) {
      e.preventDefault();
      loadOlderMessages();
    }
  });

  els.list?.addEventListener('click', (e) => {
    const pin = e.target.closest('[data-pin]');
    if (pin) {
      e.preventDefault();
      e.stopPropagation();
      togglePin(pin.dataset.pin);
      return;
    }
    const btn = e.target.closest('[data-id]');
    if (!btn) return;
    selectChat(btn.dataset.id);
  });

  async function togglePin(chatId) {
    try {
      const chat = state.chats[chatId];
      const m = me();
      if (!chat || chat.status !== 'assigned' || !inMyChats(chat, m.id)) return;
      const key = managerKey(m.id);
      const on = Boolean(pinStamp(chat));
      const patch = { [`pins/${key}`]: on ? null : new Date().toISOString() };
      if (on && chat.pinnedAt && idsEqual(chat.assigneeId, m.id)) patch.pinnedAt = null;
      await saveChatPatch(chat.id, patch);
      renderList();
      if (state.selectedId === chat.id) renderThread();
    } catch (e) {
      toast(e.message || 'Не удалось закрепить', 'error');
    }
  }

  els.btnPin?.addEventListener('click', () => {
    const chat = selectedChat();
    if (chat?.id) togglePin(chat.id);
  });

  function closeHandoff() {
    els.handoff?.classList.add('hidden');
  }

  async function managerChoices(chat, type) {
    let workers = [];
    try {
      workers = JSON.parse(localStorage.getItem('workers') || '[]');
    } catch (_) {}
    if (!workers.length && firebase?.database) {
      const snap = await firebase.database().ref('workers').once('value');
      workers = Object.values(snap.val() || {});
    }
    const mine = me();
    const skip = new Set([managerKey(mine.id), managerKey(chat.assigneeId)]);
    if (type !== 'transfer') {
      Object.values(chat.mates || {}).forEach((mate) => skip.add(managerKey(mate?.id)));
    }
    return workers.filter((worker) => {
      if (!worker || worker.active === false) return false;
      const id = worker.id || worker.username;
      return id && !skip.has(managerKey(id));
    });
  }

  async function openHandoff(type) {
    const chat = selectedChat();
    if (!chat) return;
    const people = await managerChoices(chat, type);
    if (!people.length) {
      toast('Нет менеджера, которому можно отправить', 'warning');
      return;
    }
    state.handoffType = type;
    state.managerChoices = people;
    if (els.handoffTitle) {
      els.handoffTitle.textContent = type === 'transfer' ? 'Передать диалог' : 'Пригласить менеджера';
    }
    if (els.handoffManager) {
      els.handoffManager.innerHTML = people
        .map((worker) => {
          const id = worker.id || worker.username;
          return `<option value="${escapeHtml(String(id))}">${escapeHtml(worker.name || worker.username || String(id))}</option>`;
        })
        .join('');
    }
    if (els.handoffComment) els.handoffComment.value = '';
    els.handoff?.classList.remove('hidden');
    els.handoffComment?.focus();
  }

  async function acceptHandoff(chat, handoff) {
    const m = me();
    const key = managerKey(m.id);
    const now = new Date().toISOString();
    const patch = {
      [`handoffs/${key}`]: null,
      updatedAt: now
    };
    if (handoff.type === 'transfer') {
      patch.status = 'assigned';
      patch.assigneeId = m.id;
      patch.assigneeName = m.name || m.id;
      patch.claimedAt = now;
      patch.pinnedAt = null;
      patch.pins = null;
    } else {
      patch[`mates/${key}`] = { id: m.id, name: m.name || m.id, joinedAt: now };
    }
    await saveChatPatch(chat.id, patch);
    state.tab = 'mine';
    els.tabs?.querySelectorAll('[data-tab]').forEach((button) =>
      button.classList.toggle('active', button.dataset.tab === 'mine')
    );
    renderList();
    renderThread();
  }

  async function acceptHelp(chat) {
    const m = me();
    const now = new Date().toISOString();
    await saveChatPatch(chat.id, {
      [`mates/${managerKey(m.id)}`]: { id: m.id, name: m.name || m.id, joinedAt: now },
      helpAt: null,
      awaitingReplySince: now,
      updatedAt: now
    });
    state.tab = 'mine';
    els.tabs?.querySelectorAll('[data-tab]').forEach((button) =>
      button.classList.toggle('active', button.dataset.tab === 'mine')
    );
    renderList();
    renderThread();
  }

  async function scanUnanswered() {
    const now = Date.now();
    const wait = 30 * 60 * 1000;
    const jobs = [];
    chatList().forEach((chat) => {
      if (!chat?.id || chat.status !== 'assigned') return;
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
      if (Object.keys(patch).length) jobs.push([chat.id, patch]);
    });
    for (const [id, patch] of jobs) {
      try {
        await saveChatPatch(id, patch);
      } catch (_) {}
    }
  }

  els.btnInvite?.addEventListener('click', () => openHandoff('invite'));
  els.btnTransfer?.addEventListener('click', () => openHandoff('transfer'));
  els.handoffCancel?.addEventListener('click', closeHandoff);
  document.getElementById('inboxHandoffCancel')?.addEventListener('click', closeHandoff);
  els.handoffForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const chat = selectedChat();
      const m = me();
      const picked = (state.managerChoices || []).find((worker) =>
        idsEqual(worker.id || worker.username, els.handoffManager?.value)
      );
      if (!chat?.id || !picked) throw new Error('Выбери менеджера');
      const toId = picked.id || picked.username;
      const now = new Date().toISOString();
      await saveChatPatch(chat.id, {
        updatedAt: now,
        [`handoffs/${managerKey(toId)}`]: {
          type: state.handoffType === 'transfer' ? 'transfer' : 'invite',
          fromId: m.id,
          fromName: m.name || m.id,
          toId,
          toName: picked.name || picked.username || String(toId),
          comment: String(els.handoffComment?.value || '').trim(),
          createdAt: now
        }
      });
      closeHandoff();
      renderList();
      renderThread();
    } catch (error) {
      toast(error.message || 'Не удалось отправить', 'error');
    }
  });

  els.btnDecline?.addEventListener('click', async () => {
    try {
      const chat = selectedChat();
      if (!chat?.id || !myHandoff(chat)) return;
      await saveChatPatch(chat.id, { [`handoffs/${managerKey(me().id)}`]: null });
      renderList();
      renderThread();
    } catch (error) {
      toast(error.message || 'Не удалось отклонить', 'error');
    }
  });

  els.btnClaim?.addEventListener('click', async () => {
    try {
      els.btnClaim.disabled = true;
      const chat = selectedChat();
      const m = me();
      if (!chat?.id) throw new Error('Диалог не выбран');
      const pending = myHandoff(chat);
      if (pending) {
        await acceptHandoff(chat, pending);
        return;
      }
      if (helpForMe(chat)) {
        await acceptHelp(chat);
        return;
      }
      if (chat.status === 'assigned' && chat.assigneeId && !idsEqual(chat.assigneeId, m.id)) {
        throw new Error(`Уже принял: ${chat.assigneeName || chat.assigneeId}`);
      }
      const fromArchive = chat.status === 'closed';
      const now = new Date().toISOString();
      await saveChatPatch(chat.id, {
        status: 'assigned',
        assigneeId: m.id,
        assigneeName: m.name || m.id,
        claimedAt: now,
        updatedAt: now,
        closedAt: null,
        closedBy: null,
        closedByName: null,
        pinnedAt: null,
        pins: null,
        mates: null,
        handoffs: null,
        awaitingReplySince: chat.lastDirection === 'out' ? null : now,
        helpAt: null
      });
      state.tab = 'mine';
      els.tabs.querySelectorAll('[data-tab]').forEach((b) =>
        b.classList.toggle('active', b.dataset.tab === 'mine')
      );
      renderList();
      renderThread();
      if (fromArchive) toast('Вернули в «Мои»', 'success');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      if (els.btnClaim) els.btnClaim.disabled = false;
    }
  });

  els.btnRelease?.addEventListener('click', async () => {
    try {
      const chat = selectedChat();
      const m = me();
      if (!chat?.id) throw new Error('Диалог не выбран');
      const isOwner = chat.assigneeId === m.id;
      if (!isOwner && m.role !== 'admin') throw new Error('Можно вернуть только свой диалог');
      const now = new Date().toISOString();
      await saveChatPatch(chat.id, {
        status: 'open',
        assigneeId: null,
        assigneeName: null,
        claimedAt: null,
        pinnedAt: null,
        pins: null,
        mates: null,
        handoffs: null,
        awaitingReplySince: null,
        helpAt: null,
        updatedAt: now
      });
      state.tab = 'incoming';
      els.tabs.querySelectorAll('[data-tab]').forEach((b) =>
        b.classList.toggle('active', b.dataset.tab === 'incoming')
      );
      renderList();
      renderThread();
      toast('Вернули во входящие', 'success');
    } catch (e) {
      toast(e.message, 'error');
    }
  });

  function pickNeighborChatId(currentId) {
    const list = filtered();
    const idx = list.findIndex((c) => String(c.id) === String(currentId));
    if (idx === -1) return list[0]?.id || null;
    return list[idx + 1]?.id || list[idx - 1]?.id || null;
  }

  els.btnClose?.addEventListener('click', async () => {
    try {
      const currentId = state.selectedId;
      const nextId = pickNeighborChatId(currentId);
      const chat = selectedChat();
      const m = me();
      if (!chat?.id) throw new Error('Диалог не выбран');
      const isOwner = chat.assigneeId === m.id;
      if (!isOwner && m.role !== 'admin') throw new Error('Можно завершить только свой диалог');
      const now = new Date().toISOString();
      await saveChatPatch(chat.id, {
        status: 'closed',
        closedAt: now,
        closedBy: m.id,
        closedByName: m.name || m.id,
        pinnedAt: null,
        pins: null,
        mates: null,
        handoffs: null,
        awaitingReplySince: null,
        helpAt: null,
        updatedAt: now,
        unread: 0
      });
      if (nextId) selectChat(nextId);
      else closeChatPane();
    } catch (e) {
      toast(e.message, 'error');
    }
  });

  els.btnRead?.addEventListener('click', async () => {
    try {
      const chat = selectedChat();
      if (!chat?.id) throw new Error('Диалог не выбран');
      await saveChatPatch(chat.id, { unread: 0, updatedAt: new Date().toISOString() });
      renderList();
      toast('Прочитано', 'success');
    } catch (e) {
      toast(e.message, 'error');
    }
  });

  els.infoCopy?.addEventListener('click', async () => {
    const chat = selectedChat();
    const name = chat?.buyerName || '';
    if (!name) return;
    try {
      await navigator.clipboard.writeText(name);
      toast('Имя скопировано', 'success');
    } catch (_) {
      toast('Не удалось скопировать', 'error');
    }
  });

  els.infoCopyLink?.addEventListener('click', async () => {
    const chat = selectedChat();
    const link = chatDeepLink(chat?.id || state.selectedId);
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      toast('Ссылка на диалог скопирована', 'success');
    } catch (_) {
      toast('Не удалось скопировать', 'error');
    }
  });

  els.accountSearch?.addEventListener('focus', () => {
    const q = els.accountSearch.value || '';
    if (!state.selectedGame) runGameSuggest(q);
  });

  els.accountSearch?.addEventListener('input', () => {
    clearTimeout(state.accountSearchTimer);
    state.selectedGame = null;
    renderSelectedGameBar(null);
    state.accountHits = [];
    if (els.accountResults) {
      els.accountResults.classList.add('hidden');
      els.accountResults.innerHTML = '';
    }
    const q = els.accountSearch.value || '';
    state.accountSearchTimer = setTimeout(() => {
      if (q.trim().length < 1) {
        hideGameDropdown();
        return;
      }
      runGameSuggest(q);
    }, 180);
  });

  els.gameDropdown?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick-game]');
    if (!btn) return;
    selectGameForInbox(btn.dataset.pickGame);
  });

  els.selectedGame?.addEventListener('click', (e) => {
    if (!e.target.closest('[data-clear-game]')) return;
    state.selectedGame = null;
    state.accountHits = [];
    renderSelectedGameBar(null);
    if (els.accountSearch) {
      els.accountSearch.value = '';
      els.accountSearch.focus();
    }
    if (els.accountResults) {
      els.accountResults.classList.add('hidden');
      els.accountResults.innerHTML = '';
    }
    hideGameDropdown();
  });

  function onAccountPanelClick(e) {
    const cart = e.target.closest('[data-cart-slot]');
    if (cart) {
      e.preventDefault();
      e.stopPropagation();
      addInboxSlotToCart(cart);
      return;
    }
    const slot = e.target.closest('[data-slot-action]');
    if (slot) {
      e.preventDefault();
      handleInboxSlotClick(slot);
      return;
    }
    const linkBtn = e.target.closest('[data-link-account]');
    if (linkBtn) {
      linkAccountToChat(linkBtn.dataset.linkAccount);
      return;
    }
    const unlinkBtn = e.target.closest('[data-unlink-account]');
    if (unlinkBtn) {
      unlinkAccountFromChat(unlinkBtn.dataset.unlinkAccount);
    }
  }

  els.accountResults?.addEventListener('click', onAccountPanelClick);
  els.accountLinked?.addEventListener('click', onAccountPanelClick);

  document.addEventListener('click', (e) => {
    if (!els.accountSearchWrap?.contains(e.target)) hideGameDropdown();
  });

  els.modeTabs?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-mode]');
    if (!btn || btn.classList.contains('hidden') || btn.dataset.mode === state.composeMode) return;
    rememberDraft();
    state.composeMode = btn.dataset.mode;
    syncComposeMode();
    const bucket = state.selectedId ? state.drafts[state.selectedId] : null;
    if (els.composeText) {
      els.composeText.value = bucket?.[state.composeMode === 'note' ? 'note' : 'reply'] || '';
      autoGrowCompose();
    }
    renderComposeImage();
    hideSuggest();
    els.composeText?.focus();
  });
  els.btnComposeSend?.addEventListener('click', composeSubmit);
  els.attach?.addEventListener('click', () => els.photoInput?.click());
  els.photoInput?.addEventListener('change', () => {
    const file = els.photoInput.files?.[0];
    if (file) setComposeImage(file);
  });
  els.photoPreview?.addEventListener('click', (e) => {
    if (e.target.closest('[data-remove-photo]')) clearComposeImage();
  });
  els.composeText?.addEventListener('paste', (e) => {
    const file = [...(e.clipboardData?.files || [])].find((item) =>
      String(item.type || '').startsWith('image/')
    );
    if (!file) return;
    e.preventDefault();
    setComposeImage(file);
  });
  els.composeText?.addEventListener('input', () => {
    autoGrowCompose();
    rememberDraft();
    updateSuggestFromInput();
  });
  els.composeText?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && emojiOpen()) {
      e.preventDefault();
      closeEmoji();
      return;
    }
    const open = state.suggestHits.length > 0 && !els.suggest?.classList.contains('hidden');
    if (open && e.key === 'ArrowDown') {
      e.preventDefault();
      state.suggestIndex =
        state.suggestIndex < 0 ? 0 : (state.suggestIndex + 1) % state.suggestHits.length;
      renderSuggest();
      return;
    }
    if (open && e.key === 'ArrowUp') {
      e.preventDefault();
      state.suggestIndex =
        state.suggestIndex < 0
          ? state.suggestHits.length - 1
          : (state.suggestIndex - 1 + state.suggestHits.length) % state.suggestHits.length;
      renderSuggest();
      return;
    }
    if (open && e.key === 'Escape') {
      e.preventDefault();
      hideSuggest();
      return;
    }
    if (open && e.key === 'Tab' && state.suggestIndex >= 0) {
      e.preventDefault();
      applySuggest(state.suggestIndex);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      hideSuggest();
      composeSubmit();
    }
  });
  els.suggest?.addEventListener('mousedown', (e) => {
    const btn = e.target.closest('[data-suggest-idx]');
    if (!btn) return;
    e.preventDefault();
    applySuggest(Number(btn.dataset.suggestIdx));
  });
  document.addEventListener('click', (e) => {
    if (
      els.suggest &&
      !els.suggest.contains(e.target) &&
      e.target !== els.composeText &&
      !els.composeText?.contains(e.target)
    ) {
      hideSuggest();
    }
  });

  function emojiGroups() {
    return Array.isArray(window.INBOX_EMOJI) ? window.INBOX_EMOJI : [];
  }

  function emojiOpen() {
    return Boolean(els.emoji && !els.emoji.classList.contains('hidden'));
  }

  function closeEmoji() {
    els.emoji?.classList.add('hidden');
    els.emojiBtn?.classList.remove('is-on');
  }

  function allEmojiItems() {
    const items = [];
    emojiGroups().forEach((group) => {
      (group.items || []).forEach((item) => items.push(item));
    });
    return items;
  }

  function emojiItemsForView() {
    const items = allEmojiItems();
    const q = String(els.emojiSearch?.value || '').trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const title = String(item[1] || '').toLowerCase();
      const words = String(item[2] || '');
      return item[0].includes(q) || title.includes(q) || words.includes(q);
    });
  }

  function renderEmojiGrid() {
    if (!els.emojiGrid) return;
    const items = emojiItemsForView();
    if (!items.length) {
      els.emojiGrid.innerHTML = '<div class="inbox-emoji-empty">Ничего не найдено</div>';
      return;
    }
    els.emojiGrid.innerHTML = items
      .map((item) => {
        const title = item[1] ? ` title="${escapeHtml(item[1])}"` : '';
        return `<button type="button" class="inbox-emoji-item" data-emoji="${escapeHtml(item[0])}"${title}>${
          item[0]
        }</button>`;
      })
      .join('');
  }

  function openEmoji() {
    if (!els.emoji) return;
    hideSuggest();
    els.emoji.classList.remove('hidden');
    els.emojiBtn?.classList.add('is-on');
    if (els.emojiSearch) els.emojiSearch.value = '';
    renderEmojiGrid();
    if (els.emojiGrid) els.emojiGrid.scrollTop = 0;
  }

  function insertEmoji(ch) {
    const el = els.composeText;
    if (!el || !ch) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    el.value = `${el.value.slice(0, start)}${ch}${el.value.slice(end)}`;
    const pos = start + ch.length;
    el.focus();
    el.setSelectionRange(pos, pos);
    autoGrowCompose();
    rememberDraft();
  }

  els.emojiBtn?.addEventListener('mousedown', (e) => e.preventDefault());
  els.emojiBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (emojiOpen()) closeEmoji();
    else openEmoji();
  });
  els.emojiSearch?.addEventListener('input', () => renderEmojiGrid());
  els.emojiSearch?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeEmoji();
      els.composeText?.focus();
    }
  });
  els.emoji?.addEventListener('mousedown', (e) => {
    if (e.target.closest('[data-emoji]')) e.preventDefault();
  });
  els.emoji?.addEventListener('click', (e) => {
    e.stopPropagation();
    const btn = e.target.closest('[data-emoji]');
    if (!btn) return;
    insertEmoji(btn.dataset.emoji || '');
  });
  document.addEventListener('click', (e) => {
    if (!emojiOpen()) return;
    if (els.emoji?.contains(e.target) || els.emojiBtn?.contains(e.target)) return;
    closeEmoji();
  });

  els.tagBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    els.tagMenu?.classList.toggle('hidden');
  });
  els.tagMenu?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-client-tag]');
    if (!btn) return;
    e.stopPropagation();
    setClientTag(btn.dataset.clientTag).catch((err) => toast(err.message || 'Не сохранил статус', 'error'));
  });
  document.addEventListener('click', () => closeTagMenu());

  window.inboxReply = async function inboxReply(text, chatId) {
    const id = chatId || state.selectedId;
    if (!id) throw new Error('Нет выбранного диалога');
    ensureMine(id);
    const m = me();
    return api('/api/inbox/reply', {
      chatId: id,
      text,
      managerId: m.id,
      managerName: m.name,
      managerRole: m.role
    });
  };

  window.inboxPrepareCart = prepareInboxCart;

  window.inboxMarkDealDone = markDealDone;

  window.inboxLinkAccount = linkAccountToChat;

  window.inboxPaintHolds = function inboxPaintHolds() {
    const chat = selectedChat();
    if (!chat) return;
    renderAccountPanel(chat);
    if (state.accountHits.length) renderMiniResults(state.accountHits);
  };

  window.inboxRefreshAccountPanel = async function inboxRefreshAccountPanel() {
    const chat = selectedChat();
    if (!chat) return;
    state.linkedSalesKey = '';
    try {
      await ensureLinkedSales(chat);
      if (state.selectedGame?.id && typeof window.loadSalesOnDemand === 'function') {
        await window.loadSalesOnDemand(state.selectedGame.id, linkedAccountIds(chat));
        const hits = accountsList().filter((a) => idsEqual(a.gameId, state.selectedGame.id));
        state.accountHits = hits;
      }
    } catch (_) {}
    state.accountPanelSig = '';
    renderAccountPanel(chat);
    renderInfo(chat);
  };

  function boot() {
    if (typeof checkAuth === 'function') checkAuth();
    try {
      localStorage.removeItem('inbox_api_url');
    } catch (_) {}
    state.pendingChatId = readChatIdFromUrl();
    listenChats();
    listenSnippets();
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      document.addEventListener('pointerdown', () => {
        Notification.requestPermission().catch(() => {});
      }, { once: true });
    }
    harvestAllSnippets();
    renderList();
    renderThread();
    autoGrowCompose();
    initInfoSplit();
    tryOpenPendingChat();
  }

  function infoWidthMax() {
    return Math.max(INFO_COMPACT, Math.min(680, Math.round(window.innerWidth * 0.56)));
  }

  function applyInfoWidth(px, persist) {
    const width = Math.max(240, Math.min(infoWidthMax(), Math.round(Number(px) || INFO_COMPACT)));
    document.documentElement.style.setProperty('--inbox-info-w', `${width}px`);
    els.shell?.classList.toggle('info-wide', width >= 420);
    if (persist) {
      try { localStorage.setItem('inboxInfoWidth', String(width)); } catch (_) {}
    }
    return width;
  }

  function initInfoSplit() {
    let saved = INFO_COMPACT;
    try { saved = Number(localStorage.getItem('inboxInfoWidth')) || INFO_COMPACT; } catch (_) {}
    applyInfoWidth(saved, false);
    const handle = document.getElementById('inboxSplit');
    if (!handle || handle.dataset.ready) return;
    handle.dataset.ready = '1';
    let dragging = false;
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      document.body.classList.remove('inbox-resizing');
      const current = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--inbox-info-w'), 10);
      applyInfoWidth(current, true);
    };
    handle.addEventListener('pointerdown', (event) => {
      if (window.innerWidth <= 980) return;
      dragging = true;
      handle.setPointerCapture(event.pointerId);
      document.body.classList.add('inbox-resizing');
      event.preventDefault();
    });
    handle.addEventListener('pointermove', (event) => {
      if (!dragging || !els.shell) return;
      const bounds = els.shell.getBoundingClientRect();
      applyInfoWidth(bounds.right - event.clientX, false);
    });
    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);
    handle.addEventListener('dblclick', () => {
      const current = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--inbox-info-w'), 10) || INFO_COMPACT;
      els.shell?.classList.add('info-anim');
      applyInfoWidth(current >= 420 ? INFO_COMPACT : Math.min(INFO_WIDE, infoWidthMax()), true);
      setTimeout(() => els.shell?.classList.remove('info-anim'), 220);
    });
    window.addEventListener('resize', () => {
      const current = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--inbox-info-w'), 10);
      if (current) applyInfoWidth(current, false);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else boot();
})();
