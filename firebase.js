// firebase.js - ПОЛНОСТЬЮ ОТКЛЮЧАЕМ ПРОДАЖИ И АККАУНТЫ НА MANAGER.HTML

const firebaseConfig = {
    apiKey: "AIzaSyCYTyHQ6B6WovINxyI1R8Qnn7JXS8WnnE8",
    authDomain: "crm-pshub.firebaseapp.com",
    databaseURL: "https://crm-pshub-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "crm-pshub",
    storageBucket: "crm-pshub.firebasestorage.app",
    messagingSenderId: "720773477998",
    appId: "1:720773477998:web:3d3c61747c42833f7f987f"
};

console.log('🛠️ Инициализация Firebase...');

// ============================================================
// ★★★ ОПРЕДЕЛЯЕМ СТРАНИЦУ ★★★
// ============================================================
const currentPage = window.location.pathname.split('/').pop();
const isLoginPage = currentPage === 'login.html' || currentPage === 'index.html';
const isManagerPage = currentPage === 'manager.html';
const isWorkersPage = currentPage === 'workers.html';
const isChatsPage = currentPage === 'chats.html';
const needsSales = ['reports.html', 'sales.html'].includes(currentPage);
const needsAllAccounts = ['accounts.html', 'free-accounts.html', 'add-account.html', 'reports.html', 'sales.html'].includes(currentPage);

console.log(`📄 Текущая страница: ${currentPage}`);
console.log(`📊 Продажи нужны: ${needsSales ? 'ДА' : 'НЕТ'}`);
console.log(`👨‍💼 Manager page: ${isManagerPage ? 'ДА' : 'НЕТ'}`);
console.log(`📋 Все аккаунты нужны: ${needsAllAccounts ? 'ДА' : 'НЕТ'}`);

// Проверяем Firebase
if (typeof firebase !== 'undefined') {
    console.log('Версия Firebase:', firebase.SDK_VERSION);
}

try {
    if (!firebase.apps.length) {
        firebase.initializeApp(firebaseConfig);
    }
    console.log('✅ Firebase подключен');
} catch (error) {
    console.error('❌ Ошибка Firebase:', error);
}

// ============================================================
// БЕЗОПАСНОЕ СОХРАНЕНИЕ ПРОДАЖ В LOCALSTORAGE
// ============================================================
function waitForFirebaseUser() {
    if (!window.firebase || !firebase.auth) return Promise.resolve(null);
    if (firebase.auth().currentUser) return Promise.resolve(firebase.auth().currentUser);
    return new Promise((resolve) => {
        let settled = false;
        const finish = (user) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            try { unsub(); } catch (_) {}
            resolve(user || null);
        };
        const unsub = firebase.auth().onAuthStateChanged((user) => finish(user));
        const timer = setTimeout(() => finish(firebase.auth().currentUser), 4000);
    });
}

function readCachedSales() {
    try {
        const list = JSON.parse(localStorage.getItem('sales') || '[]');
        return Array.isArray(list) ? list : [];
    } catch (_) {
        return [];
    }
}

function safeSaveSales(salesArray) {
    try {
        if (!salesArray || salesArray.length === 0) {
            const existing = localStorage.getItem('sales');
            if (existing && existing !== '[]' && existing !== 'null') {
                console.warn('🛑 Пустой список продаж не записан поверх кеша');
                return false;
            }
            return true;
        }
        
        const MAX_CACHE = 500;
        let toSave = salesArray;
        if (salesArray.length > MAX_CACHE) {
            toSave = salesArray.slice(-MAX_CACHE);
            console.log(`📦 Кеш: ${toSave.length} из ${salesArray.length} продаж`);
        }
        localStorage.setItem('sales', JSON.stringify(toSave));
        return true;
    } catch (e) {
        console.warn('⚠️ Не удалось сохранить кеш продаж:', e);
        try {
            const emergency = salesArray.slice(-100);
            localStorage.setItem('sales', JSON.stringify(emergency));
        } catch (e2) {
            localStorage.removeItem('sales');
        }
        return false;
    }
}

function writeCacheSoon(key, value) {
    const run = () => {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch (e) {
            console.warn('Кеш не записан:', key, e);
        }
    };
    if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 1500 });
    else setTimeout(run, 50);
}

