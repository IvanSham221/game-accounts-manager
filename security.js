// security.js - УЛУЧШЕННАЯ ВЕРСИЯ С БЕЗОПАСНОСТЬЮ

const SecurityManager = {
    adminEmail: 'hubstore36@gmail.com',

    isAdminLogin: function(username) {
        const name = (username || '').toString().trim().toLowerCase();
        return name === 'ivan' || name === this.adminEmail;
    },

    adminUser: function() {
        return {
            username: 'Ivan',
            name: 'Иван',
            role: 'admin',
            id: 'admin_1',
            isAdmin: true
        };
    },

    signIn: async function(username, password) {
        username = (username || '').toString().trim();
        password = (password || '').toString();
        if (!username || !password) {
            return { success: false, error: 'Заполните все поля' };
        }
        if (this.isAdminLogin(username)) {
            return this.signInAdmin(password);
        }
        return this.signInWorker(username, password);
    },

    staffEmail: function(username) {
        const name = (username || '').toString().trim().toLowerCase();
        if (!/^[a-z0-9._-]{2,40}$/.test(name)) return '';
        return name + '@staff.pshubstore.ru';
    },

    signInWorker: async function(username, password) {
        const login = (username || '').toString().trim().toLowerCase();
        const email = this.staffEmail(login);
        if (!window.firebase || !firebase.auth || !email) {
            return { success: false, error: 'Обновите страницу и попробуйте ещё раз' };
        }
        const gate = await this.staffGatePassword(login, password);
        let signed = await this.signInStaffGate(email, gate);
        if (!signed.ok && signed.wrongPassword && password !== gate) {
            const legacy = await this.signInStaffGate(email, password);
            if (legacy.ok) {
                try { await firebase.auth().currentUser.updatePassword(gate); } catch (error) {}
                signed = { ok: true };
            } else if (!legacy.retry) {
                return { success: false, error: legacy.error };
            }
        }
        if (!signed.ok && !signed.retry) return { success: false, error: signed.error };
        if (!signed.ok) {
            let created;
            try {
                const response = await fetch('https://pshubstore.ru/crm-staff-login.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username: login, password: password })
                });
                created = await response.json();
            } catch (error) {
                return { success: false, error: 'Сайт оплаты не ответил. Попробуй ещё раз.' };
            }
            if (!created || !created.ok) {
                return { success: false, error: (created && created.error) || 'Неверный логин или пароль' };
            }
            const again = await this.signInStaffGate(email, gate);
            if (!again.ok && again.wrongPassword && password !== gate) {
                const legacyAgain = await this.signInStaffGate(email, password);
                if (legacyAgain.ok) {
                    try { await firebase.auth().currentUser.updatePassword(gate); } catch (error) {}
                    signed = { ok: true };
                } else {
                    return { success: false, error: legacyAgain.error || again.error || 'Неверный логин или пароль' };
                }
            } else if (!again.ok) {
                return { success: false, error: again.error || 'Неверный логин или пароль' };
            }
        }
        let row = null;
        try {
            const snap = await firebase.database().ref('workers/' + login).once('value');
            row = snap.val();
        } catch (error) {
            await firebase.auth().signOut().catch(() => {});
            return { success: false, error: 'База не пустила. Правила доступа ещё не обновлены.' };
        }
        if (!row || row.active === false) {
            await firebase.auth().signOut().catch(() => {});
            return { success: false, error: 'Доступ закрыт' };
        }
        return {
            success: true,
            mustChangePassword: false,
            user: {
                username: row.username || login,
                name: row.name || login,
                role: row.role || 'worker',
                id: 'worker_' + (row.id || login),
                isAdmin: row.role === 'admin',
                authEpoch: Number(row.authEpoch) || 0
            }
        };
    },

    staffGatePassword: async function(username, password) {
        const data = new TextEncoder().encode(username + '\n' + password);
        const buf = await crypto.subtle.digest('SHA-256', data);
        return Array.from(new Uint8Array(buf)).map((byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, 32);
    },

    signInStaffGate: async function(email, gate) {
        try {
            await firebase.auth().signInWithEmailAndPassword(email, gate);
            return { ok: true };
        } catch (error) {
            const code = error && error.code;
            if (code === 'auth/too-many-requests') {
                return { ok: false, error: 'Слишком много попыток. Подождите пару минут' };
            }
            if (code === 'auth/network-request-failed') {
                return { ok: false, error: 'Нет связи с Firebase. Проверьте интернет' };
            }
            if (code === 'auth/user-not-found') {
                return { ok: false, retry: true, notFound: true };
            }
            if (code === 'auth/wrong-password' || code === 'auth/invalid-credential' || code === 'auth/invalid-login-credentials') {
                return { ok: false, retry: true, wrongPassword: true };
            }
            return { ok: false, error: 'Неверный логин или пароль' };
        }
    },

    changeOwnPassword: async function(nextPassword) {
        const user = firebase.auth && firebase.auth().currentUser;
        if (!user) return { ok: false, error: 'Войдите снова' };
        if (!nextPassword || nextPassword.length < 6) {
            return { ok: false, error: 'Минимум 6 символов' };
        }
        const login = (user.email || '').split('@')[0].toLowerCase();
        const gate = await this.staffGatePassword(login, nextPassword);
        await user.updatePassword(gate);
        if (login) {
            await firebase.database().ref('workers/' + login).update({
                mustChangePassword: false,
                password: this.hashPassword(nextPassword)
            });
        }
        return { ok: true };
    },

    openWorkerAccess: async function(username) {
        const current = this.getCurrentUser();
        if (!current || current.role !== 'admin') {
            return { ok: false, error: 'Только администратор может открыть вход' };
        }
        const login = (username || '').toString().trim().toLowerCase();
        const email = this.staffEmail(login);
        if (!email) return { ok: false, error: 'Этот логин нельзя использовать для входа' };
        const snap = await firebase.database().ref('workers/' + login).once('value');
        const row = snap.val();
        if (!row) return { ok: false, error: 'Сотрудник не найден' };
        if (row.authUid) return { ok: false, already: true };
        const temp = this.generateSecurePassword(10).replace(/['"`\\\s]/g, 'a');
        const appName = 'staff-open-' + Date.now();
        const app2 = firebase.initializeApp(firebase.app().options, appName);
        try {
            const cred = await app2.auth().createUserWithEmailAndPassword(email, temp);
            const uid = cred.user.uid;
            await app2.auth().signOut();
            await firebase.database().ref('staff/' + uid).set({
                username: login,
                active: row.active !== false
            });
            await firebase.database().ref('workers/' + login).update({
                authUid: uid,
                authEmail: email,
                mustChangePassword: true
            });
            if (typeof workers !== 'undefined' && Array.isArray(workers)) {
                const index = workers.findIndex((item) => item.username === login);
                if (index >= 0) {
                    workers[index].authUid = uid;
                    workers[index].mustChangePassword = true;
                }
            }
            return { ok: true, password: temp };
        } catch (error) {
            if (error && error.code === 'auth/email-already-in-use') {
                return { ok: false, already: true };
            }
            console.warn('Не удалось открыть вход', error && error.code);
            return { ok: false, error: 'Не удалось открыть вход. Обнови страницу и попробуй ещё раз.' };
        } finally {
            try { await app2.delete(); } catch (error) {}
        }
    },

    signInAdmin: async function(password) {
        if (!window.firebase || !firebase.auth) {
            return { success: false, error: 'Обновите страницу и попробуйте ещё раз' };
        }
        try {
            await firebase.auth().signInWithEmailAndPassword(this.adminEmail, password);
            console.log('✅ Администратор вошёл');
            return { success: true, user: this.adminUser() };
        } catch (error) {
            const code = error && error.code;
            if (code === 'auth/unauthorized-domain') {
                return { success: false, error: 'Сайт ещё не разрешён во входе Firebase' };
            }
            if (code === 'auth/too-many-requests') {
                return { success: false, error: 'Слишком много попыток. Подождите пару минут' };
            }
            if (code === 'auth/network-request-failed') {
                return { success: false, error: 'Нет связи с Firebase. Проверьте интернет' };
            }
            console.warn('❌ Вход администратора не прошёл', code || '');
            return { success: false, error: 'Неверный логин или пароль' };
        }
    },

    // Простое хеширование паролей (в продакшене используйте bcrypt или аналоги)
    hashPassword: function(password) {
        if (!password || typeof password !== 'string') {
        return '';
    }
    
    // ПРОСТОЙ И СТАБИЛЬНЫЙ алгоритм
    // 1. Используем фиксированную соль
    const salt = '@PSHub_Fixed_Salt_2025';
    
    // 2. Создаем простой хеш (один и тот же для одинаковых паролей)
    let hash = 0;
    
    // Добавляем соль в начало пароля
    const saltedPassword = salt + password;
    
    for (let i = 0; i < saltedPassword.length; i++) {
        const char = saltedPassword.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = Math.abs(hash & hash); // Всегда положительный
    }
    
    // 3. Консистентное форматирование
    return 'pshub_' + hash.toString(36) + '_' + password.length;
    },

    // Создание хеша для нового пользователя
    createUserHash: function(username, password) {
        const combined = username + ':' + password + ':PSHub_Secure';
        let hash = 0;
        
        for (let i = 0; i < combined.length; i++) {
            const char = combined.charCodeAt(i);
            hash = ((hash << 7) - hash) + char;
            hash = hash & hash;
        }
        
        return 'pshub_' + Math.abs(hash).toString(36);
    },

    // Валидация логина
    validateLogin: function(username, password) {
        console.log(`🔐 Попытка входа: ${username}`);
        
        // Триммируем входные данные
        username = (username || '').toString().trim();
        password = (password || '').toString();
        
        if (!username || !password) {
            console.warn('❌ Пустые логин или пароль');
            return {
                success: false,
                error: 'Заполните все поля'
            };
        }

        if (this.isAdminLogin(username)) {
            return { success: false, error: 'Неверный логин или пароль' };
        }

        try {
            // 2. Проверка работников из хранилища
            const workersStr = localStorage.getItem('workers');
            if (!workersStr) {
                console.warn('❌ Нет данных о работниках');
                return {
                    success: false,
                    error: 'Нет данных о пользователях'
                };
            }

            const workers = JSON.parse(workersStr);
            console.log(`👥 Проверка среди ${workers.length} работников`);

            // Хешируем введенный пароль для сравнения
            const hashedInputPassword = this.hashPassword(password);
            
            const worker = workers.find(w => {
                if (!w || !w.username) return false;
                
                const usernameMatch = w.username.toString().trim().toLowerCase() === username.toLowerCase();
                const passwordMatch = w.password === hashedInputPassword || w.password === password; // Поддержка старых паролей
                const isActive = w.active !== false; // По умолчанию true
                
                return usernameMatch && passwordMatch && isActive;
            });

            if (worker) {
                console.log(`✅ Работник ${worker.name} вошел (${worker.role || 'worker'})`);
                
                return {
                    success: true,
                    user: {
                        username: worker.username,
                        name: worker.name || worker.username,
                        role: worker.role || 'worker',
                        id: 'worker_' + (worker.id || worker.username),
                        isAdmin: worker.role === 'admin',
                        created: worker.created,
                        authEpoch: Number(worker.authEpoch) || 0
                    }
                };
            }
            
            console.warn('❌ Работник не найден или не активен');
            return {
                success: false,
                error: 'Неверный логин, пароль или учетная запись неактивна'
            };
            
        } catch (e) {
            console.error('❌ Ошибка при проверке работников:', e);
            return {
                success: false,
                error: 'Ошибка системы аутентификации'
            };
        }
    },

    // Начало сессии
    startSession: function(user) {
        if (!user || !user.username) {
            console.error('❌ Неверные данные пользователя для сессии');
            return false;
        }

        const sessionData = {
            username: user.username,
            name: user.name,
            role: user.role,
            id: user.id,
            isAdmin: user.isAdmin || false,
            loginTime: new Date().toISOString(),
            sessionId: this.createUserHash(user.username, Date.now().toString()),
            lastActivity: Date.now(),
            authEpoch: Number(user.authEpoch) || 0
        };

        try {
            localStorage.setItem('currentUser', JSON.stringify(sessionData));
            localStorage.setItem('session_start', Date.now().toString());
            localStorage.setItem('last_activity', Date.now().toString());
            
            console.log(`✅ Сессия начата для ${user.name} (${user.role})`);
            return true;
        } catch (e) {
            console.error('❌ Ошибка сохранения сессии:', e);
            return false;
        }
    },

    // Проверка валидности сессии
    isSessionValid: function() {
        try {
            const userStr = localStorage.getItem('currentUser');
            const sessionStart = localStorage.getItem('session_start');
            const lastActivity = localStorage.getItem('last_activity');

            if (!userStr || !sessionStart) {
                console.log('❌ Нет данных сессии');
                return false;
            }

            const user = JSON.parse(userStr);
            
            // Проверка времени жизни сессии (8 часов)
            const sessionAge = Date.now() - parseInt(sessionStart);
            const eightHours = 8 * 60 * 60 * 1000;
            
            if (sessionAge > eightHours) {
                console.log('🕒 Сессия истекла (8 часов)');
                this.logout();
                return false;
            }

            // Проверка бездействия (30 минут)
            const inactivityTime = Date.now() - parseInt(lastActivity || sessionStart);
            const thirtyMinutes = 30 * 60 * 1000;
            
            if (inactivityTime > thirtyMinutes) {
                console.log('🕒 Сессия истекла из-за бездействия (30 минут)');
                this.logout();
                return false;
            }

            // Для работников проверяем активность в списке работников
            if (user.role === 'worker') {
                try {
                    const workers = JSON.parse(localStorage.getItem('workers') || '[]');
                    if (!workers.length) {
                        return true;
                    }
                    const wanted = String(user.username || '').trim().toLowerCase();
                    const worker = workers.find(w => String(w && w.username || '').trim().toLowerCase() === wanted);
                    
                    if (!worker || worker.active === false) {
                        console.log('👷 Работник не найден или деактивирован');
                        this.dropSession(worker ? 'Сессия закрыта: аккаунт деактивирован.' : 'Сессия закрыта: доступ удалён. Войдите снова.');
                        return false;
                    }
                    const remoteEpoch = Number(worker.authEpoch) || 0;
                    const localEpoch = Number(user.authEpoch) || 0;
                    if (remoteEpoch > localEpoch) {
                        this.dropSession('Сессия закрыта: пароль или доступ изменены. Войдите снова.');
                        return false;
                    }
                } catch (e) {
                    console.warn('⚠️ Ошибка проверки статуса работника:', e);
                }
            }

            return true;
            
        } catch (e) {
            console.error('❌ Ошибка проверки сессии:', e);
            this.logout();
            return false;
        }
    },

    // Получение текущего пользователя
    getCurrentUser: function() {
        try {
            const userStr = localStorage.getItem('currentUser');
            if (!userStr) return null;
            
            const user = JSON.parse(userStr);
            
            // Обновляем время активности
            this.updateSession();
            
            return user;
        } catch (e) {
            console.error('❌ Ошибка получения пользователя:', e);
            return null;
        }
    },

    // Проверка прав администратора
    isAdmin: function() {
        const user = this.getCurrentUser();
        return user && (user.role === 'admin' || user.isAdmin === true);
    },

    // Выход из системы
    logout: function() {
        const user = this.getCurrentUser();
        console.log(`👋 Выход пользователя: ${user ? user.name : 'unknown'}`);
        
        // Очищаем только сессионные данные
        localStorage.removeItem('currentUser');
        localStorage.removeItem('session_start');
        localStorage.removeItem('last_activity');
        if (window.firebase && firebase.auth) {
            firebase.auth().signOut().catch(() => {});
        }
        
        // Перенаправляем на страницу входа
        setTimeout(() => {
            if (!window.location.pathname.includes('login.html')) {
                window.location.href = 'login.html';
            }
        }, 100);
    },

    // Обновление времени активности
    updateSession: function() {
        try {
            localStorage.setItem('last_activity', Date.now().toString());
            
            // Продлеваем сессию если нужно
            const sessionStart = localStorage.getItem('session_start');
            if (sessionStart) {
                const sessionAge = Date.now() - parseInt(sessionStart);
                const sevenHours = 7 * 60 * 60 * 1000;
                
                // Если сессии почти 7 часов, обновляем время начала
                if (sessionAge > sevenHours) {
                    localStorage.setItem('session_start', Date.now().toString());
                    console.log('🔄 Сессия продлена');
                }
            }
        } catch (e) {
            console.error('❌ Ошибка обновления сессии:', e);
        }
    },

    // Защита от XSS - очистка ввода
    sanitizeInput: function(input) {
        if (input === null || input === undefined) return '';
        
        if (typeof input !== 'string') {
            input = String(input);
        }
        
        // Удаляем опасные символы
        return input.replace(/[<>&'"`]/g, function(match) {
            const entities = {
                '<': '&lt;',
                '>': '&gt;',
                '&': '&amp;',
                "'": '&#39;',
                '"': '&quot;',
                '`': '&#96;'
            };
            return entities[match] || match;
        }).trim();
    },

    // Проверка email
    isValidEmail: function(email) {
        if (!email) return false;
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return emailRegex.test(email);
    },

    // Проверка сложности пароля
    isStrongPassword: function(password) {
        if (!password) return false;
        
        const minLength = 6;
        const hasUpperCase = /[A-Z]/.test(password);
        const hasLowerCase = /[a-z]/.test(password);
        const hasNumbers = /\d/.test(password);
        const hasSpecialChar = /[!@#$%^&*(),.?":{}|<>]/.test(password);
        
        return password.length >= minLength && 
               (hasUpperCase || hasLowerCase) && 
               (hasNumbers || hasSpecialChar);
    },

    canChangeSaleManager: function() {
    const user = this.getCurrentUser();
    // Только админ может менять менеджера
    return user && user.role === 'admin';
},

    // Создание безопасного пароля для работника
    generateSecurePassword: function(length = 10) {
        const charset = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*';
        let password = '';
        
        for (let i = 0; i < length; i++) {
            const randomIndex = Math.floor(Math.random() * charset.length);
            password += charset[randomIndex];
        }
        
        return password;
    },

    // Инициализация
    init: function() {
        console.log('✅ SecurityManager инициализирован');
        
        // Автоматическая проверка сессии каждую минуту
        setInterval(() => {
            if (this.isSessionValid()) {
                this.updateSession();
            }
        }, 60000);
        
        // Обработчик активности пользователя
        document.addEventListener('click', () => this.updateSession());
        document.addEventListener('keypress', () => this.updateSession());
        document.addEventListener('scroll', () => this.updateSession());

        this.watchCredentials();
        
        return true;
    },

    readSession: function() {
        try {
            return JSON.parse(localStorage.getItem('currentUser') || 'null');
        } catch (e) {
            return null;
        }
    },

    builtInAdmin: function(user) {
        return !!(user && (user.id === 'admin_1' || user.username === 'Ivan'));
    },

    dropSession: function(notice) {
        if (this.__droppingSession) return;
        this.__droppingSession = true;
        try {
            sessionStorage.setItem('loginNotice', notice || 'Сессия закрыта. Войдите снова.');
        } catch (e) {}
        this.logout();
    },

    sessionStillAllowed: function(row) {
        const session = this.readSession();
        if (!session || this.builtInAdmin(session)) return true;
        if (!row) {
            if (session.role === 'worker') return false;
            if (session.id && String(session.id).indexOf('worker_') === 0) return false;
            return true;
        }
        if (row.active === false) return false;
        const remoteEpoch = Number(row.authEpoch) || 0;
        const localEpoch = Number(session.authEpoch) || 0;
        return remoteEpoch <= localEpoch;
    },

    noticeForWorkerRow: function(row) {
        if (!row) return 'Сессия закрыта: доступ удалён. Войдите снова.';
        if (row.active === false) return 'Сессия закрыта: аккаунт деактивирован.';
        return 'Сессия закрыта: пароль или доступ изменены. Войдите снова.';
    },

    watchCredentials: function() {
        if (this.__credentialWatch) return;
        const session = this.readSession();
        if (!session || this.builtInAdmin(session) || !session.username) return;
        const username = String(session.username || '').trim().toLowerCase();
        const attach = () => {
            if (!window.firebase || !firebase.database) return false;
            this.__credentialWatch = true;
            firebase.database().ref('workers/' + username).on('value', (snap) => {
                const row = snap.val();
                if (this.sessionStillAllowed(row)) return;
                this.dropSession(this.noticeForWorkerRow(row));
            });
            return true;
        };
        if (attach()) return;
        let tries = 0;
        const timer = setInterval(() => {
            tries += 1;
            if (attach() || tries > 40) clearInterval(timer);
        }, 250);
    }
};

// Экспорт
window.security = SecurityManager;

// Автоматическая инициализация при загрузке
if (typeof window !== 'undefined') {
    setTimeout(() => {
        SecurityManager.init();
        console.log('🔒 Система безопасности активирована');
    }, 100);
}