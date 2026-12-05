const fb = require('./firebase');
const chats = require('./chats');
const avito = require('./avito');
const telegram = require('./telegram');
const { buildPacket } = require('./sale-packet');

let running = false;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendText(chat, text) {
  if (chat.channel === 'telegram') {
    const telegramChatId = chat.telegramChatId || String(chat.id || '').replace(/^tg_/, '');
    const sent = await telegram.sendMessage(telegramChatId, text);
    return `tg_${telegramChatId}_${sent?.message_id || Date.now()}`;
  }
  const sent = await avito.sendMessage(chat.id, text);
  return String(
    sent?.id || sent?.result?.id || sent?.message_id || sent?.message?.id || `out_${Date.now()}`
  );
}

async function deliverHold(hold) {
  const chat = await chats.getChat(hold.inboxChatId);
  if (!chat) throw new Error('Чат для оплаты не найден');
  const account = await fb.get(`accounts/${hold.accountId}`);
  if (!account) throw new Error('Аккаунт для оплаты не найден');
  account.id = account.id || hold.accountId;

  let packet = Array.isArray(hold.inboxPacket) ? hold.inboxPacket : null;
  if (!packet) {
    const built = buildPacket(account, hold);
    packet = built.messages;
    if (built.psnCodes != null) {
      await fb.update(`accounts/${hold.accountId}`, { psnCodes: built.psnCodes });
    }
    await fb.update(`paymentHolds/${hold.id}`, { inboxPacket: packet });
  }

  const manager = {
    id: hold.soldBy || 'payment',
    name: hold.soldByName || 'Оплата'
  };
  const start = Number(hold.inboxSentCount) || 0;
  for (let i = start; i < packet.length; i += 1) {
    const messageId = await sendText(chat, packet[i]);
    await chats.appendOutbound(hold.inboxChatId, packet[i], messageId, manager);
    await fb.update(`paymentHolds/${hold.id}`, { inboxSentCount: i + 1 });
    if (i < packet.length - 1) await sleep(700);
  }

  if (hold.inboxLinkAccount !== false) {
    await chats.linkAccountToChat(hold.inboxChatId, account);
  }
  await fb.update(`paymentHolds/${hold.id}`, {
    inboxSentAt: Date.now(),
    inboxPacket: null,
    inboxSendError: null,
    inboxSendingAt: null
  });
}

async function sweep() {
  if (running) return;
  running = true;
  try {
    const holds = (await fb.get('paymentHolds')) || {};
    for (const hold of Object.values(holds)) {
      if (!hold?.id || hold.status !== 'paid' || !hold.inboxChatId || hold.inboxSentAt) continue;
      const tries = Number(hold.inboxSendTries) || 0;
      if (tries >= 5) continue;
      if (hold.inboxSendingAt && Date.now() - Number(hold.inboxSendingAt) < 90_000) continue;
      await fb.update(`paymentHolds/${hold.id}`, {
        inboxSendingAt: Date.now(),
        inboxSendTries: tries + 1
      });
      try {
        const fresh = (await fb.get(`paymentHolds/${hold.id}`)) || hold;
        await deliverHold(fresh);
        console.log('Оплата отправлена в чат', hold.id);
      } catch (error) {
        console.error('Не отправили оплату в чат', hold.id, error.message || error);
        await fb.update(`paymentHolds/${hold.id}`, {
          inboxSendingAt: null,
          inboxSendError: String(error.message || error).slice(0, 300)
        });
      }
    }
  } catch (error) {
    console.error('Проверка оплаченных чатов', error.message || error);
  } finally {
    running = false;
  }
}

function start() {
  setInterval(() => {
    sweep().catch(() => {});
  }, 20_000);
  sweep().catch(() => {});
}

module.exports = { start };
