function _timeToMin(timeStr) {
  if (!timeStr) return 0;
  // Google Sheets повертає Date-об'єкт для колонки з часом
  if (timeStr instanceof Date) {
    return timeStr.getHours() * 60 + timeStr.getMinutes();
  }
  var s = String(timeStr).trim();
  // Якщо прийшов рядок типу "Sat Dec 30 1899..."
  if (s.indexOf(':') > 5) {
    var d = new Date(s);
    if (!isNaN(d.getTime())) return d.getHours() * 60 + d.getMinutes();
  }
  var p = s.split(':');
  return parseInt(p[0]) * 60 + (parseInt(p[1]) || 0);
}

function _getRxNextIntake() {
  var rxRes  = getPrescriptions();
  var active = (rxRes.items || []).filter(function(rx) {
    return rx.active && _isTodayActive(rx);
  });
  if (!active.length) return '✅ Сьогодні немає активних курсів лікування.';

  var kyivStr = Utilities.formatDate(new Date(), 'Europe/Kiev', 'HH:mm');
  var nowMin  = _timeToMin(kyivStr);

  var done     = [];
  var upcoming = [];

  active.forEach(function(rx) {
    (rx.times || []).forEach(function(t) {
      if (!t.time) return;
      var tMin = _timeToMin(t.time);
      var entry = {
        time: t.time, tMin: tMin,
        name: rx.medicineName, dose: rx.dose,
        form: rx.form, note: t.note || rx.note || ''
      };
      if (tMin <= nowMin) {
        done.push(entry);
      } else {
        upcoming.push(entry);
      }
    });
  });

  upcoming.sort(function(a, b) { return a.tMin - b.tMin; });
  done.sort(function(a, b) { return a.tMin - b.tMin; });

  var text = '';

  if (upcoming.length) {
    var next    = upcoming[0];
    var diff    = next.tMin - nowMin;
    var diffStr = diff >= 60
      ? Math.floor(diff / 60) + 'г ' + (diff % 60) + 'хв'
      : diff + ' хв';

    text += '⏰ <b>Наступний прийом:</b>\n\n';
    text += '💊 <b>' + next.name + '</b>\n';
    text += '📦 Доза: ' + next.dose + ' (' + next.form + ')\n';
    text += '🕐 ' + next.time + ' — через <b>' + diffStr + '</b>';
    if (next.note) text += '\n📋 ' + next.note;

    if (upcoming.length > 1) {
      text += '\n\n<b>Далі сьогодні:</b>\n';
      upcoming.slice(1).forEach(function(u) {
        text += '• ' + u.time + ' — ' + u.name + ' ' + u.dose + '\n';
      });
    }
  } else {
    text += '✅ Всі прийоми на сьогодні пройшли.\n';
  }

  if (done.length) {
    text += '\n<b>Вже прийнято сьогодні:</b>\n';
    done.forEach(function(d) {
      text += '☑️ ' + d.time + ' — ' + d.name + ' ' + d.dose + '\n';
    });
  }

  return text.trim();
}


