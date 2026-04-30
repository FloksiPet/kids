// ═══════════════════════════════════════════════════════════════════
//  MODULE: Telegram — Бот нагадувань
//
//  ╔══════════════════════════════════════════════════════════════╗
//  ║  ПЕРШИЙ ЗАПУСК — 3 кроки:                                   ║
//  ║                                                              ║
//  ║  1. Створи бота через @BotFather в Telegram:                 ║
//  ║     /newbot → введи назву → отримай TOKEN                   ║
//  ║                                                              ║
//  ║  2. Напиши /start своєму боту, потім відкрий:                ║
//  ║     https://api.telegram.org/bot<TOKEN>/getUpdates           ║
//  ║     Знайди "chat":{"id": XXXXXX} — це твій CHAT_ID          ║
//  ║                                                              ║
//  ║  3. Запусти setupTelegram() — введи TOKEN і CHAT_ID          ║
//  ║     (або запусти setupSpreadsheet() — він викличе сам)       ║
//  ╚══════════════════════════════════════════════════════════════╝
//
//  ПІДКЛЮЧЕННЯ: додати 'Telegram' в ACTIVE_MODULES (Code.gs)
//
//  ТРИГЕРИ (встановлюються через setupTelegramTriggers()):
//    Щодня 08:00 → tgDailyReminder()   — розклад ліків на сьогодні
//    Щодня 20:00 → tgEveningCheck()    — нестача ліків + покупки
//    Щогодини    → tgPollUpdates()     — обробка команд від користувача
// ═══════════════════════════════════════════════════════════════════

// ── Константи ───────────────────────────────────────────────────
const TG_PROP_TOKEN   = 'TG_BOT_TOKEN';
const TG_PROP_CHATS   = 'TG_CHAT_IDS';   // JSON-масив: ["111","222","333"]
const TG_PROP_OFFSET  = 'TG_UPDATE_OFFSET';

// Допоміжні: читання/запис списку чатів
function _tgGetChats() {
  const raw = PropertiesService.getScriptProperties().getProperty(TG_PROP_CHATS);
  if (!raw) return [];
  try { return JSON.parse(raw); } catch(e) { return [raw]; } // сумісність зі старим форматом
}
function _tgSetChats(arr) {
  PropertiesService.getScriptProperties()
    .setProperty(TG_PROP_CHATS, JSON.stringify(arr.map(String)));
}

// ── Ініціалізація ────────────────────────────────────────────────
function setupTelegram(ss) {
  const props  = PropertiesService.getScriptProperties();
  const token  = props.getProperty(TG_PROP_TOKEN);
  const chats  = _tgGetChats();

  if (!token || !chats.length) {
    Logger.log('⚠️  Telegram: TOKEN або CHAT_IDS не вказані.');
    Logger.log('   Запусти setupTelegramCredentials() вручну або через UI.');
    return;
  }

  // Перевіряємо підключення
  const me = _tgRequest('getMe', {});
  if (me && me.ok) {
    Logger.log('✓ Telegram: бот підключено — @' + me.result.username +
               ' (' + chats.length + ' чатів)');
    _tgBroadcast('✅ Бот *Маленький Герой* підключено!\n\nНадішли /help щоб побачити команди.');
  } else {
    Logger.log('✗ Telegram: помилка підключення — перевір TOKEN');
  }
}

