// ═══════════════════════════════════════════════════════════════════
//  MODULE: Prescriptions — Рецепти та курси лікування
//
//  ПІДКЛЮЧЕННЯ: додати 'Prescriptions' в ACTIVE_MODULES (Code.gs)
//  ЗАПУСК:      setupSpreadsheet() або setupPrescriptions(getSpreadsheet())
//
//  АРКУШІ:
//    Рецепти          — курси лікування (один рядок = один препарат)
//    Рецепти_прийоми  — налаштування часу кожного прийому (гнучко)
//
//  СТРУКТУРА Рецепти:
//    ID | Дитина | Назва_ліків | Форма | Доза | Разів_на_день |
//    Тип_розкладу | Інтервал_днів | Дата_початку | Дата_кінця |
//    Активний | Нотатка | Оновлено
//
//  Тип_розкладу: 'щодня' | 'через_день' | 'кожні_N_днів' | 'дні_тижня'
//  Інтервал_днів: число (для 'кожні_N_днів') або 'пн,ср,пт' (для 'дні_тижня')
//
//  СТРУКТУРА Рецепти_прийоми:
//    Рецепт_ID | Номер_прийому | Час | Нотатка
//    (один рядок = один прийом на день; якщо 3 рази → 3 рядки)
// ═══════════════════════════════════════════════════════════════════

const PRESC_SHEET = 'Мед_рецепти';
const PRESC_TIMES = 'Мед_прийоми';

const PRESC_HEADERS = [
  'ID','Дитина','Назва_ліків','Форма','Доза',
  'Разів_на_день','Тип_розкладу','Інтервал_днів',
  'Дата_початку','Дата_кінця','Активний','Нотатка','Оновлено'
];
const PRESC_TIMES_HEADERS = [
  'Рецепт_ID','Номер_прийому','Час','Нотатка'
];

// ── Ініціалізація ───────────────────────────────────────────────
function setupPrescriptions(ss) {
  initSheet(ss, PRESC_SHEET, PRESC_HEADERS);
  initSheet(ss, PRESC_TIMES, PRESC_TIMES_HEADERS);
  Logger.log('✓ Prescriptions: аркуші готові');
}

// ── Допоміжні ───────────────────────────────────────────────────

// Повертає 'yyyy-MM-dd' для Date або рядка
function _pDate(val) {
  if (!val) return '';
  if (val instanceof Date) return Utilities.formatDate(val, 'Europe/Kiev', 'yyyy-MM-dd');
  const s = String(val).trim();
  // вже у форматі dd.MM.yyyy HH:mm (kyivTime)
  if (s.includes('.')) {
    const parts = s.split(' ')[0].split('.');
    if (parts.length === 3) return parts[2] + '-' + parts[1] + '-' + parts[0];
  }
  return s.slice(0, 10);
}

function _todayKyiv() {
  return Utilities.formatDate(new Date(), 'Europe/Kiev', 'yyyy-MM-dd');
}

// Перевіряє чи сьогодні потрібно приймати ліки за розкладом
function _isTodayActive(rx) {
  const today = _todayKyiv();
  if (rx.dateStart && today < rx.dateStart) return false;
  if (rx.dateEnd   && today > rx.dateEnd)   return false;

  if (rx.scheduleType === 'щодня') return true;

  if (rx.scheduleType === 'через_день') {
    if (!rx.dateStart) return true;
    const start = new Date(rx.dateStart + 'T00:00:00');
    const now   = new Date(today + 'T00:00:00');
    const diff  = Math.round((now - start) / 86400000);
    return diff % 2 === 0;
  }

  if (rx.scheduleType === 'кожні_N_днів') {
    const n = parseInt(rx.scheduleInterval) || 1;
    if (!rx.dateStart) return true;
    const start = new Date(rx.dateStart + 'T00:00:00');
    const now   = new Date(today + 'T00:00:00');
    const diff  = Math.round((now - start) / 86400000);
    return diff % n === 0;
  }

  if (rx.scheduleType === 'дні_тижня') {
    const dayNames = ['нд','пн','вт','ср','чт','пт','сб'];
    const todayName = dayNames[new Date().getDay()];
    const allowed = String(rx.scheduleInterval).toLowerCase().split(',').map(s => s.trim());
    return allowed.includes(todayName);
  }

  return true; // за замовчуванням
}

// ── Читання рецептів ────────────────────────────────────────────
function getPrescriptions() {
  try {
    const ss  = getSpreadsheet();
    const sh  = ss.getSheetByName(PRESC_SHEET);
    if (!sh || sh.getLastRow() < 2) return { status:'ok', items:[], shortages:[] };

    const rows = sh.getRange(2, 1, sh.getLastRow()-1, 13).getValues()
      .filter(r => r[0])
      .map(r => _rowToRx(r));

    const times = _readAllTimes(ss);
    rows.forEach(rx => { rx.times = times[rx.id] || []; });

    const shortages = _calcShortages(ss, rows);
    return { status:'ok', items: rows, shortages };
  } catch(e) {
    Logger.log('getPrescriptions error: ' + e);
    return { status:'error', message:e.toString(), items:[], shortages:[] };
  }
}

