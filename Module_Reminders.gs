// ═══════════════════════════════════════════════════════════════
//  MODULE: Reminders — Нагадування
//  Підключення: 'Reminders' в ACTIVE_MODULES (Code.gs)
//  Аркуш: Нагадування
// ═══════════════════════════════════════════════════════════════

const REM_SHEET   = 'Нагадування';
const REM_HEADERS = [
  'ID','Дата (dd.MM.yyyy)','Час (HH:mm)','Текст',
  'Тип','Виконано','Дитина','Додано'
];

function setupReminders(ss) {
  initSheet(ss, REM_SHEET, REM_HEADERS);
  Logger.log('✓ Reminders: аркуш готовий');
}

function getRemindersPatches() {
  return [
    // { v: '3.X.0', desc: 'Нагадування: ...', fn: function(ss) { ... } },
  ];
}

// ── Читання ───────────────────────────────────────────────────
function getReminders() {
  try {
    const ss    = getSpreadsheet();
    const sh    = initSheet(ss, REM_SHEET, REM_HEADERS);
    if (sh.getLastRow() < 2) return { reminders: [] };

    const rows  = sh.getRange(2, 1, sh.getLastRow()-1, 8).getValues();
    const today = Utilities.formatDate(new Date(), 'Europe/Kiev', 'dd.MM.yyyy');
    const now   = new Date();

    const reminders = rows
      .filter(r => r[0] && String(r[5]).toLowerCase() !== 'так')
      .map(r => {
        // Google Sheets може повертати Date-об'єкт замість рядка
        let dateStr = '';
        if (r[1] instanceof Date) {
          dateStr = Utilities.formatDate(r[1], 'Europe/Kiev', 'dd.MM.yyyy');
        } else {
          dateStr = String(r[1] || '').trim();
        }

        // Час — Sheets зберігає time-only як дату 30.12.1899
        let timeStr = '';
        if (r[2] instanceof Date) {
          timeStr = Utilities.formatDate(r[2], 'Europe/Kiev', 'HH:mm');
        } else {
          timeStr = String(r[2] || '').trim();
        }

        const isToday = dateStr === today;

        // Чи прострочено
        let isOverdue = false;
        if (dateStr && dateStr !== '') {
          try {
            const [d,m,y] = dateStr.split('.');
            const remDate = new Date(y, m-1, d,
              timeStr ? parseInt(timeStr.split(':')[0]) : 23,
              timeStr ? parseInt(timeStr.split(':')[1]) : 59
            );
            isOverdue = remDate < now;
          } catch(e2) {}
        }

        return {
          id       : String(r[0]).trim(),
          date     : dateStr,
          time     : timeStr,
          text     : String(r[3]).trim(),
          type     : String(r[4]).trim(),
          done     : false,
          isToday  : isToday,
          isOverdue: isOverdue && !isToday
        };
      })
      .sort((a, b) => {
        // Сьогодні → майбутнє → прострочені
        const score = r => r.isToday ? 0 : r.isOverdue ? 2 : 1;
        if (score(a) !== score(b)) return score(a) - score(b);
        if (a.date !== b.date) return a.date.split('.').reverse().join('')
                                            .localeCompare(b.date.split('.').reverse().join(''));
        return (a.time||'').localeCompare(b.time||'');
      });

    return { reminders };
  } catch(e) {
    return { reminders: [], error: e.toString() };
  }
}

