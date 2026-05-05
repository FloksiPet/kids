// ═══════════════════════════════════════════════════════════════════
//  MODULE: Shopping — Список покупок + Підготовка до народження
//
//  ПІДКЛЮЧЕННЯ: додати 'Shopping' в ACTIVE_MODULES (Code.gs)
//
//  АРКУШІ:
//    Покупки      — список покупок (всі джерела: вручну, ліки, babyprep)
//    Пакунок_малюка — чеклист підготовки до народження
//
//  СТРУКТУРА Покупки:
//    ID | Назва | Категорія | Кількість | Одиниця | Пріоритет |
//    Статус | Джерело | Нотатка | Додано | Оновлено
//
//  Пріоритет: 1=найвищий (ліки), 2=високий, 3=середній, 4=низький
//  Статус: 'потрібно' | 'беру' | 'куплено'
//  Джерело: 'вручну' | 'ліки' | 'babyprep'
//
//  СТРУКТУРА Пакунок_малюка:
//    ID | Категорія | Назва | Є_вдома | Пріоритет | Нотатка | Оновлено
// ═══════════════════════════════════════════════════════════════════

const SHOP_SHEET   = 'Покупки';
const BABY_SHEET   = 'Пакунок_малюка';

const SHOP_HEADERS = [
  'ID','Назва','Категорія','Кількість','Одиниця',
  'Пріоритет','Статус','Джерело','Нотатка','Додано','Оновлено'
];
const BABY_HEADERS = [
  'ID','Категорія','Назва','Є_вдома','Пріоритет','Нотатка','Оновлено'
];

// Пріоритети (число → мітка)
const SHOP_PRIO = { 1:'🔴 Терміново', 2:'🟠 Високий', 3:'🟡 Середній', 4:'🟢 Низький' };

