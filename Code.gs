// ═══════════════════════════════════════════════════════════════════════
//  🦁 МАЛЕНЬКИЙ ГЕРОЙ — Google Apps Script v3.0
//  Платформа розвитку дитини з повним логуванням у Google Sheets
//
//  ПЕРШИЙ ЗАПУСК:
//    1. Розгорніть як Web App (Execute: Me, Access: Anyone)
//    2. Відкрийте Apps Script → Редактор → Запустіть setupSpreadsheet()
//    3. Авторизуйте доступ до Google Sheets
//    4. Відкрийте Web App посилання
//
//  СТРУКТУРА АРКУШІВ:
//  ── ПРОГРАМА (редагується для патчів/нових місяців) ──
//    Вправи         ← бібліотека всіх вправ з описами
//    Програма_М1    ← план місяця 1 (тиждень | день | ID вправи)
//    Програма_Тижні ← цілі та опис кожного тижня
//    Скрипти        ← фрази для батьків на всі ситуації
//    Рецепти        ← база рецептів з рейтингом
//  ── ЛОГУВАННЯ (збирається автоматично) ──
//    Виконання      ← журнал виконаних вправ
//    Харчування     ← журнал прийомів їжі
//    Горщик         ← журнал горщика
//    Сон            ← щоденник сну (нічний + денний)
//    Оцінка         ← оцінки розвитку від батьків
//    Налаштування   ← профіль дитини
//    Зведення       ← авто-оновлюване зведення для педіатра
// ═══════════════════════════════════════════════════════════════════════

// ── КОНФІГ ─────────────────────────────────────────────────────────────
const SPREADSHEET_ID = ''; // Порожньо = активна таблиця скрипту

let _SS = null;

function getSpreadsheet() {
  if (_SS) return _SS;

  if (SPREADSHEET_ID) {
    _SS = SpreadsheetApp.openById(SPREADSHEET_ID);
    return _SS;
  }

  const props = PropertiesService.getScriptProperties();
  const sid   = props.getProperty('SS_ID');

  if (sid) {
    try {
      _SS = SpreadsheetApp.openById(sid);
      return _SS;
    } catch(e) {
      props.deleteProperty('SS_ID'); // битий ID — скидаємо
    }
  }

  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    _SS = active;
    props.setProperty('SS_ID', _SS.getId()); // зберігаємо одразу
    return _SS;
  }

  // Standalone — створюємо ТІЛЬКИ якщо ще не існує
  _SS = SpreadsheetApp.create('🦁 Маленький Герой');
  props.setProperty('SS_ID', _SS.getId());
  Logger.log('Нова таблиця: ' + _SS.getUrl());
  return _SS;
}

// ── ВХІДНА ТОЧКА ───────────────────────────────────────────────────────
function doGet(e) {
  // Сторінка керування webhook
  if (e.parameter.page === 'webhook') {
    return handleWebhookPage(e);
  }

  // Авто-патчі при кожному відкритті. Якщо вже застосовані — нічого не відбувається.
  try { runAllPatches(); } catch(err) { Logger.log('Patches error: ' + err); }

  // Основний додаток (було)
  return HtmlService.createTemplateFromFile('index')
    .evaluate()
    .setTitle('🦁 Маленький Герой')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, maximum-scale=1.0');
}

function getExecUrl() {
  return ScriptApp.getService().getUrl().replace('/dev', '/exec');
}

function handleWebhookPage(e) {
  const props   = PropertiesService.getScriptProperties();
  const token   = props.getProperty('TG_BOT_TOKEN');
  const url     = ScriptApp.getService().getUrl().replace('/dev', '/exec');
  const pageUrl = url + '?page=webhook';

  if (e.parameter.action === 'set') {
    const res = UrlFetchApp.fetch(
      'https://api.telegram.org/bot' + token +
      '/setWebhook?url=' + encodeURIComponent(url) +
      '&drop_pending_updates=true',
      { muteHttpExceptions: true }
    );
    return HtmlService.createHtmlOutput(
      'Встановлено: ' + res.getContentText() +
      '<br><a href="' + pageUrl + '">Назад</a>'
    );
  }

  if (e.parameter.action === 'delete') {
    const res = UrlFetchApp.fetch(
      'https://api.telegram.org/bot' + token + '/deleteWebhook',
      { muteHttpExceptions: true }
    );
    return HtmlService.createHtmlOutput(
      'Видалено: ' + res.getContentText() +
      '<br><a href="' + pageUrl + '">Назад</a>'
    );
  }

  return HtmlService.createHtmlOutput(
    '<h2>Керування Webhook</h2>' +
    '<p><a href="' + pageUrl + '&action=set" target="_blank">' +
    '<button style="padding:10px; background:green; color:white;">Встановити Webhook</button></a></p>' +
    '<p><a href="' + pageUrl + '&action=delete" target="_blank">' +
    '<button style="padding:10px; background:red; color:white;">Видалити Webhook</button></a></p>'
  );
}



// ── Telegram Webhook — миттєва обробка повідомлень ─────────────────────
function doPost(e) {
  // ТЕСТ — нічого не робимо, просто відповідаємо
  return ContentService.createTextOutput('ok');
}

function processPendingMessage() {
  // Видаляємо цей одноразовий тригер
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'processPendingMessage')
    .forEach(t => ScriptApp.deleteTrigger(t));

  try {
    const props   = PropertiesService.getScriptProperties();
    const token   = props.getProperty('TG_BOT_TOKEN');
    const pending = props.getProperty('TG_PENDING');
    if (!pending) return;

    const data = JSON.parse(pending);
    props.deleteProperty('TG_PENDING');
    _tgHandleCommand(data.text, token, data.chatId);
  } catch(e) {
    Logger.log('processPendingMessage error: ' + e);
  }
}

// ── НАЗВИ АРКУШІВ ──────────────────────────────────────────────────────
const S = {
  exercises : 'Виконання',
  notes     : 'Нотатки',
  meals     : 'Харчування',
  potty     : 'Горщик',
  sleep     : 'Сон',
  assessment: 'Оцінка',
  settings  : 'Налаштування',
  summary   : 'Зведення',
  libEx     : 'Вправи',
  progPrefix: 'Програма_М',
  progWeeks : 'Програма_Тижні',
  scripts   : 'Скрипти',
  recipes   : 'Рецепти'
};

// ── ДОПОМІЖНІ ──────────────────────────────────────────────────────────
function kyivTime(ts) {
  return Utilities.formatDate(ts ? new Date(ts) : new Date(), 'Europe/Kiev', 'dd.MM.yyyy HH:mm');
}

function initSheet(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(headers);
    const hdr = sh.getRange(1, 1, 1, headers.length);
    hdr.setFontWeight('bold').setBackground('#1a2744').setFontColor('#FFB703').setFontSize(10);
    sh.setFrozenRows(1);
  }
  return sh;
}

// ═══════════════════════════════════════════════════════════════════════
//  ЧИТАННЯ ПРОГРАМИ З ТАБЛИЦІ
// ═══════════════════════════════════════════════════════════════════════

function getProgramData(month) {
  try {
    const ss  = getSpreadsheet();
    const m   = month || getCurrentMonth(ss);
    return {
      exercises : readExerciseLibrary(ss),
      program   : readMonthProgram(ss, m),
      weeks     : readWeeks(ss),
      scripts   : readScripts(ss),
      month     : m,
      status    : 'ok'
    };
  } catch(e) {
    Logger.log('getProgramData error: ' + e);
    return { exercises:[], program:[], weeks:[], scripts:[], month:1, status:'error', error:e.toString() };
  }
}

function getCurrentMonth(ss) {
  try {
    const sh  = ss.getSheetByName(S.settings);
    if (!sh || sh.getLastRow() < 2) return 1;
    const rows = sh.getRange(2,1,sh.getLastRow()-1,2).getValues();
    const row  = rows.find(r => r[0] === 'Поточний місяць');
    return row ? parseInt(row[1]) || 1 : 1;
  } catch(e) { return 1; }
}

function readExerciseLibrary(ss) {
  const sh = ss.getSheetByName(S.libEx);
  if (!sh || sh.getLastRow() < 2) return [];
  // Колонки: ID | Emoji | Назва | Тривалість | Категорія | Теги | Тижні | Дні |
  //          Ритуал | Басейн | Опис | Для_дорослого | Скрипти (JSON)
  return sh.getRange(2, 1, sh.getLastRow()-1, 13).getValues()
    .filter(r => r[0])
    .map(r => ({
      id       : String(r[0]).trim(),
      emoji    : String(r[1]).trim(),
      name     : String(r[2]).trim(),
      duration : String(r[3]).trim(),
      category : String(r[4]).trim(),
      tags     : String(r[5]).split(',').map(t=>t.trim()).filter(Boolean),
      weeks    : String(r[6]).split(',').map(Number).filter(n=>!isNaN(n)),
      days     : String(r[7]).split(',').map(Number).filter(n=>!isNaN(n)),
      isRitual : String(r[8]).toLowerCase() === 'так',
      isPoolDay: String(r[9]).toLowerCase() === 'так',
      desc     : String(r[10]).trim(),
      adult    : String(r[11]).trim(),
      scripts  : (() => { try { return JSON.parse(r[12]||'[]'); } catch(e){ return []; } })()
    }));
}

function readMonthProgram(ss, month) {
  const sh = ss.getSheetByName(S.progPrefix + month);
  if (!sh || sh.getLastRow() < 2) return [];
  // Колонки: Тиждень | День (0-6) | ID_вправи | Порядок | Нотатка
  return sh.getRange(2,1,sh.getLastRow()-1,5).getValues()
    .filter(r => r[2])
    .map(r => ({
      week     : parseInt(r[0]) || 1,
      day      : parseInt(r[1]),
      exId     : String(r[2]).trim(),
      order    : parseInt(r[3]) || 99,
      note     : String(r[4]).trim()
    }));
}

function readWeeks(ss) {
  const sh = ss.getSheetByName(S.progWeeks);
  if (!sh || sh.getLastRow() < 2) return [];
  // Колонки: Номер | Назва | Тема | Колір | Цілі (|) | Опис
  return sh.getRange(2,1,sh.getLastRow()-1,6).getValues()
    .filter(r => r[0])
    .map(r => ({
      num        : parseInt(r[0]),
      label      : String(r[1]).trim(),
      theme      : String(r[2]).trim(),
      color      : String(r[3]).trim() || '#FFB703',
      goals      : String(r[4]).split('|').map(g=>g.trim()).filter(Boolean),
      description: String(r[5]).trim()
    }));
}

function readScripts(ss) {
  const sh = ss.getSheetByName(S.scripts);
  if (!sh || sh.getLastRow() < 2) return [];
  // Колонки: Категорія | Іконка | Заголовок | Текст
  const cats = {};
  sh.getRange(2,1,sh.getLastRow()-1,4).getValues()
    .filter(r => r[0])
    .forEach(r => {
      const cat = String(r[0]).trim();
      if (!cats[cat]) cats[cat] = { category:cat, icon:String(r[1]).trim(), items:[] };
      cats[cat].items.push({ title:String(r[2]).trim(), text:String(r[3]).trim() });
    });
  return Object.values(cats);
}

// ═══════════════════════════════════════════════════════════════════════
//  СОН
// ═══════════════════════════════════════════════════════════════════════