function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    if (!data.message || !data.message.text) return HtmlService.createHtmlOutput('OK');
    if (data.message.from && data.message.from.is_bot) return HtmlService.createHtmlOutput('OK');

    var chatId = String(data.message.chat.id);
    var text   = data.message.text.trim();
    var parts  = text.split(' ');
    var cmd    = parts[0].toLowerCase();
    var result = '';

    // 3. ЛОГІКА БОТА
    if (cmd === '/start' || cmd === '/help') {
        result = '🦁 <b>Маленький Герой — Команди</b>\n\n' +
          '🔔 /reminders — всі нагадування\n' +
          '🔄 /rem_sync — оновити з ліків/вакцин/курсів\n' +
          '➕ /add_rem текст — додати нагадування\n' +
          '💉 /vacN — відмітити вакцину (напр. /vac1)\n' +
          '💊 /aptecN — закрити нагад. про ліки (напр. /aptec1)\n\n' +
          '🩺 /meds_all — вся аптечка\n' +
          '⚠️ /shortage — нестача ліків\n' +
          '⏰ /next — наступний прийом ліків\n' +
          '🔔 /rxremind N — нагадувати за N хв (за замовч. 30)\n\n' +
          '🛒 /shop — список покупок\n' +
          '🔴 /shop_urgent — тільки термінові\n' +
          '➕ /add назва — додати покупку\n\n' +
          '🍼 /baby — пакунок малюка\n' +
          '📊 /status — зведення\n' +
          '🗑 /shop_clear — видалити куплені\n' +
          '🏓 /ping — перевірка зв\'язку';
    
    } else if (cmd === '/ping') {
      result = '🏓 Понг! Бот на зв\'язку.';

    } else if (cmd === '/reminders') {
      try {
        var remRes  = getReminders();
        var allRems = remRes.reminders || [];
        if (!allRems.length) {
          result = '✅ Нагадувань немає!';
        } else {
          var todayR   = allRems.filter(function(r) { return r.isToday;   });
          var overdueR = allRems.filter(function(r) { return r.isOverdue; });
          var futureR  = allRems.filter(function(r) {
            return !r.isToday && !r.isOverdue;
          });
          result = '🔔 <b>Нагадування:</b>\n\n';
      var vacIdx = 0;
      var medIdx = 0;
      if (todayR.length) {
        result += '📅 <b>Сьогодні (' + todayR.length + '):</b>\n';
        todayR.forEach(function(r) {
          var icon = r.type ? r.type.split(' ')[0] : '📋';
          var hint = '';
          if (r.type && r.type.indexOf('Вакцин') !== -1) { vacIdx++; hint = ' → /vac' + vacIdx; }
          else if (r.type && r.type.indexOf('💊') !== -1) { medIdx++; hint = ' → /aptec' + medIdx; }
          result += icon + ' ' + r.text +
            (r.time ? ' о ' + r.time : '') + hint + '\n';
        });
        result += '\n';
      }
      if (overdueR.length) {
        result += '⚠️ <b>Прострочені (' + overdueR.length + '):</b>\n';
        overdueR.slice(0, 5).forEach(function(r) {
          var hint = '';
          if (r.type && r.type.indexOf('Вакцин') !== -1) { vacIdx++; hint = ' → /vac' + vacIdx; }
          else if (r.type && r.type.indexOf('💊') !== -1) { medIdx++; hint = ' → /aptec' + medIdx; }
          result += '• ' + r.text + ' [' + r.date + ']' + hint + '\n';
        });
        result += '\n';
      }
      if (futureR.length) {
        result += '📆 <b>Заплановані (' + futureR.length + '):</b>\n';
        futureR.slice(0, 7).forEach(function(r) {
          var icon = r.type ? r.type.split(' ')[0] : '📋';
          var hint = '';
          if (r.type && r.type.indexOf('Вакцин') !== -1) { vacIdx++; hint = ' → /vac' + vacIdx; }
          else if (r.type && r.type.indexOf('💊') !== -1) { medIdx++; hint = ' → /aptec' + medIdx; }
          result += icon + ' ' + r.date +
            (r.time ? ' о ' + r.time : '') +
            ' — ' + r.text + hint + '\n';
        });
      }
        }
      } catch(e2) {
        result = '❌ ' + e2.toString();
      }

    } else if (cmd === '/rem_sync') {
      try {
        var syncRes = autoGenerateReminders();
        if (syncRes.added > 0) {
          result = '🔄 Синхронізовано!\n' +
                   '✅ Створено нових нагадувань: ' + syncRes.added + '\n\n' +
                   '/reminders — переглянути всі';
        } else {
          result = '✅ Всі нагадування актуальні. Нових не додано.\n\n' +
                   '/reminders — переглянути всі';
        }
      } catch(e2) {
        result = '❌ ' + e2.toString();
      }

    } else if (cmd === '/add_rem') {
      var remText = parts.slice(1).join(' ').trim();
      if (!remText) {
        result = '⚠️ Вкажи текст нагадування.\n' +
                 'Напр: /add_rem Педіатр планогий огляд 15.06';
      } else {
        try {
          var todayFmt = Utilities.formatDate(
            new Date(), 'Europe/Kiev', 'dd.MM.yyyy'
          );
          var addRes = addReminder({
            date: todayFmt, time: '',
            text: remText,
            type: '📋 Інше', childName: ''
          });
          result = addRes.status === 'ok'
            ? '✅ Нагадування додано:\n📋 ' + remText
            : '❌ ' + (addRes.message || 'Помилка');
        } catch(e2) {
          result = '❌ ' + e2.toString();
        }
      }

    } else if (cmd === '/next') {
      result = _getRxNextIntake();

    } else if (cmd === '/rxremind') {
      var mins = parseInt(parts[1]) || 0;
      if (!mins || mins < 5 || mins > 120) {
        result = '⚠️ Вкажи від 5 до 120 хвилин. Напр: /rxremind 30';
      } else {
        PropertiesService.getScriptProperties()
          .setProperty('TG_MED_REMIND_MIN', String(mins));
        result = '✅ Нагадування за <b>' + mins + ' хв</b> до прийому збережено.';
      }

    } else if (cmd === '/meds_all') {
      // Викликаємо функцію отримання даних
      var medicines = getMedicines(); 
      
      if (!medicines || medicines.length === 0) {
        result = '💊 Аптечка порожня або аркуш не знайдено.';
      } else {
        result = '🩺 <b>Актуальні позиції:</b>\n\n';
        
        medicines.forEach(function(m) {
          result += '<b>' + m.name + '</b> (' + m.form + ')\n' +
                    '📦 К-сть: ' + m.qty + ' | Доза: ' + m.dosePerUse + '\n';
          
          if (m.expiry) result += '📅 Термін: ' + m.expiry + '\n';
          if (m.note && m.note !== '-') result += '📝 <i>' + m.note + '</i>\n';
          
          result += '──────────────────\n';
        });
      }

    } else if (cmd === '/shop') {
      var shopData = getShoppingList();
      var items = shopData.items || [];

      if (!items.length) {
        result = '🛒 Список порожній!';
      } else {
        result = '🛒 <b>Список покупок:</b>\n\n';
        items.forEach(function(item, i) {
          var p = item.priority;
          var prioEmoji = p === 1 ? '🔴' : p === 2 ? '🟠' : p === 3 ? '🟡' : '🟢';
          var qty = item.qty && item.qty !== '1' ? ' ' + item.qty : '';
          result += prioEmoji + ' /b' + (i + 1) + ' ' + item.name + qty + '\n';
        });
        result += '\nНатисни /bN — позначити як куплено';
      }

    } else if (cmd.substring(0, 2) === '/b' && cmd.length > 2 && parseInt(cmd.substring(2)) > 0) {
      var idx = parseInt(cmd.substring(2)) - 1;
      var shopData = getShoppingList();
      var items = shopData.items || [];

      if (idx < 0 || idx >= items.length) {
        result = '❌ Не знайдено. Оновіть список: /shop';
      } else {
        var item = items[idx];
        updateShoppingStatus(item.id, 'куплено');
        result = '✅ <b>' + item.name + '</b> — куплено!';
      }

    } else if (cmd === '/shop_urgent') {
      var shopData = getShoppingList();
      var items = (shopData.items || []).filter(function(i) { return i.priority <= 2; });

      if (!items.length) {
        result = '✅ Термінових покупок немає!';
      } else {
        result = '🔴 <b>Термінові покупки:</b>\n\n';
        items.forEach(function(item, i) {
          var p = item.priority;
          var prioEmoji = p === 1 ? '🔴' : '🟠';
          var qty = item.qty && item.qty !== '1' ? ' ' + item.qty : '';
          result += prioEmoji + ' /b' + (i + 1) + ' ' + item.name + qty + '\n';
        });
        result += '\nНатисни /bN — позначити як куплено';
      }

    } else if (cmd === '/add') {
      var name = parts.slice(1).join(' ').trim();
      if (!name) {
        result = '⚠️ Вкажи назву: /add Підгузки';
      } else {
        var addRes = addShoppingItem({ name: name, source: 'telegram', priority: 3 });
        result = addRes.status === 'ok'
          ? '✅ <b>' + name + '</b> додано до списку покупок'
          : '❌ Помилка: ' + (addRes.message || '');
      }

    } else if (cmd === '/shortage') {
      var meds = getMedicines();
      var shortages = meds.filter(function(m) {
        var qty  = parseFloat(m.qty) || 0;
        var dose = parseFloat(m.dosePerUse) || 1;
        return qty <= 0 || qty < dose * 2;
      });

      if (!shortages.length) {
        result = '✅ Нестачі ліків немає!';
      } else {
        result = '⚠️ <b>Нестача ліків:</b>\n\n';
        shortages.forEach(function(m) {
          var qty = parseFloat(m.qty) || 0;
          var status = qty <= 0 ? '⛔ закінчились' : '⚠️ мало залишилось';
          result += '💊 <b>' + m.name + '</b> — ' + status + '\n';
          result += '   є: ' + m.qty + ' | доза: ' + (m.dosePerUse || '?') + '\n';
        });
        result += '\n/add назва — додати в покупки';
      }

    } else if (cmd === '/baby') {
      var babyRes = getBabyPrep();
      var items   = babyRes.items || [];
      var total   = items.length;
      var have    = items.filter(function(i) { return i.have; }).length;
      var pct     = total ? Math.round(have / total * 100) : 0;
      var filled  = Math.round(pct / 10);
      var bar     = '█'.repeat(filled) + '░'.repeat(10 - filled);

      result = '🍼 <b>Пакунок малюка:</b>\n' +
               bar + ' ' + pct + '%\n' +
               have + ' з ' + total + ' позицій\n\n';

      var missing = items.filter(function(i) { return !i.have; })
                        .sort(function(a, b) { return a.priority - b.priority; });
      if (missing.length) {
        result += '❌ <b>Ще не готово:</b>\n';
        missing.slice(0, 5).forEach(function(i) {
          result += '• ' + i.name + '\n';
        });
        if (missing.length > 5) result += '<i>...і ще ' + (missing.length - 5) + '</i>';
      } else {
        result += '🎉 Все готово!';
      }

    } else if (cmd === '/status') {
      var shopSt  = getShoppingList();
      var shopAll = shopSt.items || [];
      var need    = shopAll.filter(function(i) { return i.status === 'потрібно'; }).length;
      var taking  = shopAll.filter(function(i) { return i.status === 'беру'; }).length;

      var allMeds = getMedicines();
      var short   = allMeds.filter(function(m) {
        return (parseFloat(m.qty) || 0) < (parseFloat(m.dosePerUse) || 1) * 2;
      }).length;

      var babyS   = getBabyPrep();
      var bTotal  = (babyS.items || []).length;
      var bHave   = (babyS.items || []).filter(function(i) { return i.have; }).length;
      var bPct    = bTotal ? Math.round(bHave / bTotal * 100) : 0;

      var todayRemCnt  = 0;
      var overdueRCnt  = 0;
      var vaccSoonCnt  = 0;
      try {
        var rAll    = getReminders();
        var allRems = rAll.reminders || [];
        todayRemCnt = allRems.filter(function(r) { return r.isToday;   }).length;
        overdueRCnt = allRems.filter(function(r) { return r.isOverdue; }).length;
        vaccSoonCnt = allRems.filter(function(r) {
          return !r.isOverdue && r.type && r.type.includes('Вакцин');
        }).length;
      } catch(e2) {}

      result = '📊 <b>Зведення:</b>\n\n' +
               (todayRemCnt > 0
                 ? '🔔 Нагадувань сьогодні: ' + todayRemCnt + '\n'
                 : '') +
               (overdueRCnt > 0
                 ? '⚠️ Прострочених: ' + overdueRCnt + '\n'
                 : '') +
               (vaccSoonCnt > 0
                 ? '💉 Вакцинацій заплановано: ' + vaccSoonCnt + '\n'
                 : '') +
               '🛒 Покупки: ' + need + ' потрібно, ' + taking + ' беруть\n' +
               '⚠️ Нестача ліків: ' + short + '\n' +
               '🍼 Пакунок: ' + bHave + '/' + bTotal + ' (' + bPct + '%)\n\n' +
               '/reminders /shop /shortage /baby';

    } else if (cmd.substring(0, 4) === '/vac' && parseInt(cmd.substring(4)) > 0) {
      var vacNum = parseInt(cmd.substring(4)) - 1;
      try {
        var rrV = getReminders();
        var vaccRems = (rrV.reminders || []).filter(function(r) {
          return r.type && r.type.indexOf('Вакцин') !== -1;
        });
        if (vacNum >= vaccRems.length) {
          result = '❌ Вакцинацію №' + (vacNum + 1) + ' не знайдено.\nПеревірте: /reminders';
        } else {
          var rem = vaccRems[vacNum];
          markReminderDone(rem.id);
          var vaccList = getVaccinations();
          var matchV = vaccList.find(function(v) {
            var rid = 'auto_vacc_' + String(v.id).replace(/\s+/g, '_').toLowerCase();
            return rid === String(rem.id).toLowerCase();
          });
          if (matchV) {
            updateVaccinationStatus({
              id: matchV.id,
              actualDate: _vaccDateStr(new Date()),
              timestamp: new Date().toISOString()
            });
            result = '✅ <b>Вакцинацію виконано!</b>\n' +
              '💉 ' + matchV.name + (matchV.dose ? ' (' + matchV.dose + ')' : '') + '\n' +
              '📅 Дата: ' + _vaccDateStr(new Date()) + '\n\n' +
              '/reminders — оновлений список';
          } else {
            result = '✅ Нагадування закрито:\n📋 ' + rem.text;
          }
        }
      } catch(e2) { result = '❌ ' + e2.toString(); }

    } else if (cmd.substring(0, 6) === '/aptec' && parseInt(cmd.substring(6)) > 0) {
      var medNum = parseInt(cmd.substring(6)) - 1;
      try {
        var rrM = getReminders();
        var medRems = (rrM.reminders || []).filter(function(r) {
          return r.type && r.type.indexOf('💊') !== -1;
        });
        if (medNum >= medRems.length) {
          result = '❌ Нагадування №' + (medNum + 1) + ' не знайдено.\nПеревірте: /reminders';
        } else {
          var mrem = medRems[medNum];
          var mres = markReminderDone(mrem.id);
          result = mres.status === 'ok'
            ? '✅ <b>Нагадування виконано!</b>\n💊 ' + mrem.text + '\n\n/reminders — оновлений список'
            : '❌ ' + (mres.message || 'Помилка');
        }
      } catch(e2) { result = '❌ ' + e2.toString(); }

    } else if (cmd === '/shop_clear') {
      var cleared = clearBoughtItems();
      result = '🗑 Видалено куплених: ' + (cleared.removed || 0);

    } else {
      result = '❓ Невідома команда. Натисніть /start';
    }

    sendTelegramMessage(chatId, result);
    return HtmlService.createHtmlOutput('OK');

  } catch(err) {
    console.error('Помилка doPost: ' + err.toString());
    // Спробуємо відправити помилку в чат, щоб ви бачили, що саме зламалося
    sendTelegramMessage(chatId, '❌ Помилка скрипта: ' + err.toString());
    return HtmlService.createHtmlOutput('Error');
  }
}