// ── Введення токена і chat_id (запускати вручну) ─────────────────
// Зберігає TOKEN і масив CHAT_IDS в Script Properties
function setupTelegramCredentials() {
  const ui = SpreadsheetApp.getUi();

  // Крок 1: TOKEN
  const tokenResp = ui.prompt(
    '🤖 Telegram Bot — Крок 1/2',
    'Введи Bot Token (від @BotFather):\n\nПриклад: 123456789:AAF...',
    ui.ButtonSet.OK_CANCEL
  );
  if (tokenResp.getSelectedButton() !== ui.Button.OK) return;
  const token = tokenResp.getResponseText().trim();
  if (!token) { ui.alert('Token не може бути порожнім'); return; }

  // Перевіряємо токен одразу
  const me = _tgRequest('getMe', {}, token);
  if (!me || !me.ok) {
    ui.alert('❌ Невірний Token. Перевір і спробуй знову.\n' + JSON.stringify(me));
    return;
  }

  // Крок 2: Chat IDs (можна кілька через кому)
  const existingChats = _tgGetChats();
  const chatResp = ui.prompt(
    '🤖 Telegram Bot — Крок 2/2',
    'Введи Chat ID або кілька через кому:\n' +
    '(мама, тато, бабуся — кожен має написати /start боту @' + me.result.username + ')\n\n' +
    'Як отримати Chat ID:\n' +
    '1. Напиши /start боту\n' +
    '2. Відкрий: https://api.telegram.org/bot' + token + '/getUpdates\n' +
    '3. Знайди "chat":{"id":XXXXXX}\n\n' +
    (existingChats.length ? 'Поточні чати: ' + existingChats.join(', ') + '\n(залиш порожнім щоб не змінювати)' : ''),
    ui.ButtonSet.OK_CANCEL
  );
  if (chatResp.getSelectedButton() !== ui.Button.OK) return;

  const raw = chatResp.getResponseText().trim();
  let chats;
  if (!raw && existingChats.length) {
    chats = existingChats; // не змінюємо якщо поле порожнє
  } else if (!raw) {
    ui.alert('Chat ID не може бути порожнім'); return;
  } else {
    chats = raw.split(',').map(s => s.trim()).filter(Boolean);
  }

  // Зберігаємо
  const props = PropertiesService.getScriptProperties();
  props.setProperty(TG_PROP_TOKEN, token);
  _tgSetChats(chats);

  ui.alert(
    '✅ Успішно!\n' +
    'Бот: @' + me.result.username + '\n' +
    'Чатів підключено: ' + chats.length + '\n' +
    chats.map((c,i) => '  ' + (i+1) + '. ' + c).join('\n') +
    '\n\nТепер запусти setupTelegramTriggers()'
  );
}

// ── Додати новий чат без перевстановлення токена ─────────────────
function addTelegramChat() {
  const ui    = SpreadsheetApp.getUi();
  const token = PropertiesService.getScriptProperties().getProperty(TG_PROP_TOKEN);
  if (!token) { ui.alert('Спочатку запусти setupTelegramCredentials()'); return; }

  const me = _tgRequest('getMe', {}, token);
  const botName = me && me.ok ? '@' + me.result.username : 'бот';

  const resp = ui.prompt(
    '➕ Додати чат',
    'Нова людина має написати /start боту ' + botName + '\n\n' +
    'Потім відкрий: https://api.telegram.org/bot' + token + '/getUpdates\n' +
    'і знайди її "chat":{"id":XXXXXX}\n\n' +
    'Введи Chat ID:',
    ui.ButtonSet.OK_CANCEL
  );
  if (resp.getSelectedButton() !== ui.Button.OK) return;
  const newId = resp.getResponseText().trim();
  if (!newId) return;

  const chats = _tgGetChats();
  if (chats.includes(newId)) { ui.alert('Цей чат вже є в списку'); return; }
  chats.push(newId);
  _tgSetChats(chats);

  // Вітаємо новий чат
  _tgSend('👋 Тебе підключено до бота *Маленький Герой*!\nНадішли /help для команд.', token, newId);
  ui.alert('✅ Чат ' + newId + ' додано!\nВсього чатів: ' + chats.length);
}

// ── Видалити чат зі списку ───────────────────────────────────────
function removeTelegramChat() {
  const ui    = SpreadsheetApp.getUi();
  const chats = _tgGetChats();
  if (!chats.length) { ui.alert('Список чатів порожній'); return; }

  const resp = ui.prompt(
    '🗑 Видалити чат',
    'Поточні чати:\n' + chats.map((c,i) => (i+1)+'. '+c).join('\n') +
    '\n\nВведи Chat ID для видалення:',
    ui.ButtonSet.OK_CANCEL
  );
  if (resp.getSelectedButton() !== ui.Button.OK) return;
  const removeId = resp.getResponseText().trim();
  const filtered = chats.filter(c => c !== removeId);
  if (filtered.length === chats.length) { ui.alert('ID не знайдено: ' + removeId); return; }
  _tgSetChats(filtered);
  ui.alert('✅ Чат видалено. Залишилось: ' + filtered.length);
}

