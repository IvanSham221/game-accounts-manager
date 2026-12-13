const prompt = require('./ai-prompt');

const SECRET_LINE =
  /^\s*(?:логин(?:\s+psn)?|пароль(?:\s+psn)?|код(?:\s+аутентификации(?:\s+psn)?)?|email|e-mail|почта|psnpassword|emailpassword|psncodes|psnauthenticator|backup(?:\s+codes|\s+email)?)\s*[:—\-–]/i;

const CREDENTIAL_LEAK =
  /(?:пароль|password|код\s+аутентификации|psnpassword|authenticator)\s*[:—\-–]\s*\S+/i;

const STOCK_CLAIM = /в\s+наличии|остал[оа]сь\s+\d|слот\s+свободен|есть\s+свободн/i;

function rulesFor(channel) {
  const key = channel === 'telegram' ? 'telegram' : 'avito';
  const list = prompt.forbidden[key];
  return Array.isArray(list) ? list : prompt.forbidden.avito;
}

function matchRules(text, rules) {
  const source = String(text || '');
  for (const rule of rules || []) {
    let re = null;
    try {
      re = new RegExp(rule.pattern, rule.flags || 'i');
    } catch (_) {
      return {
        id: rule.id || 'bad-pattern',
        tellModel: rule.tellModel || 'Запрет канала задан с ошибкой.',
        retry: false,
        broken: true
      };
    }
    if (re.test(source)) {
      return {
        id: rule.id || 'forbidden',
        tellModel: rule.tellModel || rule.id || 'Запрещённая формулировка.',
        retry: rule.retry !== false
      };
    }
  }
  return null;
}

function findViolation(text, channel) {
  return matchRules(text, rulesFor(channel));
}

function moneyNumbers(text) {
  const found = [];
  const re = /(\d[\d\s\u00a0]{0,14})(?:\s*)(?:₽|руб(?:\.|ля|лей|ль)?)/gi;
  let match = re.exec(String(text || ''));
  while (match) {
    const digits = match[1].replace(/[\s\u00a0]/g, '');
    if (digits) found.push(digits);
    match = re.exec(String(text || ''));
  }
  return found;
}

function allowedPrices(itemPrice) {
  const nums = new Set(moneyNumbers(itemPrice));
  if (!nums.size) {
    const groups = String(itemPrice || '').replace(/\s|\u00a0/g, '').match(/\d{2,7}/g) || [];
    groups.forEach((n) => nums.add(n));
  }
  return nums;
}

function screenClientText(text, { channel = 'avito', itemPrice = '' } = {}) {
  const source = String(text || '').trim();
  if (!source) return { id: 'empty', tellModel: 'Пустой ответ.', retry: false };
  if (source.length > 700) {
    return { id: 'too-long', tellModel: 'Ответ слишком длинный. Сократи до четырёх предложений.', retry: true };
  }
  if (CREDENTIAL_LEAK.test(source)) {
    return {
      id: 'credential',
      tellModel: 'Нельзя присылать пароль, код или почту.',
      retry: false
    };
  }
  const allowed = allowedPrices(itemPrice);
  const used = moneyNumbers(source);
  if (used.some((n) => !allowed.has(n))) {
    return {
      id: 'invented-price',
      tellModel: 'Не называй цену, которой нет в цене объявления. Если цены объявления нет, не называй цифру.',
      retry: true
    };
  }
  if (STOCK_CLAIM.test(source)) {
    return {
      id: 'stock-claim',
      tellModel: 'Не говори, что позиция свободна или что она есть в наличии.',
      retry: true
    };
  }
  return findViolation(source, channel);
}

function redactSecrets(text) {
  return String(text || '')
    .split('\n')
    .map((line) => (SECRET_LINE.test(line) ? '[скрыто]' : line))
    .join('\n');
}

function scrubForbidden(text, channel) {
  let out = String(text || '');
  for (const rule of rulesFor(channel)) {
    let re = null;
    try {
      const flags = rule.flags || 'i';
      re = new RegExp(rule.pattern, flags.includes('g') ? flags : `${flags}g`);
    } catch (_) {
      continue;
    }
    out = out.replace(re, '…');
  }
  return out;
}

function cleanForModel(text, channel) {
  return scrubForbidden(redactSecrets(text), channel).replace(/\n{3,}/g, '\n\n').trim();
}