// Функція відправки (змінено на HTML для стабільності)
function sendTelegramMessage(chatId, text) {
  var token = PropertiesService.getScriptProperties().getProperty('TG_BOT_TOKEN');
  if (!token || !chatId || !text) return;

  var MAX_LEN = 3800; // з запасом від ліміту 4096

  // Якщо текст вміщується — надсилаємо одразу
  if (text.length <= MAX_LEN) {
    _tgRawSend(chatId, text, token);
    return;
  }

  // Розбиваємо по рядках щоб не розривати слова/форматування
  var lines  = text.split('\n');
  var chunk  = '';

  lines.forEach(function(line) {
    // +1 для символу \n
    if ((chunk + '\n' + line).length > MAX_LEN) {
      // Поточний chunk готовий — надсилаємо
      if (chunk) _tgRawSend(chatId, chunk.trim(), token);
      chunk = line;
    } else {
      chunk = chunk ? chunk + '\n' + line : line;
    }
  });

  // Залишок
  if (chunk.trim()) _tgRawSend(chatId, chunk.trim(), token);
}

// Внутрішня функція — один запит без перевірки довжини
function _tgRawSend(chatId, text, token) {
  var apiUrl = 'https://api.telegram.org/bot' + token + '/sendMessage';
  try {
    UrlFetchApp.fetch(apiUrl, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        chat_id   : chatId,
        text      : text,
        parse_mode: 'HTML'
      }),
      muteHttpExceptions: true
    });
  } catch(e) {
    console.error('_tgRawSend error: ' + e.toString());
  }
}