// ── Реєстрація Webhook (запускати після кожного редеплою) ────────
// Telegram надсилатиме всі повідомлення миттєво на URL Web App.
function registerTelegramWebhook() {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty(TG_PROP_TOKEN);
  if (!token) {
    Logger.log('❌ Немає TOKEN — спочатку запусти setupTelegramCredentials()');
    return;
  }

  // URL поточного Web App деплою
  const url = ScriptApp.getService().getUrl();
  if (!url) {
    Logger.log('❌ Web App не задеплоєно. Deploy → New deployment → Web App');
    return;
  }

  const res = _tgRequest('setWebhook', { url }, token);

  if (res && res.ok) {
    Logger.log('✓ Webhook зареєстровано: ' + url);
    _tgBroadcast(
      '⚡ Webhook підключено — бот відповідає *миттєво*!\n\n' +
      'Надішли /help для команд.'
    );
  } else {
    Logger.log('❌ Webhook помилка: ' + JSON.stringify(res));
  }
}

// ── Перевірити поточний webhook ──────────────────────────────────
function checkTelegramWebhook() {
  const token = PropertiesService.getScriptProperties().getProperty(TG_PROP_TOKEN);
  if (!token) { Logger.log('Немає TOKEN'); return; }
  const res = _tgRequest('getWebhookInfo', {}, token);
  Logger.log('Webhook info: ' + JSON.stringify(res, null, 2));
}

// ── Видалити webhook (якщо треба повернутись до polling) ─────────
function deleteTelegramWebhook() {
  const token = PropertiesService.getScriptProperties().getProperty(TG_PROP_TOKEN);
  if (!token) { Logger.log('Немає TOKEN'); return; }
  const res = _tgRequest('deleteWebhook', {}, token);
  Logger.log('deleteWebhook: ' + JSON.stringify(res));
}

// ── Встановлення тригерів (тільки таймерні — БЕЗ polling) ────────
function setupTelegramTriggers() {
  // Видаляємо старі Telegram-тригери включно з polling
  ScriptApp.getProjectTriggers()
    .filter(t => ['tgDailyReminder','tgEveningCheck','tgPollUpdates'].includes(t.getHandlerFunction()))
    .forEach(t => ScriptApp.deleteTrigger(t));

  // 08:00 — ранкове нагадування про ліки
  ScriptApp.newTrigger('tgDailyReminder')
    .timeBased().atHour(8).everyDays(1).inTimezone('Europe/Kiev').create();

  // 20:00 — вечірня перевірка нестачі
  ScriptApp.newTrigger('tgEveningCheck')
    .timeBased().atHour(20).everyDays(1).inTimezone('Europe/Kiev').create();

  // tgPollUpdates більше НЕ додається — команди обробляє doPost (webhook)

  Logger.log('✓ Тригери встановлено: 08:00 та 20:00');
  Logger.log('  Webhook для команд → запусти registerTelegramWebhook()');
  _tgBroadcast(
    '🔔 Тригери встановлено!\n\n' +
    '• 08:00 — розклад ліків\n' +
    '• 20:00 — нестача та покупки\n\n' +
    '_Команди працюють через webhook миттєво._'
  );
}

// ═══════════════════════════════════════════════════════════════
//  ТРИГЕРНІ ФУНКЦІЇ
// ═══════════════════════════════════════════════════════════════

// 08:00 — ліки на сьогодні
function tgDailyReminder() {
  try {
    const blocks = getPrescriptionsDayBlocks(getSpreadsheet());
    if (!blocks.length) return; // сьогодні ліків немає

    const lines = blocks.map(b => {
      const time = b.time ? ` · _${b.time}_` : '';
      return `💊 *${b.name}*${time}`;
    });

    const today = Utilities.formatDate(new Date(), 'Europe/Kiev', 'dd.MM.yyyy');
    _tgBroadcast(
      `🌅 *Доброго ранку! Ліки на ${today}:*\n\n` +
      lines.join('\n') +
      '\n\n/shop — список покупок\n/shortage — нестача ліків'
    );
  } catch(e) {
    Logger.log('tgDailyReminder error: ' + e);
  }
}