function buildModelInput({ chat = {}, messages = [], channel, draft, violation } = {}) {
  const ch = channel || (chat.channel === 'telegram' ? 'telegram' : 'avito');
  const rules = rulesFor(ch)
    .map((rule) => (rule.tellModel ? `- ${rule.tellModel}` : ''))
    .filter(Boolean)
    .join('\n');
  const system = [prompt.persona, prompt.faq, prompt.format, 'Запреты этого канала. Клиенту так писать нельзя:', rules]
    .filter(Boolean)
    .join('\n\n');
  const history = (Array.isArray(messages) ? messages : [])
    .slice(-12)
    .map((msg) => {
      const body = cleanForModel(msg?.text || '', ch);
      if (!body || body === '[скрыто]') return '';
      const who = msg?.direction === 'out' ? 'Магазин' : 'Клиент';
      return `${who}: ${body}`;
    })
    .filter(Boolean)
    .join('\n');
  const title = cleanForModel(chat.itemTitle || '', ch).slice(0, 180) || 'не указано';
  const price = String(chat.itemPrice || '').trim().slice(0, 40);
  const user = [
    `Объявление: ${title}`,
    `Цена объявления: ${price || 'не указана'}`,
    'Если цены объявления нет, не называй никакую цену.',
    '',
    history ? `Переписка:\n${history}` : 'Клиент только что написал.'
  ].join('\n');
  const out = [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ];
  if (draft && violation) {
    out.push({
      role: 'user',
      content: `${prompt.retryNote}\nНарушение: ${violation.tellModel || violation.id}\nЧерновик не отправляй, напиши заново.`
    });
  }
  return { messages: out, channel: ch };
}

function compileAsk(source) {
  try {
    return new RegExp(source, 'i');
  } catch (_) {
    return null;
  }
}

function matchHandoff(text) {
  const source = String(text || '');
  for (const rule of prompt.handoffIf || []) {
    const re = compileAsk(rule.pattern);
    if (!re) return rule.id || 'bad-handoff-rule';
    if (re.test(source)) return rule.id || 'handoff';
  }
  return '';
}

function asksPrice(text) {
  const re = compileAsk(prompt.priceAsk);
  if (!re) return true;
  return re.test(String(text || ''));
}

function decide(input = {}) {
  if (!input.enabledEnv || !input.enabledSetting) return { action: 'skip', reason: 'disabled' };
  if (!input.verified) return { action: 'skip', reason: 'unverified' };
  if (!input.isNew) return { action: 'skip', reason: 'duplicate' };
  if (input.direction !== 'in') return { action: 'skip', reason: 'not_inbound' };
  if (input.delivering) return { action: 'skip', reason: 'delivering' };
  if (input.humanReplied) return { action: 'skip', reason: 'manager_replied' };
  if (input.status === 'closed') return { action: 'skip', reason: 'closed' };
  const waitMs = Number(input.managerWaitMs) || 0;
  const elapsed = Number(input.msSinceLatestInbound) || 0;
  if (input.status === 'assigned' && elapsed < waitMs) {
    return { action: 'wait', reason: 'manager_window', waitMs: Math.max(0, waitMs - elapsed) };
  }
  const media = String(input.mediaKind || '');
  if (media === 'image' || media === 'voice') return { action: 'handoff', reason: 'media' };
  const text = String(input.text || '').trim();
  if (!text || text === '[сообщение без текста]') return { action: 'handoff', reason: 'empty' };
  const risky = matchHandoff(text);
  if (risky) return { action: 'handoff', reason: risky };
  if (asksPrice(text) && !String(input.itemPrice || '').trim()) return { action: 'handoff', reason: 'no_price' };
  return { action: 'reply', reason: 'safe' };
}

function shouldQueue(event) {
  if (!event || !event.chatId) return false;
  if (!event.isNew || !event.verified) return false;
  return event.direction === 'in';
}

function isSimpleGreeting(text) {
  return /^(?:привет|здравствуйте|здравствуй|добрый\s+(?:день|вечер|утро)|доброе\s+утро|хай|hello|hi)[!?.,\s]*$/i.test(
    String(text || '').trim()
  );
}

module.exports = {
  decide,
  shouldQueue,
  findViolation,
  screenClientText,
  buildModelInput,
  cleanForModel,
  isSimpleGreeting,
  rulesFor,
  matchRules
};