// ── Додати ───────────────────────────────────────────────────
function addReminder(data) {
  try {
    const ss  = getSpreadsheet();
    const sh  = initSheet(ss, REM_SHEET, REM_HEADERS);
    const id  = 'rem_' + Date.now();

    // Дата може прийти як yyyy-MM-dd (з input[type=date]) — конвертуємо
    let dateStr = data.date || '';
    if (dateStr.includes('-')) {
      const [y,m,d] = dateStr.split('-');
      dateStr = `${d}.${m}.${y}`;
    }

    sh.appendRow([
      id, dateStr, data.time||'', data.text||'',
      data.type||'Інше', 'ні',
      data.childName||'', kyivTime(null)
    ]);
    SpreadsheetApp.flush();
    return { status:'ok', id };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// ── Виконано ─────────────────────────────────────────────────
function markReminderDone(id) {
  try {
    const ss   = getSpreadsheet();
    const sh   = ss.getSheetByName(REM_SHEET);
    if (!sh || sh.getLastRow() < 2) return { status:'error' };
    const rows = sh.getRange(2,1,sh.getLastRow()-1,1).getValues();
    const idx  = rows.findIndex(r => String(r[0]).trim() === id);
    if (idx === -1) return { status:'error', message:'Не знайдено' };
    sh.getRange(idx+2, 6).setValue('так');
    SpreadsheetApp.flush();

    // Якщо це авто-нагадування вакцинації → синхронізуємо статус назад
    // ID формат: 'auto_vacc_v_001'
    if (String(id).startsWith('auto_vacc_')) {
      try {
        // Відновлюємо оригінальний vacc-id: 'auto_vacc_v_001' → 'v_001'
        const vaccId = String(id).replace('auto_vacc_', '').replace(/_/g, (c, i, s) => {
          // Повертаємо знак підкреслення який був у оригінальному ID
          return '_';
        });
        // Простіший варіант: шукаємо по всіх вакцинаціях
        const vaccs = getVaccinations();
        const match = vaccs.find(function(v) {
          const vRemId = 'auto_vacc_' + String(v.id).replace(/\s+/g,'_').toLowerCase();
          return vRemId === String(id).toLowerCase();
        });
        if (match && match.status !== 'Виконано') {
          updateVaccinationStatus({
            id: match.id,
            actualDate: _vaccDateStr(new Date()),
            timestamp: new Date().toISOString()
          });
        }
      } catch(e2) {
        Logger.log('rem→vacc sync: ' + e2);
      }
    }

    return { status:'ok' };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// ── Видалити ─────────────────────────────────────────────────
function deleteReminder(id) {
  try {
    const ss   = getSpreadsheet();
    const sh   = ss.getSheetByName(REM_SHEET);
    if (!sh || sh.getLastRow() < 2) return { status:'error' };
    const rows = sh.getRange(2,1,sh.getLastRow()-1,1).getValues();
    const idx  = rows.findIndex(r => String(r[0]).trim() === id);
    if (idx === -1) return { status:'error' };
    sh.deleteRow(idx+2);
    SpreadsheetApp.flush();
    return { status:'ok' };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// ── Для тригера: нагадування на сьогодні (для Telegram) ──────
function getTodayReminders() {
  try {
    const res   = getReminders();
    const today = res.reminders.filter(r => r.isToday);
    return { reminders: today };
  } catch(e) { return { reminders: [] }; }
}

// ── Авто-генерація нагадувань з ліків / вакцин / курсів ──────────
// Викликається: щоранку тригером, при useMedicine(), при відкритті вкладки
function autoGenerateReminders() {
  try {
    const ss  = getSpreadsheet();
    const rsh = initSheet(ss, REM_SHEET, REM_HEADERS);
    const now = new Date();

    // Поточна дата у форматі dd.MM.yyyy (для порівняння)
    const todayDMY  = Utilities.formatDate(now, 'Europe/Kiev', 'dd.MM.yyyy');
    // Поточна дата у форматі yyyy-MM-dd (для порівняння з dateEnd/plannedDate)
    const todayISO  = Utilities.formatDate(now, 'Europe/Kiev', 'yyyy-MM-dd');

    // Збираємо вже існуючі auto-ID щоб не дублювати
    const existingIds = new Set();
    if (rsh.getLastRow() > 1) {
      rsh.getRange(2, 1, rsh.getLastRow()-1, 1).getValues()
         .forEach(function(r) {
           if (r[0]) existingIds.add(String(r[0]).trim());
         });
    }

    const toAdd = [];

    // ── 1. Ліки що закінчуються (з Аптечки) ─────────────────────
    try {
      const meds = getMedicines();
      meds.forEach(function(m) {
        const qty  = parseFloat(m.qty)        || 0;
        const dose = parseFloat(m.dosePerUse) || 1;
        const dosesLeft = dose > 0 ? Math.floor(qty / dose) : 0;
        if (dosesLeft <= 3) {
          const remId = 'auto_med_' + m.name.replace(/\s+/g,'_').toLowerCase();
          if (!existingIds.has(remId)) {
            const level = qty <= 0
              ? '⛔ закінчились'
              : '⚠️ залишилось ~' + dosesLeft + ' доз';
            toAdd.push([
              remId,
              todayDMY,
              '',
              '💊 Купити: ' + m.name + ' (' + level + ')',
              '💊 Ліки',
              'ні',
              '',
              kyivTime(null)
            ]);
          }
        }
      });
    } catch(e) { Logger.log('autoRem meds: ' + e); }

    // ── 2. Курси лікування що закінчуються (Module_Prescriptions) ─
    // Поля: rx.id, rx.medicineName, rx.form, rx.dateEnd (yyyy-MM-dd), rx.active
    try {
      if (typeof getPrescriptions === 'function') {
        const rxRes = getPrescriptions();
        (rxRes.items || []).forEach(function(rx) {
          if (!rx.active || !rx.dateEnd) return;
          // dateEnd вже у форматі yyyy-MM-dd
          const diffDays = Math.round(
            (new Date(rx.dateEnd + 'T00:00:00') - now) / 86400000
          );
          if (diffDays >= 0 && diffDays <= 3) {
            const remId = 'auto_rx_' + String(rx.id).replace(/\s+/g,'_').toLowerCase();
            if (!existingIds.has(remId)) {
              // Конвертуємо dateEnd назад у dd.MM.yyyy для поля Дата нагадування
              const parts   = rx.dateEnd.split('-');
              const dateDMY = parts[2] + '.' + parts[1] + '.' + parts[0];
              toAdd.push([
                remId,
                dateDMY,
                '',
                '📋 Завершується курс: ' + rx.medicineName +
                  (rx.form ? ' (' + rx.form + ')' : '') +
                  ' — через ' + diffDays + ' дн.',
                '📋 Курс лікування',
                'ні',
                '',
                kyivTime(null)
              ]);
            }
          }
        });

        // Також додаємо нагадування про нестачу ліків для курсів
        if (typeof getPrescriptionShortages === 'function') {
          const shRes = getPrescriptionShortages();
          (shRes.shortages || []).forEach(function(s) {
            const remId = 'auto_rxshort_' + String(s.rxId).replace(/\s+/g,'_').toLowerCase();
            if (!existingIds.has(remId)) {
              const reason = s.reason === 'absent' ? 'відсутні в аптечці'
                           : s.reason === 'empty'  ? 'закінчились'
                           : 'не вистачить до кінця курсу';
              toAdd.push([
                remId,
                todayDMY,
                '',
                '⚠️ ' + s.medicineName + ' — ' + reason +
                  (s.deficit ? ' (потрібно ще ~' + Math.ceil(s.deficit) + ' доз)' : ''),
                '💊 Ліки',
                'ні',
                '',
                kyivTime(null)
              ]);
            }
          });
        }
      }
    } catch(e) { Logger.log('autoRem rx: ' + e); }

    // ── 3. Вакцинації на найближчі 14 днів ───────────────────────
    // Поля: v.id, v.name, v.dose, v.plannedDate (yyyy-MM-dd), v.status, v.clinic, v.note
    try {
      if (typeof getVaccinations === 'function') {
        const vaccs = getVaccinations();
        vaccs.forEach(function(v) {
          // Пропускаємо виконані
          if (!v.plannedDate || v.status === 'Виконано') return;
          // plannedDate вже у форматі yyyy-MM-dd
          const diffDays = Math.round(
            (new Date(v.plannedDate + 'T00:00:00') - now) / 86400000
          );
          if (diffDays >= -1 && diffDays <= 14) {
            const remId = 'auto_vacc_' + String(v.id).replace(/\s+/g,'_').toLowerCase();
            if (!existingIds.has(remId)) {
              const parts   = v.plannedDate.split('-');
              const dateDMY = parts[2] + '.' + parts[1] + '.' + parts[0];
              const urgency = diffDays < 0  ? '⚠️ прострочено'
                            : diffDays === 0 ? '🔔 сьогодні!'
                            : 'через ' + diffDays + ' дн.';
              // Час із нотатки (формат "10:00 · адреса · взяти")
              const noteTime = v.note ? v.note.split('·')[0].trim() : '';
              const label = '💉 Вакцинація: ' + v.name +
                (v.dose ? ' ' + v.dose : '') +
                ' (' + urgency + ')' +
                (v.clinic ? ' — ' + v.clinic : '');
              toAdd.push([
                remId,
                dateDMY,
                noteTime,
                label,
                '💉 Вакцинація',
                'ні',
                '',
                kyivTime(null)
              ]);
            }
          }
        });
      }
    } catch(e) { Logger.log('autoRem vacc: ' + e); }

    // ── Записуємо нові рядки ──────────────────────────────────────
    toAdd.forEach(function(row) { rsh.appendRow(row); });
    if (toAdd.length > 0) SpreadsheetApp.flush();

    return { status: 'ok', added: toAdd.length };
  } catch(e) {
    Logger.log('autoGenerateReminders error: ' + e);
    return { status: 'error', message: e.toString() };
  }
}