// 20:00 — вечірня перевірка
function tgEveningCheck() {
  try {
    let msg = '🌙 *Вечірня перевірка*\n\n';
    let hasContent = false;

    // Нестача ліків
    const shortRes = getPrescriptionShortages();
    if (shortRes.shortages && shortRes.shortages.length) {
      hasContent = true;
      msg += '⚠️ *Нестача ліків:*\n';
      shortRes.shortages.forEach(s => {
        const reason = s.reason === 'absent' ? 'відсутні' :
                       s.reason === 'empty'  ? 'закінчились' :
                       `не вистачає ${s.deficit !== null ? Math.ceil(s.deficit) + ' доз' : ''}`;
        msg += `• ${s.medicineName} — ${reason}\n`;
      });
      msg += '\n';
    }

    // Покупки з найвищим пріоритетом
    const shopRes = getShoppingForTelegram();
    const urgent  = (shopRes.items || []).filter(i => i.priority <= 2 && i.status !== 'куплено');
    if (urgent.length) {
      hasContent = true;
      msg += '🛒 *Термінові покупки:*\n';
      urgent.slice(0, 8).forEach(i => {
        const st = i.status === 'беру' ? ' _(беруть)_' : '';
        msg += `• ${i.name}${i.qty !== '1' ? ' × ' + i.qty : ''}${st}\n`;
      });
      if (urgent.length > 8) msg += `_...і ще ${urgent.length - 8}_\n`;
      msg += '\n';
    }

    if (!hasContent) return; // все добре, не турбуємо

    msg += '/shop — повний список\n/shortage — всі нестачі';
    _tgBroadcast(msg);
  } catch(e) {
    Logger.log('tgEveningCheck error: ' + e);
  }
}

// ═══════════════════════════════════════════════════════════════
//  ОБРОБКА КОМАНД
// ═══════════════════════════════════════════════════════════════

function tgPollUpdates() {
  try {
    const props  = PropertiesService.getScriptProperties();
    const token  = props.getProperty(TG_PROP_TOKEN);
    const chats  = _tgGetChats();
    if (!token || !chats.length) return;

    const offset  = parseInt(props.getProperty(TG_PROP_OFFSET) || '0');
    const updates = _tgRequest('getUpdates', { offset, timeout: 0 }, token);
    if (!updates || !updates.ok || !updates.result.length) return;

    updates.result.forEach(upd => {
      const msg  = upd.message || upd.edited_message;
      if (!msg) return;

      const incomingChatId = String(msg.chat.id);

      // Приймаємо лише від авторизованих чатів
      if (!chats.includes(incomingChatId)) {
        Logger.log('tgPollUpdates: відхилено чат ' + incomingChatId);
        return;
      }

      const text = (msg.text || '').trim();
      // Відповідаємо тому самому чату хто написав
      _tgHandleCommand(text, token, incomingChatId);
    });

    // Зберігаємо offset щоб не обробляти повторно
    const lastId = updates.result[updates.result.length - 1].update_id;
    props.setProperty(TG_PROP_OFFSET, String(lastId + 1));
  } catch(e) {
    Logger.log('tgPollUpdates error: ' + e);
  }
}

