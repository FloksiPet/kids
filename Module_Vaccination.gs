// ═══════════════════════════════════════════════════════════════
//  MODULE: Vaccination
//  Підключення: додати 'Vaccination' в ACTIVE_MODULES (Code.gs)
//  Аркуш: 'Вакцинація' — створюється автоматично через setupVaccination()
// ═══════════════════════════════════════════════════════════════

const VACC_HEADERS = [
  'ID','Дитина','Вік_міс','Назва','Доза','Статус',
  'Планова_дата','Фактична_дата','Заклад/лікар','Нотатка','Оновлено'
];

// Помічник: Date або рядок → 'yyyy-MM-dd'
function _vaccDateStr(val) {
  if (!val) return '';
  if (val instanceof Date) return Utilities.formatDate(val, 'Europe/Kiev', 'yyyy-MM-dd');
  return String(val).trim().slice(0, 10);
}

// ── Конвенція: викликається з setupSpreadsheet() автоматично ──
function setupVaccination(ss) {
  const sh = initSheet(ss, 'Вакцинація', VACC_HEADERS);
  if (sh.getLastRow() > 1) {
    Logger.log('✓ Vaccination sheet already has data, skipping test data');
    return;
  }
  // УВАГА: всі рядки у ПОДВІЙНИХ лапках щоб апострофи в українських
  // словах (ін'єкція, з'їв, м'яч) не ламали синтаксис
  const today     = _vaccDateStr(new Date());
  const inMonth   = _vaccDateStr(new Date(Date.now() + 30*24*60*60*1000));
  const sixMonths = _vaccDateStr(new Date(Date.now() + 180*24*60*60*1000));
  const now       = kyivTime(null);
  [
    ["v_001","Маленький Герой",6,  "АКДП (DTP)", "1-а","Виконано",   "2023-10-10","2023-10-10","Дитяча поліклініка №3","Без реакції",now],
    ["v_002","Маленький Герой",12, "КПК (MMR)",  "1-а","Виконано",   "2024-01-15","2024-01-16","Дитяча поліклініка №3","Легке почервоніння у місці ін'єкції",now],
    ["v_003","Маленький Герой",18, "АКДП (DTP)", "4-а","Заплановано",today,       "",          "Педіатр Коваленко О.М.","10:00 · пр. Героїв, 5 · взяти паспорт щеплень",now],
    ["v_004","Маленький Герой",24, "Гепатит А",  "1-а","Заплановано",inMonth,     "",          "","",now],
    ["v_005","Маленький Герой",36, "КПК (MMR)",  "2-а","Заплановано",sixMonths,   "",          "","",now]
  ].forEach(function(r){ sh.appendRow(r); });
  SpreadsheetApp.flush();
  Logger.log('✓ Vaccination test data added: 5 records');
}

// ── Конвенція: викликається з getDayConfig() автоматично ──────
function getVaccinationDayBlocks(ss) {
  try {
    const today = Utilities.formatDate(new Date(), 'Europe/Kiev', 'yyyy-MM-dd');
    const sh    = ss.getSheetByName('Вакцинація');
    if (!sh || sh.getLastRow() < 2) return [];
    return sh.getRange(2, 1, sh.getLastRow()-1, 11).getValues()
      .filter(function(r){ return _vaccDateStr(r[6]) === today && String(r[5]).trim() !== 'Виконано'; })
      .map(function(r){
        const note   = String(r[9] || '');
        const parts  = note.split('·').map(function(s){ return s.trim(); });
        const time   = parts[0] || '';
        const addr   = parts[1] || '';
        const take   = parts[2] || '';
        const detail = [r[8], addr, take ? '🎒 '+take : ''].filter(Boolean).join(' · ');
        return {
          id          : 'vacc_event_' + r[0],
          emoji       : '💉',
          name        : 'Вакцинація: ' + r[3] + (r[4] ? ' ('+r[4]+')' : ''),
          time        : time,
          color       : 'rgba(180,130,255,.12)',
          borderColor : 'rgba(180,130,255,.4)',
          order       : 0,
          active      : true,
          hasTimer:false, hasGames:false, hasMeal:false, hasSleep:false,
          triggerText : detail,
          items       : [{
            id        : 'vacc_done_' + r[0],
            emoji     : '💉',
            label     : r[3] + (r[4] ? ' — '+r[4] : '') + (time ? ' о '+time : ''),
            hasRating : false,
            hasTime   : true,
            note      : ''
          }]
        };
      });
  } catch(e) {
    Logger.log('getVaccinationDayBlocks error: ' + e);
    return [];
  }
}

// ── CRUD ──────────────────────────────────────────────────────

function getVaccinations() {
  const ss = getSpreadsheet();
  const sh = ss.getSheetByName('Вакцинація');
  if (!sh) throw new Error('Аркуш "Вакцинація" не знайдено. Запустіть setupSpreadsheet().');
  if (sh.getLastRow() < 2) return [];
  const numRows = sh.getLastRow() - 1;
  const numCols = sh.getLastColumn();
  const rows    = sh.getRange(2, 1, numRows, Math.max(numCols, 11)).getValues();
  return rows
    .filter(function(r){ return r[0] !== '' && r[0] !== null && r[0] !== undefined; })
    .map(function(r){
      return {
        id          : String(r[0]).trim(),
        childName   : String(r[1] || '').trim(),
        ageMonths   : r[2],
        name        : String(r[3] || '').trim(),
        dose        : String(r[4] || '').trim(),
        status      : String(r[5] || '').trim(),
        plannedDate : _vaccDateStr(r[6]),
        actualDate  : _vaccDateStr(r[7]),
        clinic      : String(r[8] || '').trim(),
        note        : String(r[9] || '').trim()
      };
    })
    .sort(function(a, b){ return a.plannedDate > b.plannedDate ? 1 : -1; });
}

