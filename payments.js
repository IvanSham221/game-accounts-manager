// Оплата из CRM. Чаты не затрагиваются.
const PLATEGA_CRM = {
    linkUrl: 'https://pshubstore.ru/crm-link.php',
    statusUrl: 'https://pshubstore.ru/crm-status.php',
    cancelUrl: 'https://pshubstore.ru/crm-cancel.php',
    key: 'pshub_crm_7kQ2mN4vR8wL3pX9cH6dF1sA',
    holdMs: 30 * 60 * 1000
};

const PAYMENT_METHOD_LABELS = {
    platega: 'Platega',
    card_vanya: 'Иван',
    card_vadim: 'Вадим',
    card_hihi: 'Хихи',
    card_danil: 'Данил',
    funpay: 'Funpay'
};

const MARKET_LABELS = {
    funpay: 'Funpay',
    telegram: 'Telegram',
    avito: 'Avito'
};

window.paymentHolds = window.paymentHolds || [];

function paymentHoldKey(accountId, positionType, positionIndex) {
    return `h_${accountId}_${positionType}_${positionIndex}`.replace(/[.#$/\[\]]/g, '_');
}

function findPaymentHold(accountId, positionType, positionIndex) {
    const now = Date.now();
    return (window.paymentHolds || []).find((hold) => {
        return typeof sameId === 'function'
            && sameId(hold.accountId, accountId)
            && hold.positionType === positionType
            && Number(hold.positionIndex) === Number(positionIndex)
            && hold.status === 'pending'
            && Number(hold.expiresAt) > now;
    }) || null;
}
window.findPaymentHold = findPaymentHold;

function setSaleModalStatus(message, isError) {
    const box = document.getElementById('saleModalContent');
    if (!box) return;
    let note = document.getElementById('plategaStatus');
    if (!note) {
        note = document.createElement('div');
        note.id = 'plategaStatus';
        box.appendChild(note);
    }
    note.style.cssText = isError
        ? 'margin-top:14px;padding:12px 14px;border-radius:10px;background:#fef2f2;color:#b91c1c;font-weight:700;'
        : 'margin-top:14px;padding:12px 14px;border-radius:10px;background:#fef3c7;color:#92400e;font-weight:700;';
    note.textContent = message;
}

function marketLabel(code) {
    return MARKET_LABELS[code] || code || '';
}

function moneyLabel(value) {
    const number = Number(value) || 0;
    return number.toLocaleString('ru-RU', { maximumFractionDigits: 0 }) + ' ₽';
}

function escHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[ch]));
}

function clientPayMessage(url) {
    return [
        'Оплата проходит по ссылке через банковский эквайринг.',
        url,
        'Ссылка действует 20 минут.'
    ].join('\n');
}

function renderPayLinkSheet(url, description, price, marketplace, reserved, chatId) {
    const note = reserved
        ? (chatId
            ? 'Отправляю клиенту в чат. Слот жёлтый 30 минут.'
            : 'Текст уже в буфере, его можно сразу отправить клиенту. Слот жёлтый 30 минут.')
        : 'Текст уже в буфере. Слот не зарезервировался — обнови страницу и проверь, не занят ли он.';
    const sendButton = chatId
        ? '<button type="button" id="plategaSendClient">Отправить</button>'
        : '';
    return `
        <div class="pay-sheet">
            <div class="pay-sheet-kicker">Клиенту</div>
            <div class="pay-sheet-price">${escHtml(moneyLabel(price))}</div>
            <div class="pay-sheet-meta">${escHtml(description)} · ${escHtml(marketLabel(marketplace))}</div>
            <div class="pay-sheet-link">
                <textarea id="plategaLinkField" readonly rows="4">${escHtml(clientPayMessage(url))}</textarea>
                <div class="pay-sheet-link-actions">
                    ${sendButton}
                    <button type="button" id="plategaCopyAgain">Копировать</button>
                </div>
            </div>
            <p class="pay-sheet-note">${note}</p>
        </div>
    `;
}

async function sendPayLinkToChat(url, chatId) {
    if (!chatId || typeof window.inboxReply !== 'function') {
        throw new Error('Чат для отправки не открыт');
    }
    await window.inboxReply(clientPayMessage(url), chatId);
}

