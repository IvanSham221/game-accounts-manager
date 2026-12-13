const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const prompt = require('../src/ai-prompt');
const policy = require('../src/ai-policy');
const { createAiRunner } = require('../src/ai-runner');
const webhook = require('../src/webhook-auth');
const packet = require('../src/sale-packet');

const SECRET = 'SuperSecretPSN9';
const MAIL = 'MailPass77';
const CODE = '654321';
const AUTH = 'AuthTok99';

function ready(extra = {}) {
  return {
    enabledEnv: true,
    enabledSetting: true,
    verified: true,
    isNew: true,
    direction: 'in',
    delivering: false,
    status: 'open',
    humanReplied: false,
    msSinceLatestInbound: 10000,
    managerWaitMs: 45000,
    mediaKind: '',
    text: 'привет',
    itemPrice: '1 990 ₽',
    channel: 'avito',
    ...extra
  };
}

function harness(extra = {}) {
  const sends = [];
  const marks = [];
  const calls = [];
  let queued = null;
  const clock = {
    schedule(fn) {
      queued = fn;
      return 1;
    },
    clear() {
      queued = null;
    },
    pending() {
      return Boolean(queued);
    },
    async run() {
      const fn = queued;
      queued = null;
      assert.ok(fn, 'таймер не запущен');
      await fn();
    }
  };
  let nowMs = Date.parse('2026-01-01T00:00:00.000Z');
  let chat = {
    id: 'c1',
    status: 'open',
    channel: 'avito',
    itemTitle: 'FIFA 25',
    itemPrice: '1 990 ₽',
    ...(extra.chat || {})
  };
  const history = extra.history || [];
  const runner = createAiRunner({
    schedule: (fn) => clock.schedule(fn),
    clear: () => clock.clear(),
    now: () => nowMs,
    config: () => ({
      enabledEnv: extra.enabledEnv !== false,
      debounceMs: 4000,
      managerWaitMs: extra.managerWaitMs == null ? 45000 : extra.managerWaitMs
    }),
    enabledSetting: async () => extra.enabledSetting !== false,
    delivering: async () => Boolean(extra.delivering),
    readChat: async () => chat,
    readMessages: async () => history,
    complete:
      extra.complete ||
      (async (messages) => {
        calls.push(messages);
        return 'Здравствуйте! Цена объявления 1990 ₽.';
      }),
    send: async (_chat, text) => {
      sends.push(text);
    },
    mark: async (_id, info) => {
      marks.push(info);
    }
  });
  return {
    runner,
    clock,
    sends,
    marks,
    calls,
    setNow(v) {
      nowMs = v;
    },
    setChat(patch) {
      chat = { ...chat, ...patch };
    }
  };
}

function inbound(over = {}) {
  return {
    chatId: 'c1',
    messageId: 'm1',
    text: 'привет',
    direction: 'in',
    isNew: true,
    verified: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...over
  };
}

