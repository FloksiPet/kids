// ═══════════════════════════════════════════════════════════════
//  MODULE: Growth
//  Графік зросту та ваги дитини (мінімодуль)
//
//  ПІДКЛЮЧЕННЯ:
//    1. Додати 'Growth' в ACTIVE_MODULES (Code.gs)
//    2. Запустити setupSpreadsheet() або setupGrowth(getSpreadsheet())
//
//  АРКУШ: 'Антропометрія' — вже існує в Code.gs (saveMeasurement / getMeasurements)
//         Модуль читає той самий аркуш, не дублює його.
//
//  КОНВЕНЦІЯ:
//    setupGrowth(ss)              — викликається з setupSpreadsheet() автоматично
//    getGrowthDayBlocks(ss)       — викликається з getDayConfig() автоматично
//    getGrowthChartData()         — викликається з фронту (google.script.run)
// ═══════════════════════════════════════════════════════════════

// ── Ініціалізація аркушу ──────────────────────────────────────
// Аркуш 'Антропометрія' вже створює Code.gs (saveMeasurement).
// Тут просто переконуємося що він є, і при першому запуску
// додаємо демо-запис якщо таблиця порожня.
function setupGrowth(ss) {
  const sh = initSheet(ss, 'Антропометрія',
    ['Час (Київ)', 'Дитина', 'Вік (міс)', 'Ріст (см)', 'Вага (кг)', 'Обвід голови (см)', 'Нотатка']);

  if (sh.getLastRow() > 1) {
    Logger.log('✓ Growth: аркуш вже містить дані, пропускаємо демо');
    return;
  }

  // Демо-запис щоб графік не був порожнім
  const now = kyivTime(null);
  [
    [now, 'Маленький Герой', 12, 74.5, 9.8,  46, 'Педіатр — все добре'],
    [now, 'Маленький Герой', 15, 78.0, 10.5, 47, ''],
    [now, 'Маленький Герой', 18, 81.2, 11.1, 47, 'Після хвороби'],
    [now, 'Маленький Герой', 21, 84.5, 11.8, 48, ''],
    [now, 'Маленький Герой', 24, 87.3, 12.4, 48, 'Огляд у 2 роки'],
  ].forEach(r => sh.appendRow(r));

  SpreadsheetApp.flush();
  Logger.log('✓ Growth: демо-дані додано');
}

// ── Дані для графіку (викликається з фронту) ─────────────────
function getGrowthChartData() {
  try {
    const ss = getSpreadsheet();
    const sh = ss.getSheetByName('Антропометрія');
    if (!sh || sh.getLastRow() < 2) return { status: 'empty', points: [] };

    const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues()
      .filter(r => r[0] && (r[3] || r[4]))          // є дата і хоча б ріст або вага
      .map(r => ({
        date   : String(r[0]).trim(),
        name   : String(r[1] || '').trim(),
        age    : Number(r[2]) || 0,
        height : r[3] !== '' ? Number(r[3]) : null,
        weight : r[4] !== '' ? Number(r[4]) : null,
        head   : r[5] !== '' ? Number(r[5]) : null,
        note   : String(r[6] || '').trim()
      }))
      // Сортуємо за віком (зростає)
      .sort((a, b) => a.age - b.age);

    return { status: 'ok', points: rows };
  } catch(e) {
    Logger.log('getGrowthChartData error: ' + e);
    return { status: 'error', message: e.toString(), points: [] };
  }
}

// ── Day-блок (виводиться у щоденному вигляді) ─────────────────
// Показується якщо сьогодні є запис антропометрії.
// Зазвичай вимірювання роблять раз у 3 місяці, тому блок виникає рідко.
function getGrowthDayBlocks(ss) {
  try {
    const today = Utilities.formatDate(new Date(), 'Europe/Kiev', 'dd.MM.yyyy');
    const sh    = ss.getSheetByName('Антропометрія');
    if (!sh || sh.getLastRow() < 2) return [];

    const hits = sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues()
      .filter(r => String(r[0]).startsWith(today));

    if (!hits.length) return [];

    return hits.map((r, i) => ({
      id          : 'growth_day_' + i,
      emoji       : '📏',
      name        : 'Антропометрія: ріст ' + (r[3] || '?') + ' см · вага ' + (r[4] || '?') + ' кг',
      time        : '',
      color       : 'rgba(33,158,188,.10)',
      borderColor : 'rgba(33,158,188,.35)',
      order       : 5,
      active      : true,
      hasTimer    : false, hasGames: false, hasMeal: false, hasSleep: false,
      triggerText : r[6] ? '📝 ' + r[6] : '',
      items       : []
    }));
  } catch(e) {
    Logger.log('getGrowthDayBlocks error: ' + e);
    return [];
  }
}

function testGrowth() {
  Logger.log(JSON.stringify(getGrowthChartData()));
}