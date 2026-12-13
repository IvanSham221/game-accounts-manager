const prompt = require('./ai-prompt');
const policy = require('./ai-policy');
const llm = require('./ai-llm');

function flag(name) {
  const value = String(process.env[name] || '').trim().toLowerCase();
  return value === '1' || value === 'true' || value === 'yes' || value === 'on';
}

function seconds(name, fallback) {
  const n = Number(process.env[name]);
  if (!Number.isFinite(n) || n < 0 || n > 3600) return fallback;
  return n;
}

function readConfig() {
  return {
    enabledEnv: flag('AI_ENABLED'),
    debounceMs: seconds('AI_DEBOUNCE_SEC', 4) * 1000,
    managerWaitMs: seconds('AI_MANAGER_WAIT_SEC', 45) * 1000
  };
}

function createAiRunner(overrides = {}) {
  const bursts = new Map();
  const schedule = overrides.schedule || ((fn, ms) => setTimeout(fn, ms));
  const clear = overrides.clear || ((id) => clearTimeout(id));
  const now = overrides.now || (() => Date.now());
  const config = overrides.config || readConfig;
  const enabledSetting = overrides.enabledSetting || (async () => false);
  const delivering = overrides.delivering || (async () => false);
  const readChat = overrides.readChat || (async () => null);
  const readMessages = overrides.readMessages || (async () => []);
  const complete = overrides.complete || llm.complete;
  const send = overrides.send || (async () => {});
  const mark = overrides.mark || (async () => {});

  function arm(chatId, ms) {
    const burst = bursts.get(chatId);
    if (!burst) return;
    if (burst.timer) clear(burst.timer);
    burst.timer = schedule(() => {
      flush(chatId).catch((error) => console.error('ai flush', chatId, error.message || error));
    }, ms);
  }

  function onIncoming(event) {
    if (!policy.shouldQueue(event)) return;
    const chatId = String(event.chatId || '');
    let burst = bursts.get(chatId);
    if (!burst) {
      burst = { messages: [], verified: true, timer: null, running: false };
      bursts.set(chatId, burst);
    }
    if (burst.messages.some((item) => item.id === event.messageId)) return;
    burst.verified = event.verified === true;
    burst.messages.push({
      id: String(event.messageId || ''),
      text: event.text || '',
      mediaKind: event.mediaKind || '',
      createdAt: event.createdAt || new Date(now()).toISOString()
    });
    arm(chatId, config().debounceMs);
  }

  function humanReplied(history, since) {
    return (history || []).some((msg) => {
      if (!msg || msg.ai || String(msg.authorId || '') === 'ai') return false;
      if (String(msg.direction || '') !== 'out') return false;
      const at = Date.parse(msg.createdAt || '') || 0;
      return at + 1000 >= since;
    });
  }

  function conversation(history, snapshot) {
    const list = Array.isArray(history) ? history.slice() : [];
    const ids = new Set(list.map((msg) => msg && msg.id));
    snapshot.forEach((msg) => {
      if (!ids.has(msg.id)) {
        list.push({ id: msg.id, direction: 'in', text: msg.text, createdAt: msg.createdAt });
      }
    });
    return list;
  }

  async function compose(chat, history, snapshot) {
    const channel = chat.channel === 'telegram' ? 'telegram' : 'avito';
    const itemPrice = chat.itemPrice || '';
    const msgs = conversation(history, snapshot);
    let action = 'reply';
    let text = '';
    let calls = 0;
    try {
      text = String(await complete(policy.buildModelInput({ chat, channel, messages: msgs }).messages) || '').trim();
      calls += 1;
    } catch (error) {
      const joined = snapshot.map((msg) => msg.text).join('\n');
      if (error && error.code === 'llm_not_configured' && policy.isSimpleGreeting(joined)) {
        text = prompt.greetingFallback;
      } else {
        return { action: 'handoff', text: prompt.handoffText, channel };
      }
    }
    let violation = policy.screenClientText(text, { channel, itemPrice });
    if (violation && violation.retry) {
      try {
        text = String(
          await complete(
            policy.buildModelInput({ chat, channel, messages: msgs, draft: text, violation }).messages
          ) || ''
        ).trim();
        calls += 1;
        violation = policy.screenClientText(text, { channel, itemPrice });
      } catch (_) {
        violation = violation || { id: 'llm' };
      }
    }
    if (violation) {
      action = 'handoff';
      text = prompt.handoffText;
    }
    return { action, text, channel, calls };
  }

  async function flush(chatId) {
    const burst = bursts.get(chatId);
    if (!burst || burst.running || !burst.messages.length) return;
    burst.running = true;
    const drop = (snapshot) => {
      const ids = new Set(snapshot.map((msg) => msg.id));
      burst.messages = burst.messages.filter((msg) => !ids.has(msg.id));
    };
    const finish = (snapshot) => {
      drop(snapshot);
      if (burst.messages.length) arm(chatId, config().debounceMs);
      else bursts.delete(chatId);
    };
    try {
      const cfg = config();
      const snapshot = burst.messages.slice();
      const latest = snapshot[snapshot.length - 1];
      const chat = (await readChat(chatId)) || {};
      const history = await readMessages(chatId);
      const since = Date.parse(snapshot[0].createdAt) || 0;
      const latestAt = Date.parse(latest.createdAt) || now();
      const mediaKind = snapshot.some((msg) => msg.mediaKind === 'voice')
        ? 'voice'
        : snapshot.some((msg) => msg.mediaKind === 'image')
          ? 'image'
          : '';
      const decision = policy.decide({
        enabledEnv: cfg.enabledEnv,
        enabledSetting: await enabledSetting(),
        verified: burst.verified,
        isNew: true,
        direction: 'in',
        delivering: await delivering(chatId),
        status: chat.status || 'open',
        humanReplied: humanReplied(history, since),
        msSinceLatestInbound: Math.max(0, now() - latestAt),
        managerWaitMs: cfg.managerWaitMs,
        mediaKind,
        text: snapshot.map((msg) => msg.text).filter(Boolean).join('\n'),
        itemPrice: chat.itemPrice || '',
        channel: chat.channel || 'avito'
      });
      if (decision.action === 'wait') {
        arm(chatId, Math.max(200, decision.waitMs || cfg.managerWaitMs));
        return;
      }
      if (decision.action === 'skip') {
        finish(snapshot);
        return;
      }
      if (chat.aiLastInboundId && chat.aiLastInboundId === latest.id) {
        finish(snapshot);
        return;
      }
      if (await delivering(chatId) || humanReplied(await readMessages(chatId), since)) {
        finish(snapshot);
        return;
      }
      const channel = chat.channel === 'telegram' ? 'telegram' : 'avito';
      let action = decision.action;
      let text = action === 'handoff' ? prompt.handoffText : '';
      if (action === 'reply') {
        const composed = await compose(chat, history, snapshot);
        action = composed.action;
        text = composed.text;
      }
      const blocked = policy.screenClientText(text, { channel, itemPrice: chat.itemPrice || '' });
      if (blocked || !String(text || '').trim()) {
        await mark(chatId, { aiStatus: 'needs_human', replied: false });
        finish(snapshot);
        console.warn('ai blocked', chatId, blocked && blocked.id);
        return;
      }
      const fresh = (await readChat(chatId)) || chat;
      if (fresh.aiLastInboundId === latest.id || (await delivering(chatId))) {
        finish(snapshot);
        return;
      }
      try {
        await send({ ...fresh, id: fresh.id || chatId }, text);
        await mark(chatId, {
          aiStatus: action === 'handoff' ? 'needs_human' : undefined,
          aiLastInboundId: latest.id,
          replied: true
        });
        console.log('ai sent', chatId, action);
      } catch (error) {
        console.error('ai send failed', chatId, error.message || error);
        await mark(chatId, { aiStatus: 'needs_human', replied: false }).catch(() => {});
      }
      finish(snapshot);
    } finally {
      const current = bursts.get(chatId);
      if (current) current.running = false;
    }
  }

  return { onIncoming, flush };
}