function saveVaccination(data) {
  try {
    const ss = getSpreadsheet();
    const sh = initSheet(ss, 'Вакцинація', VACC_HEADERS);
    sh.appendRow([
      'v_' + Date.now(),
      data.childName   || '',
      data.ageMonths   || '',
      data.name        || '',
      data.dose        || '',
      data.status      || 'Заплановано',
      data.plannedDate || '',
      data.status === 'Виконано' ? (data.actualDate || _vaccDateStr(new Date())) : '',
      data.clinic      || '',
      data.note        || '',
      kyivTime(data.timestamp)
    ]);
    SpreadsheetApp.flush();
    return { status:'ok' };
  } catch(e) {
    return { status:'error', message:e.toString() };
  }
}

function updateVaccinationStatus(data) {
  try {
    const ss   = getSpreadsheet();
    const sh   = ss.getSheetByName('Вакцинація');
    if (!sh || sh.getLastRow() < 2) return { status:'error', message:'Аркуш порожній' };
    const rows = sh.getRange(2, 1, sh.getLastRow()-1, 1).getValues();
    const idx  = rows.findIndex(function(r){ return String(r[0]).trim() === String(data.id).trim(); });
    if (idx === -1) return { status:'error', message:'Запис не знайдено (id=' + data.id + ')' };
    const row = idx + 2;
    sh.getRange(row, 6).setValue('Виконано');
    sh.getRange(row, 8).setValue(data.actualDate || _vaccDateStr(new Date()));
    sh.getRange(row, 11).setValue(kyivTime(data.timestamp));
    SpreadsheetApp.flush();

    // Закриваємо авто-нагадування з модуля Reminders (якщо є)
    try {
      var remId = 'auto_vacc_' + String(data.id).replace(/\s+/g, '_').toLowerCase();
      markReminderDone(remId);
    } catch(e) {
      Logger.log('vacc→rem sync: ' + e);
    }

    return { status: 'ok' };
      } catch(e) {
        return { status:'error', message:e.toString() };
      }
}

function deleteVaccination(id) {
  try {
    const ss  = getSpreadsheet();
    const sh  = ss.getSheetByName('Вакцинація');
    if (!sh || sh.getLastRow() < 2) return { status:'error', message:'Аркуш порожній' };
    const ids = sh.getRange(2, 1, sh.getLastRow()-1, 1).getValues();
    const idx = ids.findIndex(function(r){ return String(r[0]).trim() === String(id).trim(); });
    if (idx === -1) return { status:'error', message:'Запис не знайдено' };
    sh.deleteRow(idx + 2);
    SpreadsheetApp.flush();
    return { status:'ok' };
  } catch(e) {
    return { status:'error', message:e.toString() };
  }
}

function updateVaccination(data) {
  try {
    const ss  = getSpreadsheet();
    const sh  = ss.getSheetByName('Вакцинація');
    if (!sh || sh.getLastRow() < 2) return { status:'error' };
    const ids = sh.getRange(2, 1, sh.getLastRow()-1, 1).getValues();
    const idx = ids.findIndex(function(r){ return String(r[0]).trim() === String(data.id).trim(); });
    if (idx === -1) return { status:'error', message:'Запис не знайдено' };
    const row = idx + 2;
    sh.getRange(row, 3, 1, 9).setValues([[
      data.ageMonths   || '',
      data.name        || '',
      data.dose        || '',
      data.status      || 'Заплановано',
      data.plannedDate || '',
      data.status === 'Виконано' ? (data.actualDate || '') : '',
      data.clinic      || '',
      data.note        || '',
      kyivTime(data.timestamp)
    ]]);
    SpreadsheetApp.flush();
    return { status:'ok' };
  } catch(e) {
    return { status:'error', message:e.toString() };
  }
}

function debugVaccSheet() {
  const ss = getSpreadsheet();
  Logger.log('SS ID: ' + ss.getId());
  Logger.log('SS Name: ' + ss.getName());
  const sh = ss.getSheetByName('Вакцинація');
  Logger.log('Sheet found: ' + (sh !== null));
  if (!sh) { Logger.log('SHEET NOT FOUND'); return; }
  Logger.log('Last row: ' + sh.getLastRow());
  Logger.log('Last col: ' + sh.getLastColumn());
  const all = sh.getDataRange().getValues();
  all.forEach(function(row, i){ Logger.log('Row ' + i + ': ' + JSON.stringify(row)); });
  Logger.log('--- getVaccinations() ---');
  const res = getVaccinations();
  Logger.log('Повертає: ' + res.length + ' записів');
  Logger.log(JSON.stringify(res));
}

function getVaccinationPatches() {
  return [
    // { v: '3.X.0', desc: 'Вакцинація: ...', fn: function(ss) { ... } },
  ];
}