// ── Ранкове нагадування 08:00 ────────────────────────────────────
function tgDailyReminder() {
  var token  = PropertiesService.getScriptProperties().getProperty('TG_BOT_TOKEN');
  var chatId = PropertiesService.getScriptProperties().getProperty('TG_CHAT_ID');
  if (!token || !chatId) return;

  // Авто-оновлення нагадувань перед відправкою
  try { autoGenerateReminders(); } catch(e) {}

  var text = '🌅 <b>Доброго ранку!</b>\n\n';

  // ── Нагадування на сьогодні ──────────────────────────────────
  try {
    var todayRems = getTodayReminders().reminders || [];
    if (todayRems.length) {
      text += '🔔 <b>Сьогодні ' + todayRems.length + ' нагадування:</b>\n';
      todayRems.slice(0, 6).forEach(function(r) {
        var icon = r.type ? r.type.split(' ')[0] : '📋';
        text += icon + ' ' + r.text +
          (r.time ? ' о ' + r.time : '') + '\n';
      });
      text += '\n';
    }
  } catch(e) {}

  // ── Прострочені нагадування ──────────────────────────────────
  try {
    var allRems = getReminders().reminders || [];
    var overdue = allRems.filter(function(r) { return r.isOverdue; });
    if (overdue.length) {
      text += '⚠️ <b>Прострочених: ' + overdue.length + '</b>\n';
      overdue.slice(0, 3).forEach(function(r) {
        text += '• ' + r.text + ' [' + r.date + ']\n';
      });
      text += '\n';
    }
  } catch(e) {}

  // ── Ліки на контролі ─────────────────────────────────────────
  var meds      = getMedicines();
  var shortMeds = (meds || []).filter(function(m) {
    var qty  = parseFloat(m.qty)        || 0;
    var dose = parseFloat(m.dosePerUse) || 1;
    return dose > 0 && qty < dose * 3;
  });
  if (shortMeds.length) {
    text += '💊 <b>Ліки на контролі:</b>\n';
    shortMeds.forEach(function(m) {
      var qty  = parseFloat(m.qty) || 0;
      var dose = parseFloat(m.dosePerUse) || 1;
      var warn = qty <= 0
        ? ' ⛔ закінчились'
        : ' ⚠️ ~' + Math.floor(qty / dose) + ' доз';
      text += '• ' + m.name + warn + '\n';
    });
    text += '\n';
  }

  text += '/reminders | /next — ліки | /shop — покупки';

  sendTelegramMessage(chatId, text);
}