// ── Дані пакунку малюка (вбудований шаблон) ────────────────────
const BABY_PREP_TEMPLATE = [
  // ── Документи ──
  ['bp_001','📄 Документи','Обмінна карта (оригінал)',false,1,''],
  ['bp_002','📄 Документи','Паспорт мами',false,1,''],
  ['bp_003','📄 Документи','Паспорт тата',false,1,''],
  ['bp_004','📄 Документи','Поліс медичного страхування',false,1,''],
  ['bp_005','📄 Документи','Направлення в пологовий',false,1,''],

  // ── Для мами в пологовому ──
  ['bp_010','👩 Для мами','Нічна сорочка для пологів (стара)',false,2,''],
  ['bp_011','👩 Для мами','Халат для пологового',false,2,''],
  ['bp_012','👩 Для мами','Тапочки гумові',false,2,''],
  ['bp_013','👩 Для мами','Прокладки повсякденні (велика упаковка)',false,2,''],
  ['bp_014','👩 Для мами','Прокладки після пологів',false,1,''],
  ['bp_015','👩 Для мами','Одноразові труси',false,2,'10+ шт'],
  ['bp_016','👩 Для мами','Бюстгальтер для годування',false,2,'2 шт'],
  ['bp_017','👩 Для мами','Вкладиші для бюстгальтера',false,3,''],
  ['bp_018','👩 Для мами','Крем від розтяжок',false,3,''],
  ['bp_019','👩 Для мами','Мазь для сосків (Lansinoh або аналог)',false,2,''],
  ['bp_020','👩 Для мами','Засоби гігієни (мило, шампунь, зубна паста)',false,2,''],
  ['bp_021','👩 Для мами','Рушник',false,2,''],
  ['bp_022','👩 Для мами','Їжа та вода для пологів',false,2,''],
  ['bp_023','👩 Для мами','Зарядка для телефону',false,1,''],

  // ── Одяг для малюка ──
  ['bp_030','👶 Одяг','Бодіки з довгим рукавом',false,1,'5-7 шт, розмір 56-62'],
  ['bp_031','👶 Одяг','Бодіки з коротким рукавом',false,2,'3-5 шт'],
  ['bp_032','👶 Одяг','Повзунки / штанці',false,1,'5-7 шт'],
  ['bp_033','👶 Одяг','Чоловічки (комбінезони)',false,1,'3-5 шт'],
  ['bp_034','👶 Одяг','Шапочки тонкі',false,1,'3 шт'],
  ['bp_035','👶 Одяг','Шапочки теплі',false,2,'залежно від сезону'],
  ['bp_036','👶 Одяг','Шкарпетки',false,2,'7+ пар'],
  ['bp_037','👶 Одяг','Рукавички-царапки',false,2,'2-3 пари'],
  ['bp_038','👶 Одяг','Конверт або ковдра для виписки',false,1,''],
  ['bp_039','👶 Одяг','Комбінезон верхній (за сезоном)',false,2,''],

  // ── Купання та догляд ──
  ['bp_040','🛁 Купання','Ванночка дитяча',false,1,''],
  ['bp_041','🛁 Купання','Термометр для води',false,1,''],
  ['bp_042','🛁 Купання','Дитяче мило / шампунь',false,1,''],
  ['bp_043','🛁 Купання','Рушники з куточком',false,1,'2-3 шт'],
  ['bp_044','🛁 Купання','Пелюшки муслінові',false,1,'7-10 шт'],
  ['bp_045','🛁 Купання','Пелюшки фланелеві',false,2,'5-7 шт'],
  ['bp_046','🛁 Купання','Дитяча губка або рукавиця',false,2,''],
  ['bp_047','🛁 Купання','Ватні диски / ватні палички дитячі',false,1,''],
  ['bp_048','🛁 Купання','Дитячий крем (Бепантен або аналог)',false,1,''],
  ['bp_049','🛁 Купання','Присипка',false,3,''],
  ['bp_050','🛁 Купання','Дитяче масло',false,3,''],
  ['bp_051','🛁 Купання','Нігтьові ножиці / пилочка дитяча',false,2,''],

  // ── Здоров'я та аптечка ──
  ['bp_060','💊 Аптечка','Термометр електронний',false,1,''],
  ['bp_061','💊 Аптечка','Груша для носика',false,1,''],
  ['bp_062','💊 Аптечка','Аспіратор назальний',false,1,''],
  ['bp_063','💊 Аптечка','Краплі від кольок (Еспумізан або аналог)',false,2,''],
  ['bp_064','💊 Аптечка','Засіб від попрілостей',false,1,''],
  ['bp_065','💊 Аптечка','Зеленка / хлоргексидин (для пупка)',false,1,''],
  ['bp_066','💊 Аптечка','Бинти стерильні',false,2,''],
  ['bp_067','💊 Аптечка','Вітамін D (краплі)',false,1,'за призначенням педіатра'],

  // ── Годування ──
  ['bp_070','🍼 Годування','Молокозбирач (якщо планується)',false,2,''],
  ['bp_071','🍼 Годування','Пляшечки (2-3 шт)',false,2,''],
  ['bp_072','🍼 Годування','Соски до пляшечок (запасні)',false,2,''],
  ['bp_073','🍼 Годування','Стерилізатор або каструля',false,2,''],
  ['bp_074','🍼 Годування','Щітка для миття пляшечок',false,2,''],
  ['bp_075','🍼 Годування','Суха суміш (на випадок)',false,3,''],

  // ── Сон та меблі ──
  ['bp_080','🛏 Сон','Ліжечко або колиска',false,1,''],
  ['bp_081','🛏 Сон','Матрац ортопедичний',false,1,''],
  ['bp_082','🛏 Сон','Постільний комплект',false,1,''],
  ['bp_083','🛏 Сон','Бортики захисні (опційно)',false,3,''],
  ['bp_084','🛏 Сон','Пеленальний столик або матрац',false,1,''],
  ['bp_085','🛏 Сон','Нічник',false,2,''],
  ['bp_086','🛏 Сон','Радіоняня або відеоняня',false,2,''],

  // ── Прогулянки ──
  ['bp_090','🚼 Прогулянки','Коляска',false,1,''],
  ['bp_091','🚼 Прогулянки','Автокрісло (0+)',false,1,'обов\'язково!'],
  ['bp_092','🚼 Прогулянки','Слінг або ерго-рюкзак',false,3,''],
  ['bp_093','🚼 Прогулянки','Дощовик на коляску',false,2,''],
  ['bp_094','🚼 Прогулянки','Москітна сітка на коляску',false,3,'за сезоном'],

  // ── Підгузки ──
  ['bp_100','🧷 Підгузки','Підгузки новонародженого (NB, розмір 1)',false,1,'2-3 упаковки'],
  ['bp_101','🧷 Підгузки','Підгузки розмір 2',false,2,'1 упаковка на запас'],
  ['bp_102','🧷 Підгузки','Вологі серветки дитячі (без спирту)',false,1,'3+ упаковки'],
  ['bp_103','🧷 Підгузки','Пелюшки одноразові',false,2,''],

  // ── Додатково / Інше ──
  ['bp_110','📦 Інше','Фотоапарат або налаштований телефон',false,3,'для пологового'],
  ['bp_111','📦 Інше','Список контактів (лікар, родичі)',false,2,''],
  ['bp_112','📦 Інше','Пакет для речей у пологовому',false,2,''],
  ['bp_113','📦 Інше','Подяка персоналу (за бажанням)',false,4,''],
];

