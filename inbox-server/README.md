# PSHub Inbox (Avito → CRM)

Сервис входящих чатов Авито для CRM 3.0.

## На VPS

```bash
cd /var/www/pshub-inbox
# скопировать эту папку inbox-server
cp .env.example .env
# заполнить AVITO_* и INBOX_API_KEY
npm i
pm2 start ecosystem.config.cjs
```

Nginx (пример):

```nginx
location /inbox/ {
  proxy_pass http://127.0.0.1:3010/inbox/;
  proxy_http_version 1.1;
  proxy_set_header Host $host;
  proxy_set_header X-Real-IP $remote_addr;
}
```

Подписка webhook:

```bash
cd /var/www/pshub-inbox && node src/subscribe.js
```

В CRM → Чаты → «Настройка подключения»:  
URL `https://147.45.149.39.sslip.io/inbox`, ключ = `INBOX_API_KEY`.

## ИИ-автоответы

Тон, ответы и запрещённые слова правятся в `src/ai-prompt.js`. На Авито нельзя писать «аккаунт», «данные» и уводить клиента на другую площадку: это есть и в промпте, и в фильтре перед отправкой.

В `.env`:

```
AI_ENABLED=1
AI_DEBOUNCE_SEC=4
AI_MANAGER_WAIT_SEC=45
LLM_BASE_URL=https://api.openai.com/v1
LLM_API_KEY=ключ
LLM_MODEL=gpt-4o-mini
AVITO_WEBHOOK_SECRET=случайнаяСтрокаБезПробелов
TELEGRAM_WEBHOOK_SECRET=другаяСтрока
```

Ключ модели только в `.env` на сервере. В браузер он не попадает.

Включение:

1. Заполнить переменные выше. `AI_ENABLED=1` — аварийный рубильник. Без него ИИ молчит, даже если тумблер в чатах включён.
2. `pm2 restart pshub-inbox` из этой папки (или `pm2 start ecosystem.config.cjs`, если процесс ещё не запущен).
3. Сразу перерегистрировать вебхук Авито, если задан `AVITO_WEBHOOK_SECRET` или сменился URL: `node src/subscribe.js`. Секрет становится частью пути `/inbox/api/avito/webhook/<секрет>`. Старый адрес без секрета после этого отвечает 401, поэтому шаг сразу после рестарта. Авито не подписывает тело запроса, поэтому секрет в URL — единственная проверка.
4. Для Telegram задать `TELEGRAM_WEBHOOK_SECRET` и заново вызвать подписку (`POST /inbox/api/telegram/subscribe` с ключом inbox). Пока секрета нет, ИИ в Telegram молчит.
5. В Чатах админ включает тумблер «ИИ вкл». Он пишется в Firebase `inboxSettings/aiEnabled`. Нужны оба: env и тумблер.

ИИ отвечает сам на новое входящее, если диалог никто не держит, либо менеджер принял его и молчит дольше `AI_MANAGER_WAIT_SEC`. После ответа менеджера автоответ в этом заходе останавливается. Опасные темы (возврат, скидка, наличие, вход, жалоба, фото, голос) получают короткую фразу, что коллега скоро ответит, и метку «Нужен человек».

Проверка без сети: `npm test`.