function _tgHandleCommand(text, token, chatId) {
  const cmd = text.split(' ')[0].toLowerCase().replace('@', '');

  // ── /start, /help ──────────────────────────────────────────
  if (cmd === '/start' || cmd === '/help') {
    _tgSend(
      '🦁 *Маленький Герой — Команди*\n\n' +
      '📋 *Покупки*\n' +
      '/shop — повний список покупок\n' +
      '/shop\\_urgent — тільки термінові\n' +
      '/bought \\<id\\> — відмітити куплено\n' +
      '/take \\<id\\> — відмітити "беру"\n' +
      '/add \\<назва\\> — додати покупку\n\n' +
      '💊 *Ліки*\n' +
      '/meds — ліки на сьогодні\n' +
      '/shortage — нестача ліків\n\n' +
      '📊 *Інше*\n' +
      '/baby — прогрес пакунку малюка\n' +
      '/status — зведення по всіх модулях'
    );
    return;
  }

  // ── /shop ──────────────────────────────────────────────────
  if (cmd === '/shop' || cmd === '/shop_urgent') {
    const res   = getShoppingForTelegram();
    const items = (res.items || []).filter(i =>
      cmd === '/shop_urgent' ? i.priority <= 2 : true
    );

    if (!items.length) {
      _tgSend('🛒 Список покупок порожній!', token, chatId);
      return;
    }

    const prioEmoji = { 1:'🔴', 2:'🟠', 3:'🟡', 4:'🟢' };
    const statusMark = { 'потрібно':'', 'беру':'👜', 'куплено':'✅' };

    // Групуємо за пріоритетом
    const byPrio = {};
    items.forEach(i => {
      const p = i.priority || 3;
      if (!byPrio[p]) byPrio[p] = [];
      byPrio[p].push(i);
    });

    let msg = '🛒 *Список покупок:*\n\n';
    [1,2,3,4].forEach(p => {
      if (!byPrio[p]) return;
      const label = { 1:'Терміново', 2:'Важливо', 3:'Середній', 4:'Низький' }[p];
      msg += `${prioEmoji[p]} *${label}:*\n`;
      byPrio[p].forEach(i => {
        const qty  = i.qty && i.qty !== '1' ? ` × ${i.qty}` : '';
        const st   = statusMark[i.status] || '';
        const note = i.note ? ` _(${i.note})_` : '';
        // Короткий ID для команд
        const shortId = i.id.replace('sh_','').slice(-6);
        msg += `${st} ${i.name}${qty}${note} — \`${shortId}\`\n`;
      });
      msg += '\n';
    });

    msg += '_/bought \\<id\\> — куплено_\n_/take \\<id\\> — беру_';
    _tgSend(msg, token, chatId);
    return;
  }

  // ── /bought <id>, /take <id> ───────────────────────────────
  if (cmd === '/bought' || cmd === '/take') {
    const parts   = text.split(' ');
    const shortId = parts[1] ? parts[1].trim() : '';
    if (!shortId) {
      _tgSend('Вкажи ID: /bought 123abc', token, chatId);
      return;
    }

    // Знаходимо повний ID по короткому суфіксу
    const res  = getShoppingForTelegram();
    const item = (res.items || []).find(i => i.id.endsWith(shortId));
    if (!item) {
      _tgSend(`❌ Позицію \`${shortId}\` не знайдено`, token, chatId);
      return;
    }

    const newStatus = cmd === '/bought' ? 'куплено' : 'беру';
    const upd = updateShoppingStatus(item.id, newStatus);
    if (upd.status === 'ok') {
      const mark = newStatus === 'куплено' ? '✅' : '👜';
      _tgSend(`${mark} *${item.name}* — ${newStatus}`, token, chatId);
    } else {
      _tgSend('❌ Помилка оновлення: ' + (upd.message || ''), token, chatId);
    }
    return;
  }

  // ── /add <назва> ───────────────────────────────────────────
  if (cmd === '/add') {
    const name = text.slice(4).trim();
    if (!name) { _tgSend('Вкажи назву: /add Підгузки', token, chatId); return; }
    const res = addShoppingItem({ name, source: 'telegram', priority: 3 });
    if (res.status === 'ok') {
      _tgSend(`✅ *${name}* додано до списку покупок`, token, chatId);
    } else {
      _tgSend('❌ Помилка: ' + (res.message || ''), token, chatId);
    }
    return;
  }

  // ── /meds ──────────────────────────────────────────────────
  if (cmd === '/meds') {
    const blocks = getPrescriptionsDayBlocks(getSpreadsheet());
    if (!blocks.length) {
      _tgSend('💊 Сьогодні ліків за розкладом немає', token, chatId);
      return;
    }
    const today = Utilities.formatDate(new Date(), 'Europe/Kiev', 'dd.MM.yyyy');
    const lines = blocks.map(b => {
      const time = b.time ? ` · _${b.time}_` : '';
      return `💊 *${b.name}*${time}`;
    });
    _tgSend(`💊 *Ліки на ${today}:*\n\n` + lines.join('\n'), token, chatId);
    return;
  }

  // ── /shortage ──────────────────────────────────────────────
  if (cmd === '/shortage') {
    const res = getPrescriptionShortages();
    if (!res.shortages || !res.shortages.length) {
      _tgSend('✅ Нестачі ліків немає!', token, chatId);
      return;
    }
    let msg = '⚠️ *Нестача ліків:*\n\n';
    res.shortages.forEach(s => {
      const reason = s.reason === 'absent' ? '⛔ відсутні в аптечці' :
                     s.reason === 'empty'  ? '⛔ закінчились' :
                     `⚠ потрібно ще ${s.deficit !== null ? Math.ceil(s.deficit) : '?'} доз`;
      msg += `💊 *${s.medicineName}* — ${reason}\n`;
      if (s.inStock !== null && s.remainingDoses !== null) {
        msg += `   є: ${s.inStock} · потрібно: ${Math.ceil(s.remainingDoses)}\n`;
      }
    });
    msg += '\n_/add <назва> — додати в покупки_';
    _tgSend(msg, token, chatId);
    return;
  }

  // ── /baby ──────────────────────────────────────────────────
  if (cmd === '/baby') {
    const res   = getBabyPrep();
    const total = res.items.length;
    const have  = res.items.filter(i => i.have).length;
    const pct   = total ? Math.round(have / total * 100) : 0;
    const bar   = _progressBar(pct);

    let msg = `🍼 *Пакунок малюка:*\n${bar} ${pct}%\n${have} з ${total} позицій\n\n`;

    // Топ-5 не куплених з найвищим пріоритетом
    const missing = res.items.filter(i => !i.have).sort((a,b) => a.priority - b.priority);
    if (missing.length) {
      msg += '❌ *Ще не готово (пріоритетні):*\n';
      missing.slice(0, 5).forEach(i => {
        msg += `• ${i.name}\n`;
      });
      if (missing.length > 5) msg += `_...і ще ${missing.length - 5}_\n`;
    } else {
      msg += '🎉 *Всі позиції готові!*';
    }

    _tgSend(msg, token, chatId);
    return;
  }

  // ── /status ────────────────────────────────────────────────
  if (cmd === '/status') {
    const shop    = getShoppingForTelegram();
    const need    = (shop.items || []).filter(i => i.status === 'потрібно').length;
    const taking  = (shop.items || []).filter(i => i.status === 'беру').length;
    const short   = getPrescriptionShortages();
    const meds    = getPrescriptionsDayBlocks(getSpreadsheet());
    const baby    = getBabyPrep();
    const bTotal  = baby.items.length;
    const bHave   = baby.items.filter(i => i.have).length;

    _tgSend(
      '📊 *Зведення:*\n\n' +
      `🛒 Покупки: ${need} потрібно, ${taking} беруть\n` +
      `💊 Нестача ліків: ${short.shortages ? short.shortages.length : 0}\n` +
      `💊 Ліків сьогодні: ${meds.length} прийомів\n` +
      `🍼 Пакунок: ${bHave}/${bTotal} ` +
      (bTotal ? `(${Math.round(bHave/bTotal*100)}%)` : ''),
      token, chatId
    );
    return;
  }

  // ── Невідома команда ───────────────────────────────────────
  if (text.startsWith('/')) {
    _tgSend('❓ Невідома команда. Надішли /help', token, chatId);
  }
}