function _rowToRx(r) {
  return {
    id               : String(r[0]).trim(),
    childName        : String(r[1] || '').trim(),
    medicineName     : String(r[2] || '').trim(),
    form             : String(r[3] || '').trim(),
    dose             : String(r[4] || '').trim(),
    timesPerDay      : parseInt(r[5]) || 1,
    scheduleType     : String(r[6] || 'щодня').trim(),
    scheduleInterval : String(r[7] || '').trim(),
    dateStart        : _pDate(r[8]),
    dateEnd          : _pDate(r[9]),
    active           : String(r[10]).toLowerCase() !== 'ні' && r[10] !== false,
    note             : String(r[11] || '').trim(),
    updatedAt        : String(r[12] || '').trim(),
    times            : []
  };
}

function _readAllTimes(ss) {
  const sh = ss.getSheetByName(PRESC_TIMES)
            || ss.getSheetByName('Рецепти_прийоми')
            || ss.getSheetByName('Мед_прийоми');
  if (!sh || sh.getLastRow() < 2) return {};
  const map = {};
  sh.getRange(2, 1, sh.getLastRow()-1, 4).getValues()
    .filter(r => r[0])
    .forEach(r => {
      const rxId = String(r[0]).trim();
      if (!map[rxId]) map[rxId] = [];
      // Конвертуємо Date-об'єкт у "HH:mm" одразу при читанні
      let rawTime = r[2];
      let timeStr = '';
      if (rawTime instanceof Date) {
        const h = String(rawTime.getHours()).padStart(2,'0');
        const m = String(rawTime.getMinutes()).padStart(2,'0');
        timeStr = h + ':' + m;
      } else {
        timeStr = String(rawTime || '').trim();
      }
      map[rxId].push({
        num  : parseInt(r[1]) || map[rxId].length + 1,
        time : timeStr,
        note : String(r[3] || '').trim()
      });
    });
  // Сортуємо за номером прийому
  Object.keys(map).forEach(k => map[k].sort((a,b) => a.num - b.num));
  return map;
}

// ── Нестача ліків ───────────────────────────────────────────────
// Для кожного активного рецепту перевіряємо:
//   залишок в Аптечці vs кількість прийомів що ще залишилось
function _calcShortages(ss, rows) {
  const medSh = ss.getSheetByName('Аптечка');
  if (!medSh || medSh.getLastRow() < 2) return [];

  // Будуємо карту залишку { назва_lowercase → qty }
  const stock = {};
  medSh.getRange(2,1,medSh.getLastRow()-1,3).getValues()
    .filter(r => r[0])
    .forEach(r => {
      stock[String(r[0]).toLowerCase().trim()] = parseFloat(r[2]) || 0;
    });

  const today   = _todayKyiv();
  const shortages = [];

  rows
    .filter(rx => rx.active)
    .forEach(rx => {
      const key     = rx.medicineName.toLowerCase().trim();
      const inStock = stock[key] !== undefined ? stock[key] : null;
      const doseNum = parseFloat(rx.dose) || 1;

      // Скільки прийомів залишилось до кінця курсу
      let remainingDoses = null;
      if (rx.dateEnd) {
        let days = 0;
        let cur  = new Date(today + 'T00:00:00');
        const end = new Date(rx.dateEnd + 'T00:00:00');
        while (cur <= end) {
          const fake = { ...rx, dateStart: rx.dateStart || today };
          if (_isTodayActive({ ...fake })) days++;
          cur.setDate(cur.getDate() + 1);
          // safety cap
          if (days > 365) break;
        }
        remainingDoses = days * rx.timesPerDay * doseNum;
      }

      const missing = inStock === null; // ліків взагалі нема в аптечці
      const low     = inStock !== null && remainingDoses !== null && inStock < remainingDoses;
      const empty   = inStock !== null && inStock <= 0;

      if (missing || low || empty) {
        shortages.push({
          rxId         : rx.id,
          medicineName : rx.medicineName,
          form         : rx.form,
          inStock      : inStock,
          remainingDoses,
          deficit      : remainingDoses !== null && inStock !== null
                         ? Math.max(0, remainingDoses - inStock)
                         : null,
          reason       : missing ? 'absent' : empty ? 'empty' : 'low'
        });
      }
    });

  return shortages;
}