function wirePayLinkSheet(url, chatId, autoSend) {
    const copyButton = document.getElementById('plategaCopyAgain');
    if (copyButton) {
        copyButton.onclick = async () => {
            const ok = await copyPaymentLink(clientPayMessage(url));
            copyButton.textContent = ok ? 'Скопировано' : 'Не вышло';
            setTimeout(() => { copyButton.textContent = 'Копировать'; }, 1400);
        };
    }
    const sendButton = document.getElementById('plategaSendClient');
    const markSent = () => {
        const note = document.querySelector('.pay-sheet-note');
        if (note) note.textContent = 'Сообщение ушло клиенту. Слот жёлтый 30 минут.';
        if (sendButton) sendButton.textContent = 'Отправлено';
    };
    const send = async () => {
        if (sendButton) sendButton.disabled = true;
        try {
            await sendPayLinkToChat(url, chatId);
            markSent();
        } catch (error) {
            showNotification(error.message || 'Не отправилось клиенту', 'error');
        } finally {
            if (sendButton) sendButton.disabled = false;
        }
    };
    if (sendButton) sendButton.onclick = send;
    if (autoSend && chatId) send();
}

async function copyPaymentLink(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch (error) {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.left = '-9999px';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        area.remove();
        return ok;
    }
}

async function requestPaymentLink(body) {
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const response = await fetch(PLATEGA_CRM.linkUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Crm-Key': PLATEGA_CRM.key
                },
                body: JSON.stringify(body),
                signal: AbortSignal.timeout(20000)
            });
            const raw = await response.text();
            let created;
            try {
                created = JSON.parse(raw);
            } catch (parseError) {
                throw new Error(response.status === 404
                    ? 'crm-link.php не открывается'
                    : 'Сайт не вернул ссылку');
            }
            if (!response.ok || !created.ok || !created.url) {
                throw new Error(created.error || 'Не удалось создать ссылку');
            }
            return created;
        } catch (error) {
            const timedOut = error && (error.name === 'TimeoutError' || error.name === 'AbortError');
            lastError = new Error(timedOut
                ? 'Сайт pshubstore.ru не ответил вовремя. Файлы на месте, хостинг завис. Нажми ещё раз.'
                : (error.message || 'Не удалось создать ссылку'));
            if (!timedOut) break;
        }
    }
    throw lastError;
}

async function startPlategaSale(ctx) {
    const user = security.getCurrentUser();
    if (!user) {
        showNotification('Сначала войдите в CRM', 'warning');
        return;
    }
    const existing = findPaymentHold(ctx.account.id, ctx.positionType, ctx.positionIndex);
    if (existing) {
        showNotification('Эта позиция уже ждёт оплату', 'warning');
        return;
    }

    const description = `${ctx.account.gameName} ${ctx.positionName}`.trim();
    setSaleModalStatus('Создаю ссылку...');
    let created;
    try {
        created = await requestPaymentLink({
            amount: ctx.price,
            description,
            platform: ctx.marketplace
        });
    } catch (error) {
        const message = error.message || 'Не удалось создать ссылку';
        setSaleModalStatus(message, true);
        showNotification(message, 'error', 6000);
        return;
    }

    const now = Date.now();
    const hold = {
        id: paymentHoldKey(ctx.account.id, ctx.positionType, ctx.positionIndex),
        accountId: ctx.account.id,
        accountLogin: ctx.account.psnLogin || '',
        gameName: ctx.account.gameName || '',
        positionType: ctx.positionType,
        positionName: ctx.positionName,
        positionIndex: Number(ctx.positionIndex),
        price: ctx.price,
        marketplace: ctx.marketplace,
        paymentMethod: 'platega',
        notes: ctx.notes || '',
        orderId: created.order,
        payUrl: created.url,
        status: 'pending',
        soldBy: user.username,
        soldByName: user.name,
        managerRole: user.role,
        createdAt: now,
        expiresAt: now + PLATEGA_CRM.holdMs,
        saleId: '',
        dismissed: false
    };
    const inbox = window.inboxSaleContext;
    if (inbox?.chatId) {
        hold.inboxChatId = String(inbox.chatId);
        hold.inboxLinkAccount = true;
    }

    let reserved = false;
    try {
        const ref = firebase.database().ref('paymentHolds/' + hold.id);
        const tx = await ref.transaction((current) => {
            if (current && current.status === 'pending' && Number(current.expiresAt) > Date.now()) {
                return;
            }
            return hold;
        });
        reserved = Boolean(tx.committed);
    } catch (error) {
        reserved = false;
    }
    if (!reserved) {
        setSaleModalStatus('Ссылка создана, но позиция не зарезервировалась. Обнови страницу и проверь, не занята ли она.', true);
    }

    window.paymentHolds = (window.paymentHolds || []).filter((item) => item.id !== hold.id);
    if (reserved) window.paymentHolds.push(hold);
    await copyPaymentLink(clientPayMessage(created.url));
    const box = document.getElementById('saleModalContent');
    if (box) {
        const chatId = hold.inboxChatId || '';
        box.innerHTML = renderPayLinkSheet(created.url, description, ctx.price, ctx.marketplace, reserved, chatId);
        wirePayLinkSheet(created.url, chatId, Boolean(chatId && reserved));
    }
    refreshOpenSearch();
}
window.startPlategaSale = startPlategaSale;