// ── Вечірня перевірка 20:00 ──────────────────────────────────────
function tgEveningCheck() {
  var token  = PropertiesService.getScriptProperties().getProperty('TG_BOT_TOKEN');
  var chatId = PropertiesService.getScriptProperties().getProperty('TG_CHAT_ID');
  if (!token || !chatId) return;

  var hasContent = false;
  var text = '🌙 <b>Вечірня перевірка:</b>\n\n';

  // Нестача ліків
  var meds      = getMedicines();
  var shortages = meds.filter(function(m) {
    return (parseFloat(m.qty) || 0) < (parseFloat(m.dosePerUse) || 1) * 2;
  });
  if (shortages.length) {
    hasContent = true;
    text += '⚠️ <b>Нестача ліків:</b>\n';
    shortages.forEach(function(m) {
      text += '• ' + m.name + ' — залишок: ' + m.qty + '\n';
    });
    text += '\n';
  }

  // Термінові покупки
  var shopRes = getShoppingList();
  var urgent  = (shopRes.items || []).filter(function(i) {
    return i.priority <= 2 && i.status !== 'куплено';
  });
  if (urgent.length) {
    hasContent = true;
    text += '🔴 <b>Термінові покупки:</b>\n';
    urgent.slice(0, 5).forEach(function(i) {
      var qty = i.qty && i.qty !== '1' ? ' ' + i.qty : '';
      text += '• ' + i.name + qty + '\n';
    });
    if (urgent.length > 5) text += '<i>...і ще ' + (urgent.length - 5) + '</i>\n';
    text += '\n';
  }

  if (!hasContent) return; // все добре — не турбуємо

  text += '/shop — список | /shortage — ліки';
  sendTelegramMessage(chatId, text);
}