// ═══════════════════════════════════════════════════════════════
//  УТИЛІТИ
// ═══════════════════════════════════════════════════════════════

// _tgSend — надіслати одному чату (відповідь на команду)
function _tgSend(text, token, chatId) {
  try {
    const props = PropertiesService.getScriptProperties();
    const t     = token  || props.getProperty(TG_PROP_TOKEN);
    const c     = chatId || _tgGetChats()[0]; // дефолт — перший чат
    if (!t || !c) { Logger.log('tgSend: немає token/chatId'); return; }
    _tgRequest('sendMessage', {
      chat_id    : c,
      text       : text,
      parse_mode : 'Markdown'
    }, t);
  } catch(e) {
    Logger.log('tgSend error: ' + e);
  }
}

// _tgBroadcast — надіслати ВСІМ підключеним чатам (тригери, сповіщення)
function _tgBroadcast(text, token) {
  try {
    const props  = PropertiesService.getScriptProperties();
    const t      = token || props.getProperty(TG_PROP_TOKEN);
    const chats  = _tgGetChats();
    if (!t || !chats.length) { Logger.log('tgBroadcast: немає token/chats'); return; }
    chats.forEach(c => {
      _tgRequest('sendMessage', {
        chat_id    : c,
        text       : text,
        parse_mode : 'Markdown'
      }, t);
    });
  } catch(e) {
    Logger.log('tgBroadcast error: ' + e);
  }
}

function _tgRequest(method, params, token) {
  try {
    const t   = token || PropertiesService.getScriptProperties().getProperty(TG_PROP_TOKEN);
    if (!t) return null;
    const url = 'https://api.telegram.org/bot' + t + '/' + method;
    const res = UrlFetchApp.fetch(url, {
      method     : 'post',
      contentType: 'application/json',
      payload    : JSON.stringify(params),
      muteHttpExceptions: true
    });
    return JSON.parse(res.getContentText());
  } catch(e) {
    Logger.log('tgRequest error (' + method + '): ' + e);
    return null;
  }
}

// Прогрес-бар текстовий: ████░░░░ 75%
function _progressBar(pct) {
  const filled = Math.round(pct / 10);
  return '█'.repeat(filled) + '░'.repeat(10 - filled);
}

// ── Публічна функція для ручного надсилання з UI ─────────────────
// Можна викликати з Apps Script для тестів
function tgSendTest() {
  const chats = _tgGetChats();
  _tgBroadcast('🧪 Тест! Бот працює. Підключено чатів: ' + chats.length + '\nНадішли /help для команд.');
}
