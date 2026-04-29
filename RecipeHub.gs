// ═══════════════════════════════════════════════════════════════
//  🍽️ МАЛЕНЬКИЙ ГЕРОЙ — ЦЕНТРАЛЬНА БАЗА РЕЦЕПТІВ
//  Окремий Apps Script проєкт для публічної бази
//
//  РОЗГОРТАННЯ:
//    1. Створіть окремий Google Sheets (назва: "MH Рецепти Центр")
//    2. Відкрийте Apps Script з цього Sheets
//    3. Вставте цей код як Code.gs
//    4. Розгорніть як Web App:
//       Execute as: Me | Who has access: Anyone
//    5. Скопіюйте URL — вставте в Налаштування головного додатку
//
//  ЕНДПОІНТИ:
//    GET  ?action=list              → список рецептів (з рейтингом)
//    GET  ?action=list&since=ISO    → тільки нові після дати
//    POST action=add                → додати рецепт
//    POST action=vote               → проголосувати (рейтинг +1)
// ═══════════════════════════════════════════════════════════════

const CENTRAL_SS_ID = ''; // Заповниться автоматично при першому запуску

function getCentralSS() {
  const props = PropertiesService.getScriptProperties();
  const id    = props.getProperty('SS_ID');
  if (id) { try { return SpreadsheetApp.openById(id); } catch(e) {} }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss) { props.setProperty('SS_ID', ss.getId()); return ss; }
  const newSs = SpreadsheetApp.create('MH Рецепти Центр');
  props.setProperty('SS_ID', newSs.getId());
  return newSs;
}

// ── ІНІЦІАЛІЗАЦІЯ ───────────────────────────────────────────────
function setupCentralBase() {
  const ss = getCentralSS();
  const sh = getOrCreateRecipeSheet(ss);
  Logger.log('Центральна база готова: ' + ss.getUrl());

  // Додаємо базові публічні рецепти
  const now = new Date().toISOString();
  const seed = [
    ['mh_001', now, 'Вівсянка з бананом', 'Сніданок',
     'Вівсяні пластівці 50г, вода 200мл, банан 1шт',
     7, 2,
     '1. Довести воду до кипіння\n2. Засипати пластівці, 3 хв\n3. Додати нарізаний банан',
     'Заважає кашу ложкою', '', 'Цілий рік',
     'Швидко ✓ Без цукру', 0, 0, 'seed', now],
    ['mh_002', now, 'Суп-пюре курячий', 'Обід',
     'Курка 100г, морква 1шт, картопля 1шт, кабачок 50г',
     30, 2,
     '1. Зварити курку без солі 20 хв\n2. Додати овочі, 15 хв\n3. Пюрерувати блендером',
     'Миє морквину перед варінням', '', 'Цілий рік',
     'М\'ясо + овочі ✓', 0, 0, 'seed', now],
    ['mh_003', now, 'Курячі кульки на пару', 'Обід',
     'Фарш курки 150г, морква тертa 30г, яйце 1шт',
     25, 2,
     '1. Змішати фарш, моркву, яйце\n2. Сформувати кульки\n3. На пару 20 хв',
     'Ліпить кульки', 'яйця', 'Цілий рік',
     'М\'яке ✓', 0, 0, 'seed', now],
    ['mh_004', now, 'Банановий смузі', 'Полуденок',
     'Банан 1шт, ряжанка 150мл',
     3, 1,
     '1. Нарізати банан\n2. Збити в блендері з ряжанкою 30 сек',
     'Кидає шматки в блендер', 'молочне', 'Цілий рік',
     'Сам п\'є ✓', 0, 0, 'seed', now],
    ['mh_005', now, 'Сирники запечені без цукру', 'Сніданок',
     'Сир кисломолочний 200г, яйце 1шт, борошно 2 ст.л., банан 1шт',
     25, 6,
     '1. Розмяти банан\n2. Змішати з сиром, яйцем, борошном\n3. Сформувати кружечки\n4. Запекти 180° 20 хв',
     'Заважає тісто', 'яйця, глютен', 'Цілий рік',
     'Готувати ввечері ✓', 0, 0, 'seed', now],
    ['mh_006', now, 'Омлет на пару з кабачком', 'Сніданок',
     'Яйце 1шт, кабачок тертий 50г',
     10, 1,
     '1. Збити яйце\n2. Натерти кабачок, відтиснути воду\n3. Змішати\n4. На пару 8 хв',
     'Стукає яйце', 'яйця', 'Цілий рік',
     'Овочі непомітно ✓', 0, 0, 'seed', now],
    ['mh_007', now, 'Овочевий суп з індичкою', 'Обід',
     'Філе індички 100г, картопля 1шт, морква 1шт, цибуля (вийняти!)',
     35, 2,
     '1. Зварити індичку 20 хв\n2. Додати овочі, цибулину цілою\n3. Варити 15 хв\n4. Цибулину вийняти, подрібнити решту',
     'Миє моркву', '', 'Цілий рік',
     'М\'яке м\'ясо ✓', 0, 0, 'seed', now],
    ['mh_008', now, 'Запечена риба з картоплею', 'Обід',
     'Хек або тріска (без кісток!) 100г, картопля 2шт, морква 1шт',
     30, 2,
     '1. Картоплю і моркву нарізати\n2. Рибу перевірити на кістки\n3. Запекти разом 200° 25 хв',
     '', '', 'Цілий рік',
     'Омега-3 2× на тиж. ✓', 0, 0, 'seed', now],
    ['mh_009', now, 'Гречана каша', 'Сніданок',
     'Гречка 50г, вода 150мл, масло 5г',
     20, 2,
     '1. Промити гречку\n2. Залити 1:3 водою\n3. Варити 15 хв на малому вогні\n4. Додати масло',
     '', '', 'Цілий рік',
     'Готувати звечора ✓', 0, 0, 'seed', now],
    ['mh_010', now, 'Картопля-пюре', 'Обід/Вечеря',
     'Картопля 2шт, масло 5г, бульйон 50мл',
     20, 2,
     '1. Зварити картоплю без солі\n2. Потовкти з маслом\n3. Додати бульйон до потрібної густини',
     '', 'молочне', 'Цілий рік',
     'Основа для будь-якого прийому ✓', 0, 0, 'seed', now]
  ];

  seed.forEach(row => sh.appendRow(row));
  SpreadsheetApp.flush();
  Logger.log('Додано ' + seed.length + ' базових рецептів');
  return 'OK';
}