describe('когда отвечать', () => {
  it('открытый диалог с приветствием — ответ', () => {
    assert.deepEqual(policy.decide(ready()), { action: 'reply', reason: 'safe' });
  });

  it('выключатели, чужой вебхук, повтор и своё сообщение — молчать', () => {
    assert.equal(policy.decide(ready({ enabledEnv: false })).reason, 'disabled');
    assert.equal(policy.decide(ready({ enabledSetting: false })).reason, 'disabled');
    assert.equal(policy.decide(ready({ verified: false })).reason, 'unverified');
    assert.equal(policy.decide(ready({ isNew: false })).reason, 'duplicate');
    assert.equal(policy.decide(ready({ direction: 'out' })).reason, 'not_inbound');
    assert.equal(policy.decide(ready({ delivering: true })).reason, 'delivering');
    assert.equal(policy.decide(ready({ humanReplied: true })).reason, 'manager_replied');
    assert.equal(policy.decide(ready({ status: 'closed' })).reason, 'closed');
  });

  it('принятый диалог ждёт менеджера, потом отвечает', () => {
    const waiting = policy.decide(ready({ status: 'assigned', msSinceLatestInbound: 1000 }));
    assert.equal(waiting.action, 'wait');
    assert.ok(waiting.waitMs > 0);
    assert.equal(
      policy.decide(ready({ status: 'assigned', msSinceLatestInbound: 50000 })).action,
      'reply'
    );
  });

  it('очередь без менеджера не ждёт окно', () => {
    assert.equal(policy.decide(ready({ status: 'open', msSinceLatestInbound: 100 })).action, 'reply');
  });

  it('риск, медиа и пустой текст — человеку', () => {
    assert.equal(policy.decide(ready({ text: 'хочу возврат денег' })).reason, 'refund');
    assert.equal(policy.decide(ready({ text: 'сделаете скидку?' })).reason, 'discount');
    assert.equal(policy.decide(ready({ text: 'есть ли свободная позиция?' })).reason, 'stock');
    assert.equal(policy.decide(ready({ text: 'не могу зайти' })).reason, 'login');
    assert.equal(policy.decide(ready({ text: 'это обман' })).reason, 'complaint');
    assert.equal(policy.decide(ready({ mediaKind: 'image', text: 'смотрите' })).reason, 'media');
    assert.equal(policy.decide(ready({ mediaKind: 'voice', text: '' })).reason, 'media');
    assert.equal(policy.decide(ready({ text: '' })).reason, 'empty');
    assert.equal(policy.decide(ready({ text: 'сколько стоит', itemPrice: '' })).reason, 'no_price');
    assert.equal(policy.decide(ready({ text: 'сколько стоит' })).action, 'reply');
  });

  it('в очередь попадает только новое проверенное входящее', () => {
    assert.equal(policy.shouldQueue(inbound()), true);
    assert.equal(policy.shouldQueue(inbound({ isNew: false })), false);
    assert.equal(policy.shouldQueue(inbound({ verified: false })), false);
    assert.equal(policy.shouldQueue(inbound({ direction: 'out' })), false);
  });
});

describe('фильтр Авито', () => {
  const banned = [
    'аккаунт',
    'аккаунта',
    'аккаунты',
    'аккаунтов',
    'АККАУНТ',
    'акк',
    'account',
    'Accounts',
    'данные',
    'данных',
    'данным',
    'данный',
    'напишите в телеграм',
    'есть в тг',
    'funpay',
    'whatsapp',
    'вк',
    'https://t.me/shop',
    'www.example.com',
    '@pshubshop',
    '+7 999 123-45-67',
    'пишите не здесь'
  ];

  for (const sample of banned) {
    it(`блокирует: ${sample}`, () => {
      const hit = policy.findViolation(`Здравствуйте. ${sample}`, 'avito');
      assert.ok(hit, sample);
    });
  }

  it('пропускает обычный ответ и слово «аккуратно»', () => {
    assert.equal(policy.findViolation('Здравствуйте! Цена объявления 1990 ₽. Напишу аккуратно и по делу.', 'avito'), null);
    assert.equal(policy.findViolation('издание игры', 'avito'), null);
  });

  it('в Telegram можно сказать аккаунт, но нельзя звать в WhatsApp', () => {
    assert.equal(policy.findViolation('Оформим аккаунт и пришлём логин сюда.', 'telegram'), null);
    assert.ok(policy.findViolation('Напишите в whatsapp', 'telegram'));
    assert.ok(policy.findViolation('Вот данные для входа', 'avito'));
  });

  it('тексты, которые может увидеть клиент, проходят фильтр Авито', () => {
    for (const text of prompt.clientTexts()) {
      assert.equal(policy.findViolation(text, 'avito'), null, text.slice(0, 80));
      assert.equal(policy.screenClientText(text, { channel: 'avito', itemPrice: '' }), null);
    }
  });

  it('шаблоны выдачи из sale-packet на Авито отправлять нельзя', () => {
    const samples = [
      ...Object.values(packet.INSTRUCTIONS),
      packet.RULES_P2,
      packet.RULES_P3,
      packet.AVITO_REVIEW,
      packet.TELEGRAM_REVIEW
    ];
    for (const text of samples) {
      assert.ok(policy.findViolation(text, 'avito'), text.slice(0, 40));
    }
  });

  it('битое правило закрывает отправку', () => {
    const hit = policy.matchRules('привет', [{ id: 'broken', pattern: '(', flags: 'i' }]);
    assert.equal(hit.broken, true);
    assert.equal(hit.retry, false);
  });

  it('чужая цена и пароль не проходят, цена объявления проходит', () => {
    assert.equal(
      policy.screenClientText('Цена объявления 1990 ₽.', { channel: 'avito', itemPrice: '1 990 ₽' }).id || null,
      null
    );
    assert.equal(
      policy.screenClientText('Могу за 500 ₽.', { channel: 'avito', itemPrice: '1 990 ₽' }).id,
      'invented-price'
    );
    assert.equal(
      policy.screenClientText('Пароль PSN: Hunter2', { channel: 'avito', itemPrice: '' }).retry,
      false
    );
    assert.equal(
      policy.screenClientText('Позиция есть в наличии.', { channel: 'avito' }).id,
      'stock-claim'
    );
  });
});