// ============================================================
// КЛАСС FIREBASE SYNC
// ============================================================
class FirebaseSync {
    constructor() {
        this.db = firebase.database();
        this.salesUpdateTimeout = null;
        this.initAllSync();
        this.setupSalesProtection();
    }

    setupSalesProtection() {
        console.log('🛡️ Активирую защиту продаж...');
        this.lastSalesUpdate = Date.now();
        this.salesUpdateQueue = [];
        this.isProcessingQueue = false;
    }

    // ============================================================
    // ИНИЦИАЛИЗАЦИЯ СЛУШАТЕЛЕЙ
    // ============================================================
    setupOnDemandAccounts() {
        const self = this;
        window.loadAccountsOnDemand = function() {
            if (self._accountsPromise) return self._accountsPromise;
            console.log('📥 Загружаем аккаунты...');
            self._accountsPromise = (async () => {
                try {
                    const snapshot = await self.db.ref('accounts').once('value');
                    const accountsArray = snapshot.exists() ? Object.values(snapshot.val() || {}) : [];
                    writeCacheSoon('accounts', accountsArray);
                    if (typeof window.accounts !== 'undefined') window.accounts = accountsArray;
                    if (typeof accounts !== 'undefined') accounts = accountsArray;
                    console.log(`✅ Загружено ${accountsArray.length} аккаунтов`);
                    return accountsArray;
                } catch (error) {
                    self._accountsPromise = null;
                    console.error('❌ Ошибка загрузки аккаунтов:', error);
                    const cached = JSON.parse(localStorage.getItem('accounts') || '[]');
                    if (typeof window.accounts !== 'undefined') window.accounts = cached;
                    if (typeof accounts !== 'undefined') accounts = cached;
                    return cached;
                }
            })();
            return self._accountsPromise;
        };
    }

    setupOnDemandGames() {
        const self = this;
        window.loadGamesOnDemand = function() {
            if (self._gamesPromise) return self._gamesPromise;
            self._gamesPromise = (async () => {
                try {
                    const snapshot = await self.db.ref('games').once('value');
                    const gamesArray = snapshot.exists() ? Object.values(snapshot.val() || {}) : [];
                    writeCacheSoon('games', gamesArray);
                    if (typeof window.games !== 'undefined') window.games = gamesArray;
                    if (typeof games !== 'undefined') games = gamesArray;
                    return gamesArray;
                } catch (error) {
                    self._gamesPromise = null;
                    const cached = JSON.parse(localStorage.getItem('games') || '[]');
                    if (typeof window.games !== 'undefined') window.games = cached;
                    if (typeof games !== 'undefined') games = cached;
                    return cached;
                }
            })();
            return self._gamesPromise;
        };
    }

    setupOnDemandSales() {
        const self = this;
        window.loadSalesOnDemand = async function(gameId, extraAccountIds) {
            console.log(`📥 Загружаем продажи для игры ${gameId}...`);
            window.__salesLoadError = '';
            const pick = (allSales) => {
                const sourceAccounts = (window.accounts && window.accounts.length) ? window.accounts : (typeof accounts !== 'undefined' ? accounts : []);
                const accountIds = new Set(
                    sourceAccounts.filter(acc => String(acc.gameId) === String(gameId)).map(acc => String(acc.id))
                );
                (extraAccountIds || []).forEach((id) => {
                    if (id != null && id !== '') accountIds.add(String(id));
                });
                return allSales.filter(sale => accountIds.has(String(sale.accountId)));
            };
            const publish = (gameSales) => {
                window.sales = gameSales;
                if (typeof sales !== 'undefined') sales = gameSales;
                return gameSales;
            };
            try {
                const user = await waitForFirebaseUser();
                if (!user) throw new Error('Нет входа в базу');
                const allSales = await self.reloadAllSales();
                const gameSales = pick(allSales);
                console.log(`✅ Загружено ${gameSales.length} продаж для игры`);
                return publish(gameSales);
            } catch (error) {
                console.error('❌ Ошибка загрузки продаж:', error);
                const cached = pick(readCachedSales());
                window.__salesLoadError = cached.length
                    ? 'Свежие продажи не пришли. Показаны сохранённые, часть слотов может быть неточной.'
                    : 'Продажи не загрузились. Слоты не показываю, чтобы проданные не выглядели свободными.';
                return publish(cached);
            }
        };
    }