async function startPlategaCart(ctx) {
    const user = security.getCurrentUser();
    if (!user) {
        showNotification('Сначала войдите в CRM', 'warning');
        return false;
    }
    const items = ctx.items || [];
    if (!items.length) return false;
    const total = items.reduce((sum, item) => sum + (Number(item.price) || 0), 0);
    const names = items.map((item) => `${item.account.gameName || ''} ${item.positionName || ''}`.trim());
    let description = names.join(', ');
    if (description.length > 120) description = `${items.length} позиций`;
    setSaleModalStatus('Создаю ссылку...');
    let created;
    try {
        created = await requestPaymentLink({
            amount: total,
            description,
            platform: ctx.marketplace
        });
    } catch (error) {
        const message = error.message || 'Не удалось создать ссылку';
        setSaleModalStatus(message, true);
        showNotification(message, 'error', 6000);
        return false;
    }

    const now = Date.now();
    let reservedCount = 0;
    for (const item of items) {
        const hold = {
            id: paymentHoldKey(item.account.id, item.positionType, item.positionIndex),
            accountId: item.account.id,
            accountLogin: item.account.psnLogin || '',
            gameName: item.account.gameName || '',
            positionType: item.positionType,
            positionName: item.positionName,
            positionIndex: Number(item.positionIndex),
            price: Number(item.price) || 0,
            marketplace: ctx.marketplace,
            paymentMethod: 'platega',
            notes: ctx.notes || '',
            orderId: created.order,
            payUrl: created.url,
            status: 'pending',
            soldBy: user.username,
            soldByName: user.name,
            managerRole: user.role,
            createdAt: now,
            expiresAt: now + PLATEGA_CRM.holdMs,
            saleId: '',
            dismissed: false
        };
        const inbox = window.inboxSaleContext;
        if (inbox?.chatId) {
            hold.inboxChatId = String(inbox.chatId);
            hold.inboxLinkAccount = inbox.linkAccount !== false;
        }
        let reserved = false;
        try {
            const ref = firebase.database().ref('paymentHolds/' + hold.id);
            const tx = await ref.transaction((current) => {
                if (current && current.status === 'pending' && Number(current.expiresAt) > Date.now()) return;
                return hold;
            });
            reserved = Boolean(tx.committed);
        } catch (error) {
            reserved = false;
        }
        if (reserved) {
            reservedCount += 1;
            window.paymentHolds = (window.paymentHolds || []).filter((row) => row.id !== hold.id);
            window.paymentHolds.push(hold);
        }
    }

    await copyPaymentLink(clientPayMessage(created.url));
    const box = document.getElementById('saleModalContent');
    if (box) {
        const chatId = window.inboxSaleContext?.chatId ? String(window.inboxSaleContext.chatId) : '';
        const sheetNote = reservedCount === items.length
            ? (chatId
                ? 'Отправляю клиенту в чат. Позиции жёлтые 30 минут.'
                : 'Текст уже в буфере, его можно сразу отправить клиенту. Позиции жёлтые 30 минут.')
            : 'Текст уже в буфере. Не все позиции зарезервировались — обнови страницу и проверь корзину.';
        box.innerHTML = renderPayLinkSheet(created.url, description, total, ctx.marketplace, true, chatId)
            .replace('Отправляю клиенту в чат. Слот жёлтый 30 минут.', sheetNote)
            .replace('Текст уже в буфере, его можно сразу отправить клиенту. Слот жёлтый 30 минут.', sheetNote);
        wirePayLinkSheet(created.url, chatId, Boolean(chatId && reservedCount === items.length));
    }
    refreshOpenSearch();
    return true;
}
window.startPlategaCart = startPlategaCart;