function saveSleepLog(data) {
  try {
    const ss = getSpreadsheet();
    const sh = initSheet(ss, S.sleep, [
      'Дата','Дитина','Тип (нічний/денний)','Початок','Кінець',
      'Тривалість (хв)','Суха ніч','Як засинав','Настрій після',
      'Якість (1-5)','Нотатка'
    ]);
    const start    = data.startTime ? new Date(data.startTime) : null;
    const end      = data.endTime   ? new Date(data.endTime)   : null;
    const duration = (start && end) ? Math.round((end - start) / 60000) : '';
    sh.appendRow([
      kyivTime(data.date || data.startTime),
      data.childName   || '',
      data.sleepType   || '',
      start ? Utilities.formatDate(start, 'Europe/Kiev', 'HH:mm') : '',
      end   ? Utilities.formatDate(end,   'Europe/Kiev', 'HH:mm') : '',
      duration,
      data.dryNight    || '',
      data.fallAsleep  || '',
      data.moodAfter   || '',
      data.quality     || '',
      data.note        || ''
    ]);
    return { status:'ok', duration };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// Зберігаємо тільки початок сну (без кінця)
// Повертає rowId щоб пізніше оновити
function saveSleepLogStart(data) {
  try {
    const ss = getSpreadsheet();
    const sh = initSheet(ss, S.sleep, [
      'Дата','Дитина','Тип (нічний/денний)','Початок','Кінець',
      'Тривалість (хв)','Суха ніч','Як засинав','Настрій після',
      'Якість (1-5)','Нотатка'
    ]);
    const start = data.startTime ? new Date(data.startTime) : new Date();
    sh.appendRow([
      kyivTime(data.date || data.startTime),
      data.childName || '',
      data.sleepType || '',
      Utilities.formatDate(start, 'Europe/Kiev', 'HH:mm'),
      '', '', '', '', '', '', '⏳ в процесі'
    ]);
    const rowId = sh.getLastRow();
    return { status:'ok', rowId };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// Оновлює існуючий рядок сну замість створення нового (запобігає дублікатам)
function updateSleepLog(data) {
  try {
    const ss    = getSpreadsheet();
    const sh    = ss.getSheetByName(S.sleep);
    const rowId = parseInt(data.rowId);
    if (!sh || isNaN(rowId) || rowId < 2 || rowId > sh.getLastRow())
      return saveSleepLog(data); // fallback — створити новий
    const end = data.endTime ? new Date(data.endTime) : new Date();
    let duration = '';
    try {
      const startRaw = sh.getRange(rowId, 4).getValue();
      if (startRaw) {
        const parts = String(startRaw).split(':').map(Number);
        const startD = new Date(end);
        startD.setHours(parts[0], parts[1], 0, 0);
        const diffMs = end - (end < startD ? new Date(startD - 86400000) : startD);
        duration = Math.round(diffMs / 60000);
      }
    } catch(e2) {}
    sh.getRange(rowId, 5, 1, 7).setValues([[
      Utilities.formatDate(end, 'Europe/Kiev', 'HH:mm'),
      duration || '',
      data.dryNight   || '',
      data.fallAsleep || '',
      data.moodAfter  || '',
      data.quality    || '',
      data.note       || ''
    ]]);
    SpreadsheetApp.flush();
    return { status: 'ok', duration: duration || 0 };
  } catch(e) {
    Logger.log('updateSleepLog error: ' + e);
    return saveSleepLog(data);
  }
}

function getSleepStats() {
  try {
    const ss = getSpreadsheet();
    const sh = ss.getSheetByName(S.sleep);
    if (!sh || sh.getLastRow() < 2) return { entries:[], dryNights:0, avgQuality:0, avgDuration:0 };
    const rows = sh.getRange(2,1,sh.getLastRow()-1,11).getValues();
    const nightly = rows.filter(r => String(r[2]).includes('нічний') || String(r[2]).includes('Нічний'));
    const dryNights    = nightly.filter(r => String(r[6]).includes('✨') || String(r[6]).includes('Суха')).length;
    const qualities    = rows.map(r => parseFloat(r[9])).filter(n => !isNaN(n) && n > 0);
    const avgQuality   = qualities.length ? (qualities.reduce((a,b)=>a+b,0)/qualities.length).toFixed(1) : 0;
    const durations    = rows.map(r => parseFloat(r[5])).filter(n => !isNaN(n) && n > 0);
    const avgDuration  = durations.length ? Math.round(durations.reduce((a,b)=>a+b,0)/durations.length) : 0;
    const recent = rows.slice(-14).reverse().map(r => ({
      date:r[0], type:r[2], start:r[3], end:r[4],
      duration:r[5], dryNight:r[6], fallAsleep:r[7],
      moodAfter:r[8], quality:r[9], note:r[10]
    }));
    return { entries:recent, dryNights, avgQuality, avgDuration, total:rows.length };
  } catch(e) { return { entries:[], dryNights:0, avgQuality:0, avgDuration:0, error:e.toString() }; }
}

// ═══════════════════════════════════════════════════════════════════════
//  ОЦІНКА РОЗВИТКУ
// ═══════════════════════════════════════════════════════════════════════

function saveAssessment(data) {
  try {
    const ss = getSpreadsheet();
    const sh = initSheet(ss, S.assessment, [
      'Дата','Дитина','Вік (міс)','Область','Питання','Відповідь',
      'Оцінка (1-5)','Нотатка батьків','Прапорець для педіатра'
    ]);
    const rows = data.answers || [];
    rows.forEach(a => {
      sh.appendRow([
        kyivTime(data.timestamp),
        data.childName  || '',
        data.ageMonths  || '',
        a.area          || '',
        a.question      || '',
        a.answer        || '',
        a.score         || '',
        a.note          || '',
        a.flag          || ''
      ]);
    });
    refreshSummary(ss);
    return { status:'ok', saved: rows.length };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

function getAssessmentHistory() {
  try {
    const ss = getSpreadsheet();
    const sh = ss.getSheetByName(S.assessment);
    if (!sh || sh.getLastRow() < 2) return [];
    return sh.getRange(2,1,sh.getLastRow()-1,9).getValues()
      .filter(r => r[0])
      .map(r => ({
        date:r[0], childName:r[1], ageMonths:r[2], area:r[3],
        question:r[4], answer:r[5], score:r[6], note:r[7], flag:r[8]
      }));
  } catch(e) { return []; }
}

// ═══════════════════════════════════════════════════════════════════════
//  ЛОГУВАННЯ ВПРАВ, ЇЖІ, ГОРЩИКА
// ═══════════════════════════════════════════════════════════════════════

function saveExercise(data) {
  try {
    const ss = getSpreadsheet();
    const sh = initSheet(ss, S.exercises,
      ['Час (Київ)','Дитина','Вправа','ID','Тиждень','День','Нотатка']);
    const DAYS = ['Нд','Пн','Вт','Ср','Чт','Пт','Сб'];
    sh.appendRow([
      kyivTime(data.timestamp), data.childName||'Герой',
      data.exerciseName||data.exercise||'', data.exercise||'',
      'Тиждень '+(data.week||''), DAYS[data.day]||data.day, data.note||''
    ]);
    refreshSummary(ss);
    return { status:'ok' };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

function saveNote(data) {
  try {
    const ss = getSpreadsheet();
    const sh = initSheet(ss, S.notes,
      ['Час (Київ)','Дитина','Вправа','Тиждень','День','Нотатка']);
    const DAYS = ['Нд','Пн','Вт','Ср','Чт','Пт','Сб'];
    sh.appendRow([
      kyivTime(data.timestamp), data.childName||'',
      data.exercise||'', 'Тиждень '+(data.week||''),
      DAYS[data.day]||data.day, data.note||''
    ]);
    return { status:'ok' };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

function saveMeal(data) {
  try {
    const ss = getSpreadsheet();
    const sh = initSheet(ss, S.meals,
      ['Час (Київ)','Дитина','Прийом','Страва','З\'їв (1-5)','Нотатка']);
    sh.appendRow([
      kyivTime(data.timestamp), data.childName||'',
      data.mealType||'', data.dish||'', data.rating||'', data.note||''
    ]);
    return { status:'ok' };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

function savePottyLog(data) {
  try {
    const ss = getSpreadsheet();
    const sh = initSheet(ss, S.potty,
      ['Час (Київ)','Дитина','Подія','Час доби','Нотатка']);
    sh.appendRow([
      kyivTime(data.timestamp), data.childName||'',
      data.event||'', data.timeOfDay||'', data.note||''
    ]);
    return { status:'ok' };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// ═══════════════════════════════════════════════════════════════════════
//  РЕЦЕПТИ
// ═══════════════════════════════════════════════════════════════════════

function saveRecipe(data) {
  try {
    const ss = getSpreadsheet();
    const sh = initSheet(ss, S.recipes,
      ['Час','Назва','Категорія','Інгредієнти','Час(хв)','Порцій',
       'Кроки','Вежа Монтессорі','Алергени','Сезон','Примітки','Рейтинг']);
    sh.appendRow([
      kyivTime(data.timestamp), data.name||'', data.category||'',
      data.ingredients||'', data.time||'', data.portions||'',
      data.steps||'', data.tower||'', data.allergens||'',
      data.season||'', data.notes||'', 0
    ]);
    return { status:'ok' };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

function getRecipes() {
  try {
    const ss = getSpreadsheet();
    const sh = ss.getSheetByName(S.recipes);
    if (!sh || sh.getLastRow() < 2) return [];
    return sh.getRange(2,1,sh.getLastRow()-1,12).getValues()
      .filter(r => r[1])
      .map(r => ({
        name:r[1], category:r[2], ingredients:r[3], time:r[4],
        portions:r[5], steps:r[6], tower:r[7], allergens:r[8],
        season:r[9], notes:r[10], rating:r[11]||0
      }))
      .sort((a,b) => (b.rating||0) - (a.rating||0));
  } catch(e) { return []; }
}

// ═══════════════════════════════════════════════════════════════════════
//  НАЛАШТУВАННЯ
// ═══════════════════════════════════════════════════════════════════════





// ═══════════════════════════════════════════════════════════════════════
//  СТАТИСТИКА
// ═══════════════════════════════════════════════════════════════════════

function getStats() {
  try {
    const ss = getSpreadsheet();
    const result = {
      totalExercises:0, weekStats:[0,0,0,0],
      recentNotes:[], totalMeals:0,
      totalPotty:0, pottyNight:0
    };
    const exSh = ss.getSheetByName(S.exercises);
    if (exSh && exSh.getLastRow() > 1) {
      const rows = exSh.getRange(2,1,exSh.getLastRow()-1,7).getValues();
      result.totalExercises = rows.length;
      rows.forEach(r => {
        const w = parseInt(String(r[4]).replace('Тиждень ',''))-1;
        if (w >= 0 && w < 4) result.weekStats[w]++;
      });
      result.recentNotes = rows.filter(r=>r[6]).slice(-8).reverse()
        .map(r=>({ time:r[0], exercise:r[2], note:r[6] }));
    }
    const mSh = ss.getSheetByName(S.meals);
    if (mSh && mSh.getLastRow()>1) result.totalMeals = mSh.getLastRow()-1;
    const pSh = ss.getSheetByName(S.potty);
    if (pSh && pSh.getLastRow()>1) {
      const rows = pSh.getRange(2,1,pSh.getLastRow()-1,5).getValues();
      result.totalPotty = rows.length;
      result.pottyNight = rows.filter(r=>String(r[3]).includes('Нічний')).length;
    }
    return result;
  } catch(e) { return { error:e.toString() }; }
}

function testConnection() {
  try {
    const ss = getSpreadsheet();
    const sh = initSheet(ss,'Тест',['Час','Повідомлення']);
    sh.appendRow([kyivTime(null),'✓ Тест успішний']);
    return { status:'ok', message:'✓ Таблиця: '+ss.getName() };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// ═══════════════════════════════════════════════════════════════════════
//  ЗВЕДЕННЯ ДЛЯ ПЕДІАТРА
// ═══════════════════════════════════════════════════════════════════════

function refreshSummary(ss) {
  try {
    const sh    = ss.getSheetByName(S.summary) || ss.insertSheet(S.summary);
    const stats = getStats();
    const sleep = getSleepStats();
    const child = getChildSettings();
    sh.clearContents().clearFormats();
    const data = [
      ['🦁 МАЛЕНЬКИЙ ГЕРОЙ — ЗВІТ ДЛЯ ПЕДІАТРА',''],
      ['Дитина:', child.childName],
      ['Дата народження:', child.childBirth],
      ['Алергени:', child.allergens || 'не вказані'],
      ['Оновлено:', kyivTime(null)], ['',''],
      ['── ФІЗИЧНА АКТИВНІСТЬ ──',''],
      ['Вправ виконано (всього):', stats.totalExercises],
      ['Тиждень 1:', stats.weekStats[0]],
      ['Тиждень 2:', stats.weekStats[1]],
      ['Тиждень 3:', stats.weekStats[2]],
      ['Тиждень 4:', stats.weekStats[3]], ['',''],
      ['── СОН ──',''],
      ['Записів сну:', sleep.total||0],
      ['Сухих ночей:', sleep.dryNights||0],
      ['Середня тривалість (хв):', sleep.avgDuration||0],
      ['Середня якість (1-5):', sleep.avgQuality||0], ['',''],
      ['── ХАРЧУВАННЯ ──',''],
      ['Прийомів їжі записано:', stats.totalMeals], ['',''],
      ['── ГОРЩИК ──',''],
      ['Записів:', stats.totalPotty],
      ['Сухих ночей (горщик):', stats.pottyNight]
    ];
    sh.getRange(1,1,data.length,2).setValues(data);
    sh.getRange(1,1).setFontSize(13).setFontWeight('bold').setFontColor('#FFB703');
    [7,14,21,26].forEach(i => { try { sh.getRange(i,1).setFontWeight('bold').setFontColor('#219EBC'); } catch(e){} });
    sh.setColumnWidth(1,220).setColumnWidth(2,140);
  } catch(e) { Logger.log('Summary error: '+e); }
}

// ═══════════════════════════════════════════════════════════════════════
//  ПЕРШИЙ ЗАПУСК — ІНІЦІАЛІЗАЦІЯ ТАБЛИЦІ
//  Виконати вручну з редактора Apps Script один раз!
// ═══════════════════════════════════════════════════════════════════════

function setupSpreadsheet() {
  const ss  = getSpreadsheet();
  const sid = ss.getId();

  // Зберігаємо ID в properties одразу щоб усі подальші виклики
  // getSpreadsheet() в модулях знаходили ту саму таблицю
  PropertiesService.getScriptProperties().setProperty('SS_ID', sid);
  Logger.log('setupSpreadsheet → ' + ss.getName() + ' / ' + sid);

  _setupExerciseLibrary(ss);
  _setupMonthProgram(ss, 1);
  _setupWeeks(ss);
  _setupScripts(ss);
  _setupRecipes(ss);
  _setupDaySchedule(ss);
  _setupChildProfile(ss);
  _setupAssessmentQuestions(ss);

  // Авто-ініціалізація всіх модулів за конвенцією: setup{Name}(ss)
  ACTIVE_MODULES.forEach(name => {
    const fn = globalThis['setup' + name];
    if (typeof fn === 'function') {
      try {
        fn(ss);
        Logger.log('✓ Module ' + name + ' setup done');
      } catch(e) {
        Logger.log('✗ Module ' + name + ' setup error: ' + e);
      }
    }
  });

  // Логування аркуші
  initSheet(ss, S.exercises, ['Час (Київ)','Дитина','Вправа','ID','Тиждень','День','Нотатка']);
  initSheet(ss, S.notes,    ['Час (Київ)','Дитина','Вправа','Тиждень','День','Нотатка']);
  initSheet(ss, S.meals,    ['Час (Київ)','Дитина','Прийом','Страва','З\'їв (1-5)','Нотатка']);
  initSheet(ss, S.potty,    ['Час (Київ)','Дитина','Подія','Час доби','Нотатка']);
  initSheet(ss, S.sleep,    ['Дата','Дитина','Тип','Початок','Кінець','Тривалість(хв)','Суха ніч','Як засинав','Настрій після','Якість(1-5)','Нотатка']);
  initSheet(ss, S.assessment,['Дата','Дитина','Вік(міс)','Область','Питання','Відповідь','Оцінка(1-5)','Нотатка','Прапорець']);

  refreshSummary(ss);
  SpreadsheetApp.flush();
  return 'OK — ' + ss.getUrl();
}

// ── БІБЛІОТЕКА ВПРАВ ───────────────────────────────────────────────────
function _setupExerciseLibrary(ss) {
  const sh = initSheet(ss, S.libEx, [
    'ID','Emoji','Назва','Тривалість','Категорія','Теги(кома)',
    'Тижні(кома)','Дні(0=Нд 1=Пн...кома)','Ритуал(так/ні)',
    'Басейн(так/ні)','Опис','Для дорослого','Скрипти (JSON)'
  ]);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();

  // Скрипти зберігаємо як JSON масив [{title,text}]
  const sc = (arr) => JSON.stringify(arr);

  const rows = [
    // ─── РИТУАЛИ ────────────────────────────────────────────────────────
    ['potty_morning','🚽','Горщик — ранковий','2 хв','self','self',
     '1,2,3,4','0,1,2,3,4,5,6','так','ні',
     'Одразу після прокидання — на горщик. Навіть якщо не хоче: 1–2 хв, потім вільний.\n\n→ Сам знімає труси (допомагаєш)\n→ Чекаєш поруч — читаєш або тихо співаєш\n→ Якщо вийшло — конкретна велика похвала\n→ Якщо ні — "Добре, спробуємо після сніданку"\n\nВранці та після сну — найбільша ймовірність успіху.',
     'Суха ніч = перемога. Записуй в додаток. Через 2–4 тижні побачиш паттерн. НЕ осуджуй якщо мокрий — просто "буває, зараз переоденемося".',
     sc([
       {title:'😡 Не хоче сідати',text:'"Горщик чекає! Сядь на 1 хвилинку і все." Поставте пісочний таймер.'},
       {title:'🌟 Суха ніч!',text:'ВЕЛИКИЙ святковий момент! Підійми вгору, обійми, хвали конкретно: "Ти спав і не намочив! Ти справжній герой!"'}
     ])],

    ['teeth','🦷','Чистка зубів разом','3 хв','self','self',
     '1,2,3,4','0,1,2,3,4,5,6','так','ні',
     'Стоїть поруч — у кожного своя щітка. Ти чистиш → він копіює.\nКоментуй вголос: "Чистимо верхні... нижні... язик!"\nРахуй до 10. Він КІНЕСТЕТИК — важливо тримати щітку самому.',
     'Ти чистиш зуби ЗАВЖДИ разом, навіть якщо вже чистив. Він вчиться тільки через наслідування.',
     sc([
       {title:'😠 Відмовляється',text:'"Окей, тоді я без тебе" — починай сам рахувати вголос. Цікавість переможе.'},
       {title:'🤔 Жує щітку замість чистки',text:'Нормально! Нехай. Почини паралельно свої зуби і коментуй. Через тиждень почне копіювати.'}
     ])],

    ['morning_gymnastics','🌅','Ранкова зарядка','5 хв','phys','phys',
     '1,2,3,4','0,1,2,3,4,5,6','так','ні',
     'ЗАВЖДИ під музику (один плейлист = умовний рефлекс).\n\n1. "Дерево на вітрі" — руки вгору-вниз × 8\n2. "Пружинка" — присідання × 5\n3. "Жабка" — стрибки × 5\n4. "Дістань підлогу" — нахили × 4\n5. "Карусель" — кружляння × 3\n\nЧерез 2–3 тижні стає ЯКОРЕМ — "день почався".',
     '⏰ ТРИГЕР: Поки дитина на зарядці — другий батько готує сніданок. 5 хв = встигнути нарізати фрукти.',
     sc([
       {title:'😴 Сонний, не хоче',text:'"Одну жабку і все!" Після першої зазвичай включається сам.'},
       {title:'🏃 Починає бігати',text:'Не зупиняй: "А тепер стрибки! А тепер жабка!" Переводь енергію.'}
     ])],

    ['cleanup_ritual','🧹','Прибирання = гра','3–5 хв','self','self',
     '1,2,3,4','0,1,2,3,4,5,6','так','ні',
     'ДВІЧІ НА ДЕНЬ: перед денним сном і перед відбоєм.\n\n• "Хто швидше покладе всі машинки?"\n• "Кубики хочуть спати в коробці!"\n• Рахуй вголос\n• Ти також прибираєш щось своє поруч\n\nЧерез місяць — автоматичний рефлекс.',
     'Ніколи не прибирай замість нього "бо швидше". Самостійність важливіша за швидкість.',
     sc([
       {title:'😡 Відмовляється',text:'"Тоді іграшки будуть сумні самі. Може допоможеш?" Або: "Хто прибере — отримає казку."'},
       {title:'😴 Хоче спати, не прибирає',text:'"Поклади тільки машинки." Малий успіх краще ніж конфлікт.'}
     ])],

    ['bedtime_ritual','🌙','Ритуал відбою','20 хв','self','self',
     '1,2,3,4','0,1,2,3,4,5,6','так','ні',
     'НЕЗМІННА ПОСЛІДОВНІСТЬ — навіть при тривозі:\n1. Вечеря → "Скоро спати!"\n2. Мультик макс. 20–30 хв\n3. Обтирання теплим рушником (АБО купання 2–3×/тиж)\n4. Зуби разом\n5. Горщик перед сном!\n6. Казка вголос\n7. Гасимо світло\n\n🌙 БЕЗ ПІЖАМИ — норма, не змінюємо\n💡 Суха ніч → без підгузка. Мокрий → ще тиждень з підгузком.',
     'Передбачуваність = безпека. Особливо критично при обстрілах. Рутина після стресу = найкращий заспокійник.',
     sc([
       {title:'😤 Не хоче спати',text:'"Ще 5 хвилин." Постав таймер. Коли закінчується: "Ти сам бачив що час."'},
       {title:'🌙 Встав вночі за горщиком',text:'Тихо відведи, мінімум слів і світла, назад спати. Хвалиш вранці.'}
     ])],

    // ─── ВИКЛИК ХОРОБРОГО ЛЕВА (рішучість) ─────────────────────────────
    ['courage_challenge','🦁','Виклик хороброго лева','5–10 хв','social','social,mind',
     '1,2,3,4','2,5','ні','ні',
     'ЦІЛЬ: надмірна обережність при новому = головна зона росту. Рішучість тренується як м\'яз.\n\nТиж. 1: торкнись нового предмету (камінь, листок)\nТиж. 2: зайди в нову кімнату першим\nТиж. 3: злізь з піднесення самостійно\nТиж. 4: поздоровайся з незнайомою дитиною\n\nАЛГОРИТМ:\n1. "Дивись що тут є. Як гадаєш?" — пробуджуємо цікавість\n2. Чекаєш 30–60 сек. НЕ підштовхуєш\n3. "Я торкнуся першим." → робиш → "Бачиш? Цікаво."\n4. "Тепер ти?" — чекаєш\n5. Зробив → ВЕЛИЧЕЗНА конкретна похвала + обійми',
     'НІКОЛИ "не бійся" або "це ж не страшно" — знецінює відчуття.\nПравильно: "Я бачу що незвично. Давай я спочатку."\nВідмовляється → "Добре, не треба." Примус = більший страх.',
     sc([
       {title:'😨 Категорично відмовляється',text:'"Добре, не треба." Відійди. Через 5 хв або завтра. Це не провал.'},
       {title:'😢 Злякався і заплакав',text:'Обійми. "Так, було незвично. Ти дуже хоробрий що спробував." НЕ: "нічого страшного".'}
     ])],

    // ─── М'ЯЧ У ЦІЛЬ (каналізація) ─────────────────────────────────────
    ['ball_target','🎯','М\'яч у ціль','7–10 хв','phys','phys,mind',
     '1,2,3,4','1,3,5','ні','ні',
     'Він добре кидає і ЛЮБИТЬ. Каналізуємо потребу кидати предмети.\n\nПостав миску/коробку або намалюй коло зі скотчу.\nВідстань: 1м → 1.5м → 2м (наростання).\n\n• Кидання рукою в коробку\n• Катання ногою в ціль\n• Великий м\'яч — мале відро (виклик)\n\nРахуй вголос: "РАЗ! ДВА! ТРИ!"',
     'Кидай разом. Промахуйся навмисне: "Ой! Ще раз!" — він бачить що промах = нормально.\nЯкщо кидає інші предмети: "Кидаємо тільки м\'яч. Дай що тримаєш — я дам м\'яч."',
     sc([
       {title:'😤 Злиться коли не влучає',text:'"Ого, майже! Давай ще раз, я теж промахнувся!"'},
       {title:'🏃 Хоче просто кидати без правил',text:'Дай 2 хв вільного кидання — потім: "А тепер в коробку! Хто влучить?"'}
     ])],

    // ─── АВАРІЯ І РЯТУВАЛЬНИКИ (улюблена гра) ───────────────────────────
    ['car_crash_game','🚗','Аварія і рятувальники','10–15 хв','mind','mind,social',
     '1,2,3,4','0,2,4,6','ні','ні',
     'Він сам придумав продовження сюжету — ця гра резонує глибоко. Поглиблюємо, не замінюємо.\n\nТиж. 1: базова аварія → рятувальники → ремонт\nТиж. 2: + лікар для пасажирів, нові звуки\nТиж. 3: + будуємо дорогу з кубиків перед грою\nТиж. 4: + "А куди ця машина їхала? До кого?"\n\nРОЛІ (міняйте щоразу):\n→ Водій, Рятувальник, Лікар, Будівельник, Поліцейський\n\nРозвиває: причинно-наслідкове мислення, мову, теорію розуму, творчість.',
     'Ти = активний гравець, не глядач. Коли ти захоплено граєш — він занурюється глибше і довше.',
     sc([
       {title:'🔄 Тільки "аварію" знову і знову',text:'Нормально! Повторення = засвоєння сюжету. Додавай по одній нової деталі кожного разу.'},
       {title:'📱 Відволікається',text:'"Швидко! Машина перевернулась! Рятівники потрібні зараз!"'}
     ])],

    // ─── АНГЛІЙСЬКІ ПІСНІ (TPRS) ────────────────────────────────────────
    ['english_songs','🎵','Англійські пісні (TPRS)','5–7 хв','lang','lang',
     '1,2,3,4','1,3,5','ні','ні',
     'МЕТОД: Total Physical Response — тіло запам\'ятовує через рух, а не переклад. Він кінестетик — ідеальний метод.\n\nТиж. 1: тільки "Head, Shoulders, Knees and Toes"\nТиж. 2: + "Hello Song"\nТиж. 3: + "If You\'re Happy and You Know It"\nТиж. 4: + "Old MacDonald"\n\nЯК:\n1. YouTube версія з жестами\n2. Спочатку просто слухайте\n3. Ти показуєш жести → він копіює\n4. Слова прийдуть самі через 3–5 днів\n\nНЕ ВИМАГАЙ повторювати слова! Тільки жести.',
     'Співай разом, навіть якщо не знаєш слів. "Я теж вчуся" — найкраща мотивація.',
     sc([
       {title:'📱 Хоче мультик замість пісні',text:'"Зараз пісня з танцями! Потім мультик." Ввімкни версію з яскравими персонажами.'},
       {title:'😐 Байдужий до пісні',text:'Спробуй різні пісні 2–3 дні. У кожної дитини є своя — знайди.'}
     ])],

    // ─── БУДОВА ТІЛА ────────────────────────────────────────────────────
    ['body_parts','🫀','Будова тіла — гра','7–10 хв','mind','mind,lang',
     '1,2','1,4','ні','ні',
     'Він дивився мультики про органи — закріплюємо в грі.\n\nГра "Покажи де":\n→ "Де носик?" → показує\n→ "А де серце?" → разом торкаємось грудей\n→ "Що робить серце?" → "БУМ-БУМ!" (разом плескайте)\n\nТиж. 1: голова (очі, ніс, рот, вуха, лоб)\nТиж. 2: тіло (живіт, руки, ноги, коліна, пальці)\n\nРЕАЛЬНІ СИТУАЦІЇ:\n→ Забився: "нерв посилає сигнал в мозок"\n→ Після їжі: "животик перетравлює, чуєш?"\n→ Бульбашки: "ти видихнув повітря з легенів!"',
     'Реальні ситуації закріплюються набагато краще ніж заняття. Кожен день є 2–3 природних приводи.',
     sc([
       {title:'😐 Не відповідає',text:'Торкнися ЙОГО носика: "ніс!" Потім свого. Фізичний контакт активує увагу.'}
     ])],

    // ─── ПРОГУЛЯНКА-НАЗИВАЛКА ───────────────────────────────────────────
    ['naming_walk','🗣️','Прогулянка-називалка','15–30 хв','lang','lang',
     '1,2','0,2,4,6','ні','ні',
     'Показуєш предмет — кажеш назву — він повторює (або ні — теж добре).\n\nТиж. 1 (укр.): дерево/машина/собака/пташка/хмара/кольори\nТиж. 2 (+англ.): tree/car/dog/bird/sky/red/blue\n\nПРАВИЛО: якщо сказав "дево" — ти: "Так! ДЕ-РЕ-ВО!" і йдеш далі. Ніяких виправлень.',
     'Коментуй ВСЕ безупинно: "Велика синя машина! Синя. А ось маленька червона." Він мовчить але засвоює.',
     sc([
       {title:'🤐 Не хоче повторювати',text:'Не наполягай. Сам назви 2–3 рази природно. Засвоює навіть мовчки.'}
     ])],

    // ─── БУДІВНИЦТВО ────────────────────────────────────────────────────
    ['stacking_game','🏗️','Будівництво: вежа і місто','10–15 хв','mind','mind',
     '1,2,3,4','0,3,6','ні','ні',
     'Він не любить по зразку — ПЕРЕВАГА, не проблема. Дослідницький склад розуму.\n\nТиж. 1–2: ВІЛЬНА ВЕЖА\n→ Хто вища? → РАЗОМ зносимо машинками\n→ "БАБАХ! Землетрус! Відбудуємо!"\n\nТиж. 3–4: МІСТО ДЛЯ МАШИНОК\n→ Дороги з кубиків, будинки з коробок\n→ "Тут живе синя машина. А де заправка?"',
     'НЕ виправляй якщо кладе "не так". Його логіка = його творче мислення. Коментуй з цікавістю, не з оцінкою.',
     sc([
       {title:'💥 Руйнує замість будувати',text:'"Відмінно! Будівельник зніс старий. Тепер будуємо новий!"'}
     ])],

    // ─── РОЛЬОВА ГРА ЛІКАР ──────────────────────────────────────────────
    ['roleplay_doctor','👨‍⚕️','Рольова гра: Лікар','10–15 хв','social','social,lang',
     '2,3','1,4','ні','ні',
     'ЧОМУ: він сором\'язливий — роль ЛІКАРЯ (батько = пацієнт) дає безпечний досвід домінантної ролі.\n\nРеквізит: ложка як термометр, тканина як пов\'язка.\n\nСценарій А (він лікар):\n"Лікарю, болить животик!" → він "оглядає" → реагуєш серйозно\n\nСценарій Б (іграшка хвора):\n"Ведмедик забив лапу. Допоможеш?"\n\nНові слова: лікар, хворий, ліки, краще, болить, температура',
     'Грай СЕРЙОЗНО. НЕ сміятися з "лікування". Після гри: "Ти чудовий лікар!"',
     sc([
       {title:'😊 Хоче бути пацієнтом',text:'Міняйтеся! Іноді краще розкривається у "слабшій" ролі.'}
     ])],

    // ─── КОЛЬОРИ І ФОРМИ ────────────────────────────────────────────────
    ['colors_shapes','🔴','Кольори і форми','7–10 хв','mind','mind,lang',
     '1,2,3','2,5','ні','ні',
     'Без карток — через РЕАЛЬНІ предмети! Він кінестетик.\n\nГра "Знайди всі червоні": обходимо кімнату → збираємо/торкаємось → рахуємо\nПотім: сині, жовті, зелені\n\nФорми (тиж. 2): "Знайди всі круглі"\nАнгл. (тиж. 3): Red! Blue! Round! Big! Small!\n\nВЗАЄМОДІЙ: "Червоне яблуко! ХРУМ!" Емоція закріплює слово.',
     'Якщо нудьгує після 3 хв — зупинись. 3 хв з увагою краще ніж 10 хв через силу.',
     sc([
       {title:'😴 Нудно після 3 хв',text:'Зупинись. 3 хв для цього віку — вже результат.'}
     ])],

    // ─── СМУГА ПЕРЕШКОД ─────────────────────────────────────────────────
    ['obstacle_course','🏃','Смуга перешкод','10–15 хв','phys','phys',
     '3,4','1,4','ні','ні',
     'З того що є вдома:\n• Подушки → перестрибувати\n• Стілець → проповзти знизу\n• Ковдра на стільцях → тунель\n• Лінія зі скотчу → балансир\n• М\'яч → обійти змійкою\n\nПершого разу: проходь разом і повільно.\nПотім: "На старт! Увага! Руш!" Рахуй вголос.',
     'Проходь разом, "спотикайся", "не влазь у тунель" — нехай СМІЄТЬСЯ. Гумор = залученість.\nУскладнення: нести м\'яч під час смуги.',
     sc([
       {title:'😤 Не хоче повзти',text:'Підклади килимок. Або заміни цей елемент.'},
       {title:'🔄 Хоче 10 разів поспіль',text:'Чудово! Формує витривалість. Давай воду між підходами.'}
     ])],

    // ─── САМОСТІЙНА ГРА ─────────────────────────────────────────────────
    ['independent_play','🧸','Самостійна гра','10–15 хв','mind','mind,self',
     '4','0,2,4,6','ні','ні',
     'Мета: грати БЕЗ постійної участі дорослого.\n\n1. Підготуй базу: машинки+кубики АБО кінетичний пісок\n2. Запускаєш разом 2 хв\n3. "Я поряд але маю справу" → відходиш на 1–2м\n4. Поступово збільшуй час\n\nНЕ переривай якщо йде добре. НЕ втручайся — він любить знаходити власне рішення.\n\n⏰ ТРИГЕР: Ці 10–15 хв = готуєш полуденок.',
     'Реально роби щось своє. Він має бачити що ти зайнятий, не ховаєшся.',
     sc([
       {title:'😭 Одразу йде до тебе',text:'"Добре, я тут. Але ти будуй, я дивлюся." Поступово зменшуй присутність.'}
     ])],

    // ─── БАСЕЙН ─────────────────────────────────────────────────────────
    ['pool_prep','🏊','День басейну','30–60 хв','phys','phys,self',
     '1,2,3,4','1,3,5','ні','так',
     'Басейн 3×/тиж — основне фізичне навантаження.\n\nДО:\n→ "Сьогодні ти риба! Як дихає риба?"\n→ Одягаємо плавки САМОСТІЙНО\n\nПІД ЧАС:\n→ Слова: вода, глибоко, мілко, пірнати, плисти\n→ Англ: water, swim, splash, deep\n→ Гра: хто більше набризкає?\n\nПІСЛЯ:\n→ "Що сподобалося найбільше?"\n→ Сам витирається, сам одягає шкарпетки',
     'В басейні ти = ПАРТНЕР, не тренер. Грайте разом.\nЯкщо боїться нової зони — НЕ тягни. "Я тут. Вода тепла." Чекай.',
     sc([
       {title:'😨 Боїться входити у воду',text:'Ніколи не штовхай. Сядь на борт, опусти ноги. "Я тут. Вода тепла." Чекай.'}
     ])]
  ];

  rows.forEach(r => sh.appendRow(r));
  SpreadsheetApp.flush();
  Logger.log('✓ Вправи: ' + rows.length + ' записів');
}

// ── ПЛАН МІСЯЦЯ 1 ────────────────────────────────────────────────────
function _setupMonthProgram(ss, month) {
  const sh = initSheet(ss, S.progPrefix + month, [
    'Тиждень','День (0=Нд)','ID вправи','Порядок в дні','Нотатка'
  ]);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();

  // Формат: [тиждень, день, id, порядок, нотатка]
  const plan = [];

  // Ритуали — щодня, всі тижні
  const rituals = ['potty_morning','teeth','morning_gymnastics','cleanup_ritual','bedtime_ritual'];
  for (let w = 1; w <= 4; w++) {
    for (let d = 0; d <= 6; d++) {
      rituals.forEach((id, i) => plan.push([w, d, id, i+1, '']));
    }
  }

  // Тиждень 1 + 2 + 3 + 4 — по днях
  const schedule = [
    // Тиж 1: Пн, Ср, Пт
    [1,1,'ball_target',6,''], [1,1,'english_songs',7,''], [1,1,'car_crash_game',8,''],
    [1,3,'ball_target',6,''], [1,3,'english_songs',7,''], [1,3,'stacking_game',8,''],
    [1,5,'ball_target',6,''], [1,5,'english_songs',7,''], [1,5,'pool_prep',8,''],
    // Тиж 1: Вт, Чт
    [1,2,'courage_challenge',6,''], [1,2,'body_parts',7,''], [1,2,'colors_shapes',8,''],
    [1,4,'body_parts',6,''], [1,4,'colors_shapes',7,''], [1,4,'car_crash_game',8,''],
    // Тиж 1: Нд, Сб
    [1,0,'naming_walk',6,''], [1,0,'stacking_game',7,''], [1,0,'car_crash_game',8,''],
    [1,6,'naming_walk',6,''], [1,6,'stacking_game',7,''], [1,6,'car_crash_game',8,''],

    // Тиж 2
    [2,1,'ball_target',6,''], [2,1,'english_songs',7,''], [2,1,'roleplay_doctor',8,''],
    [2,3,'ball_target',6,''], [2,3,'english_songs',7,''], [2,3,'stacking_game',8,''],
    [2,5,'ball_target',6,''], [2,5,'english_songs',7,''], [2,5,'pool_prep',8,''],
    [2,2,'courage_challenge',6,''], [2,2,'colors_shapes',7,''], [2,2,'car_crash_game',8,''],
    [2,4,'roleplay_doctor',6,''], [2,4,'body_parts',7,''], [2,4,'naming_walk',8,''],
    [2,0,'naming_walk',6,''], [2,0,'stacking_game',7,''], [2,0,'car_crash_game',8,''],
    [2,6,'colors_shapes',6,''], [2,6,'stacking_game',7,''], [2,6,'car_crash_game',8,''],

    // Тиж 3
    [3,1,'obstacle_course',6,''], [3,1,'english_songs',7,''], [3,1,'ball_target',8,''],
    [3,3,'ball_target',6,''], [3,3,'english_songs',7,''], [3,3,'stacking_game',8,''],
    [3,5,'obstacle_course',6,''], [3,5,'english_songs',7,''], [3,5,'pool_prep',8,''],
    [3,2,'courage_challenge',6,''], [3,2,'colors_shapes',7,''], [3,2,'car_crash_game',8,''],
    [3,4,'roleplay_doctor',6,''], [3,4,'stacking_game',7,''], [3,4,'naming_walk',8,''],
    [3,0,'car_crash_game',6,''], [3,0,'stacking_game',7,''], [3,0,'naming_walk',8,''],
    [3,6,'colors_shapes',6,''], [3,6,'stacking_game',7,''], [3,6,'car_crash_game',8,''],

    // Тиж 4
    [4,1,'obstacle_course',6,''], [4,1,'english_songs',7,''], [4,1,'ball_target',8,''],
    [4,3,'ball_target',6,''], [4,3,'english_songs',7,''], [4,3,'independent_play',8,''],
    [4,5,'obstacle_course',6,''], [4,5,'english_songs',7,''], [4,5,'pool_prep',8,''],
    [4,2,'courage_challenge',6,''], [4,2,'car_crash_game',7,''], [4,2,'independent_play',8,''],
    [4,4,'roleplay_doctor',6,''], [4,4,'stacking_game',7,''], [4,4,'independent_play',8,''],
    [4,0,'car_crash_game',6,''], [4,0,'independent_play',7,''], [4,0,'stacking_game',8,''],
    [4,6,'colors_shapes',6,''], [4,6,'stacking_game',7,''], [4,6,'car_crash_game',8,'']
  ];

  [...plan, ...schedule].forEach(r => sh.appendRow(r));
  SpreadsheetApp.flush();
  Logger.log('✓ Програма_М' + month + ': ' + (plan.length + schedule.length) + ' записів');
}

// ── ТИЖНІ ────────────────────────────────────────────────────────────
function _setupWeeks(ss) {
  const sh = initSheet(ss, S.progWeeks,
    ['Номер','Назва','Тема','Колір','Цілі (через |)','Опис тижня']);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
  [
    [1,'Основи','Рутина + тіло','#FFB703',
     'Горщик → зуби → зарядка → сніданок як ланцюжок|Одна англ. пісня через жести — без примусу|Рішучість рівень 1: торкнись нового предмету|М\'яч у ціль — каналізація потреби кидати|Прибирання двічі на день як гра-ритуал',
     'Тільки фундамент. НЕ намагаємось навчити всього. Ланцюжок по послідовності подій — не по годинах. Тривоги руйнують фіксований час, послідовність — ні.'],
    [2,'Мова','Слова + ролі + соціальність','#219EBC',
     'Словник +10 слів через прогулянку-називалку|Три англ. пісні (Hello, Head Shoulders, If You\'re Happy)|Рольова гра Лікар — домінантна роль для сором\'язливої дитини|Рішучість рівень 2: зайди в нову кімнату першим|Самостійне одягання разом',
     'Мова і соціальність. Рольова гра Лікар дає безпечний досвід де ВІН вирішує, ВІН знає — це компенсує сором\'язливість.'],
    [3,'Сила','Фізика + рішучість + закріплення','#70C947',
     'Смуга перешкод вдома — новий фізичний виклик|Ускладнення кидання: більша відстань|Рішучість рівень 3: злізь з піднесення самостійно|Порядок — прибирання без нагадування|Розширення сюжету аварії: будуємо дорогу перед грою',
     'Фізичний і емоційний виклик. Батько "спотикається" і "не влазить у тунель" — дитина сміється і відчуває перевагу. Гумор = залученість.'],
    [4,'Синтез','Все разом + оцінка','#b482ff',
     'Всі ритуали без підказок|Рольова гра 5+ хв зі складним сюжетом|15 англ. слів впізнає на слух|Самостійна гра 10+ хв без батьків поруч|Рішучість рівень 4: поздоровайся з незнайомою дитиною',
     'Закріплення і оцінка. Що стало автоматичним? Що потребує роботи? Заповни Оцінку в таблиці — це база для місяця 2.']
  ].forEach(r => sh.appendRow(r));
  Logger.log('✓ Тижні записано');
}

// ── СКРИПТИ ────────────────────────────────────────────────────────
function _setupScripts(ss) {
  const sh = initSheet(ss, S.scripts,
    ['Категорія','Іконка','Заголовок','Текст скрипту']);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
  [
    ['😴 Не хоче займатися / Сонний','😴','Головне правило','Ніколи не починай вправу коли дитина хоче спати. Навчання в стані втоми = негативна асоціація. Пропусти — спробуй після відпочинку.'],
    ['😴 Не хоче займатися / Сонний','😴','Скрипт','"Ти трохи втомився? Добре, зараз відпочинемо. Потім пограємо." — без тиску і без повернення до теми.'],
    ['😡 Відмовляється / Істерика','😡','Перше правило','НЕ ігноруй, але й НЕ поступайся відразу. Спочатку — визнання емоції.'],
    ['😡 Відмовляється / Істерика','😡','Скрипт 1 — визнання','"Я бачу що ти злишся. Це нормально. Коли заспокоїшся — скажи мені." Відійди на метр.'],
    ['😡 Відмовляється / Істерика','😡','Скрипт 2 — переключення','"Добре, не будемо ось це. Хочеш натомість...?" — альтернатива яку любить.'],
    ['😡 Відмовляється / Істерика','😡','Чого НЕ робити','НЕ кричати. НЕ читати нотації під час — не чує. НЕ відкупатися телефоном. НЕ поступатися одразу — це навчає що істерика = інструмент.'],
    ['😨 Боїться / Надмірна обережність','😨','НІКОЛИ не знецінюй','НІКОЛИ "не бійся" або "це ж не страшно" — знецінює відчуття і підриває довіру.'],
    ['😨 Боїться / Надмірна обережність','😨','Правильний скрипт','"Я бачу що незвично. Я теж першим спробую." → робиш сам → "Бачиш? Цікаво. Хочеш?" → чекаєш.'],
    ['😨 Боїться / Надмірна обережність','😨','Якщо відмовляється','"Добре, не треба зараз." Відійди. Примус = більший страх наступного разу.'],
    ['😨 Боїться / Надмірна обережність','😨','Довгострокова стратегія','Щодня 1 маленький виклик. Будь-яка спроба = велика похвала. Через місяць рішучість зросте помітно.'],
    ['🏃 Надто активний / Кидає предмети','🏃','Каналізуй, не пригнічуй','Він кінестетик — ПОВИНЕН рухатися. "Кидаємо тільки м\'яч! Дай — я дам м\'яч." Без скандалу.'],
    ['🏃 Надто активний / Кидає предмети','🏃','Скрипт','"Чудово бігаєш! А тепер — хто швидше до стіни? Старт!"'],
    ['🏃 Надто активний / Кидає предмети','🏃','Фізичний скид','5 хв активного бігу/стрибання → потім може зосередитись на тихій грі. Це фізіологія.'],
    ['😶 Мовчить / Не повторює слова','😶','Пасивний словник','Засвоює МОВЧКИ набагато раніше ніж вимовляє. Через 1–2 тижні слово може з\'явитися раптово.'],
    ['😶 Мовчить / Не повторює слова','😶','Скрипт','"Це дерево. Велике дерево. Зелене." — пауза — йдеш далі. НЕ "а ну скажи дерево!"'],
    ['📱 Хоче телефон / Мультики','📱','Телефон = ресурс','Використовуй для англ. пісень, мультів про будівництво, природу, тіло — він вже схильний до цього.'],
    ['📱 Хоче телефон / Мультики','📱','Скрипт відмови','"Телефон пізніше. Зараз [активність]. Після — можна." Чітко, один раз.'],
    ['🌪️ Тривога / Обстріл','🌪️','Твій стан = його стан','Якщо ти спокійний і впевнений — він психологічно в безпеці.'],
    ['🌪️ Тривога / Обстріл','🌪️','Скрипт','"Ми йдемо в безпечне місце. Так треба." Спокійно. Без паніки. Улюблена іграшка з собою.'],
    ['🌪️ Тривога / Обстріл','🌪️','Після тривоги','Якнайшвидше до звичайного розпорядку. Рутина після стресу = найкращий заспокійник.'],
    ['🎉 Похвала — як правильно','🎉','НЕ просто "молодець"','"Молодець" стає беззмістовним. Конкретна похвала в 100× ефективніша.'],
    ['🎉 Похвала — як правильно','🎉','Формула','"Ти [що зробив] — це [чому важливо]!" Напр: "Ти сам поклав машинку — тепер є порядок!"'],
    ['🎉 Похвала — як правильно','🎉','Хвали зусилля','НЕ: "який розумний". А: "як ти старався! Спробував кілька разів і вийшло!" — формує стійкість до невдач.'],
    ['🎉 Похвала — як правильно','🎉','Фізична похвала','Обійми, підняти вгору, потиснути руку "по-дорослому". Поєднуй слова з дією.'],
    ['🚽 Горщик — нічний і денний','🚽','Терпіння — головне','Середній вік повного привчання: 2–3 роки. В 1.7 р. це ПОЧАТОК, не фінал.'],
    ['🚽 Горщик — нічний і денний','🚽','Суха ніч','Спробуй без підгузка якщо 2–3 ночі суха. Мокрий → ще тиждень. Без коментарів.'],
    ['🚽 Горщик — нічний і денний','🚽','Якщо намочив','"Нічого, буває." і спокійна заміна. НЕ: "ну що ж ти..." Стрес уповільнює навчання.']
  ].forEach(r => sh.appendRow(r));
  Logger.log('✓ Скрипти записано');
}

// ── БАЗОВІ РЕЦЕПТИ ────────────────────────────────────────────────
function _setupRecipes(ss) {
  const sh = initSheet(ss, S.recipes,
    ['Час','Назва','Категорія','Інгредієнти','Час(хв)','Порцій',
     'Кроки','Вежа Монтессорі','Алергени','Сезон','Примітки','Рейтинг']);
  if (sh.getLastRow() > 1) return; // Не перезаписувати якщо є
  const now = kyivTime(null);
  [
    [now,'Вівсянка з бананом','Сніданок','Вівсяні пластівці 50г, вода або молоко 200мл, банан 1шт',7,2,
     '1. Довести рідину до кипіння\n2. Засипати пластівці, варити 3–5 хв\n3. Додати нарізаний банан\n4. Охолодити до теплого',
     'Заважає кашу ложкою в тарілці','Молоко (якщо є лактазна нед.)','Цілий рік','Швидко ✓ Улюблена',5],
    [now,'Омлет на пару з кабачком','Сніданок','Яйце 1шт, кабачок тертий 50г, краплина олії',10,1,
     '1. Збити яйце\n2. Натерти кабачок, відтиснути воду\n3. Змішати\n4. Готувати на пару 7–8 хв або в силіконовій формі',
     'Стукає яйце (з допомогою)','Яйця','Цілий рік','Овочі непомітно ✓',4],
    [now,'Суп-пюре курячий','Обід','Курка (грудка) 100г, морква 1шт, картопля 1шт, кабачок 50г',30,2,
     '1. Зварити курку без солі (20 хв)\n2. Додати овочі, варити ще 15 хв\n3. Пюрерувати блендером\n4. Охолодити',
     'Миє морквину перед варінням','Немає','Цілий рік','М\'ясо + овочі ✓ Сам їсть',5],
    [now,'Курячі кульки на пару','Обід','Фарш курки 150г, морква тертa 30г, яйце 1шт',25,2,
     '1. Змішати фарш, тертy морквy, яйце\n2. Сформувати кульки\n3. Готувати на пару 20 хв',
     'Ліпить кульки з фаршу (мити руки разом!)','Яйця','Цілий рік','М\'ясо їсть ✓',5],
    [now,'Йогурт з фруктами','Полуденок','Йогурт несолодкий 100г, фрукт за сезоном',3,1,
     '1. Нарізати фрукт шматочками\n2. Додати до йогурту',
     'Кладе шматочки фруктів у йогурт','Молочне','Весна: полуниця, груша; Літо: персик','Любить ✓',5],
    [now,'Банановий смузі','Полуденок/Сніданок','Банан 1шт, ряжанка 150мл, за бажанням ягоди',5,1,
     '1. Почистити банан, нарізати\n2. Додати в блендер з ряжанкою\n3. Збити 30 секунд',
     'Кидає шматки бананa у блендер','Молочне','Цілий рік','Сам п\'є ✓',5],
    [now,'Сирники запечені','Сніданок/Полуденок','Сир кисломолочний 200г, яйце 1шт, борошно 2 ст.л., банан (замість цукру)',25,6,
     '1. Розмяти банан\n2. Змішати з сиром, яйцем, борошном\n3. Сформувати кружечки\n4. Запекти 180° 20 хв',
     'Заважає тісто ложкою','Яйця, Глютен','Цілий рік','Робити ввечері ✓',4],
    [now,'Картопля-пюре з м\'ясом','Обід/Вечеря','Картопля 2шт, масло 5г, бульйон 50мл, відварне м\'ясо 80г',20,1,
     '1. Зварити картоплю без солі\n2. Потовкти з маслом і бульйоном\n3. Подати з нарізаним відвареним м\'ясом',
     '','Молочне (масло)','Цілий рік','Швидко якщо є залишки ✓',4]
  ].forEach(r => sh.appendRow(r));
  Logger.log('✓ Рецепти записано');
}

// ═══════════════════════════════════════════════════════════════
//  РЕЦЕПТИ — СИНХРОНІЗАЦІЯ З ЦЕНТРАЛЬНОЮ БАЗОЮ
// ═══════════════════════════════════════════════════════════════

function syncRecipesFromHub(hubUrl) {
  if (!hubUrl) return { status: 'error', message: 'URL центральної бази не вказано' };
  try {
    const ss        = getSpreadsheet();
    const localSh   = initSheet(ss, S.recipes,
      ['ID','Час','Назва','Категорія','Інгредієнти','Час(хв)','Порцій',
       'Кроки','Вежа','Алергени','Сезон','Примітки','Голосів','Рейтинг','Автор','Локальний_рейтинг']);

    // Отримуємо локальні ID щоб не дублювати
    const localIds = new Set();
    if (localSh.getLastRow() > 1) {
      localSh.getRange(2, 1, localSh.getLastRow()-1, 1).getValues()
        .forEach(r => { if (r[0]) localIds.add(String(r[0])); });
    }

    // Запит до центральної бази
    const resp    = UrlFetchApp.fetch(hubUrl + '?action=list', { muteHttpExceptions: true });
    const data    = JSON.parse(resp.getContentText());
    if (data.status !== 'ok') return { status: 'error', message: data.message };

    const recipes = data.recipes || [];
    let added = 0;

    recipes.forEach(r => {
      if (localIds.has(r.id)) return; // Вже є локально
      localSh.appendRow([
        r.id, r.addedAt, r.name, r.category,
        r.ingredients, r.time, r.portions, r.steps,
        r.tower, r.allergens, r.season, r.notes,
        r.votes, r.avgRating, r.author, 0
      ]);
      added++;
    });

    SpreadsheetApp.flush();
    return { status: 'ok', added, total: recipes.length, message: `Синхронізовано: +${added} нових рецептів` };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}

function publishRecipeToHub(data) {
  const hubUrl = data.hubUrl;
  if (!hubUrl) return { status: 'error', message: 'URL центральної бази не вказано' };
  try {
    const payload = {
      action     : 'add',
      name       : data.name       || '',
      category   : data.category   || '',
      ingredients: data.ingredients|| '',
      time       : data.time       || '',
      portions   : data.portions   || '',
      steps      : data.steps      || '',
      tower      : data.tower      || '',
      allergens  : data.allergens  || '',
      season     : data.season     || '',
      notes      : data.notes      || '',
      author     : 'anonymous'
    };
    const resp = UrlFetchApp.fetch(hubUrl, {
      method     : 'post',
      contentType: 'application/json',
      payload    : JSON.stringify(payload),
      muteHttpExceptions: true
    });
    const result = JSON.parse(resp.getContentText());

    // Якщо успішно — зберігаємо і локально з отриманим ID
    if (result.status === 'ok') {
      saveRecipe({ ...data, hubId: result.id, timestamp: new Date().toISOString() });
    }
    return result;
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}

function voteForRecipe(recipeId, rating, hubUrl) {
  try {
    const ss     = getSpreadsheet();
    const sh     = ss.getSheetByName(S.recipes);

    // Оновлюємо локальний рейтинг
    if (sh && sh.getLastRow() > 1) {
      const ids = sh.getRange(2, 1, sh.getLastRow()-1, 1).getValues();
      const idx = ids.findIndex(r => String(r[0]) === String(recipeId));
      if (idx !== -1) {
        const col16 = sh.getRange(idx + 2, 16);
        col16.setValue((parseInt(col16.getValue()) || 0) + 1);
      }
    }

    // Відправляємо в центральну базу якщо є URL
    if (hubUrl) {
      UrlFetchApp.fetch(hubUrl, {
        method     : 'post',
        contentType: 'application/json',
        payload    : JSON.stringify({ action: 'vote', id: recipeId, rating }),
        muteHttpExceptions: true
      });
    }
    return { status: 'ok' };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}

// ═══════════════════════════════════════════════════════════════
//  ОЦІНКА РОЗВИТКУ — ПИТАННЯ З ТАБЛИЦІ
// ═══════════════════════════════════════════════════════════════

function getAssessmentQuestions(ageMonths) {
  try {
    const ss = getSpreadsheet();
    const sh = ss.getSheetByName('Питання_оцінки');
    if (!sh || sh.getLastRow() < 2) return { status: 'empty', questions: [] };

    // Колонки: ID | Тип | Область | Питання | Вік_від(міс) | Вік_до(міс) |
    //          Відповіді(JSON) | Норма_вік | Вище_норми_вік | Примітка | Джерело
    const rows = sh.getRange(2, 1, sh.getLastRow()-1, 11).getValues();
    const age  = parseInt(ageMonths) || 0;

    const questions = rows
      .filter(r => r[0] && r[3]) // ID і питання
      .filter(r => {
        const ageFrom = parseInt(r[4]) || 0;
        const ageTo   = parseInt(r[5]) || 999;
        // Показуємо питання якщо: вік в діапазоні АБО навичка може бути відсутньою
        return age >= ageFrom && age <= ageTo;
      })
      .map(r => {
        let answers = [];
        try { answers = JSON.parse(String(r[6])); } catch(e) { answers = []; }
        return {
          id         : String(r[0]),
          type       : String(r[1]).trim(), // 'dev' або 'program'
          area       : String(r[2]).trim(),
          question   : String(r[3]).trim(),
          ageFrom    : parseInt(r[4]) || 0,
          ageTo      : parseInt(r[5]) || 999,
          answers,
          normalAge  : parseInt(r[7]) || null,   // До якого місяця зазвичай з'являється
          aboveAge   : parseInt(r[8]) || null,    // Раніше якого місяця = вище норми
          note       : String(r[9]).trim(),
          source     : String(r[10]).trim()
        };
      });

    return { status: 'ok', questions, ageMonths: age };
  } catch(e) {
    return { status: 'error', message: e.toString(), questions: [] };
  }
}

function _setupAssessmentQuestions(ss) {
  const sh = initSheet(ss, 'Питання_оцінки', [
    'ID', 'Тип (dev/program)', 'Область', 'Питання',
    'Вік від (міс)', 'Вік до (міс)', 'Відповіді (JSON)',
    'Норма до (міс)', 'Вище норми до (міс)', 'Примітка', 'Джерело'
  ]);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();

  // Відповіді формату: [{text, score, interp}]
  // interp: 'above' | 'norm' | 'below' | 'alert'
  const a = (arr) => JSON.stringify(arr);

  const questions = [
    // ── ФІЗИЧНИЙ РОЗВИТОК ────────────────────────────────────
    ['ph_01','dev','Фізичний розвиток','Самостійно ходить без підтримки',
     9, 18,
     a([{text:'Так, впевнено',score:5,interp:'norm'},{text:'Робить кілька кроків',score:3,interp:'norm'},{text:'Ні, ще не ходить',score:1,interp:'alert'}]),
     15, 11, 'Більшість дітей ходять до 15 міс. До 11 міс — вище норми', 'WHO 2006'],

    ['ph_02','dev','Фізичний розвиток','Бігає без падінь',
     12, 36,
     a([{text:'Так, добре',score:5,interp:'norm'},{text:'Бігає, але падає',score:3,interp:'norm'},{text:'Не бігає',score:1,interp:'below'}]),
     18, 14, '', 'WHO/CDC'],

    ['ph_03','dev','Фізичний розвиток','Стрибає на двох ногах (обидві ноги відриваються від підлоги)',
     18, 48,
     a([{text:'Так',score:5,interp:'norm'},{text:'Намагається',score:3,interp:'norm'},{text:'Ні',score:1,interp:'below'}]),
     24, 18, 'Типово 24 міс. Раніше 18 міс — вище норми', 'CDC Milestones'],

    ['ph_04','dev','Фізичний розвиток','Піднімається по сходах (тримаючись або чергуючи ноги)',
     12, 36,
     a([{text:'Чергує ноги',score:5,interp:'above'},{text:'Приставним кроком з опорою',score:4,interp:'norm'},{text:'Тільки з рук дорослого',score:2,interp:'norm'},{text:'Не вміє',score:1,interp:'below'}]),
     24, 18, '', 'CDC'],

    ['ph_05','dev','Фізичний розвиток','Кидає м\'яч цілеспрямовано (намагається потрапити в мету)',
     12, 48,
     a([{text:'Так, добре цілиться',score:5,interp:'norm'},{text:'Кидає без мети',score:3,interp:'norm'},{text:'Не кидає',score:1,interp:'below'}]),
     24, 14, '', 'CDC'],

    ['ph_06','dev','Фізичний розвиток','Залізає на меблі (диван, стілець) самостійно',
     10, 30,
     a([{text:'Так без допомоги',score:5,interp:'norm'},{text:'Потребує страховки',score:3,interp:'norm'},{text:'Не намагається',score:1,interp:'below'}]),
     18, 12, '', 'WHO'],

    ['ph_07','dev','Фізичний розвиток','Товчеться, малює з зусиллям (дрібна моторика — олівець, ложка)',
     12, 36,
     a([{text:'Тримає і веде лінію',score:5,interp:'norm'},{text:'Тримає але хаотично',score:3,interp:'norm'},{text:'Не тримає',score:1,interp:'below'}]),
     24, 18, '', 'CDC'],

    // ── МОВА І КОМУНІКАЦІЯ ──────────────────────────────────
    ['la_01','dev','Мова','Вимовляє окремі слова зі змістом (крім "мама"/"тато")',
     8, 24,
     a([{text:'10+ слів',score:5,interp:'norm'},{text:'3–9 слів',score:4,interp:'norm'},{text:'1–2 слова',score:2,interp:'below'},{text:'Не вимовляє',score:1,interp:'alert'}]),
     16, 10, 'До 16 міс — норма. Відсутність до 16 міс — варто до педіатра', 'ASHA/CDC'],

    ['la_02','dev','Мова','Активний словник (кількість слів)',
     12, 36,
     a([{text:'50+ слів',score:5,interp:'above'},{text:'20–50 слів',score:4,interp:'norm'},{text:'10–20 слів',score:3,interp:'norm'},{text:'До 10 слів',score:1,interp:'below'}]),
     24, 18, '50 слів до 24 міс — норма. 50 слів до 18 міс — вище норми', 'ASHA'],

    ['la_03','dev','Мова','Будує фрази з 2+ слів ("дай м\'яч", "мама іди")',
     15, 36,
     a([{text:'Так, регулярно',score:5,interp:'norm'},{text:'Іноді',score:3,interp:'norm'},{text:'Ні',score:1,interp:'below'}]),
     24, 18, 'Фрази з 2 слів до 24 міс — норма. До 18 міс — вище норми', 'CDC'],

    ['la_04','dev','Мова','Виконує прохання з 2 кроків ("візьми і принеси")',
     14, 36,
     a([{text:'Так',score:5,interp:'norm'},{text:'Виконує 1 крок',score:3,interp:'norm'},{text:'Не реагує на прохання',score:1,interp:'alert'}]),
     24, 17, '', 'CDC'],

    ['la_05','dev','Мова','Вказує пальцем на предмети або картинки',
     9, 24,
     a([{text:'Так, активно',score:5,interp:'norm'},{text:'Іноді',score:3,interp:'norm'},{text:'Ні',score:1,interp:'alert'}]),
     14, 10, 'Відсутність вказування після 14 міс — ознака для перевірки', 'M-CHAT'],

    ['la_06','dev','Мова','Знає назви частин тіла (показує на запит)',
     12, 36,
     a([{text:'6+ частин',score:5,interp:'above'},{text:'3–5 частин',score:4,interp:'norm'},{text:'1–2 частини',score:2,interp:'norm'},{text:'Жодної',score:1,interp:'below'}]),
     24, 18, '', 'CDC'],

    // ── ПІЗНАВАЛЬНИЙ РОЗВИТОК ───────────────────────────────
    ['co_01','dev','Пізнавальний розвиток','Розуміє причинно-наслідкові зв\'язки (натиснув — сталося)',
     6, 36,
     a([{text:'Так, досліджує систематично',score:5,interp:'norm'},{text:'Іноді',score:3,interp:'norm'},{text:'Ні',score:1,interp:'below'}]),
     18, 10, '', 'Piaget'],

    ['co_02','dev','Пізнавальний розвиток','Веде сюжетну гру (годує іграшку, "їде" машинка)',
     12, 36,
     a([{text:'Складний сюжет з продовженням',score:5,interp:'above'},{text:'Базова рольова гра',score:4,interp:'norm'},{text:'Тільки маніпуляції з предметом',score:2,interp:'norm'},{text:'Ні',score:1,interp:'below'}]),
     24, 15, '', 'CDC'],

    ['co_03','dev','Пізнавальний розвиток','Сортує предмети за кольором або формою',
     15, 48,
     a([{text:'Так, самостійно',score:5,interp:'norm'},{text:'З підказкою',score:3,interp:'norm'},{text:'Ні',score:1,interp:'below'}]),
     30, 18, '', 'CDC'],

    ['co_04','dev','Пізнавальний розвиток','Утримує увагу на одній грі',
     6, 60,
     a([{text:'15+ хвилин',score:5,interp:'above'},{text:'10–15 хвилин',score:4,interp:'norm'},{text:'5–10 хвилин',score:3,interp:'norm'},{text:'До 5 хвилин',score:2,interp:'norm'},{text:'Менше 2 хвилин',score:1,interp:'below'}]),
     null, null, 'Норма уваги 1–3 хв на рік віку', ''],

    ['co_05','dev','Пізнавальний розвиток','Впізнає себе в дзеркалі або на фото',
     12, 30,
     a([{text:'Так, однозначно',score:5,interp:'norm'},{text:'Можливо',score:3,interp:'norm'},{text:'Не реагує',score:1,interp:'below'}]),
     24, 15, '', 'Amsterdam test'],

    // ── СОЦІАЛЬНИЙ І ЕМОЦІЙНИЙ РОЗВИТОК ────────────────────
    ['so_01','dev','Соціальний розвиток','Ступінь сором\'язливості з незнайомими',
     6, 60,
     a([{text:'Не сором\'язливий',score:5,interp:'norm'},{text:'Помірна сором\'язливість (норма)',score:4,interp:'norm'},{text:'Сильна, уникає будь-якого контакту',score:2,interp:'below'},{text:'Ніяк не реагує на людей',score:1,interp:'alert'}]),
     null, null, 'Пікова сором\'язливість: 12–24 міс. Потім має знижуватися', ''],

    ['so_02','dev','Соціальний розвиток','Реагує на емоції інших (плач, сміх)',
     6, 36,
     a([{text:'Так, підходить/наслідує',score:5,interp:'norm'},{text:'Помічає',score:3,interp:'norm'},{text:'Не реагує',score:1,interp:'alert'}]),
     12, 8, 'Відсутність реакції на емоції — ознака для перевірки', 'M-CHAT'],

    ['so_03','dev','Соціальний розвиток','Шукає зоровий контакт під час гри або розмови',
     6, 24,
     a([{text:'Так, активно',score:5,interp:'norm'},{text:'Іноді',score:3,interp:'norm'},{text:'Уникає погляду',score:1,interp:'alert'}]),
     null, null, 'Відсутність зорового контакту — важлива ознака для педіатра', 'M-CHAT'],

    ['so_04','dev','Соціальний розвиток','Рішучість при новому досвіді',
     6, 72,
     a([{text:'Пробує сам',score:5,interp:'norm'},{text:'Пробує після прикладу батька',score:4,interp:'norm'},{text:'Чекає довго, потім пробує',score:3,interp:'norm'},{text:'Відмовляється навіть після прикладу',score:1,interp:'below'}]),
     null, null, '', ''],

    ['so_05','dev','Соціальний розвиток','Приймає "не можна" і межі',
     8, 48,
     a([{text:'Так, зупиняється',score:5,interp:'norm'},{text:'Іноді після нагадування',score:3,interp:'norm'},{text:'Ігнорує повністю',score:1,interp:'below'}]),
     18, 12, '', ''],

    // ── САМОСТІЙНІСТЬ ───────────────────────────────────────
    ['se_01','dev','Самостійність','Самостійно їсть ложкою',
     10, 36,
     a([{text:'Сам без допомоги',score:5,interp:'norm'},{text:'З частковою допомогою',score:3,interp:'norm'},{text:'Потребує годування',score:1,interp:'below'}]),
     24, 14, '', 'CDC'],

    ['se_02','dev','Самостійність','Ходить на горщик або сигналізує',
     12, 48,
     a([{text:'Самостійно або просить',score:5,interp:'norm'},{text:'Іноді сам',score:3,interp:'norm'},{text:'Тільки якщо посадити',score:2,interp:'norm'},{text:'Ніяк не сигналізує',score:1,interp:'below'}]),
     36, 18, 'Повне привчання до 3 р. — норма', 'AAP'],

    ['se_03','dev','Самостійність','Бере участь в одяганні (знімає шапку, шкарпетки)',
     10, 36,
     a([{text:'Знімає і одягає кілька речей',score:5,interp:'norm'},{text:'Тільки знімає',score:3,interp:'norm'},{text:'Пасивний',score:1,interp:'below'}]),
     24, 14, '', 'CDC'],

    ['se_04','dev','Самостійність','Прибирає іграшки після гри',
     12, 60,
     a([{text:'Без нагадування',score:5,interp:'above'},{text:'Після нагадування',score:4,interp:'norm'},{text:'Іноді',score:3,interp:'norm'},{text:'Ні',score:1,interp:'below'}]),
     36, 20, '', ''],

    // ── ПРОГРАМНІ ПИТАННЯ (специфічні для цієї програми) ───
    ['pr_01','program','Програма','Ритуали вранці без нагадування батьків (горщик → зуби → зарядка)',
     0, 999,
     a([{text:'Сам іде без нагадування',score:5,interp:'above'},{text:'Після 1 нагадування',score:4,interp:'norm'},{text:'Потрібна постійна підтримка',score:2,interp:'norm'}]),
     null, null, '', 'Програма М1'],

    ['pr_02','program','Програма','Прибирання іграшок як звичка (без протесту)',
     0, 999,
     a([{text:'Так, сам або з мінімальним нагадуванням',score:5,interp:'norm'},{text:'З нагадуванням і мотивацією',score:3,interp:'norm'},{text:'Відмовляється або протестує',score:1,interp:'below'}]),
     null, null, '', 'Програма М1'],

    ['pr_03','program','Програма','Виклик хороброго лева — рівень досягнення',
     0, 999,
     a([{text:'Рівень 4 (вітається з незнайомими)',score:5,interp:'norm'},{text:'Рівень 3 (злізає з піднесення сам)',score:4,interp:'norm'},{text:'Рівень 2 (заходить в нову кімнату)',score:3,interp:'norm'},{text:'Рівень 1 (торкається нових предметів)',score:2,interp:'norm'},{text:'Поки не почали',score:1,interp:'below'}]),
     null, null, '', 'Програма М1'],

    ['pr_04','program','Програма','Англійські пісні — реакція на жести і слова',
     0, 999,
     a([{text:'Показує жести самостійно',score:5,interp:'norm'},{text:'Повторює жести за батьком',score:4,interp:'norm'},{text:'Слухає з інтересом',score:3,interp:'norm'},{text:'Не реагує',score:1,interp:'below'}]),
     null, null, '', 'Програма М1 TPRS'],

    ['pr_05','program','Програма','Сюжетна гра (аварія → рятувальники) — рівень розвитку',
     0, 999,
     a([{text:'Розгалужений сюжет 5+ хв, нові ролі',score:5,interp:'norm'},{text:'Базова гра з продовженням',score:4,interp:'norm'},{text:'Тільки базова аварія',score:3,interp:'norm'},{text:'Тільки маніпуляції з машинками',score:2,interp:'norm'}]),
     null, null, '', 'Програма М1'],

    ['pr_06','program','Програма','Самостійна гра без батьків поруч',
     0, 999,
     a([{text:'20+ хвилин',score:5,interp:'above'},{text:'10–20 хвилин',score:4,interp:'norm'},{text:'5–10 хвилин',score:3,interp:'norm'},{text:'До 5 хвилин',score:2,interp:'norm'},{text:'Не може грати без дорослого',score:1,interp:'below'}]),
     null, null, '', 'Програма М1']
  ];

  questions.forEach(r => sh.appendRow(r));
  SpreadsheetApp.flush();
  Logger.log('✓ Питання оцінки записано: ' + questions.length);
}

// Додаємо виклик до setupSpreadsheet
function setupAssessmentOnly() {
  const ss = getSpreadsheet();
  _setupAssessmentQuestions(ss);
  return 'OK — питання оцінки записано в таблицю';
}

// ═══════════════════════════════════════════════════════════════
//  ЩОДЕННИК ДНЯ — БЛОКИ РОЗПОРЯДКУ
// ═══════════════════════════════════════════════════════════════

function saveDayBlock(data) {
  try {
    const ss = getSpreadsheet();
    const sh = initSheet(ss, 'Щоденник_дня', [
      'Дата','Дитина','Тиждень','День','Блок','Виконано (з усіх)',
      'Ігри','Своя активність','Страва','Нотатка','Час запису'
    ]);

    const items     = data.items || [];
    const doneCount = items.filter(i => i.done).length;
    const totalCount= items.length;

    // Main row
    sh.appendRow([
      data.date || kyivTime(data.timestamp).slice(0,10),
      data.childName || '',
      'Тиждень ' + (data.week || ''),
      ['Нд','Пн','Вт','Ср','Чт','Пт','Сб'][data.day] || data.day,
      data.blockName || data.blockId,
      doneCount + '/' + totalCount,
      data.games || '',
      data.customGame || '',
      data.meal || '',
      data.note || '',
      kyivTime(data.timestamp)
    ]);

    // Detail rows for items with ratings or notes
    const detailSh = initSheet(ss, 'Щоденник_деталі', [
      'Дата','Дитина','Блок','Пункт','Виконано','Рейтинг (1-5)','Нотатка','Час'
    ]);
    items.forEach(item => {
      if (!item.done && !item.rating && !item.note) return;
      detailSh.appendRow([
        data.date || '',
        data.childName || '',
        data.blockName || data.blockId,
        item.label || item.id,
        item.done ? '✓' : '✗',
        item.rating || '',
        item.note || '',
        item.time || ''
      ]);
    });

    // ── Синхронізація з журналом прикорму ────────────────────────
    // Якщо блок починається з 'cf_' — це продукт прикорму.
    // Коли пункт 'cf_done' відмічений → записуємо в Прикорм_лог.
    if (String(data.blockId).startsWith('cf_')) {
      const cfDoneItem = items.find(function(i) {
        return i.id === 'cf_done' && i.done;
      });
      if (cfDoneItem) {
        try {
          // Витягуємо foodId з blockId: 'cf_veg_zucchini' → 'veg_zucchini'
          const foodId = String(data.blockId).slice(3);
          saveCfStatus({
            foodId    : foodId,
            status    : 'tried',
            childName : data.childName || '',
            note      : cfDoneItem.note || '',
            timestamp : data.timestamp || new Date().toISOString()
          });
        } catch(e2) {
          Logger.log('saveDayBlock CF sync error: ' + e2);
        }
      }
    }

    refreshSummary(ss);
    return { status: 'ok' };
  } catch(e) { return { status: 'error', message: e.toString() }; }
}

// ═══════════════════════════════════════════════════════════════
//  АВТО-СИНХРОНІЗАЦІЯ РОЗПОРЯДКУ ДНЯ
// ═══════════════════════════════════════════════════════════════

function saveDayLogBatch(data) {
  try {
    const ss   = getSpreadsheet();
    const sh   = initSheet(ss, 'Журнал_дня_авто', [
      'Дата','Дитина','JSON_стан','Час_клієнт','Час_запису'
    ]);
    const date = String(data.date || '').trim();
    if (!date) return { status:'error', message:'Дата відсутня' };

    if (sh.getLastRow() > 1) {
      const dates = sh.getRange(2, 1, sh.getLastRow()-1, 1).getValues();
      const idx   = dates.findIndex(r => String(r[0]).trim() === date);
      if (idx !== -1) {
        sh.getRange(idx+2, 3, 1, 3).setValues([[
          data.dayLog   || '',
          data.clientTs || 0,
          kyivTime(null)
        ]]);
        SpreadsheetApp.flush();
        return { status:'ok', action:'updated' };
      }
    }

    sh.appendRow([
      date,
      data.childName  || '',
      data.dayLog     || '',
      data.clientTs   || 0,
      kyivTime(null)
    ]);
    SpreadsheetApp.flush();
    return { status:'ok', action:'created' };
  } catch(e) {
    Logger.log('saveDayLogBatch error: ' + e);
    return { status:'error', message:e.toString() };
  }
}

function getDayLogForDate(date) {
  try {
    const ss = getSpreadsheet();
    const sh = ss.getSheetByName('Журнал_дня_авто');
    if (!sh || sh.getLastRow() < 2) return { dayLog:null, serverTs:0 };
    const rows = sh.getRange(2, 1, sh.getLastRow()-1, 4).getValues();
    const row  = rows.find(r => String(r[0]).trim() === String(date).trim());
    if (!row) return { dayLog:null, serverTs:0 };
    return {
      dayLog  : String(row[2] || ''),
      serverTs: parseInt(row[3]) || 0,
      date    : date
    };
  } catch(e) {
    Logger.log('getDayLogForDate error: ' + e);
    return { dayLog:null, serverTs:0 };
  }
}

function getDayLog(date) {
  try {
    const ss = getSpreadsheet();
    const sh = ss.getSheetByName('Щоденник_дня');
    if (!sh || sh.getLastRow() < 2) return { blocks: [] };
    const targetDate = date || new Date().toISOString().slice(0,10);
    const rows = sh.getRange(2,1,sh.getLastRow()-1,11).getValues();
    const blocks = rows
      .filter(r => String(r[0]) === targetDate)
      .map(r => ({
        date:r[0], childName:r[1], week:r[2], day:r[3],
        block:r[4], done:r[5], games:r[6],
        customGame:r[7], meal:r[8], note:r[9], savedAt:r[10]
      }));
    return { blocks, date: targetDate };
  } catch(e) { return { blocks: [], error: e.toString() }; }
}

// ═══════════════════════════════════════════════════════════════
//  ПРОФІЛЬ ДИТИНИ — читання/запис з аркушу
// ═══════════════════════════════════════════════════════════════

function getChildProfile() {
  try {
    const ss = getSpreadsheet();
    const sh = ss.getSheetByName('Профіль_дитини');
    if (!sh || sh.getLastRow() < 2) return { status:'empty' };
    const rows = sh.getRange(2, 1, sh.getLastRow()-1, 3).getValues();
    const get  = key => {
      const r = rows.find(r => String(r[0]).trim() === key);
      return r ? String(r[1]).trim() : '';
    };
    const getList = key => {
      const val = get(key);
      return val ? val.split('|').map(s=>s.trim()).filter(Boolean) : [];
    };
    const getGameTypes = () => {
      const sh2 = ss.getSheetByName('Ігри_типи');
      if (!sh2 || sh2.getLastRow() < 2) return [];
      return sh2.getRange(2, 1, sh2.getLastRow()-1, 3).getValues()
        .filter(r => r[0] && r[2] !== 'приховати')
        .map(r => ({ id:String(r[0]).trim(), emoji:String(r[1]).trim(), label:String(r[2]).trim() }));
    };
    return {
      status    : 'ok',
      emoji     : get('Аватар') || '🦁',
      city      : get('Місто') || 'Дніпро',
      strengths : getList('Сильні сторони'),
      weaknesses: getList('Зони росту'),
      likes     : getList('Любить'),
      dislikes  : getList('Не заходить'),
      notes     : get('Нотатка'),
      gameTypes : getGameTypes()
    };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

function _setupChildProfile(ss) {
  // Аркуш профілю
  const sh = initSheet(ss, 'Профіль_дитини',
    ['Параметр', 'Значення (через | для списків)', 'Оновлено']);
  if (sh.getLastRow() < 2) {
    const now = kyivTime(null);
    [
      ['Аватар',         '🦁',                                                                now],
      ['Місто',          'Дніпро',                                                            now],
      ['Сильні сторони', 'Кмітливість|Координація вище норми|Причинно-наслідкове мислення|Добра артикуляція|Дослідницький підхід', now],
      ['Зони росту',     "Сором'язливість з незнайомими|Надмірна обережність при новому досвіді|Рішучість першого кроку", now],
      ['Любить',         "Машинки і сюжетні ігри|Кидання м'яч у ціль|Конструктор (вільний)|Музика і кружляння|Відео про будівництво та будову тіла|Кінетичний пісок", now],
      ['Не заходить',    'Пластилін|Складання по зразку|Довгі тихі заняття без руху', now],
      ['Нотатка',        'Кінестетик + візуал. Вчиться через тіло, рух і власний досвід.', now]
    ].forEach(r => sh.appendRow(r));
  }

  // Аркуш типів ігор
  const gsh = initSheet(ss, 'Ігри_типи', ['ID', 'Емодзі', 'Назва (або "приховати")']);
  if (gsh.getLastRow() < 2) {
    [
      ['cars',     '🚗', 'Машинки / рольова гра'],
      ['blocks',   '🏗️', 'Конструктор / будівництво'],
      ['throwing', '🎯', "Кидання / м'яч у ціль"],
      ['book',     '📚', 'Книжка / картинки'],
      ['colors',   '🔴', 'Кольори і форми'],
      ['music',    '🎵', 'Пісні / танці'],
      ['sorter',   '🔵', 'Сортер / вкладиші'],
      ['sand',     '🏖️', 'Кінетичний пісок'],
      ['brave',    '🦁', 'Виклик хороброго лева'],
      ['doctor',   '👨‍⚕️', 'Рольова гра: лікар'],
      ['puzzle',   '🧩', 'Пазл / логіка'],
      ['drawing',  '✏️', 'Малювання'],
      ['outdoor',  '🌳', 'Вулична гра / майданчик'],
      ['water',    '💧', 'Ігри з водою'],
      ['custom',   '⬜', 'Своє (вписати вручну)']
    ].forEach(r => gsh.appendRow(r));
  }
  Logger.log('✓ Профіль дитини і типи ігор ініціалізовано');
}

// ═══════════════════════════════════════════════════════════════
//  АНТРОПОМЕТРІЯ
// ═══════════════════════════════════════════════════════════════

function saveMeasurement(data) {
  try {
    const ss = getSpreadsheet();
    const sh = initSheet(ss, 'Антропометрія',
      ['Час (Київ)', 'Дитина', 'Вік (міс)', 'Ріст (см)', 'Вага (кг)', 'Обвід голови (см)', 'Нотатка']);
    sh.appendRow([
      kyivTime(data.timestamp),
      data.childName || '',
      data.ageMonths || '',
      data.height    || '',
      data.weight    || '',
      data.head      || '',
      data.note      || ''
    ]);
    refreshSummary(ss);
    return { status: 'ok' };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

function getMeasurements() {
  try {
    const ss = getSpreadsheet();
    const sh = ss.getSheetByName('Антропометрія');
    if (!sh || sh.getLastRow() < 2) return [];
    return sh.getRange(2, 1, sh.getLastRow()-1, 7).getValues()
      .filter(r => r[0])
      .map(r => ({ date:r[0], name:r[1], age:r[2], height:r[3], weight:r[4], head:r[5], note:r[6] }))
      .reverse();
  } catch(e) { return []; }
}

// ═══════════════════════════════════════════════════════════════
//  НАЛАШТУВАННЯ ДИТИНИ — РОЗШИРЕНА ВЕРСІЯ
// ═══════════════════════════════════════════════════════════════

function saveChildSettings(data) {
  try {
    const ss = getSpreadsheet();
    const sh = initSheet(ss, S.settings, ['Параметр','Значення','Оновлено']);
    const last = sh.getLastRow();
    if (last > 1) sh.deleteRows(2, last-1);
    const now = kyivTime(null);
    [
      ["Ім'я",            data.childName        || ''],
      ['Дата народження', data.childBirth       || ''],
      ['Поточний місяць', data.currentMonth     || '1'],
      ['Алергени',        data.allergens        || ''],
      ['Місто',           data.city             || ''],
      ['Аватар',          data.emoji            || '🦁'],
      ['Нотатка',         data.notes            || ''],
      ['Старт програми',  data.programStartDate || '']
    ].forEach(p => sh.appendRow([p[0], p[1], now]));

    // Sync emoji+city to Профіль_дитини
    const psh = ss.getSheetByName('Профіль_дитини');
    if (psh && psh.getLastRow() > 1) {
      const rows = psh.getRange(2,1,psh.getLastRow()-1,3).getValues();
      rows.forEach((r, i) => {
        if (r[0]==='Аватар' && data.emoji) psh.getRange(i+2,2).setValue(data.emoji);
        if (r[0]==='Місто'  && data.city)  psh.getRange(i+2,2).setValue(data.city);
      });
    }
    return { status:'ok' };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

function getChildSettings() {
  try {
    const ss = getSpreadsheet();
    const sh = ss.getSheetByName(S.settings);
    if (!sh || sh.getLastRow() < 2) return { childName:'Маленький Герой', childBirth:'', currentMonth:1, allergens:'' };
    const data = sh.getRange(2,1,sh.getLastRow()-1,2).getValues();
    const get  = key => { const r = data.find(r=>r[0]===key); return r ? String(r[1]) : ''; };
    return {
      childName        : get("Ім'я")            || 'Маленький Герой',
      childBirth       : get('Дата народження') || '',
      currentMonth     : parseInt(get('Поточний місяць')) || 1,
      allergens        : get('Алергени')        || '',
      city             : get('Місто')           || '',
      emoji            : get('Аватар')          || '🦁',
      notes            : get('Нотатка')         || '',
      programStartDate : get('Старт програми')  || ''
    };
  } catch(e) { return { childName:'Маленький Герой', childBirth:'', currentMonth:1, allergens:'' }; }
}

// ═══════════════════════════════════════════════════════════════
//  КОНФІГУРАЦІЯ РОЗПОРЯДКУ ДНЯ — читається з таблиці
//  Аркуш "Розпорядок_дня":
//    ID блоку | Емодзі | Назва | Час | Колір фону | Колір рамки |
//    Порядок | Активний (так/ні) | Таймер хв | Ігри (так/ні) |
//    Їжа (так/ні) | Тип їжі | Сон (так/ні) | Тригер | Пункти (JSON)
//
//  Аркуш "Розпорядок_пункти":
//    ID блоку | ID пункту | Емодзі | Текст | Порядок |
//    Активний | Рейтинг (так/ні) | Час (так/ні) | Таймер хв
// ═══════════════════════════════════════════════════════════════

function getDayConfig() {
  try {
    const ss    = getSpreadsheet();
    let blocks  = readDayBlocks(ss);
    const games = readGameTypes(ss);

    // Авто-збір блоків з усіх модулів за конвенцією: get{Name}DayBlocks(ss)
    ACTIVE_MODULES.forEach(name => {
      const fn = globalThis['get' + name + 'DayBlocks'];
      if (typeof fn === 'function') {
        try {
          const extra = fn(ss);
          if (Array.isArray(extra) && extra.length) {
            blocks = [...extra, ...blocks];
          }
        } catch(e) {
          Logger.log('Module ' + name + ' DayBlocks error: ' + e);
        }
      }
    });

    if (!blocks.length && !games.length) return { status:'empty' };
    return { status:'ok', blocks, gameTypes:games };
  } catch(e) {
    return { status:'error', message:e.toString() };
  }
}

function readDayBlocks(ss) {
  const sh = ss.getSheetByName('Розпорядок_дня');
  if (!sh || sh.getLastRow() < 2) return [];

  // Читаємо пункти для всіх блоків одним запитом
  const itemsMap = readDayBlockItems(ss);

  const rows = sh.getRange(2, 1, sh.getLastRow()-1, 15).getValues();
  return rows
    .filter(r => r[0] && String(r[7]).toLowerCase() !== 'ні' && r[7] !== false)
    .sort((a,b) => (parseInt(a[6])||99) - (parseInt(b[6])||99))
    .map(r => ({
      id          : String(r[0]).trim(),
      emoji       : String(r[1]).trim() || '📌',
      name        : String(r[2]).trim(),
      time        : String(r[3]).trim(),
      color       : String(r[4]).trim() || 'rgba(255,255,255,.05)',
      borderColor : String(r[5]).trim() || 'rgba(255,255,255,.08)',
      order       : parseInt(r[6]) || 99,
      active      : String(r[7]).toLowerCase() !== 'ні',
      hasTimer    : parseInt(r[8]) > 0,
      timerMin    : parseInt(r[8]) || 0,
      hasGames    : String(r[9]).toLowerCase() === 'так',
      hasMeal     : String(r[10]).toLowerCase() === 'так',
      mealType    : String(r[11]).trim(),
      hasSleep    : String(r[12]).toLowerCase() === 'так',
      triggerText : String(r[13]).trim(),
      items       : itemsMap[String(r[0]).trim()] || []
    }));
}

function readDayBlockItems(ss) {
  const sh = ss.getSheetByName('Розпорядок_пункти');
  if (!sh || sh.getLastRow() < 2) return {};
  const rows = sh.getRange(2, 1, sh.getLastRow()-1, 9).getValues();
  const map  = {};
  rows
    .filter(r => r[0] && String(r[5]).toLowerCase() !== 'ні')
    .sort((a,b) => (parseInt(a[4])||99) - (parseInt(b[4])||99))
    .forEach(r => {
      const blockId = String(r[0]).trim();
      if (!map[blockId]) map[blockId] = [];
      map[blockId].push({
        id        : String(r[1]).trim(),
        emoji     : String(r[2]).trim(),
        label     : String(r[3]).trim(),
        order     : parseInt(r[4]) || 99,
        active    : true,
        hasRating : String(r[6]).toLowerCase() === 'так',
        hasTime   : String(r[7]).toLowerCase() === 'так',
        timerMin  : parseInt(r[8]) || 0,
        note      : ''
      });
    });
  return map;
}

function readGameTypes(ss) {
  const sh = ss.getSheetByName('Ігри_типи');
  if (!sh || sh.getLastRow() < 2) return [];
  const rows = sh.getRange(2, 1, sh.getLastRow()-1, 4).getValues();
  return rows
    .filter(r => r[0] && String(r[2]).toLowerCase() !== 'приховати' && r[2] !== '')
    .map((r, i) => ({
      id     : String(r[0]).trim(),
      emoji  : String(r[1]).trim(),
      label  : String(r[2]).trim(),
      order  : parseInt(r[3]) || (i+1),
      active : true
    }))
    .sort((a,b) => a.order - b.order);
}

// ── ІНІЦІАЛІЗАЦІЯ АРКУШІВ РОЗПОРЯДКУ ─────────────────────────────
function _setupDaySchedule(ss) {
  // Аркуш "Розпорядок_дня"
  const sh = initSheet(ss, 'Розпорядок_дня', [
    'ID блоку', 'Емодзі', 'Назва', 'Час', 'Колір фону (CSS)', 'Колір рамки (CSS)',
    'Порядок', 'Активний (так/ні)', 'Таймер (хв, 0=без таймера)',
    'Ігри (так/ні)', 'Їжа (так/ні)', 'Тип їжі',
    'Сон (так/ні)', 'Тригер (підказка для батьків)', 'Нотатка'
  ]);
  if (sh.getLastRow() < 2) {
    [
      ['wakeup',   '🌅','Прокидання і ранок',      '7:00–8:00',  'rgba(255,183,3,.15)',  'rgba(255,183,3,.3)',   1,'так',0,  'ні', 'ні','',        'ні','',''],
      ['breakfast','🍳','Сніданок',                 '8:00–8:30',  'rgba(255,183,3,.1)',   'rgba(255,183,3,.2)',   2,'так',0,  'ні', 'так','Сніданок','ні','',''],
      ['activity1','🎮','Активність — Блок 1',      '9:00–11:00', 'rgba(33,158,188,.1)',  'rgba(33,158,188,.25)',3,'так',90, 'так','ні','',         'ні','⏰ Поки грає — другий батько готує обід',''],
      ['walk',     '🏊','Прогулянка / Басейн',      '11:00–12:00','rgba(112,201,71,.08)', 'rgba(112,201,71,.2)', 4,'так',0,  'ні', 'ні','',        'ні','',''],
      ['lunch',    '☀️','Обід',                     '12:00–12:45','rgba(33,158,188,.1)',  'rgba(33,158,188,.25)',5,'так',0,  'ні', 'так','Обід',    'ні','🏗️ Вежа Монтессорі: миє овочі',''],
      ['nap',      '😴','Денний сон',               '12:45–14:30','rgba(100,80,160,.15)', 'rgba(180,130,255,.25)',6,'так',0, 'ні', 'ні','',        'так','',''],
      ['activity2','🎮','Активність — Блок 2',      '14:30–16:00','rgba(33,158,188,.1)',  'rgba(33,158,188,.25)',7,'так',60, 'так','ні','',         'ні','',''],
      ['snack',    '🍎','Полуденок',                '15:30–16:00','rgba(112,201,71,.08)', 'rgba(112,201,71,.2)', 8,'так',0,  'ні', 'так','Полуденок','ні','⏰ Готувати поки самостійна гра',''],
      ['evening',  '🌿','Вечірня прогулянка',       '16:30–18:30','rgba(112,201,71,.07)', 'rgba(112,201,71,.15)',9,'так',0,  'ні', 'ні','',        'ні','',''],
      ['dinner',   '🌙','Вечеря',                   '18:30–19:30','rgba(100,100,180,.12)','rgba(160,160,220,.2)',10,'так',0, 'ні', 'так','Вечеря',  'ні','',''],
      ['bedtime',  '🌙','Ритуал відбою',            '20:00–21:00','rgba(100,80,160,.15)', 'rgba(180,130,255,.25)',11,'так',0,'ні', 'ні','',        'ні','','']
    ].forEach(r => sh.appendRow(r));
    Logger.log('✓ Розпорядок_дня заповнено');
  }

  // Аркуш "Розпорядок_пункти"
  const psh = initSheet(ss, 'Розпорядок_пункти', [
    'ID блоку', 'ID пункту', 'Емодзі', 'Текст пункту',
    'Порядок', 'Активний (так/ні)', 'Рейтинг (так/ні)', 'Час (так/ні)', 'Таймер хв'
  ]);
  if (psh.getLastRow() < 2) {
    [
      // Прокидання
      ['wakeup','morning_wake','☀️','Прокинувся',                        1,'так','ні','так',0],
      ['wakeup','potty_am',    '🚽','Горщик — одразу після підйому',    1,'так','ні','ні',0],
      ['wakeup','wash',        '💧','Вмивання — разом',                 2,'так','ні','ні',0],
      ['wakeup','teeth',       '🦷','Чистка зубів — у кожного своя щітка',3,'так','ні','ні',0],
      ['wakeup','gymnastics',  '🌅','Зарядка 5 хв — під музику',        4,'так','ні','ні',5],
      // Сніданок
      ['breakfast','brekfast_ate','✅',"Скільки з'їв",                  1,'так','так','ні',0],
      // Блок 1
      ['activity1','act1_done','✅','Блок завершено',                    1,'так','ні','ні',0],
      // Прогулянка
      ['walk','walk_out',      '👟','Вийшли на вулицю / басейн',        1,'так','ні','ні',0],
      ['walk','walk_naming',   '🗣️','Називалка — хто що побачив',      2,'так','ні','ні',0],
      ['walk','walk_done',     '✅','Повернулися',                       3,'так','ні','ні',0],
      // Обід
      ['lunch','lunch_tower',  '🏗️','Вежа Монтессорі — мив/ліпив разом',1,'так','ні','ні',0],
      ['lunch','lunch_ate',    '✅',"Скільки з'їв",                     2,'так','так','ні',0],
      ['lunch','potty_pre_nap','🚽','Горщик перед сном',                3,'так','ні','ні',0],
      // Денний сон
      ['nap','toys_away',      '🧹','Іграшки в коробку',                1,'так','ні','ні',0],
      ['nap','nap_ritual',     '📖','Тиха казка / пісня',               2,'так','ні','ні',0],
      ['nap','nap_start',      '😴','Заснув (⏰ час зафіксується)',     3,'так','ні','так',0],
      ['nap','nap_wake', '☀️','Прокинувся (замикає цикл сну)', 4,'ні','ні','так',0],
      // Блок 2
      ['activity2','act2_done','✅','Блок завершено',                    1,'так','ні','ні',0],
      // Полуденок
      ['snack','snack_ate',    '✅',"Скільки з'їв",                     1,'так','так','ні',0],
      // Вечірня
      ['evening','eve_out',    '🌳','Прогулянка або двір',              1,'так','ні','ні',0],
      ['evening','eve_free',   '🎈','Вільна гра (без завдань)',         2,'так','ні','ні',0],
      // Вечеря
      ['dinner','dinner_ate',  '✅',"Скільки з'їв",                     1,'так','так','ні',0],
      // Відбій
      ['bedtime','bed_wipe',   '🛁','Купання / обтирання',              1,'так','ні','ні',0],
      ['bedtime','bed_teeth',  '🦷','Зуби разом',                       2,'так','ні','ні',0],
      ['bedtime','bed_potty',  '🚽','Горщик перед сном',                3,'так','ні','ні',0],
      ['bedtime','bed_story',  '📖','Казка вголос',                     4,'так','ні','ні',0],
      ['bedtime','bed_lights', '🌙','Гасимо світло (без піжами — норма)',5,'так','ні','так',0]
    ].forEach(r => psh.appendRow(r));
    Logger.log('✓ Розпорядок_пункти заповнено');
  }

  // Додаємо колонку порядку до Ігри_типи якщо немає
  const gsh = ss.getSheetByName('Ігри_типи');
  if (gsh && gsh.getLastColumn() < 4) {
    gsh.getRange(1, 4).setValue('Порядок');
    const rows = gsh.getRange(2, 1, Math.max(1,gsh.getLastRow()-1), 3).getValues();
    rows.forEach((r,i) => gsh.getRange(i+2, 4).setValue(i+1));
    Logger.log('✓ Ігри_типи — колонка порядку додана');
  }
}

// ═══════════════════════════════════════════════════════════════
//  АПТЕЧКА
// ═══════════════════════════════════════════════════════════════

function getMedicines() {
  try {
    const ss = getSpreadsheet();
    // initSheet замість getSheetByName — гарантує що аркуш існує
    const sh = initSheet(ss, 'Аптечка',
      ['Назва','Форма','Кількість','Доза за раз','Термін до','Нотатка','Дата додавання','Дитина']);
    if (sh.getLastRow() < 2) return [];
    return sh.getRange(2, 1, sh.getLastRow()-1, 8).getValues()
      .filter(r => r[0])
      .map(r => {
        // Google Sheets може повертати Date об'єкт для дат
        let expiry = r[4];
        if (expiry instanceof Date) {
          expiry = Utilities.formatDate(expiry, 'Europe/Kiev', 'dd.MM.yyyy');
        }
        return {
          name       : String(r[0] || '').trim(),
          form       : String(r[1] || '').trim(),
          qty        : r[2],
          dosePerUse : String(r[3] || '').trim(),
          expiry     : String(expiry || '').trim(),
          note       : String(r[5] || '').trim(),
          addedAt    : String(r[6] || '').trim(),
          childName  : String(r[7] || '').trim()
        };
      });
  } catch(e) {
    Logger.log('getMedicines error: ' + e);
    return [];
  }
}

function addMedicine(data) {
  try {
    const ss = getSpreadsheet();
    const sh = initSheet(ss,'Аптечка',
      ['Назва','Форма','Кількість','Доза за раз','Термін до','Нотатка','Дата додавання','Дитина']);
    // Дата закінчення — зберігаємо як рядок щоб уникнути auto-conversion
    const expiryStr = data.expiry
      ? Utilities.formatDate(new Date(data.expiry), 'Europe/Kiev', 'dd.MM.yyyy')
      : '';
    sh.appendRow([
      data.name       || '',
      data.form       || '',
      data.qty        || 0,
      data.dosePerUse || '',
      expiryStr,
      data.note       || '',
      kyivTime(data.timestamp),
      data.childName  || ''
    ]);
    SpreadsheetApp.flush(); // ← гарантує запис перед читанням
    return { status:'ok' };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

function useMedicine(data) {
  try {
    const ss   = getSpreadsheet();
    const sh   = ss.getSheetByName('Аптечка');
    if (!sh || sh.getLastRow() < 2) return { status:'error', message:'Аптечка порожня' };

    // Find medicine row
    const rows = sh.getRange(2,1,sh.getLastRow()-1,3).getValues();
    const idx  = rows.findIndex(r => String(r[0]).trim() === String(data.name).trim());
    if (idx === -1) return { status:'error', message:'Ліки не знайдено' };

    const sheetRow  = idx + 2;
    const currentQty = parseFloat(sh.getRange(sheetRow,3).getValue()) || 0;
    const dose       = parseFloat(data.dose) || 1;
    const newQty     = Math.max(0, currentQty - dose);
    sh.getRange(sheetRow, 3).setValue(newQty);

    // Log intake
    const logSh = initSheet(ss,'Прийом_ліків',
      ['Час','Дитина','Ліки','Доза','Форма','Залишок після']);
    logSh.appendRow([kyivTime(data.timestamp), data.childName||'',
      data.name, data.dose||'', data.form||'', newQty]);

    // Якщо ліків менше ніж 3 дози — генеруємо нагадування
    if (newQty < dose * 3) {
      try { autoGenerateReminders(); } catch(e2) {}
    }

    return { status:'ok', newQty };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

function deleteMedicine(name) {
  try {
    const ss = getSpreadsheet();
    const sh = ss.getSheetByName('Аптечка');
    if (!sh || sh.getLastRow() < 2) return { status:'error' };
    const rows = sh.getRange(2,1,sh.getLastRow()-1,1).getValues();
    const idx  = rows.findIndex(r => String(r[0]).trim() === String(name).trim());
    if (idx === -1) return { status:'error', message:'Не знайдено' };
    sh.deleteRow(idx + 2);
    return { status:'ok' };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

function saveDoctorNote(data) {
  try {
    const ss = getSpreadsheet();
    const sh = initSheet(ss,'Призначення_лікаря',
      ['Час','Дитина','Текст призначення']);
    sh.appendRow([kyivTime(data.timestamp), data.childName||'', data.text||'']);
    return { status:'ok' };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// ═══════════════════════════════════════════════════════════════
//  DRAG-AND-DROP — збереження порядку
// ═══════════════════════════════════════════════════════════════

function saveDayBlockOrder(orderMap) {
  try {
    const ss = getSpreadsheet();
    const sh = ss.getSheetByName('Розпорядок_дня');
    if (!sh || sh.getLastRow() < 2) return { status:'error' };
    const ids = sh.getRange(2,1,sh.getLastRow()-1,1).getValues();
    ids.forEach((r,i) => {
      const id    = String(r[0]).trim();
      const order = orderMap[id];
      if (order !== undefined) sh.getRange(i+2, 7).setValue(order);
    });
    SpreadsheetApp.flush();
    return { status:'ok' };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// ═══════════════════════════════════════════════════════════════
//  ДОДАТИ НОВУ АКТИВНІСТЬ ЧЕРЕЗ ІНТЕРФЕЙС
// ═══════════════════════════════════════════════════════════════

function addDayBlock(data) {
  try {
    const ss  = getSpreadsheet();
    const sh  = ss.getSheetByName('Розпорядок_дня');
    if (!sh) return { status:'error', message:'Аркуш не знайдено' };
    const maxOrder = sh.getLastRow() > 1
      ? Math.max(...sh.getRange(2,7,sh.getLastRow()-1,1).getValues().map(r=>parseInt(r[0])||0))
      : 0;
    const repeatNote = data.repeat === 'once'     ? 'одноразово'
                     : data.repeat === 'daily'    ? 'щодня'
                     : data.repeat === 'interval' ? 'кожні '+data.repeatInterval+' дн.'
                     : data.repeat === 'days'     ? 'дні: '+(data.repeatDays||[]).join(',')
                     : '';
    sh.appendRow([data.id||'', data.emoji||'📌', data.name||'', data.time||'',
      'rgba(255,255,255,.05)', 'rgba(255,255,255,.1)',
      maxOrder+1, 'так', data.timerMin||0,
      'ні','ні','','ні','', repeatNote]);

    const psh = ss.getSheetByName('Розпорядок_пункти');
    if (psh) {
      const isCf     = String(data.id||'').startsWith('cf_');
      const itemId   = isCf ? 'cf_done'  : 'custom_done';
      const hasRating = isCf ? 'так'     : 'ні';
      psh.appendRow([data.id||'', itemId, '✅', 'Виконано', 1, 'так', hasRating, 'ні', 0]);
    }
    SpreadsheetApp.flush();
    return { status:'ok' };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// ═══════════════════════════════════════════════════════════════
//  ПАТЧ-СИСТЕМА
// ═══════════════════════════════════════════════════════════════

// Аркуш версій
function getVersionSheet(ss) {
  return initSheet(ss, '_Версії', ['Версія','Опис','Застосовано']);
}

function getAppliedPatches() {
  try {
    const ss   = getSpreadsheet();
    const sh   = getVersionSheet(ss);
    if (sh.getLastRow() < 2) return [];
    return sh.getRange(2,1,sh.getLastRow()-1,1).getValues()
      .map(r => String(r[0]).trim()).filter(Boolean);
  } catch(e) { return []; }
}

// applyPatches — видалено, вся логіка тепер в runAllPatches

function runAllPatches() {
  try {
    const ss      = getSpreadsheet();
    const applied = getAppliedPatches();
    const vsh     = getVersionSheet(ss);
    let count     = 0;

    // Збираємо патчі: з реєстру + з усіх модулів через конвенцію get{Name}Patches()
    let all = [...PATCH_REGISTRY];
    ACTIVE_MODULES.forEach(function(name) {
      const fn = globalThis['get' + name + 'Patches'];
      if (typeof fn === 'function') {
        try { all = all.concat(fn()); } catch(e) {}
      }
    });

    // Сортуємо за версією і застосовуємо тільки нові
    all
      .sort(function(a, b) { return a.v.localeCompare(b.v, undefined, { numeric: true }); })
      .forEach(function(patch) {
        if (applied.includes(patch.v)) return; // вже застосований
        try {
          patch.fn(ss);
          vsh.appendRow([patch.v, patch.desc || '', kyivTime(null)]);
          count++;
          Logger.log('✓ Patch ' + patch.v + ' — ' + (patch.desc || ''));
        } catch(e) {
          Logger.log('✗ Patch ' + patch.v + ' помилка: ' + e);
          vsh.appendRow([patch.v + '_ERR', String(e), kyivTime(null)]);
        }
      });

    SpreadsheetApp.flush();
    return { status: 'ok', applied: count };
  } catch(e) {
    return { status: 'error', message: e.toString() };
  }
}



// ═══════════════════════════════════════════════════════════════
//  РЕЄСТР ПАТЧІВ — додавати знизу, НІКОЛИ не видаляти старі
// ═══════════════════════════════════════════════════════════════
const PATCH_REGISTRY = [
  { v: '3.1.0', desc: 'Аптечка: нові аркуші',                  fn: patch_3_1_0 },
  { v: '3.2.0', desc: 'Прикорм_лог: нова колонка Реакція',     fn: patch_3_2_0 },
];

function patch_3_1_0(ss) {
  initSheet(ss, 'Аптечка',
    ['Назва','Форма','Кількість','Доза за раз','Термін до','Нотатка','Дата додавання','Дитина']);
  initSheet(ss, 'Призначення_лікаря', ['Час','Дитина','Текст призначення']);
  initSheet(ss, 'Прийом_ліків', ['Час','Дитина','Ліки','Доза','Форма','Залишок після']);
}

function patch_3_2_0(ss) {
  // Додаємо колонку 'Реакція' в існуючий аркуш Прикорм_лог.
  // Старі записи не чіпаємо — нова колонка просто буде порожня.
  addColumnIfMissing(ss, 'Прикорм_лог', 'Реакція');
}

// Безпечне додавання колонки: нічого не робить якщо вже є
function addColumnIfMissing(ss, sheetName, colName) {
  const sh = ss.getSheetByName(sheetName);
  if (!sh) return false;
  const lastCol = sh.getLastColumn();
  if (lastCol === 0) return false;
  const headers = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  if (headers.includes(colName)) return false;
  const newCol = lastCol + 1;
  sh.getRange(1, newCol).setValue(colName)
    .setFontWeight('bold')
    .setBackground('#1a2744')
    .setFontColor('#FFB703')
    .setFontSize(10);
  Logger.log('✓ Колонку "' + colName + '" додано в "' + sheetName + '"');
  return true;
}

// Список активних модулів — тільки тут і тільки це міняти
const ACTIVE_MODULES = [
    'Telegram',
    'Vaccination',
    'Growth',
    'Prescriptions',
    'Shopping',
    'Complementary',
    'Reminders',
  // 'Analytics',   ← розкоментуй коли з'явиться файл
  // 'Reminders',
];

// ═══════════════════════════════════════════════
//  TELEGRAM — WEBHOOK MANAGEMENT
// ═══════════════════════════════════════════════

function saveTelegramToken(token) {
  PropertiesService.getScriptProperties().setProperty('TG_BOT_TOKEN', token);
  return { status: 'ok' };
}

function saveTelegramBotUrl(url) {
  PropertiesService.getScriptProperties().setProperty('TG_BOT_URL', url);
  return { status: 'ok' };
}

function getTelegramConfig() {
  const p = PropertiesService.getScriptProperties();
  return {
    token : p.getProperty('TG_BOT_TOKEN') || '',
    botUrl: p.getProperty('TG_BOT_URL')   || ''
  };
}

function setTelegramWebhook() {
  try {
    const p      = PropertiesService.getScriptProperties();
    const token  = p.getProperty('TG_BOT_TOKEN');
    const botUrl = p.getProperty('TG_BOT_URL') || ScriptApp.getService().getUrl();
    if (!token) return { ok: false, description: 'Токен не вказано. Спочатку збережіть токен.' };
    const res = UrlFetchApp.fetch(
      'https://api.telegram.org/bot' + token + '/setWebhook',
      {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({ url: botUrl, drop_pending_updates: true }),
        muteHttpExceptions: true
      }
    );
    return JSON.parse(res.getContentText());
  } catch(e) {
    return { ok: false, description: e.toString() };
  }
}

function deleteTelegramWebhook() {
  try {
    const token = PropertiesService.getScriptProperties().getProperty('TG_BOT_TOKEN');
    if (!token) return { ok: false, description: 'Токен не вказано' };
    const res = UrlFetchApp.fetch(
      'https://api.telegram.org/bot' + token + '/deleteWebhook?drop_pending_updates=true',
      { muteHttpExceptions: true }
    );
    return JSON.parse(res.getContentText());
  } catch(e) {
    return { ok: false, description: e.toString() };
  }
}

function getTelegramWebhookInfo() {
  try {
    const token = PropertiesService.getScriptProperties().getProperty('TG_BOT_TOKEN');
    if (!token) return { ok: false, description: 'Токен не вказано' };
    const res = UrlFetchApp.fetch(
      'https://api.telegram.org/bot' + token + '/getWebhookInfo',
      { muteHttpExceptions: true }
    );
    return JSON.parse(res.getContentText());
  } catch(e) {
    return { ok: false, description: e.toString() };
  }
}

function includeModules() {
  return ACTIVE_MODULES.map(name => {
    try {
      return HtmlService.createHtmlOutputFromFile('Module_' + name).getContent();
    } catch(e) {
      // файл не існує — просто пропускаємо, не падаємо
      return '';
    }
  }).join('\n');
}

function patchWakeupBlock() {
  const ss  = getSpreadsheet();
  const psh = ss.getSheetByName('Розпорядок_пункти');
  if (!psh) return 'Аркуш не знайдено';
  // Додаємо morning_wake першим рядком для wakeup
  psh.insertRowBefore(2); // вставляємо перед першим рядком даних
  psh.getRange(2, 1, 1, 9).setValues([
    ['wakeup','morning_wake','☀️','Прокинувся', 1,'так','ні','так', 0]
  ]);
  // Оновлюємо порядок решти wakeup пунктів
  const rows = psh.getRange(3, 1, psh.getLastRow()-2, 5).getValues();
  rows.forEach((r, i) => {
    if (String(r[0]).trim() === 'wakeup') {
      psh.getRange(i+3, 5).setValue(parseInt(psh.getRange(i+3,5).getValue())+1);
    }
  });
  SpreadsheetApp.flush();
  return 'OK';
}