    initAllSync() {
        if (isLoginPage) {
            console.log('⏭️ Слушатели базы не запускаются на этой странице');
            return;
        }
        // Чаты: без постоянных listeners, но база по запросу для привязки
        if (isChatsPage) {
            console.log('💬 Chats page — игры/аккаунты/продажи по запросу');
            this.setupOnDemandAccounts();
            this.setupOnDemandGames();
            this.setupOnDemandSales();
            return;
        }
        // ---- ИГРЫ (всегда) ----
        let resolveGames;
        this.gamesPromise = new Promise((resolve) => { resolveGames = resolve; });
        this.db.ref('games').on('value', (snapshot) => {
            const gamesArray = snapshot.exists() ? Object.values(snapshot.val() || {}) : [];
            if (!gamesArray.length && typeof games !== 'undefined' && games.length) {
                console.warn('🛑 Пустой снимок игр проигнорирован');
                if (resolveGames) {
                    resolveGames(games);
                    resolveGames = null;
                }
                return;
            }
            if (typeof games !== 'undefined') games = gamesArray;
            window.games = gamesArray;
            writeCacheSoon('games', gamesArray);
            if (resolveGames) {
                resolveGames(gamesArray);
                resolveGames = null;
            }
            console.log('🔄 Игры синхронизированы:', gamesArray.length);
        });

        // ============================================================
        // ★★★ АККАУНТЫ — ЗАПУСКАЕМ ТОЛЬКО ГДЕ НУЖНЫ ★★★
        // ============================================================
        if (needsAllAccounts) {
            console.log('📋 ЗАПУСКАЕМ слушатель аккаунтов (нужно для этой страницы)');
            
            // ---- ОСНОВНОЙ СЛУШАТЕЛЬ АККАУНТОВ ----
            let resolveAccounts;
            this.accountsPromise = new Promise((resolve) => { resolveAccounts = resolve; });
            this.db.ref('accounts').on('value', (snapshot) => {
                const accountsArray = snapshot.exists() ? Object.values(snapshot.val() || {}) : [];
                const hadAccounts = (typeof accounts !== 'undefined' && accounts.length) || (window.accounts && window.accounts.length);
                if (!accountsArray.length && hadAccounts) {
                    console.warn('🛑 Пустой снимок аккаунтов проигнорирован');
                    if (resolveAccounts) {
                        resolveAccounts(typeof accounts !== 'undefined' ? accounts : window.accounts);
                        resolveAccounts = null;
                    }
                    return;
                }
                if (typeof window.accounts !== 'undefined') window.accounts = accountsArray;
                if (typeof accounts !== 'undefined') accounts = accountsArray;
                writeCacheSoon('accounts', accountsArray);
                if (resolveAccounts) {
                    resolveAccounts(accountsArray);
                    resolveAccounts = null;
                }
                console.log('🔄 Аккаунты синхронизированы:', accountsArray.length);
            }, this);
            
        } else {
            console.log('⏭️ ПРОПУСКАЕМ слушатель аккаунтов (не нужно для этой страницы)');
            
            // ============================================================
            // ★★★ ДЛЯ MANAGER.HTML — ЗАГРУЖАЕМ АККАУНТЫ ТОЛЬКО ПО ЗАПРОСУ ★★★
            // ============================================================
            if (isManagerPage) {
                console.log('👨‍💼 Manager page — аккаунты будут загружены при поиске');
                this.setupOnDemandAccounts();
            }
        }

        // ============================================================
        // ★★★ ПРОДАЖИ — ЗАПУСКАЕМ ТОЛЬКО НА СТРАНИЦАХ, ГДЕ ОНИ НУЖНЫ ★★★
        // ============================================================
        if (needsSales) {
            console.log('📊 ЗАПУСКАЕМ слушатель продаж (нужно для этой страницы)');
            
            // ---- ОСНОВНОЙ СЛУШАТЕЛЬ ----
            let resolveSales;
            this.salesPromise = new Promise((resolve) => { resolveSales = resolve; });
            this.db.ref('sales').on('value', (snapshot) => {
                try {
                    const salesArray = snapshot.exists() ? Object.values(snapshot.val() || {}) : [];
                    const hadSales = (this._allSales && this._allSales.length) || (typeof sales !== 'undefined' && sales.length);
                    if (!salesArray.length && hadSales) {
                        console.warn('🛑 Пустой снимок продаж проигнорирован');
                        if (resolveSales) {
                            resolveSales(this._allSales || (typeof sales !== 'undefined' ? sales : []));
                            resolveSales = null;
                        }
                        return;
                    }
                    this._allSales = salesArray;
                    if (typeof window.sales !== 'undefined') window.sales = salesArray;
                    if (typeof sales !== 'undefined') sales = salesArray;
                    writeCacheSoon('sales', salesArray.length > 500 ? salesArray.slice(-500) : salesArray);
                    console.log(`🔄 Продажи синхронизированы: ${salesArray.length}`);
                    if (resolveSales) {
                        resolveSales(salesArray);
                        resolveSales = null;
                    } else {
                        const page = window.location.pathname.split('/').pop();
                        if (page === 'reports.html' && typeof generateReport === 'function') generateReport();
                        if (page === 'sales.html' && typeof renderSalesPage === 'function') renderSalesPage();
                    }
                } catch (error) {
                    console.error('❌ Ошибка синхронизации продаж:', error);
                    if (resolveSales) {
                        resolveSales([]);
                        resolveSales = null;
                    }
                }
            }, this);
            
        } else {
            console.log('⏭️ ПРОПУСКАЕМ слушатель продаж (не нужно для этой страницы)');
            
            // ============================================================
            // ★★★ ДЛЯ MANAGER.HTML — ЗАГРУЖАЕМ ПРОДАЖИ ТОЛЬКО ПО ЗАПРОСУ ★★★
            // ============================================================
            if (isManagerPage) {
                console.log('👨‍💼 Manager page — продажи будут загружены при поиске');
                this.setupOnDemandSales();
            }
        }

    }