// ── Ініціалізація ───────────────────────────────────────────────
function setupShopping(ss) {
  initSheet(ss, SHOP_SHEET, SHOP_HEADERS);

  const bsh = initSheet(ss, BABY_SHEET, BABY_HEADERS);
  if (bsh.getLastRow() < 2) {
    const now = kyivTime(null);
    BABY_PREP_TEMPLATE.forEach(r => {
      bsh.appendRow([r[0], r[1], r[2], r[3] ? 'так' : 'ні', r[4], r[5], now]);
    });
    SpreadsheetApp.flush();
    Logger.log('✓ Shopping: пакунок малюка заповнено (' + BABY_PREP_TEMPLATE.length + ' позицій)');
  }
  Logger.log('✓ Shopping: аркуші готові');
}

function getShoppingPatches() {
  return [
    // { v: '3.X.0', desc: 'Покупки: ...', fn: function(ss) { ... } },
  ];
}

// ── Покупки — читання ────────────────────────────────────────────
function getShoppingList() {
  try {
    const ss = getSpreadsheet();
    const sh = ss.getSheetByName(SHOP_SHEET);
    if (!sh || sh.getLastRow() < 2) return { status:'ok', items:[] };

    const items = sh.getRange(2,1,sh.getLastRow()-1,11).getValues()
      .filter(r => r[0] && String(r[6]).trim() !== 'куплено')
      .map(r => _rowToShop(r))
      .sort((a,b) => (a.priority||9) - (b.priority||9));

    return { status:'ok', items };
  } catch(e) {
    return { status:'error', message:e.toString(), items:[] };
  }
}

function _rowToShop(r) {
  return {
    id       : String(r[0]).trim(),
    name     : String(r[1] || '').trim(),
    category : String(r[2] || '').trim(),
    qty      : r[3] !== '' ? String(r[3]) : '1',
    unit     : String(r[4] || '').trim(),
    priority : parseInt(r[5]) || 3,
    status   : String(r[6] || 'потрібно').trim(),
    source   : String(r[7] || 'вручну').trim(),
    note     : String(r[8] || '').trim(),
    addedAt  : String(r[9] || '').trim(),
    updatedAt: String(r[10]|| '').trim()
  };
}

