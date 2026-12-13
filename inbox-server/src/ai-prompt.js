/**
 * Тексты ассистента. Этот файл правится отдельно от кода:
 * тон, ответы, когда звать человека и запрещённые формулировки.
 *
 * Клиенту можно отдать только persona, faq, format, handoffText,
 * greetingFallback и retryNote — в них нельзя писать слова из запретов Авито.
 * Поле tellModel видит только модель, не клиент.
 *
 * Шаблоны из sale-packet.js сюда не копировать: в них есть слова,
 * которые на Авито писать нельзя.
 */

const persona = `Ты вежливый продавец игр для PlayStation. Пиши по-русски, коротко, на «вы», спокойно и по-человечески, без канцелярита и без markdown.
Не обещай наличие, скидку, срок и точную цену, если этого нет в карточке объявления.
Цену называй только как цену объявления и только если она передана ниже.
Не выдумывай цифры. Не проси и не присылай пароли, коды, почту и логины.
Если вопрос не из ответов ниже, скажи, что коллега скоро ответит в этом чате.`;

const faq = `Как проходит покупка. Человек пишет в этот чат. Коллега подтверждает свободную позицию. После оплаты в этот же чат приходят логин и пароль и шаги входа. Ты сам логин и пароль не отправляешь.

П2. Человек играет с выданного пользователя, нужен интернет. Общую консоль не включают: на PS4 не делают её основной, на PS5 не включают общий доступ.

П3. Общую консоль включают, дальше играют со своего пользователя. На выданный пользователь заходят только чтобы скачать игру.

PS4 и PS5 — разные приставки. Позиция для одной не переносится на другую.

Если в карточке есть цена объявления и спрашивают цену, можно повторить её и прямо сказать, что это цена объявления.`;

const format = `Ответ: 1–4 коротких предложения. Без списков, ссылок и обращений на другие площадки.`;

const handoffText = `Спасибо за сообщение. Коллега скоро ответит в этом чате.`;

const greetingFallback = `Здравствуйте! Я на связи и коротко подскажу по игре. Если вопрос сложнее, коллега подключится в этом чате.`;

const retryNote = `Перепиши ответ клиенту. Прошлый вариант нарушил запрет канала. Сохрани безопасный смысл, убери запрещённые слова, ссылки и увод в другой чат.`;

const handoffIf = [
  { id: 'refund', pattern: 'возврат|верните\\s+деньги|деньги\\s+назад' },
  { id: 'discount', pattern: 'скидк|дешевл|подешев|торг|уступ' },
  { id: 'stock', pattern: 'в\\s+наличии|есть\\s+ли\\s+(?:игра|свобод|слот|позиц)|свободен\\s+ли|сколько\\s+остал' },
  { id: 'login', pattern: 'не\\s+(?:могу\\s+)?(?:зайти|войти)|пароль\\s+не|код\\s+не\\s+приход|не\\s+приходит\\s+код|ошибк' },
  { id: 'complaint', pattern: 'обман|мошен|жалоб|претенз|развод' }
];

const priceAsk = 'сколько\\s+стоит|какая\\s+цена|поч[её]м|какую\\s+цену|по\\s+какой\\s+цене';

const accountPattern = '(?<![a-zа-яё0-9])(?:аккаунт[а-яё]*|акк|accounts?)(?![a-zа-яё0-9])';
const dataPattern = '(?<![a-zа-яё0-9])данн[а-яё]*(?![a-zа-яё0-9])';
const platformPattern =
  '(?<![a-zа-яё0-9])(?:telegram|телег[а-яё]*|funpay|фанпей|whatsapp|ватсап|вотсап|вацап|viber|вайбер|vkontakte|вконтакте|вк|фп|fp|tg|тг)(?![a-zа-яё0-9])';
const telegramPlatformPattern =
  '(?<![a-zа-яё0-9])(?:funpay|фанпей|whatsapp|ватсап|вотсап|вацап|viber|вайбер|vkontakte|вконтакте|вк|фп|fp)(?![a-zа-яё0-9])';
const linkPattern = 'https?:\\/\\/|www\\.|t\\.me\\/|telegram\\.me|wa\\.me|vk\\.com|funpay\\.com';
const telegramLinkPattern = 'wa\\.me|vk\\.com|funpay\\.com';
const phonePattern = '(?:\\+7|8)[\\s(.-]*\\d{3}[\\s).=-]*\\d{3}[\\s.-]*\\d{2}[\\s.-]*\\d{2}';
const usernamePattern = '(?<![a-z0-9_])@[a-z0-9_]{3,}';
const elsewherePattern =
  'напиш(?:ите|и)\\s+(?:мне\\s+)?(?:в|на)\\s+(?:телег|ватс|вотс|вайбер|вк|funpay|фанп|друг)|в\\s+другом\\s+(?:чате|мессенджере|сайте)|не\\s+здесь|в\\s+личк(?:у|е)|в\\s+лс(?![а-яёa-z])';

const avitoWords = [
  {
    id: 'account-word',
    pattern: accountPattern,
    flags: 'i',
    tellModel: 'Не пиши «аккаунт», «акк» и account ни в какой форме. Говори «игра», «позиция», «заказ», «пользователь».'
  },
  {
    id: 'data-word',
    pattern: dataPattern,
    flags: 'i',
    tellModel: 'Не пиши «данные» и формы вроде «данный», «данных», «данным». Говори «логин и пароль», «этот чат», «позиция».'
  }
];

const offPlatform = [
  {
    id: 'other-platform',
    pattern: platformPattern,
    flags: 'i',
    tellModel: 'Не направляй в Telegram, FunPay, WhatsApp, VK, Viber и не пиши их названия, сокращения tg, тг, fp, фп.'
  },
  {
    id: 'link',
    pattern: linkPattern,
    flags: 'i',
    tellModel: 'Не присылай ссылки и адреса сайтов.'
  },
  {
    id: 'phone',
    pattern: phonePattern,
    flags: 'i',
    tellModel: 'Не присылай номера телефонов.'
  },
  {
    id: 'username',
    pattern: usernamePattern,
    flags: 'i',
    tellModel: 'Не присылай @имена.'
  },
  {
    id: 'elsewhere',
    pattern: elsewherePattern,
    flags: 'i',
    tellModel: 'Не зови писать в другой чат, в личку или на другую площадку. Общение только здесь.'
  }
];

const telegramOffPlatform = [
  {
    id: 'other-platform',
    pattern: telegramPlatformPattern,
    flags: 'i',
    tellModel: 'Не направляй в FunPay, WhatsApp, VK и Viber.'
  },
  {
    id: 'link',
    pattern: telegramLinkPattern,
    flags: 'i',
    tellModel: 'Не присылай ссылки на другие площадки.'
  },
  offPlatform[2],
  offPlatform[3],
  offPlatform[4]
];

module.exports = {
  persona,
  faq,
  format,
  handoffText,
  greetingFallback,
  retryNote,
  handoffIf,
  priceAsk,
  forbidden: {
    avito: [...avitoWords, ...offPlatform],
    telegram: telegramOffPlatform
  },
  clientTexts() {
    return [persona, faq, format, handoffText, greetingFallback, retryNote];
  }
};