function getOrCreateRecipeSheet(ss) {
  let sh = ss.getSheetByName('Рецепти');
  if (!sh) {
    sh = ss.insertSheet('Рецепти');
    sh.appendRow([
      'ID', 'Дата додавання', 'Назва', 'Категорія',
      'Інгредієнти', 'Час(хв)', 'Порцій', 'Кроки',
      'Вежа Монтессорі', 'Алергени', 'Сезон', 'Примітки',
      'Голосів', 'Рейтинг_сума', 'Автор', 'Оновлено'
    ]);
    sh.getRange(1, 1, 1, 16)
      .setFontWeight('bold').setBackground('#1a2744').setFontColor('#FFB703');
    sh.setFrozenRows(1);
    sh.setColumnWidth(1, 80).setColumnWidth(3, 200).setColumnWidth(8, 300);
  }
  return sh;
}

// ── GET ─────────────────────────────────────────────────────────
function doGet(e) {
  const action = (e.parameter.action || 'list');
  const since  = e.parameter.since || null;
  let result;

  if (action === 'list') {
    result = getRecipes(since);
  } else if (action === 'ping') {
    result = { status: 'ok', recipes: getRecipeCount() };
  } else {
    result = { status: 'error', message: 'Unknown action' };
  }

  return ContentService
    .createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

// ── POST ────────────────────────────────────────────────────────
function doPost(e) {
  try {
    const data   = JSON.parse(e.postData.contents);
    const action = data.action || '';
    let result;

    if (action === 'add') {
      result = addRecipe(data);
    } else if (action === 'vote') {
      result = voteRecipe(data.id, data.rating || 5);
    } else {
      result = { status: 'error', message: 'Unknown action: ' + action };
    }

    return ContentService
      .createTextOutput(JSON.stringify(result))
      .setMimeType(ContentService.MimeType.JSON);
  } catch(err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// ── ЧИТАННЯ РЕЦЕПТІВ ────────────────────────────────────────────
function getRecipes(since) {
  try {
    const ss   = getCentralSS();
    const sh   = ss.getSheetByName('Рецепти');
    if (!sh || sh.getLastRow() < 2) return { status: 'ok', recipes: [] };

    const rows = sh.getRange(2, 1, sh.getLastRow()-1, 16).getValues();
    let recipes = rows
      .filter(r => r[0] && r[2]) // ID і назва обов'язкові
      .map(r => ({
        id          : String(r[0]),
        addedAt     : r[1] ? new Date(r[1]).toISOString() : '',
        name        : String(r[2]),
        category    : String(r[3]),
        ingredients : String(r[4]),
        time        : r[5],
        portions    : r[6],
        steps       : String(r[7]),
        tower       : String(r[8]),
        allergens   : String(r[9]),
        season      : String(r[10]),
        notes       : String(r[11]),
        votes       : parseInt(r[12]) || 0,
        ratingSum   : parseInt(r[13]) || 0,
        avgRating   : r[12] > 0 ? Math.round((r[13]/r[12]) * 10) / 10 : 0,
        author      : String(r[14])
      }))
      .sort((a, b) => b.votes - a.votes); // Сортування по кількості голосів

    // Якщо є since — фільтруємо тільки нові
    if (since) {
      const sinceDate = new Date(since);
      recipes = recipes.filter(r => r.addedAt && new Date(r.addedAt) > sinceDate);
    }

    return { status: 'ok', recipes, total: recipes.length };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}

function getRecipeCount() {
  try {
    const ss = getCentralSS();
    const sh = ss.getSheetByName('Рецепти');
    return sh ? Math.max(0, sh.getLastRow() - 1) : 0;
  } catch(e) { return 0; }
}

// ── ДОДАТИ РЕЦЕПТ ───────────────────────────────────────────────
function addRecipe(data) {
  // Валідація обов'язкових полів
  const required = ['name', 'ingredients', 'steps', 'time'];
  const missing  = required.filter(f => !data[f] || String(data[f]).trim() === '');
  if (missing.length > 0) {
    return { status: 'rejected', message: 'Відсутні поля: ' + missing.join(', ') };
  }

  try {
    const ss  = getCentralSS();
    const sh  = getOrCreateRecipeSheet(ss);

    // Генеруємо унікальний ID
    const id = 'mh_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
    const now = new Date().toISOString();

    // Перевірка дублів по назві + інгредієнтах
    const rows = sh.getLastRow() > 1
      ? sh.getRange(2, 1, sh.getLastRow()-1, 3).getValues()
      : [];
    const duplicate = rows.find(r =>
      String(r[2]).toLowerCase().trim() === String(data.name).toLowerCase().trim()
    );
    if (duplicate) {
      return { status: 'duplicate', message: 'Рецепт з такою назвою вже є в базі', existingId: String(duplicate[0]) };
    }

    sh.appendRow([
      id, now,
      String(data.name).trim(),
      String(data.category || 'Інше').trim(),
      String(data.ingredients).trim(),
      parseInt(data.time) || 0,
      parseInt(data.portions) || 1,
      String(data.steps).trim(),
      String(data.tower || '').trim(),
      String(data.allergens || '').trim(),
      String(data.season || '').trim(),
      String(data.notes || '').trim(),
      0, 0, // votes, ratingSum
      String(data.author || 'anonymous').trim(),
      now
    ]);

    SpreadsheetApp.flush();
    return { status: 'ok', id, message: 'Рецепт додано до бази' };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}

// ── ГОЛОСУВАННЯ ─────────────────────────────────────────────────
function voteRecipe(id, rating) {
  if (!id) return { status: 'error', message: 'ID не вказано' };
  if (rating < 1 || rating > 5) return { status: 'error', message: 'Рейтинг 1–5' };

  try {
    const ss   = getCentralSS();
    const sh   = ss.getSheetByName('Рецепти');
    if (!sh || sh.getLastRow() < 2) return { status: 'error', message: 'Рецептів немає' };

    const ids  = sh.getRange(2, 1, sh.getLastRow()-1, 1).getValues();
    const rowIdx = ids.findIndex(r => String(r[0]) === String(id));
    if (rowIdx === -1) return { status: 'error', message: 'Рецепт не знайдено: ' + id };

    const sheetRow  = rowIdx + 2;
    const votes     = parseInt(sh.getRange(sheetRow, 13).getValue()) || 0;
    const ratingSum = parseInt(sh.getRange(sheetRow, 14).getValue()) || 0;

    sh.getRange(sheetRow, 13).setValue(votes + 1);
    sh.getRange(sheetRow, 14).setValue(ratingSum + rating);
    sh.getRange(sheetRow, 16).setValue(new Date().toISOString());

    const newAvg = Math.round(((ratingSum + rating) / (votes + 1)) * 10) / 10;
    SpreadsheetApp.flush();
    return { status: 'ok', votes: votes + 1, avgRating: newAvg };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}