// ── Покупки — додати ─────────────────────────────────────────────
function addShoppingItem(data) {
  try {
    const ss  = getSpreadsheet();
    const sh  = initSheet(ss, SHOP_SHEET, SHOP_HEADERS);
    const id  = 'sh_' + Date.now();
    const now = kyivTime(null);
    sh.appendRow([
      id,
      data.name     || '',
      data.category || 'Інше',
      data.qty      || '1',
      data.unit     || '',
      data.priority || 3,
      'потрібно',
      data.source   || 'вручну',
      data.note     || '',
      now, now
    ]);
    SpreadsheetApp.flush();
    return { status:'ok', id };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// ── Покупки — зміна статусу ──────────────────────────────────────
// status: 'потрібно' | 'беру' | 'куплено'
function updateShoppingStatus(id, status) {
  try {
    const ss  = getSpreadsheet();
    const sh  = ss.getSheetByName(SHOP_SHEET);
    if (!sh || sh.getLastRow() < 2) return { status:'error' };
    const rows = sh.getRange(2,1,sh.getLastRow()-1,1).getValues();
    const idx  = rows.findIndex(r => String(r[0]).trim() === id);
    if (idx === -1) return { status:'error', message:'Не знайдено' };
    sh.getRange(idx+2, 7).setValue(status);
    sh.getRange(idx+2,11).setValue(kyivTime(null));
    SpreadsheetApp.flush();
    return { status:'ok' };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// ── Покупки — оновити кількість ─────────────────────────────────
function updateShoppingQty(id, qty) {
  try {
    const ss  = getSpreadsheet();
    const sh  = ss.getSheetByName(SHOP_SHEET);
    if (!sh || sh.getLastRow() < 2) return { status:'error' };
    const rows = sh.getRange(2,1,sh.getLastRow()-1,1).getValues();
    const idx  = rows.findIndex(r => String(r[0]).trim() === id);
    if (idx === -1) return { status:'error', message:'Не знайдено' };
    sh.getRange(idx+2, 4).setValue(qty);
    sh.getRange(idx+2,11).setValue(kyivTime(null));
    SpreadsheetApp.flush();
    return { status:'ok' };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// ── Покупки — видалити куплені ───────────────────────────────────
function clearBoughtItems() {
  try {
    const ss = getSpreadsheet();
    const sh = ss.getSheetByName(SHOP_SHEET);
    if (!sh || sh.getLastRow() < 2) return { status:'ok', removed:0 };
    let removed = 0;
    // Йдемо знизу вгору щоб не зміщувати індекси
    for (let i = sh.getLastRow(); i >= 2; i--) {
      const val = String(sh.getRange(i,7).getValue()).trim();
      if (val === 'куплено') { sh.deleteRow(i); removed++; }
    }
    SpreadsheetApp.flush();
    return { status:'ok', removed };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// ── Покупки — з нестачі ліків (викликається з Prescriptions) ────
// Додає в список тільки якщо ще не існує активної позиції
function addShortageToShopping(shortage) {
  try {
    const ss  = getSpreadsheet();
    const sh  = initSheet(ss, SHOP_SHEET, SHOP_HEADERS);

    // Перевіряємо дублікат
    if (sh.getLastRow() > 1) {
      const existing = sh.getRange(2,1,sh.getLastRow()-1,8).getValues()
        .filter(r => r[0] && String(r[6]).trim() !== 'куплено')
        .map(r => String(r[1]).toLowerCase().trim());
      if (existing.includes(shortage.medicineName.toLowerCase().trim())) {
        return { status:'ok', skipped:true };
      }
    }

    const id  = 'sh_med_' + Date.now();
    const now = kyivTime(null);
    sh.appendRow([
      id,
      shortage.medicineName,
      '💊 Ліки',
      shortage.deficit !== null ? String(Math.ceil(shortage.deficit)) : '1',
      shortage.form || 'доз',
      1,           // найвищий пріоритет
      'потрібно',
      'ліки',
      shortage.reason === 'absent' ? 'Відсутні в аптечці' : 'Не вистачає для курсу',
      now, now
    ]);
    SpreadsheetApp.flush();
    return { status:'ok', id };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// ── BabyPrep — читання ───────────────────────────────────────────
function getBabyPrep() {
  try {
    const ss  = getSpreadsheet();
    const sh  = ss.getSheetByName(BABY_SHEET);
    if (!sh || sh.getLastRow() < 2) return { status:'ok', items:[], stats:{} };

    const items = sh.getRange(2,1,sh.getLastRow()-1,7).getValues()
      .filter(r => r[0])
      .map(r => ({
        id       : String(r[0]).trim(),
        category : String(r[1] || '').trim(),
        name     : String(r[2] || '').trim(),
        have     : String(r[3]).toLowerCase() === 'так',
        priority : parseInt(r[4]) || 3,
        note     : String(r[5] || '').trim(),
        updatedAt: String(r[6] || '').trim()
      }))
      .sort((a,b) => (a.priority - b.priority) || a.category.localeCompare(b.category));

    // Статистика по категоріям
    const stats = {};
    items.forEach(it => {
      if (!stats[it.category]) stats[it.category] = { total:0, have:0 };
      stats[it.category].total++;
      if (it.have) stats[it.category].have++;
    });

    return { status:'ok', items, stats };
  } catch(e) {
    return { status:'error', message:e.toString(), items:[], stats:{} };
  }
}

function setBabyPrepEnabled(enabled) {
  try {
    const ss = getSpreadsheet();
    const sh = initSheet(ss, S.settings, ['Параметр','Значення','Оновлено']);
    const rows = sh.getLastRow() > 1
      ? sh.getRange(2, 1, sh.getLastRow()-1, 2).getValues()
      : [];
    const idx = rows.findIndex(r => r[0] === 'BabyPrepEnabled');
    const val = enabled ? 'так' : 'ні';
    if (idx !== -1) {
      sh.getRange(idx + 2, 2).setValue(val);
      sh.getRange(idx + 2, 3).setValue(kyivTime(null));
    } else {
      sh.appendRow(['BabyPrepEnabled', val, kyivTime(null)]);
    }
    SpreadsheetApp.flush();
    return { status: 'ok', enabled };
  } catch(e) { return { status: 'error', message: e.toString() }; }
}

function getBabyPrepEnabled() {
  try {
    const ss   = getSpreadsheet();
    const sh   = ss.getSheetByName(S.settings);
    if (!sh || sh.getLastRow() < 2) return { enabled: true }; // за замовчуванням увімкнено
    const rows = sh.getRange(2, 1, sh.getLastRow()-1, 2).getValues();
    const row  = rows.find(r => r[0] === 'BabyPrepEnabled');
    // якщо запису нема — увімкнено
    if (!row) return { enabled: true };
    return { enabled: String(row[1]).toLowerCase() !== 'ні' };
  } catch(e) { return { enabled: true }; }
}

// ── BabyPrep — відмітити є/нема ─────────────────────────────────
function updateBabyItem(id, have) {
  try {
    const ss  = getSpreadsheet();
    const sh  = ss.getSheetByName(BABY_SHEET);
    if (!sh || sh.getLastRow() < 2) return { status:'error' };
    const rows = sh.getRange(2,1,sh.getLastRow()-1,1).getValues();
    const idx  = rows.findIndex(r => String(r[0]).trim() === id);
    if (idx === -1) return { status:'error' };
    sh.getRange(idx+2, 4).setValue(have ? 'так' : 'ні');
    sh.getRange(idx+2, 7).setValue(kyivTime(null));
    SpreadsheetApp.flush();
    return { status:'ok' };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// ── BabyPrep — додати кастомну позицію ──────────────────────────
function addBabyItem(data) {
  try {
    const ss  = getSpreadsheet();
    const sh  = initSheet(ss, BABY_SHEET, BABY_HEADERS);
    const id  = 'bp_custom_' + Date.now();
    sh.appendRow([
      id,
      data.category || '📦 Інше',
      data.name     || '',
      data.have     ? 'так' : 'ні',
      data.priority || 3,
      data.note     || '',
      kyivTime(null)
    ]);
    SpreadsheetApp.flush();
    return { status:'ok', id };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// ── BabyPrep → Shopping: перенести "нема" з пріоритетом 1-2 ─────
function syncBabyPrepToShopping() {
  try {
    const ss    = getSpreadsheet();
    const bsh   = ss.getSheetByName(BABY_SHEET);
    if (!bsh || bsh.getLastRow() < 2) return { status:'ok', added:0 };

    const missing = bsh.getRange(2,1,bsh.getLastRow()-1,6).getValues()
      .filter(r => r[0] && String(r[3]).toLowerCase() !== 'так')
      .map(r => ({
        name     : String(r[2]).trim(),
        category : String(r[1]).trim(),
        priority : parseInt(r[4]) || 3,
        note     : String(r[5] || '').trim()
      }));

    const ssh   = initSheet(ss, SHOP_SHEET, SHOP_HEADERS);
    const now   = kyivTime(null);

    // Поточний список (щоб не дублювати)
    const existing = ssh.getLastRow() > 1
      ? ssh.getRange(2,1,ssh.getLastRow()-1,8).getValues()
          .filter(r => r[0] && String(r[6]).trim() !== 'куплено')
          .map(r => String(r[1]).toLowerCase().trim())
      : [];

    let added = 0;
    missing.forEach(it => {
      if (existing.includes(it.name.toLowerCase().trim())) return;
      ssh.appendRow([
        'sh_bp_' + Date.now() + '_' + added,
        it.name,
        it.category,
        '1', '',
        it.priority,
        'потрібно',
        'babyprep',
        it.note,
        now, now
      ]);
      added++;
    });

    SpreadsheetApp.flush();
    return { status:'ok', added };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// ── Для Telegram: повний список покупок відсортований ────────────
function getShoppingForTelegram() {
  try {
    const ss   = getSpreadsheet();
    const sh   = ss.getSheetByName(SHOP_SHEET);
    if (!sh || sh.getLastRow() < 2) return { status:'ok', items:[] };

    const items = sh.getRange(2,1,sh.getLastRow()-1,11).getValues()
      .filter(r => r[0] && String(r[6]).trim() !== 'куплено')
      .map(r => _rowToShop(r))
      .sort((a,b) => (a.priority||9) - (b.priority||9) || a.name.localeCompare(b.name));

    return { status:'ok', items };
  } catch(e) { return { status:'error', message:e.toString(), items:[] }; }
}
