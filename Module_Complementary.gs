// ══ MODULE: Complementary — Прикорм ═══════════════════════════
// Аркуші: Прикорм_продукти | Прикорм_лог
// ═════════════════════════════════════════════════════════════

const CF_PRODUCTS = 'Прикорм_продукти';
const CF_LOG      = 'Прикорм_лог';

function setupComplementary(ss) {
  const sh = initSheet(ss, CF_PRODUCTS, [
    'ID','Категорія','Емодзі','Назва','З_місяців','До_місяців',
    'Загальний_алерген','Нотатка'
  ]);
  if (sh.getLastRow() < 2) _fillDefaultCfFoods(sh);

  initSheet(ss, CF_LOG, [
    'Час','Дитина','ID_продукту','Назва','Статус','Нотатка'
  ]);
  Logger.log('✓ Complementary: аркуші готові');
}

function getCfData() {
  try {
    const ss = getSpreadsheet();
    const sh = ss.getSheetByName(CF_PRODUCTS);
    if (!sh || sh.getLastRow() < 2) return { foods:[], log:{} };

    const foods = sh.getRange(2,1,sh.getLastRow()-1,8).getValues()
      .filter(r => r[0])
      .map(r => ({
        id            : String(r[0]).trim(),
        category      : String(r[1]).trim(),
        emoji         : String(r[2]).trim(),
        name          : String(r[3]).trim(),
        ageFrom       : parseInt(r[4]) || 6,
        ageTo         : parseInt(r[5]) || 18,
        commonAllergen: String(r[6]).toLowerCase() === 'так',
        note          : String(r[7]).trim()
      }));

    // Читаємо лог — останній запис для кожного продукту
    const log = {};
    const logSh = ss.getSheetByName(CF_LOG);
    if (logSh && logSh.getLastRow() > 1) {
      logSh.getRange(2,1,logSh.getLastRow()-1,5).getValues()
        .filter(r => r[2])
        .forEach(r => {
          const id     = String(r[2]).trim();
          const status = String(r[4]).trim();
          if (status === 'reset') {
            delete log[id];
          } else {
            log[id] = status;
          }
        });
    }
    return { foods, log };
  } catch(e) {
    return { foods:[], log:{}, error:e.toString() };
  }
}

function saveCfStatus(data) {
  try {
    const ss  = getSpreadsheet();
    const sh  = initSheet(ss, CF_LOG,
      ['Час','Дитина','ID_продукту','Назва','Статус','Нотатка']);
    const foods = getCfData().foods;
    const food  = foods.find(f => f.id === data.foodId);
    sh.appendRow([
      kyivTime(data.timestamp),
      data.childName || '',
      data.foodId    || '',
      food ? food.name : '',
      data.status    || '',
      data.note      || ''
    ]);
    return { status:'ok' };
  } catch(e) { return { status:'error', message:e.toString() }; }
}

function addCfToSchedule(data) {
  try {
    return addDayBlock({
      id       : 'cf_' + data.foodId,
      emoji    : data.emoji || '🥣',
      name     : 'Прикорм: ' + data.name,
      time     : '',
      timerMin : 0,
      repeat   : 'once',
      childName: data.childName,
      timestamp: new Date().toISOString()
    });
  } catch(e) { return { status:'error', message:e.toString() }; }
}

// ── Патчі модуля (конвенція get{Name}Patches) ────────────────────
// Додавай сюди патчі що стосуються тільки цього модуля.
function getComplementaryPatches() {
  return [
    // patch_3_2_0 вже в PATCH_REGISTRY в Code.gs — тут не дублюємо
    // Наступний приклад: якщо додаси нову колонку 'Алергічна_реакція':
    // { v: '3.5.0', desc: 'Прикорм_лог: колонка Алергічна_реакція', fn: function(ss) {
    //   addColumnIfMissing(ss, 'Прикорм_лог', 'Алергічна_реакція');
    // }},
  ];
}

// ── Блоки для розпорядку (конвенція getDayConfig) ───────────────
function getComplementaryDayBlocks(ss) {
  // Блоки вже читаються через readDayBlocks з аркушу Розпорядок_дня
  // Повертаємо порожній масив щоб уникнути дублювання блоків в UI
  return [];
}

// ── Дефолтні продукти ─────────────────────────────────────────
function _fillDefaultCfFoods(sh) {
  const rows = [
    ['veg_zucchini', 'Овочі','🥒','Кабачок',       6,18,'ні', 'Перший прикорм'],
    ['veg_broccoli', 'Овочі','🥦','Броколі',        6,18,'ні', ''],
    ['veg_carrot',   'Овочі','🥕','Морква',         6,18,'ні', ''],
    ['veg_potato',   'Овочі','🥔','Картопля',       7,18,'ні', ''],
    ['veg_caulifl',  'Овочі','🌸','Цвітна капуста', 6,18,'ні', ''],
    ['veg_pumpkin',  'Овочі','🎃','Гарбуз',         6,18,'ні', ''],
    ['veg_pea',      'Овочі','🟢','Горошок зелений',7,18,'ні', 'Пюре протертий'],
    ['gr_rice',      'Каші', '🍚','Рисова каша',    6,18,'ні', 'Безглютенова'],
    ['gr_buckwheat', 'Каші', '🌾','Гречана каша',   6,18,'ні', 'Безглютенова'],
    ['gr_corn',      'Каші', '🌽','Кукурудзяна',    6,18,'ні', 'Безглютенова'],
    ['gr_oat',       'Каші', '🌿','Вівсяна каша',   8,18,'так','Глютен'],
    ['gr_wheat',     'Каші', '🌾','Пшенична каша',  8,18,'так','Глютен'],
    ['meat_turkey',  'М\'ясо','🦃','Індичка',       7,18,'ні', 'Гіпоалергенне'],
    ['meat_rabbit',  'М\'ясо','🐰','Кролик',        7,18,'ні', 'Гіпоалергенне'],
    ['meat_chicken', 'М\'ясо','🐔','Курка',         8,18,'ні', ''],
    ['meat_beef',    'М\'ясо','🐄','Телятина',      8,18,'ні', ''],
    ['fruit_apple',  'Фрукти','🍎','Яблуко',        6,18,'ні', 'Зелене — менше алергій'],
    ['fruit_pear',   'Фрукти','🍐','Груша',         6,18,'ні', ''],
    ['fruit_banana', 'Фрукти','🍌','Банан',         7,18,'ні', ''],
    ['fruit_prune',  'Фрукти','🫐','Чорнослив пюре',7,18,'ні', ''],
    ['dairy_yog',    'Молочне','🥛','Йогурт дитячий',8,18,'так','Молоко'],
    ['dairy_cot',    'Молочне','🧀','Сир кисломолочний',8,18,'так','Молоко'],
    ['egg_yolk',     'Яйця',  '🥚','Жовток',        7,18,'так','Яйця — алерген'],
    ['fish_hake',    'Риба',  '🐟','Хек',           9,18,'так','Риба — алерген'],
    ['fish_cod',     'Риба',  '🐠','Тріска',        9,18,'так','Риба — алерген'],
    ['oil_veg',      'Олії',  '🫙','Олія рослинна', 6,18,'ні', '½ ч.л. в пюре'],
    ['oil_but',      'Олії',  '🧈','Масло вершкове',7,18,'ні', 'З 7 міс — 3г на день']
  ];
  rows.forEach(r => sh.appendRow(r));
  Logger.log('✓ Прикорм: ' + rows.length + ' продуктів');
}