    // ============================================================
    // ПОЛНАЯ СИНХРОНИЗАЦИЯ
    // ============================================================
    async ensureAllSales() {
        if (this._allSales) return this._allSales;
        if (this._allSalesPromise) return this._allSalesPromise;
        this._allSalesPromise = this.db.ref('sales').once('value').then((snapshot) => {
            this._allSales = snapshot.exists() ? Object.values(snapshot.val() || {}) : [];
            return this._allSales;
        }).catch((error) => {
            this._allSalesPromise = null;
            throw error;
        });
        return this._allSalesPromise;
    }

    async reloadAllSales() {
        const snapshot = await this.db.ref('sales').once('value');
        if (!snapshot.exists()) {
            if (this._allSales && this._allSales.length) return this._allSales;
            this._allSales = [];
            return this._allSales;
        }
        const fresh = Object.values(snapshot.val() || {});
        if (!fresh.length && this._allSales && this._allSales.length) return this._allSales;
        this._allSales = fresh;
        this._allSalesPromise = Promise.resolve(fresh);
        return fresh;
    }

    async forceFullSync() {
        try {
            console.log('🔄 Начинаем полную синхронизацию...');
            
            // Игры
            const gamesSnap = await this.db.ref('games').once('value');
            if (gamesSnap.exists()) {
                const gamesObj = gamesSnap.val();
                const gamesArray = Object.values(gamesObj || {});
                localStorage.setItem('games', JSON.stringify(gamesArray));
                if (typeof games !== 'undefined') games = gamesArray;
                console.log('✅ Игры синхронизированы:', gamesArray.length);
            }
            
            // Аккаунты — только если нужно
            if (needsAllAccounts || !isManagerPage) {
                const accountsSnap = await this.db.ref('accounts').once('value');
                if (accountsSnap.exists()) {
                    const accountsObj = accountsSnap.val();
                    const accountsArray = Object.values(accountsObj || {});
                    localStorage.setItem('accounts', JSON.stringify(accountsArray));
                    if (typeof accounts !== 'undefined') accounts = accountsArray;
                    console.log('✅ Аккаунты синхронизированы:', accountsArray.length);
                }
            } else {
                console.log('⏭️ Пропускаем загрузку аккаунтов (будут загружены при поиске)');
            }
            
            // Продажи — только если нужно
            if (needsSales) {
                const salesSnap = await this.db.ref('sales').once('value');
                if (salesSnap.exists()) {
                    const salesObj = salesSnap.val();
                    const salesArray = Object.values(salesObj || {});
                    safeSaveSales(salesArray);
                    if (typeof window.sales !== 'undefined') window.sales = salesArray;
                    if (typeof sales !== 'undefined') sales = salesArray;
                    console.log('✅ Продажи синхронизированы:', salesArray.length);
                }
            } else {
                console.log('⏭️ Пропускаем загрузку продаж (будут загружены при поиске)');
            }

            console.log('✅ Полная синхронизация завершена');
            return { success: true };
            
        } catch (error) {
            console.error('❌ Ошибка полной синхронизации:', error);
            return { success: false, error: error.message };
        }
    }