function tgMedReminder() {
  var props  = PropertiesService.getScriptProperties();
  var token  = props.getProperty('TG_BOT_TOKEN');
  var chatId = props.getProperty('TG_CHAT_ID');
  if (!token || !chatId) return;

  var remindMin = parseInt(props.getProperty('TG_MED_REMIND_MIN')) || 30;
  var kyivStr   = Utilities.formatDate(new Date(), 'Europe/Kiev', 'HH:mm');
  var todayStr  = Utilities.formatDate(new Date(), 'Europe/Kiev', 'yyyy-MM-dd');
  var nowMin    = _timeToMin(kyivStr);

  var rxRes  = getPrescriptions();
  var active = (rxRes.items || []).filter(function(rx) {
    return rx.active && _isTodayActive(rx);
  });
  if (!active.length) return;

  var cache = CacheService.getScriptCache();

  active.forEach(function(rx) {
    (rx.times || []).forEach(function(t) {
      if (!t.time) return;
      var tMin = _timeToMin(t.time);
      var diff = tMin - nowMin;

      // Нагадування ЗА N хвилин
      if (diff >= remindMin - 7 && diff <= remindMin + 7) {
        var keyBefore = 'rxb_' + todayStr + '_' + rx.id + '_' + t.time;
        if (!cache.get(keyBefore)) {
          var text = '⏰ <b>Скоро приймати ліки</b>\n\n';
          text += '💊 <b>' + rx.medicineName + '</b> — ' + rx.dose + ' (' + rx.form + ')\n';
          text += '🕐 Прийом о <b>' + t.time + '</b> — через ' + diff + ' хв';
          if (t.note || rx.note) text += '\n📋 ' + (t.note || rx.note);
          sendTelegramMessage(chatId, text);
          cache.put(keyBefore, '1', 86400);
        }
      }

      // Нагадування В МОМЕНТ прийому (вікно ±7 хв від нуля)
      if (diff >= -7 && diff <= 7) {
        var keyNow = 'rxn_' + todayStr + '_' + rx.id + '_' + t.time;
        if (!cache.get(keyNow)) {
          var text2 = '🔔 <b>Час приймати ліки!</b>\n\n';
          text2 += '💊 <b>' + rx.medicineName + '</b> — ' + rx.dose + ' (' + rx.form + ')\n';
          text2 += '🕐 ' + t.time;
          if (t.note || rx.note) text2 += '\n📋 ' + (t.note || rx.note);
          sendTelegramMessage(chatId, text2);
          cache.put(keyNow, '1', 86400);
        }
      }
    });
  });
}