function renderHoldSheet(hold) {
    const minutes = Math.max(1, Math.ceil((Number(hold.expiresAt) - Date.now()) / 60000));
    const who = hold.soldByName || hold.soldBy || 'менеджер';
    const title = `${hold.gameName || ''} ${hold.positionName || ''}`.trim();
    return `
        <div class="pay-sheet">
            <div class="pay-sheet-kicker">Ждёт оплату</div>
            <div class="pay-sheet-price">${escHtml(moneyLabel(hold.price))}</div>
            <div class="pay-sheet-meta">${escHtml(title)} · ${escHtml(marketLabel(hold.marketplace))} · ${escHtml(who)}</div>
            <p class="pay-sheet-note">Слот занят ещё около ${minutes} мин. Если отменить, ссылка перестанет принимать оплату, а позиция снова станет свободной.</p>
            <div class="pay-sheet-actions">
                <button type="button" class="pay-sheet-btn-quiet" id="keepHoldBtn">Оставить</button>
                <button type="button" class="pay-sheet-btn-danger" id="cancelHoldBtn">Отменить</button>
            </div>
        </div>
    `;
}

function openPaymentHold(hold) {
    const box = document.getElementById('saleModalContent');
    if (!box || !hold) return;
    box.innerHTML = renderHoldSheet(hold);
    const keep = document.getElementById('keepHoldBtn');
    const cancel = document.getElementById('cancelHoldBtn');
    if (keep) keep.onclick = () => closeAnyModal('saleModal');
    if (cancel) cancel.onclick = () => cancelPaymentHold(hold);
    openModal('saleModal');
}
window.openPaymentHold = openPaymentHold;

async function releaseHold(hold) {
    const ref = firebase.database().ref('paymentHolds/' + hold.id);
    await ref.transaction((current) => {
        if (!current || current.status !== 'pending') return current;
        return Object.assign({}, current, { status: 'canceled', canceledAt: Date.now() });
    });
    window.paymentHolds = (window.paymentHolds || []).map((item) => {
        return item.id === hold.id ? Object.assign({}, item, { status: 'canceled' }) : item;
    });
    refreshOpenSearch();
}

async function cancelPaymentHold(hold) {
    const button = document.getElementById('cancelHoldBtn');
    if (button) {
        button.disabled = true;
        button.textContent = 'Отменяю…';
    }
    let data = null;
    try {
        const response = await fetch(PLATEGA_CRM.cancelUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Crm-Key': PLATEGA_CRM.key
            },
            body: JSON.stringify({ order: hold.orderId }),
            signal: AbortSignal.timeout(15000)
        });
        const raw = await response.text();
        try {
            data = JSON.parse(raw);
        } catch (parseError) {
            throw new Error(response.status === 404
                ? 'На сайт ещё не залит crm-cancel.php. Слот оставлен жёлтым, ссылка пока работает.'
                : 'Сайт не подтвердил отмену');
        }
        if (!response.ok || !data.ok) {
            throw new Error(data.error || 'Не удалось отменить ссылку');
        }
    } catch (error) {
        const timedOut = error && (error.name === 'TimeoutError' || error.name === 'AbortError');
        const message = timedOut
            ? 'Сайт не ответил. Слот оставлен жёлтым, ссылка пока работает.'
            : (error.message || 'Не удалось отменить ссылку');
        if (button) {
            button.disabled = false;
            button.textContent = 'Отменить';
        }
        setSaleModalStatus(message, true);
        return;
    }

    try {
        await releaseHold(hold);
        const siblings = (window.paymentHolds || []).filter((item) => item.orderId === hold.orderId
            && item.id !== hold.id
            && item.status === 'pending');
        for (const sibling of siblings) {
            await releaseHold(sibling);
        }
    } catch (error) {
        setSaleModalStatus('Ссылка уже не примет оплату, но слот не освободился. Нажми отмену ещё раз.', true);
        if (button) {
            button.disabled = false;
            button.textContent = 'Отменить';
        }
        return;
    }

    const box = document.getElementById('saleModalContent');
    if (box) {
        box.innerHTML = `
            <div class="pay-sheet">
                <div class="pay-sheet-kicker">Отменено</div>
                <div class="pay-sheet-price">${escHtml(moneyLabel(hold.price))}</div>
                <p class="pay-sheet-note">Ссылка больше не принимает оплату. Позиция снова свободна.</p>
                <div class="pay-sheet-actions">
                    <button type="button" class="pay-sheet-btn-primary" id="closeCanceledHold">Закрыть</button>
                </div>
            </div>
        `;
        const closeButton = document.getElementById('closeCanceledHold');
        if (closeButton) closeButton.onclick = () => closeAnyModal('saleModal');
    }
}