    // ============================================================
    // СОХРАНЕНИЕ ДАННЫХ В FIREBASE
    // ============================================================
    async saveDataToFirebase(dataType, data) {
        console.log(`💾 СОХРАНЕНИЕ в Firebase: ${dataType}`);
        
        if (!this.db) {
            console.error('❌ Firebase Database не доступен');
            throw new Error('Firebase Database не инициализирован');
        }
        
        try {
            if (dataType === 'sales') {
                return await this.saveSalesSafely(data);
            }

            if (Array.isArray(data)) {
                const blocked = await this.blockPartialOverwrite(dataType, data);
                if (blocked) return blocked;
            }
            
            const dataObj = {};
            if (Array.isArray(data)) {
                data.forEach(item => {
                    const key = item.id || item.username || Date.now() + Math.random();
                    dataObj[key] = item;
                });
            } else if (typeof data === 'object') {
                Object.assign(dataObj, data);
            } else {
                throw new Error('Неподдерживаемый формат данных');
            }
            
            await this.db.ref(dataType).update(dataObj);
            localStorage.setItem(dataType, JSON.stringify(data));
            
            return { success: true, synced: true, local: true };
            
        } catch (error) {
            console.error(`❌ Ошибка сохранения "${dataType}":`, error);
            localStorage.setItem(dataType, JSON.stringify(data));
            return { success: true, local: true, error: error.message, synced: false };
        }
    }
    
    // ============================================================
    // БЕЗОПАСНОЕ СОХРАНЕНИЕ ПРОДАЖ
    // ============================================================
    async blockPartialOverwrite(dataType, data) {
        const remoteSnap = await this.db.ref(dataType).once('value');
        const remoteCount = remoteSnap.exists() ? remoteSnap.numChildren() : 0;
        const localCount = Array.isArray(data) ? data.filter(Boolean).length : 0;
        if (remoteCount > 0 && localCount + 2 < remoteCount) {
            console.error(`🛑 ${dataType}: в браузере ${localCount}, в базе ${remoteCount}. Перезапись отменена.`);
            if (typeof showNotification === 'function') {
                showNotification('Сохранение отменено: на странице не все записи. Обновите страницу — база не стёрта.', 'error', 6000);
            }
            return { success: false, blocked: true, remote: remoteCount, local: localCount };
        }
        return null;
    }

    async saveSalesSafely(salesArray) {
        console.log('🛡️ Безопасное сохранение продаж...');
        
        try {
            const blocked = await this.blockPartialOverwrite('sales', salesArray || []);
            if (blocked) return blocked;
            const now = Date.now();
            if (now - this.lastSalesUpdate < 2000) {
                console.log('⏳ Слишком частая запись, добавляем в очередь');
                this.salesUpdateQueue.push(salesArray);
                if (!this.isProcessingQueue) {
                    this.processSalesQueue();
                }
                return { success: true, queued: true };
            }
            
            this.lastSalesUpdate = now;
            
            let successCount = 0;
            let errorCount = 0;
            
            for (const sale of salesArray) {
                if (!sale || !sale.id) continue;
                try {
                    await this.db.ref('sales/' + sale.id).set(sale);
                    successCount++;
                } catch (error) {
                    errorCount++;
                    console.error(`❌ Ошибка сохранения продажи ${sale.id}:`, error);
                }
                await new Promise(resolve => setTimeout(resolve, 50));
            }
            
            console.log(`✅ Продажи сохранены: ${successCount} успешно, ${errorCount} с ошибкой`);
            safeSaveSales(salesArray);
            
            return { success: true, synced: true, local: true, saved: successCount, errors: errorCount };
            
        } catch (error) {
            console.error('❌ Ошибка сохранения продаж:', error);
            safeSaveSales(salesArray);
            return { success: true, local: true, error: error.message, synced: false };
        }
    }
    
