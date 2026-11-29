// Оплата из CRM. Чаты не затрагиваются.
const PLATEGA_CRM = {
    linkUrl: 'https://pshubstore.ru/crm-link.php',
    statusUrl: 'https://pshubstore.ru/crm-status.php',
    key: 'pshub_crm_7kQ2mN4vR8wL3pX9cH6dF1sA',
    holdMs: 30 * 60 * 1000
};

const PAYMENT_METHOD_LABELS = {
    platega: 'Platega',
    card_vanya: 'Карта Ваня',
    card_vadim: 'Карта Вадим',
    card_hihi: 'Карта Хихи',
    card_danil: 'Карта Данил',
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
        const response = await fetch(PLATEGA_CRM.linkUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Crm-Key': PLATEGA_CRM.key
            },
            body: JSON.stringify({
                amount: ctx.price,
                description,
                platform: ctx.marketplace
            }),
            signal: AbortSignal.timeout(15000)
        });
        const raw = await response.text();
        try {
            created = JSON.parse(raw);
        } catch (parseError) {
            throw new Error(response.status === 404
                ? 'На сайте ещё нет файла crm-link.php. Его нужно залить в public_html.'
                : 'Сайт не вернул ссылку');
        }
        if (!response.ok || !created.ok || !created.url) {
            throw new Error(created.error || 'Не удалось создать ссылку');
        }
    } catch (error) {
        const timedOut = error && (error.name === 'TimeoutError' || error.name === 'AbortError');
        const message = timedOut
            ? 'Сайт pshubstore.ru не ответил. Файл crm-link.php нужно залить в public_html.'
            : (error.message || 'Не удалось создать ссылку');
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
    await copyPaymentLink(created.url);
    const box = document.getElementById('saleModalContent');
    if (box) {
        box.innerHTML = `
            <h2 style="text-align:center;margin-bottom:12px;">Ссылка на оплату</h2>
            <p style="text-align:center;color:#64748b;margin-bottom:14px;">${description} · ${moneyLabel(ctx.price)} · ${marketLabel(ctx.marketplace)}</p>
            <input id="plategaLinkField" readonly value="${created.url.replace(/"/g, '&quot;')}" style="width:100%;padding:12px;border:2px solid #e2e8f0;border-radius:8px;font-size:14px;">
            <p style="margin:12px 0;color:#92400e;font-size:14px;">${reserved
                ? 'Ссылка уже скопирована. Позиция жёлтая 30 минут, данные откроются после оплаты.'
                : 'Ссылка уже скопирована. Позиция не зарезервировалась — обнови страницу и проверь, не занята ли она.'}</p>
            <button type="button" class="btn btn-success" id="plategaCopyAgain" style="width:100%;padding:14px;">Скопировать ещё раз</button>
        `;
        document.getElementById('plategaCopyAgain').onclick = async () => {
            await copyPaymentLink(created.url);
            showNotification('Ссылка скопирована', 'success');
        };
    }
    showNotification('Ссылка скопирована', 'success');
    refreshOpenSearch();
}
window.startPlategaSale = startPlategaSale;

function refreshOpenSearch() {
    const cached = window.lastPositionSearch;
    if (cached && typeof displaySearchResults === 'function') {
        displaySearchResults(cached.accounts, cached.title, { animate: false });
    }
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
        if (!current || current.status !== 'pending') return current;
        return Object.assign({}, current, { status: 'paid', saleId, paidAt: Date.now() });
    });
    const saved = tx.snapshot.val();
    if (!saved || saved.status !== 'paid' || !saved.saleId) return;
    const saleRef = firebase.database().ref('sales/' + saved.saleId);
    const existing = await saleRef.once('value');
    if (!existing.exists()) {
        const sale = buildPaidSale(saved);
        if (window.dataSync && window.dataSync.saveSale) await window.dataSync.saveSale(sale);
        else await saleRef.set(sale);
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
        if (Number(hold.expiresAt) <= Date.now()) {
            await expireHold(hold);
            continue;
        }
        if (!hold.orderId) continue;
        try {
            const response = await fetch(`${PLATEGA_CRM.statusUrl}?order=${encodeURIComponent(hold.orderId)}`, {
                headers: { 'X-Crm-Key': PLATEGA_CRM.key }
            });
            const data = await response.json();
            if (data.status === 'paid') await settlePaidHold(hold);
            if (data.status === 'canceled') {
                await firebase.database().ref('paymentHolds/' + hold.id).transaction((current) => {
                    if (!current || current.status !== 'pending') return current;
                    return Object.assign({}, current, { status: 'expired' });
                });
            }
        } catch (error) {
            console.warn('Статус оплаты не проверен', error);
        }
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