function refreshOpenSearch() {
    const cached = window.lastPositionSearch;
    const searchMovedOn = cached && cached.seq != null && cached.seq !== window.__managerSearchSeq;
    if (cached && !searchMovedOn && typeof displaySearchResults === 'function') {
        displaySearchResults(cached.accounts, cached.title, { animate: false });
    }
    if (typeof window.inboxPaintHolds === 'function') window.inboxPaintHolds();
}

function ensureToastStack() {
    let stack = document.getElementById('plategaToasts');
    if (stack) return stack;
    stack = document.createElement('div');
    stack.id = 'plategaToasts';
    stack.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:100000;display:flex;flex-direction:column;gap:10px;width:min(320px,calc(100vw - 32px));';
    document.body.appendChild(stack);
    return stack;
}

function renderPaymentToasts() {
    const stack = ensureToastStack();
    const user = typeof security !== 'undefined' ? security.getCurrentUser() : null;
    const mine = (window.paymentHolds || []).filter((hold) => {
        return hold.status === 'paid' && !hold.dismissed && user && hold.soldBy === user.username;
    });
    stack.innerHTML = mine.map((hold) => `
        <button type="button" data-hold="${hold.id}" style="text-align:left;border:none;cursor:pointer;border-radius:14px;padding:14px 16px;background:#16a34a;color:white;box-shadow:0 10px 30px rgba(22,163,74,.35);">
            <div style="font-size:13px;opacity:.85;">Оплата прошла</div>
            <div style="font-size:18px;font-weight:800;margin:4px 0;">${moneyLabel(hold.price)}</div>
            <div style="font-weight:700;">${hold.gameName || 'Игра'} · ${hold.positionName || ''}</div>
            <div style="font-size:13px;opacity:.9;">${marketLabel(hold.marketplace)}</div>
        </button>
    `).join('');
    stack.querySelectorAll('[data-hold]').forEach((button) => {
        button.onclick = () => openPaidHold(button.getAttribute('data-hold'));
    });
}

async function ensureAccountLoaded(accountId) {
    if (typeof accounts !== 'undefined' && accounts.find((item) => sameId(item.id, accountId))) return;
    const snap = await firebase.database().ref('accounts/' + accountId).once('value');
    if (!snap.exists()) return;
    accounts.push(snap.val());
}

async function ensureSaleLoaded(saleId) {
    if (typeof sales !== 'undefined' && sales.find((item) => String(item.id) === String(saleId))) return;
    const snap = await firebase.database().ref('sales/' + saleId).once('value');
    if (snap.exists()) sales.push(snap.val());
}

async function openPaidHold(holdId) {
    const hold = (window.paymentHolds || []).find((item) => item.id === holdId);
    if (!hold) return;
    await ensureAccountLoaded(hold.accountId);
    if (hold.saleId) await ensureSaleLoaded(hold.saleId);
    if (typeof showAccountDataAfterSale === 'function') {
        showAccountDataAfterSale(hold.accountId, hold.saleId);
    }
    await firebase.database().ref('paymentHolds/' + hold.id).update({ dismissed: true });
}