// ── Встановити тригери (запустити один раз вручну) ───────────────
function setupBotTriggers() {
  // Видаляємо старі щоб не дублювались
  ScriptApp.getProjectTriggers()
    .filter(function(t) {
      return t.getHandlerFunction() === 'tgDailyReminder' ||
             t.getHandlerFunction() === 'tgEveningCheck';
    })
    .forEach(function(t) { ScriptApp.deleteTrigger(t); });

  ScriptApp.newTrigger('tgDailyReminder')
    .timeBased().atHour(8).everyDays(1).inTimezone('Europe/Kiev').create();

  ScriptApp.newTrigger('tgEveningCheck')
    .timeBased().atHour(20).everyDays(1).inTimezone('Europe/Kiev').create();

  ScriptApp.newTrigger('tgMedReminder')
    .timeBased().everyMinutes(15).create();

  // Щоденна авто-синхронізація нагадувань о 07:30
  ScriptApp.getProjectTriggers()
    .filter(function(t) {
      return t.getHandlerFunction() === 'dailyAutoSync';
    })
    .forEach(function(t) { ScriptApp.deleteTrigger(t); });

  ScriptApp.newTrigger('dailyAutoSync')
    .timeBased().atHour(7).nearMinute(30)
    .everyDays(1).inTimezone('Europe/Kiev').create();

  Logger.log('✓ Тригери встановлено: 07:30, 08:00, 20:00 і кожні 15 хв');
}

function setupReminders(ss) {
  initSheet(ss, REM_SHEET, REM_HEADERS);
  Logger.log('✓ Reminders: аркуш готовий');
}// Щоденна авто-синхронізація (тригер 07:30)
function dailyAutoSync() {
  try { autoGenerateReminders(); } catch(e) {
    Logger.log('dailyAutoSync error: ' + e);
  }
}

function getTelegramPatches() {
  return [
    // { v: '3.X.0', desc: 'Telegram: ...', fn: function(ss) { ... } },
  ];
}



// ── Читання ───────────────────────────────────────────────────