    async processSalesQueue() {
        if (this.isProcessingQueue || this.salesUpdateQueue.length === 0) return;
        this.isProcessingQueue = true;
        console.log(`🔄 Обрабатываю очередь: ${this.salesUpdateQueue.length}`);
        
        while (this.salesUpdateQueue.length > 0) {
            const salesArray = this.salesUpdateQueue.shift();
            try {
                await new Promise(resolve => setTimeout(resolve, 1000));
                await this.saveSalesSafely(salesArray);
            } catch (error) {
                console.error('❌ Ошибка очереди:', error);
            }
        }
        this.isProcessingQueue = false;
        console.log('✅ Очередь обработана');
    }

    // ============================================================
    // СОХРАНЕНИЕ ОДНОЙ ПРОДАЖИ
    // ============================================================
    async saveSingleSale(sale) {
        console.log('💾 Сохраняем одну продажу:', sale.id);
        if (!sale || !sale.id) throw new Error('Продажа должна иметь ID');
        
        try {
            await this.db.ref('sales/' + sale.id).set(sale);
            if (this._allSales) {
                const cachedIndex = this._allSales.findIndex(item => String(item.id) === String(sale.id));
                if (cachedIndex === -1) this._allSales.push(sale);
                else this._allSales[cachedIndex] = sale;
            }
            console.log(`✅ Продажа ${sale.id} сохранена в Firebase`);
            
            const localSales = JSON.parse(localStorage.getItem('sales')) || [];
            const existingIndex = localSales.findIndex(s => s.id === sale.id);
            if (existingIndex !== -1) {
                localSales[existingIndex] = sale;
            } else {
                localSales.push(sale);
            }
            
            safeSaveSales(localSales);
            
            if (typeof window.sales !== 'undefined') {
                const saleIndex = window.sales.findIndex(s => s.id === sale.id);
                if (saleIndex !== -1) {
                    window.sales[saleIndex] = sale;
                } else {
                    window.sales.push(sale);
                }
            }
            if (typeof sales !== 'undefined') {
                const saleIndex = sales.findIndex(s => s.id === sale.id);
                if (saleIndex !== -1) {
                    sales[saleIndex] = sale;
                } else {
                    sales.push(sale);
                }
            }
            
            return { success: true, synced: true, local: true, saleId: sale.id };
            
        } catch (error) {
            console.error(`❌ Ошибка сохранения продажи:`, error);
            const localSales = JSON.parse(localStorage.getItem('sales')) || [];
            const existingIndex = localSales.findIndex(s => s.id === sale.id);
            if (existingIndex !== -1) {
                localSales[existingIndex] = sale;
            } else {
                localSales.push(sale);
            }
            safeSaveSales(localSales);
            return { success: true, local: true, error: error.message, synced: false };
        }
    }

    // ============================================================
    // ЗАГРУЗКА ДАННЫХ ИЗ FIREBASE
    // ============================================================
    async loadDataFromFirebase(dataType) {
        try {
            const snapshot = await this.db.ref(dataType).once('value');
            if (snapshot.exists()) {
                const dataObj = snapshot.val();
                const dataArray = Object.values(dataObj || {});
                
                if (dataType === 'sales') {
                    safeSaveSales(dataArray);
                    if (typeof window.sales !== 'undefined') window.sales = dataArray;
                    if (typeof sales !== 'undefined') sales = dataArray;
                } else {
                    localStorage.setItem(dataType, JSON.stringify(dataArray));
                    if (dataType === 'accounts' && typeof accounts !== 'undefined') accounts = dataArray;
                    if (dataType === 'games' && typeof games !== 'undefined') games = dataArray;
                }
                
                console.log(`✅ Данные "${dataType}" загружены: ${dataArray.length}`);
                return dataArray;
            }
            return [];
        } catch (error) {
            console.error(`❌ Ошибка загрузки "${dataType}":`, error);
            const local = localStorage.getItem(dataType);
            return local ? JSON.parse(local) : [];
        }
    }
    