function buildPaidSale(hold) {
    const timestamp = Date.now();
    const moscow = new Date(timestamp + 3 * 60 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    const date = `${moscow.getUTCFullYear()}-${pad(moscow.getUTCMonth() + 1)}-${pad(moscow.getUTCDate())}`;
    const time = `${pad(moscow.getUTCHours())}:${pad(moscow.getUTCMinutes())}`;
    const sale = {
        id: hold.saleId,
        accountId: hold.accountId,
        accountLogin: hold.accountLogin,
        gameName: hold.gameName,
        positionType: hold.positionType,
        positionName: hold.positionName,
        price: Number(hold.price) || 0,
        originalPrice: null,
        commission: 0,
        commissionPercent: 0,
        date,
        time,
        datetime: `${date} ${time}`,
        notes: hold.notes || hold.payUrl || '',
        timestamp,
        createdTimestamp: timestamp,
        sold: true,
        positionIndex: Number(hold.positionIndex),
        soldBy: hold.soldBy,
        soldByName: hold.soldByName,
        managerRole: hold.managerRole,
        marketplace: hold.marketplace || 'telegram',
        paymentMethod: 'platega',
        commissionApplied: false,
        timezone: 'Europe/Moscow',
        timezoneOffset: '+03:00',
        plategaOrder: hold.orderId
    };
    if (typeof attachSaleEconomics === 'function') attachSaleEconomics(sale);
    return sale;
}

async function settlePaidHold(hold) {
    await ensureAccountLoaded(hold.accountId);
    const saleId = `${hold.accountId}_${hold.positionType}_${hold.positionIndex}_${hold.createdAt}`;
    const ref = firebase.database().ref('paymentHolds/' + hold.id);
    const tx = await ref.transaction((current) => {
        if (!current || current.saleId) return current;
        if (current.status !== 'pending' && current.status !== 'expired') return current;
        return Object.assign({}, current, { status: 'paid', saleId, paidAt: Date.now() });
    });
    const saved = tx.snapshot.val();
    if (!saved || saved.status !== 'paid' || !saved.saleId) return;
    const saleRef = firebase.database().ref('sales/' + saved.saleId);
    const existing = await saleRef.once('value');
    if (!existing.exists()) {
        const sale = buildPaidSale(saved);
        if (typeof sales !== 'undefined' && !sales.some((item) => item.id === sale.id)) sales.push(sale);
        if (window.dataSync && window.dataSync.saveSale) await window.dataSync.saveSale(sale);
        else await saleRef.set(sale);
        if (typeof compactSalesAfterDelete === 'function') await compactSalesAfterDelete(sale);
    }
    if (saved.inboxChatId && !saved.inboxSentAt && typeof window.deliverPaidInboxSale === 'function') {
        try {
            await window.deliverPaidInboxSale(saved);
        } catch (error) {
            console.warn('Автоотправка после оплаты', error);
        }
    }
    refreshOpenSearch();
}

async function expireHold(hold) {
    const ref = firebase.database().ref('paymentHolds/' + hold.id);
    await ref.transaction((current) => {
        if (!current || current.status !== 'pending') return current;
        if (Number(current.expiresAt) > Date.now()) return current;
        return Object.assign({}, current, { status: 'expired' });
    });
    refreshOpenSearch();
}

let paymentPollTimer = null;

async function pollPaymentHolds() {
    const pending = (window.paymentHolds || []).filter((hold) => hold.status === 'pending');
    for (const hold of pending) {
        if (!hold.orderId) continue;
        let data = null;
        try {
            const response = await fetch(`${PLATEGA_CRM.statusUrl}?order=${encodeURIComponent(hold.orderId)}`, {
                headers: { 'X-Crm-Key': PLATEGA_CRM.key }
            });
            data = await response.json();
        } catch (error) {
            console.warn('Статус оплаты не проверен', error);
            continue;
        }
        if (data.status === 'paid') {
            await settlePaidHold(hold);
            continue;
        }
        if (data.status === 'canceled') {
            await firebase.database().ref('paymentHolds/' + hold.id).transaction((current) => {
                if (!current || current.status !== 'pending') return current;
                return Object.assign({}, current, { status: 'expired' });
            });
            continue;
        }
        if (Number(hold.expiresAt) <= Date.now()) await expireHold(hold);
    }
}

function watchPaymentHolds() {
    if (!firebase?.database || window.__paymentHoldsWatch) return;
    window.__paymentHoldsWatch = true;
    firebase.database().ref('paymentHolds').on('value', (snapshot) => {
        window.paymentHolds = snapshot.exists() ? Object.values(snapshot.val() || {}) : [];
        renderPaymentToasts();
        refreshOpenSearch();
    });
    paymentPollTimer = setInterval(pollPaymentHolds, 12000);
    pollPaymentHolds();
}

if (document.body) watchPaymentHolds();
else document.addEventListener('DOMContentLoaded', watchPaymentHolds);