// ── Збереження рецепту ──────────────────────────────────────────
function savePrescription(data) {
  try {
    const ss  = getSpreadsheet();
    const sh  = initSheet(ss, PRESC_SHEET, PRESC_HEADERS);
    const tsh = initSheet(ss, PRESC_TIMES, PRESC_TIMES_HEADERS);

    const isNew = !data.id;
    const id    = isNew
      ? 'rx_' + Date.now()
      : String(data.id).trim();
    const now   = kyivTime(null);

    const row = [
      id,
      data.childName        || '',
      data.medicineName     || '',
      data.form             || '',
      data.dose             || '',
      parseInt(data.timesPerDay) || 1,
      data.scheduleType     || 'щодня',
      data.scheduleInterval || '',
      data.dateStart        || _todayKyiv(),
      data.dateEnd          || '',
      data.active === false ? 'ні' : 'так',
      data.note             || '',
      now
    ];

    if (isNew) {
      sh.appendRow(row);
    } else {
      // Оновлення існуючого рядка
      const rows = sh.getRange(2,1,sh.getLastRow()-1,1).getValues();
      const idx  = rows.findIndex(r => String(r[0]).trim() === id);
      if (idx !== -1) {
        sh.getRange(idx + 2, 1, 1, row.length).setValues([row]);
      } else {
        sh.appendRow(row);
      }
    }

    // Зберігаємо налаштування часів прийому
    if (Array.isArray(data.times)) {
      _saveRxTimes(tsh, id, data.times);
    } else if (isNew && data.timesPerDay) {
      // Генеруємо часи автоматично від поточного часу
      _autoGenerateTimes(tsh, id, parseInt(data.timesPerDay) || 1, data.dateStart);
    }

    SpreadsheetApp.flush();
    return { status:'ok', id };
  } catch(e) {
    Logger.log('savePrescription error: ' + e);
    return { status:'error', message:e.toString() };
  }
}

// Видаляємо старі часи і записуємо нові
function _saveRxTimes(tsh, rxId, times) {
  // Збираємо рядки що НЕ цього рецепту
  const all = tsh.getLastRow() > 1
    ? tsh.getRange(2,1,tsh.getLastRow()-1,4).getValues().filter(r=>r[0])
    : [];
  const keep = all.filter(r => String(r[0]).trim() !== rxId);
  // Перезаписуємо
  if (tsh.getLastRow() > 1) tsh.deleteRows(2, tsh.getLastRow()-1);
  keep.forEach(r => tsh.appendRow(r));
  times.forEach((t, i) => {
    tsh.appendRow([rxId, i+1, t.time || '', t.note || '']);
  });
}

// Автоматична генерація часів при першому створенні
function _autoGenerateTimes(tsh, rxId, n, dateStart) {
  // Базові часи: від 8:00 рівномірно до 20:00
  const startH = 8, endH = 20;
  const step   = n > 1 ? (endH - startH) / (n - 1) : 0;
  for (let i = 0; i < n; i++) {
    const h   = Math.round(startH + step * i);
    const hStr = String(h).padStart(2,'0') + ':00';
    tsh.appendRow([rxId, i+1, hStr, '']);
  }
}

// ── Оновлення одного часу прийому ──────────────────────────────
// Коли користувач змінює конкретний прийом →
// перераховуємо інтервали для решти, якщо не виставлені вручну.
function updatePrescriptionTime(rxId, doseNum, newTime, rebuildRest) {
  try {
    const ss  = getSpreadsheet();
    const rx  = _findRx(ss, rxId);
    if (!rx) return { status:'error', message:'Рецепт не знайдено' };

    const tsh = ss.getSheetByName(PRESC_TIMES)
              || ss.getSheetByName('Рецепти_прийоми')
              || ss.getSheetByName('Мед_прийоми');
    if (!tsh || tsh.getLastRow() < 2) return { status:'error' };

    const allRows = tsh.getRange(2,1,tsh.getLastRow()-1,4).getValues();

    // Знаходимо і оновлюємо конкретний прийом
    let found = false;
    allRows.forEach((r, ri) => {
      if (String(r[0]).trim() === rxId && parseInt(r[1]) === doseNum) {
        tsh.getRange(ri+2, 3).setValue(newTime);
        found = true;
      }
    });
    if (!found) return { status:'error', message:'Прийом не знайдено' };

    // Якщо rebuildRest=true → перераховуємо наступні прийоми
    // від нового часу рівномірно до кінця дня
    if (rebuildRest) {
      const n   = rx.timesPerDay;
      const [hh, mm] = newTime.split(':').map(Number);
      const startMin = hh * 60 + mm;
      const endMin   = 22 * 60; // до 22:00
      const remaining = n - doseNum;
      if (remaining > 0) {
        const step = Math.floor((endMin - startMin) / (remaining + 1));
        allRows.forEach((r, ri) => {
          if (String(r[0]).trim() !== rxId) return;
          const num = parseInt(r[1]);
          if (num <= doseNum) return;
          const offset = step * (num - doseNum);
          const total  = startMin + offset;
          const nh = Math.floor(total / 60), nm = total % 60;
          const ts = String(nh).padStart(2,'0') + ':' + String(nm).padStart(2,'0');
          tsh.getRange(ri+2, 3).setValue(ts);
        });
      }
    }

    SpreadsheetApp.flush();
    return { status:'ok' };
  } catch(e) {
    return { status:'error', message:e.toString() };
  }
}