function wireDefaults() {
  const fb = require('./firebase');
  const chats = require('./chats');
  return createAiRunner({
    enabledSetting: async () => (await fb.get('inboxSettings/aiEnabled')) === true,
    delivering: async (chatId) => {
      const holds = (await fb.get('paymentHolds')) || {};
      const key = chats.safeKey(chatId);
      return Object.values(holds).some((hold) => {
        if (!hold || hold.inboxSentAt || !hold.inboxSendingAt) return false;
        const id = String(hold.inboxChatId || '');
        return id === chatId || id === key || chats.safeKey(id) === key;
      });
    },
    readChat: (chatId) => chats.getChat(chatId),
    readMessages: async (chatId) => {
      const all = (await fb.get(`inboxMessages/${chats.safeKey(chatId)}`)) || {};
      return Object.values(all).filter(Boolean);
    },
    send: async (chat, text) => {
      let messageId = `ai_${Date.now()}`;
      if (chat.channel === 'telegram') {
        const telegram = require('./telegram');
        const telegramChatId = chat.telegramChatId || String(chat.id || '').replace(/^tg_/, '');
        const sent = await telegram.sendMessage(telegramChatId, text);
        messageId = `tg_${telegramChatId}_${sent?.message_id || Date.now()}`;
      } else {
        const avito = require('./avito');
        const sent = await avito.sendMessage(chat.id, text);
        messageId = String(
          sent?.id || sent?.result?.id || sent?.message_id || sent?.message?.id || messageId
        );
      }
      await chats.appendOutbound(chat.id, text, messageId, { id: 'ai', name: 'ИИ-ассистант' }, { ai: true });
    },
    mark: async (chatId, info) => {
      const patch = { aiTouchedAt: new Date().toISOString() };
      if (info.aiLastInboundId) patch.aiLastInboundId = info.aiLastInboundId;
      if (info.replied) patch.aiLastReplyAt = new Date().toISOString();
      if (info.aiStatus) {
        patch.aiStatus = info.aiStatus;
        patch.aiStatusAt = new Date().toISOString();
      }
      await fb.update(`inboxChats/${chats.safeKey(chatId)}`, patch);
    }
  });
}

module.exports = { createAiRunner, wireDefaults, readConfig };