describe('секреты не попадают в промпт', () => {
  it('пароли, коды и почта вырезаются, запретные слова из истории тоже', () => {
    const built = policy.buildModelInput({
      channel: 'avito',
      chat: {
        itemTitle: 'Аккаунт FIFA',
        itemPrice: '1 990 ₽',
        linkedAccounts: [{ email: 'buyer@shop.test', psnPassword: SECRET }]
      },
      messages: [
        {
          direction: 'out',
          text: `Логин PSN: player1\nПароль PSN: ${SECRET}\nКод аутентификации: ${CODE}\nЭто ваш аккаунт и ваши данные`
        },
        { direction: 'in', text: 'привет' }
      ],
      account: {
        psnPassword: SECRET,
        emailPassword: MAIL,
        psnCodes: CODE,
        psnAuthenticator: AUTH
      }
    });
    const blob = JSON.stringify(built);
    const userText = built.messages
      .filter((msg) => msg.role !== 'system')
      .map((msg) => msg.content)
      .join('\n');
    assert.equal(blob.includes(SECRET), false);
    assert.equal(blob.includes(MAIL), false);
    assert.equal(blob.includes(CODE), false);
    assert.equal(blob.includes(AUTH), false);
    assert.equal(blob.includes('buyer@shop.test'), false);
    assert.equal(/аккаунт/i.test(userText), false);
    assert.equal(/данн/i.test(userText), false);
    assert.match(built.messages[0].content, /аккаунт/i);
    assert.match(built.messages[0].content, /данные/i);
  });
});

describe('вебхук', () => {
  it('без секрета сообщение принимается, но ИИ не ставится в очередь', () => {
    const prev = process.env.AVITO_WEBHOOK_SECRET;
    delete process.env.AVITO_WEBHOOK_SECRET;
    try {
      assert.deepEqual(webhook.avitoWebhookStatus({ paramsSecret: '' }), { accept: true, verified: false });
      assert.equal(webhook.shouldScheduleAi({ isNew: true, direction: 'in', verified: false }), false);
      assert.equal(webhook.avitoWebhookUrl().endsWith('/api/avito/webhook'), true);
    } finally {
      if (prev == null) delete process.env.AVITO_WEBHOOK_SECRET;
      else process.env.AVITO_WEBHOOK_SECRET = prev;
    }
  });

  it('секрет в пути или в query пропускает только точное совпадение', () => {
    const prev = process.env.AVITO_WEBHOOK_SECRET;
    process.env.AVITO_WEBHOOK_SECRET = 'webhookSecret1';
    try {
      assert.deepEqual(webhook.avitoWebhookStatus({ paramsSecret: 'nope' }), { accept: false, verified: false });
      assert.deepEqual(webhook.avitoWebhookStatus({ paramsSecret: 'webhookSecret1' }), {
        accept: true,
        verified: true
      });
      assert.deepEqual(webhook.avitoWebhookStatus({ queryToken: 'webhookSecret1' }), {
        accept: true,
        verified: true
      });
      assert.equal(webhook.safeEqual('webhookSecret1', 'webhookSecret2'), false);
      assert.equal(webhook.safeEqual('a', 'ab'), false);
      assert.equal(webhook.shouldScheduleAi({ isNew: true, direction: 'in', verified: true }), true);
      assert.equal(webhook.shouldScheduleAi({ isNew: false, direction: 'in', verified: true }), false);
      assert.match(webhook.avitoWebhookUrl(), /\/api\/avito\/webhook\/webhookSecret1$/);
    } finally {
      if (prev == null) delete process.env.AVITO_WEBHOOK_SECRET;
      else process.env.AVITO_WEBHOOK_SECRET = prev;
    }
  });
});