function _findRx(ss, id) {
  const sh = ss.getSheetByName(PRESC_SHEET);
  if (!sh || sh.getLastRow() < 2) return null;
  const rows = sh.getRange(2,1,sh.getLastRow()-1,13).getValues().filter(r=>r[0]);
  const r    = rows.find(r => String(r[0]).trim() === id);
  if (!r) return null;
  return _rowToRx(r);
}

// ── Деактивація / видалення ─────────────────────────────────────
function deactivatePrescription(id) {
  try {
    const ss = getSpreadsheet();
    const sh = ss.getSheetByName(PRESC_SHEET);
    if (!sh || sh.getLastRow() < 2) return { status:'error' };
    const rows = sh.getRange(2,1,sh.getLastRow()-1,1).getValues();
    const idx  = rows.findIndex(r => String(r[0]).trim() === id);
    if (idx === -1) return { status:'error', message:'Не знайдено' };
    sh.getRange(idx+2, 11).setValue('ні');
    SpreadsheetApp.flush();
    return { status:'ok' };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// ── Day-блоки (конвенція getDayConfig) ──────────────────────────
// Генерує окремий блок для кожного прийому ліків сьогодні.
// Чекбокс → saveDayBlock → блок із id 'rx_{rxId}_{num}' →
// saveDayBlock пише в Щоденник_деталі → з фронту треба
// також викликати useMedicine() для списання дози.
function getPrescriptionsDayBlocks(ss) {
  try {
    const sh = ss.getSheetByName(PRESC_SHEET);
    if (!sh || sh.getLastRow() < 2) return [];

    const rows = sh.getRange(2,1,sh.getLastRow()-1,13).getValues()
      .filter(r => r[0])
      .map(r => _rowToRx(r))
      .filter(rx => rx.active && _isTodayActive(rx));

    if (!rows.length) return [];

    const times = _readAllTimes(ss);

    const blocks = [];
    rows.forEach(rx => {
      const rxTimes = times[rx.id] || [];
      const n = rx.timesPerDay;

      for (let i = 0; i < n; i++) {
        const t    = rxTimes[i] || { time: '', note: '' };
        const num  = i + 1;
        const icon = { Сироп:'🍶', Таблетки:'💊', Краплі:'💧', Мазь:'🧴',
                       Свічки:'🕯️', Порошок:'🧂' }[rx.form] || '💊';
        const label = rx.medicineName
          + (rx.dose ? ' · ' + rx.dose : '')
          + (n > 1   ? ' (' + num + '/' + n + ')' : '');

        blocks.push({
          id          : 'rx_' + rx.id + '_' + num,
          emoji       : icon,
          name        : label,
          time        : t.time || '',
          color       : 'rgba(255,107,107,.08)',
          borderColor : 'rgba(255,107,107,.30)',
          order       : 2,   // між вакцинацією та основними блоками
          active      : true,
          hasTimer    : false,
          hasGames    : false,
          hasMeal     : false,
          hasSleep    : false,
          triggerText : t.note || (rx.note ? '📋 ' + rx.note : ''),
          // Мета-дані для фронту (useMedicine при відмітці)
          _rxMeta : {
            rxId     : rx.id,
            doseNum  : num,
            medName  : rx.medicineName,
            form     : rx.form,
            dose     : parseFloat(rx.dose) || 1
          },
          items: [{
            id       : 'rx_take_' + rx.id + '_' + num,
            emoji    : icon,
            label    : 'Прийняти ' + rx.dose + ' ' + (rx.form || ''),
            hasRating: false,
            hasTime  : !!t.time,
            note     : ''
          }]
        });
      }
    });

    return blocks;
  } catch(e) {
    Logger.log('getPrescriptionsDayBlocks error: ' + e);
    return [];
  }
}

// ── Публічний API для перевірки нестачі (для Telegram) ──────────
function getPrescriptionShortages() {
  try {
    const ss   = getSpreadsheet();
    const sh   = ss.getSheetByName(PRESC_SHEET);
    if (!sh || sh.getLastRow() < 2) return { status:'ok', shortages:[] };
    const rows = sh.getRange(2,1,sh.getLastRow()-1,13).getValues()
      .filter(r=>r[0]).map(r=>_rowToRx(r)).filter(rx=>rx.active);
    return { status:'ok', shortages: _calcShortages(ss, rows) };
  } catch(e) {
    return { status:'error', message:e.toString(), shortages:[] };
  }
}