    // ============================================================
    // ИСПРАВЛЕНИЕ КОНФЛИКТОВ ПРОДАЖ
    // ============================================================
    async fixSalesConflicts() {
        console.log('🔄 Исправление конфликтов продаж...');
        try {
            const snapshot = await this.db.ref('sales').once('value');
            const firebaseSales = snapshot.exists() ? snapshot.val() : {};
            const firebaseArray = Object.values(firebaseSales || {});
            
            safeSaveSales(firebaseArray);
            
            if (typeof window.sales !== 'undefined') window.sales = firebaseArray;
            if (typeof sales !== 'undefined') sales = firebaseArray;
            
            console.log(`✅ Конфликты исправлены. Всего продаж: ${firebaseArray.length}`);
            return { success: true, count: firebaseArray.length };
        } catch (error) {
            console.error('❌ Ошибка исправления конфликтов:', error);
            return { success: false, error: error.message };
        }
    }
}

// ============================================================
// ГЛОБАЛЬНЫЙ ОБЪЕКТ ДЛЯ СИНХРОНИЗАЦИИ
// ============================================================
let firebaseSync = null;

window.dataSync = {
    forceFullSync: async () => {
        if (firebaseSync) return await firebaseSync.forceFullSync();
        console.log('⚠️ Firebase не подключен, используется локальное хранилище');
        return { success: true, local: true };
    },
    
    saveData: async (dataType, data) => {
        if (firebaseSync) return await firebaseSync.saveDataToFirebase(dataType, data);
        localStorage.setItem(dataType, JSON.stringify(data));
        return { success: true, local: true };
    },
    
    saveSale: async (sale) => {
        if (firebaseSync) return await firebaseSync.saveSingleSale(sale);
        const localSales = JSON.parse(localStorage.getItem('sales')) || [];
        const existingIndex = localSales.findIndex(s => s.id === sale.id);
        if (existingIndex !== -1) {
            localSales[existingIndex] = sale;
        } else {
            localSales.push(sale);
        }
        safeSaveSales(localSales);
        return { success: true, local: true };
    },
    
    loadData: async (dataType) => {
        if (firebaseSync) return await firebaseSync.loadDataFromFirebase(dataType);
        const data = localStorage.getItem(dataType);
        return data ? JSON.parse(data) : [];
    },

    saveWorkers: async (workers) => window.dataSync.saveData('workers', workers),
    loadWorkers: async () => window.dataSync.loadData('workers'),
    forceSyncWorkers: async () => window.dataSync.loadData('workers'),
    fixSalesConflicts: async () => {
        if (firebaseSync) return await firebaseSync.fixSalesConflicts();
        console.log('⚠️ Firebase не подключен');
        return { success: true, local: true };
    }
};

// ============================================================
// ИНИЦИАЛИЗАЦИЯ
// ============================================================
try {
    console.log('🔄 Инициализация FirebaseSync...');
    if (typeof firebase === 'undefined') throw new Error('Firebase не загружен!');
    if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
    
    firebaseSync = new FirebaseSync();
    console.log('✅ FirebaseSync создан');
    
    // Тест подключения
    setTimeout(testFirebaseConnection, 1000);
    
} catch (error) {
    console.error('❌ Ошибка инициализации Firebase:', error);
}

// ============================================================
// ТЕСТ ПОДКЛЮЧЕНИЯ
// ============================================================
async function testFirebaseConnection() {
    try {
        console.log('🔍 Тестируем подключение...');
        const db = firebase.database();
        const testRef = db.ref('connection_test');
        await testRef.set({ timestamp: Date.now(), test: true });
        const snapshot = await testRef.once('value');
        console.log('✅ Чтение из Firebase успешно');
        await testRef.remove();
        console.log('🎉 Firebase полностью работоспособен!');
    } catch (error) {
        console.error('❌ Тест подключения провален:', error);
    }
}

// ============================================================
// ОЧИСТКА СТАРОГО КЛЮЧА
// ============================================================
try {
    if (localStorage.getItem('sales_firebase')) {
        localStorage.removeItem('sales_firebase');
        console.log('🧹 Удалён проблемный ключ sales_firebase');
    }
} catch (e) {}

console.log('✅ Firebase.js загружен');
console.log(`📊 Режим продаж: ${needsSales ? 'ПОЛНЫЙ' : 'ПО ЗАПРОСУ'}`);
console.log(`📋 Режим аккаунтов: ${needsAllAccounts ? 'ПОЛНЫЙ' : 'ПО ЗАПРОСУ'}`);