describe('отправка', () => {
  it('пачка и повтор того же id дают один ответ', async () => {
    const box = harness();
    box.runner.onIncoming(inbound());
    box.runner.onIncoming(inbound());
    box.runner.onIncoming(inbound({ messageId: 'm2', text: 'как проходит покупка?' }));
    await box.clock.run();
    assert.equal(box.sends.length, 1);
    assert.equal(policy.findViolation(box.sends[0], 'avito'), null);
  });

  it('непроверенное и повтор вебхука не запускают таймер', () => {
    const box = harness();
    box.runner.onIncoming(inbound({ verified: false }));
    box.runner.onIncoming(inbound({ isNew: false }));
    box.runner.onIncoming(inbound({ direction: 'out' }));
    assert.equal(box.clock.pending(), false);
  });

  it('пока уходит пакет оплаты, ИИ молчит', async () => {
    const box = harness({ delivering: true });
    box.runner.onIncoming(inbound());
    await box.clock.run();
    assert.equal(box.sends.length, 0);
    assert.equal(box.calls.length, 0);
  });

  it('после ответа менеджера ИИ молчит', async () => {
    const box = harness({
      history: [{ id: 'h1', direction: 'out', text: 'Я на связи', createdAt: '2026-01-01T00:00:02.000Z', authorId: 'ann' }]
    });
    box.runner.onIncoming(inbound());
    await box.clock.run();
    assert.equal(box.sends.length, 0);
  });

  it('принятый диалог ждёт окно и только потом отвечает', async () => {
    const box = harness({ chat: { status: 'assigned', assigneeId: 'ann' } });
    box.setNow(Date.parse('2026-01-01T00:00:01.000Z'));
    box.runner.onIncoming(inbound());
    await box.clock.run();
    assert.equal(box.sends.length, 0);
    assert.equal(box.clock.pending(), true);
    box.setNow(Date.parse('2026-01-01T00:01:00.000Z'));
    await box.clock.run();
    assert.equal(box.sends.length, 1);
  });

  it('запретное слово переписывается, второй удачный текст уходит', async () => {
    let n = 0;
    const box = harness({
      complete: async (messages) => {
        n += 1;
        box.calls.push(messages);
        return n === 1 ? 'Берите аккаунт сегодня' : 'Здравствуйте! Подскажу по игре в этом чате.';
      }
    });
    box.runner.onIncoming(inbound({ text: 'здравствуйте' }));
    await box.clock.run();
    assert.equal(n, 2);
    assert.equal(box.sends.length, 1);
    assert.equal(box.sends[0].includes('аккаунт'), false);
    assert.equal(policy.findViolation(box.sends[0], 'avito'), null);
  });

  it('если модель дважды нарушает запрет, клиенту уходит безопасная фраза и метка человеку', async () => {
    const box = harness({
      complete: async () => 'Это ваш аккаунт, напишите в телеграм'
    });
    box.runner.onIncoming(inbound({ text: 'здравствуйте' }));
    await box.clock.run();
    assert.deepEqual(box.sends, [prompt.handoffText]);
    assert.equal(box.marks.at(-1).aiStatus, 'needs_human');
    assert.equal(JSON.stringify(box.sends).includes(SECRET), false);
  });

  it('пароль в ответе модели не уходит клиенту', async () => {
    const box = harness({
      complete: async () => `Пароль PSN: ${SECRET}`
    });
    box.runner.onIncoming(inbound());
    await box.clock.run();
    assert.equal(box.sends[0].includes(SECRET), false);
    assert.equal(box.sends[0], prompt.handoffText);
  });

  it('в запрос модели не попадает пароль из истории', async () => {
    const box = harness({
      history: [
        {
          id: 'old',
          direction: 'out',
          text: `Пароль PSN: ${SECRET}\nПочта: secret@shop.test`,
          createdAt: '2025-12-01T00:00:00.000Z'
        }
      ]
    });
    box.runner.onIncoming(inbound());
    await box.clock.run();
    const blob = JSON.stringify(box.calls);
    assert.equal(blob.includes(SECRET), false);
    assert.equal(blob.includes('secret@shop.test'), false);
  });

  it('возврат не спрашивает модель и зовёт человека', async () => {
    const box = harness();
    box.runner.onIncoming(inbound({ text: 'хочу возврат денег' }));
    await box.clock.run();
    assert.equal(box.calls.length, 0);
    assert.equal(box.sends[0], prompt.handoffText);
    assert.equal(box.marks.at(-1).aiStatus, 'needs_human');
  });
});
