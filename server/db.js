'use strict';

const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DATA_DIR = path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'app.db'));
// 课设单机场景不需要 WAL，使用默认回滚日志，交付时只有一个 db 文件
db.exec('PRAGMA journal_mode = DELETE');
db.exec('PRAGMA foreign_keys = ON');

/* ---------------- 建表 ---------------- */
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  nickname      TEXT NOT NULL,
  avatar        TEXT DEFAULT '',
  bio           TEXT DEFAULT '',
  role          TEXT NOT NULL DEFAULT 'user',
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recipes (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  author_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  description  TEXT DEFAULT '',
  cover        TEXT DEFAULT '',
  category     TEXT DEFAULT '家常菜',
  difficulty   TEXT DEFAULT '简单',
  minutes      INTEGER DEFAULT 30,
  servings     INTEGER DEFAULT 2,
  ingredients  TEXT NOT NULL DEFAULT '[]',
  steps        TEXT NOT NULL DEFAULT '[]',
  status       TEXT NOT NULL DEFAULT 'pending',
  reject_reason TEXT DEFAULT '',
  views        INTEGER DEFAULT 0,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS likes (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipe_id  INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, recipe_id)
);

CREATE TABLE IF NOT EXISTS favorites (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipe_id  INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, recipe_id)
);

CREATE TABLE IF NOT EXISTS ratings (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipe_id  INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  score      INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, recipe_id)
);

CREATE TABLE IF NOT EXISTS comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  recipe_id  INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id  INTEGER REFERENCES comments(id) ON DELETE CASCADE,
  content    TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS follows (
  follower_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  following_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   TEXT NOT NULL,
  PRIMARY KEY (follower_id, following_id)
);

CREATE INDEX IF NOT EXISTS idx_recipes_status  ON recipes(status);
CREATE INDEX IF NOT EXISTS idx_recipes_author  ON recipes(author_id);
CREATE INDEX IF NOT EXISTS idx_comments_recipe ON comments(recipe_id);
`);

/* ---------------- 工具函数 ---------------- */
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const mine = crypto.scryptSync(password, salt, 32);
  const theirs = Buffer.from(hash, 'hex');
  return mine.length === theirs.length && crypto.timingSafeEqual(mine, theirs);
}

function now() {
  return new Date().toISOString();
}

/* ---------------- 种子数据 ---------------- */
function seed() {
  const { c } = db.prepare('SELECT COUNT(*) AS c FROM users').get();
  if (c > 0) return;

  const insertUser = db.prepare(
    'INSERT INTO users (username, password_hash, nickname, avatar, bio, role, created_at) VALUES (?,?,?,?,?,?,?)'
  );
  const users = [
    ['admin', 'admin123', '审核员小食', '🍳', '社区内容管理员，负责菜谱审核与推荐位运营。', 'admin'],
    ['xiaoyu', '123456', '小鱼干爱做饭', '🐟', '三年租房党，一口电磁炉喂饱自己。擅长 15 分钟快手菜。', 'user'],
    ['chenchu', '123456', '陈大厨', '👨‍🍳', '川菜馆后厨八年，现在在家复刻江湖菜。', 'user'],
    ['sugar', '123456', '甜度超标', '🍰', '烘焙爱好者，甜品配方全部来自失败一百次之后的总结。', 'user'],
    ['green', '123456', '轻食阿绿', '🥗', '健身餐博主，追求少油少盐但绝不好吃这件事上不妥协。', 'user'],
    ['noodle', '123456', '面面俱到', '🍜', '北方人，主食爱好者，一锅煲仔饭能讲半小时。', 'user']
  ];
  for (const [u, p, n, a, b, r] of users) {
    insertUser.run(u, hashPassword(p), n, a, b, r, now());
  }

  const authorIds = {};
  for (const row of db.prepare('SELECT id, username FROM users').all()) {
    authorIds[row.username] = Number(row.id);
  }

  const recipes = [
    {
      author: 'xiaoyu',
      title: '番茄炒蛋：把家常菜炒出饭店味',
      category: '家常菜',
      difficulty: '简单',
      minutes: 15,
      servings: 2,
      description: '番茄炒蛋人人会做，但要做到蛋嫩、汁浓、酸甜平衡，关键在三个细节：蛋液加温水、番茄分两次下锅、糖比盐早放。',
      cover: 1,
      ingredients: [
        ['番茄', '2 个（约 400g）'],
        ['鸡蛋', '3 个'],
        ['小葱', '1 根'],
        ['白糖', '1 小勺'],
        ['盐', '2g'],
        ['食用油', '2 汤匙'],
        ['温水', '1 汤匙']
      ],
      steps: [
        '番茄顶部划十字，开水烫 30 秒后去皮，切成滚刀块。去皮这一步别省，口感差别很大。',
        '鸡蛋打散，加一汤匙温水和一小撮盐，搅到蛋液表面出现细密泡沫。',
        '热锅凉油，油温六成热倒入蛋液，等边缘凝固后用铲子从外往内推，蛋液七成凝固就盛出。',
        '锅里补一点油，下一半番茄中火炒出红汁，再下另一半翻炒半分钟，加糖和盐。',
        '倒回鸡蛋，快速翻匀让蛋块裹上汤汁，撒葱花出锅。全程不超过一分钟。'
      ]
    },
    {
      author: 'chenchu',
      title: '麻婆豆腐：麻辣烫香酥嫩，一步都不能少',
      category: '川菜',
      difficulty: '中等',
      minutes: 25,
      servings: 3,
      description: '麻婆豆腐的八个字标准是"麻、辣、烫、香、酥、嫩、鲜、活"。牛肉臊子要煸酥，豆腐要焯水定型，勾芡分三次。',
      cover: 2,
      ingredients: [
        ['嫩豆腐', '400g'],
        ['牛肉末', '80g'],
        ['郫县豆瓣酱', '1.5 汤匙'],
        ['豆豉', '1 小勺'],
        ['花椒粉', '1 小勺'],
        ['蒜末', '2 瓣'],
        ['姜末', '1 小勺'],
        ['青蒜苗', '2 根'],
        ['水淀粉', '3 汤匙'],
        ['高汤或清水', '200ml']
      ],
      steps: [
        '豆腐切 2cm 方块，放入加了盐的温水中浸泡 5 分钟，去豆腥并让豆腐更紧实。',
        '锅中少油，下牛肉末中火煸炒至水分收干、颜色深褐发酥，盛出备用。',
        '下豆瓣酱和豆豉小火炒出红油，加姜蒜末炒香，倒入高汤煮开。',
        '轻轻推入豆腐，加牛肉末，中小火烧 3 分钟。不要用铲子翻，晃锅即可。',
        '分三次淋入水淀粉，每次晃匀收汁再加下一次，这是"活"的关键。',
        '出锅撒花椒粉和青蒜苗，趁烫上桌。'
      ]
    },
    {
      author: 'chenchu',
      title: '可乐鸡翅：零失败的甜咸平衡',
      category: '家常菜',
      difficulty: '简单',
      minutes: 30,
      servings: 2,
      description: '可乐鸡翅的难点不在做法，而在收汁。糖分高的可乐很容易糊锅，最后五分钟要守着锅。',
      cover: 3,
      ingredients: [
        ['鸡中翅', '500g'],
        ['可乐', '330ml'],
        ['生抽', '2 汤匙'],
        ['老抽', '半汤匙'],
        ['姜片', '4 片'],
        ['料酒', '1 汤匙'],
        ['白芝麻', '少许']
      ],
      steps: [
        '鸡翅两面各划两刀，冷水下锅加姜片和料酒，煮开撇去浮沫后捞出擦干。',
        '平底锅少油，鸡翅皮朝下小火煎到金黄，逼出鸡皮里的油。',
        '加姜片、生抽、老抽翻匀，倒入可乐没过鸡翅的三分之二。',
        '大火煮开转中小火 15 分钟，然后开盖大火收汁，不断翻动让每只鸡翅裹上糖色。',
        '汁水浓稠发亮时关火，撒白芝麻。'
      ]
    },
    {
      author: 'sugar',
      title: '提拉米苏：不用烤箱的意式经典',
      category: '甜品',
      difficulty: '中等',
      minutes: 40,
      servings: 6,
      description: '正宗提拉米苏不含淡奶油，靠马斯卡彭和蛋黄霜支撑结构。咖啡液要放凉再蘸手指饼干，否则饼干会散。',
      cover: 4,
      ingredients: [
        ['马斯卡彭芝士', '250g'],
        ['蛋黄', '3 个'],
        ['细砂糖', '60g'],
        ['手指饼干', '1 包（约 200g）'],
        ['浓缩咖啡', '150ml'],
        ['朗姆酒', '1 汤匙'],
        ['可可粉', '适量']
      ],
      steps: [
        '蛋黄加糖隔水加热打发，打到颜色发白、体积膨胀，离火放凉。',
        '马斯卡彭室温软化后压顺滑，分两次拌入蛋黄霜，动作要轻。',
        '浓缩咖啡加朗姆酒放凉，手指饼干两面快速蘸一下，铺满容器底部。',
        '抹一层芝士糊，再铺一层饼干，重复到容器八分满，表面抹平。',
        '冷藏至少 4 小时，食用前筛可可粉。'
      ]
    },
    {
      author: 'green',
      title: '三文鱼牛油果沙拉：一份合格的轻食',
      category: '轻食',
      difficulty: '简单',
      minutes: 15,
      servings: 1,
      description: '轻食不是把草堆在一起。蛋白质、优质脂肪、碳水、酸味四样齐了，才吃得下去也扛得住饿。',
      cover: 5,
      ingredients: [
        ['三文鱼', '120g'],
        ['牛油果', '半个'],
        ['混合生菜', '80g'],
        ['小番茄', '6 个'],
        ['藜麦', '30g（干重）'],
        ['柠檬', '半个'],
        ['橄榄油', '1 汤匙'],
        ['黑胡椒', '适量']
      ],
      steps: [
        '藜麦冲洗后加水煮 12 分钟，看到白色小尾巴就熟了，沥干放凉。',
        '三文鱼用盐和黑胡椒腌 10 分钟，平底锅不放油，皮朝下煎 3 分钟，翻面 1 分钟。',
        '牛油果切片，小番茄对半切，生菜洗净甩干水分。',
        '柠檬汁、橄榄油、少许盐和黑胡椒调成油醋汁。',
        '所有材料摆盘，淋汁即可。'
      ]
    },
    {
      author: 'noodle',
      title: '香菇滑鸡煲仔饭：一锅到底的满足',
      category: '主食',
      difficulty: '中等',
      minutes: 45,
      servings: 2,
      description: '煲仔饭的锅巴是灵魂。米水比例 1:1.2，中小火听到噼啪声后转最小火，最后淋一圈油是起锅巴的关键。',
      cover: 6,
      ingredients: [
        ['丝苗米', '200g'],
        ['鸡腿肉', '250g'],
        ['干香菇', '6 朵'],
        ['腊肠', '1 根'],
        ['生抽', '2 汤匙'],
        ['蚝油', '1 汤匙'],
        ['淀粉', '1 小勺'],
        ['姜丝', '适量'],
        ['小葱', '2 根']
      ],
      steps: [
        '干香菇提前泡发，泡香菇的水留着。米洗净后浸泡 30 分钟。',
        '鸡腿肉切块，加生抽、蚝油、淀粉、姜丝和两勺香菇水抓匀，腌 20 分钟。',
        '砂锅底部刷油，倒入米和 1.2 倍的水，大火煮开转小火。',
        '水快收干、表面出现小孔时铺上腌好的鸡肉、香菇和腊肠片，盖盖小火焖 12 分钟。',
        '沿锅边淋一圈油，转中火 2 分钟起锅巴，关火焖 5 分钟。',
        '淋生抽，撒葱花，拌匀开吃。'
      ]
    },
    {
      author: 'chenchu',
      title: '蒜蓉粉丝蒸虾：蒸锅里的硬菜',
      category: '海鲜',
      difficulty: '简单',
      minutes: 25,
      servings: 3,
      description: '这道菜成败在蒜蓉。一半蒜末小火炸金黄，一半生蒜末最后拌进去，熟蒜的甜和生蒜的辛都在。',
      cover: 7,
      ingredients: [
        ['大虾', '10 只'],
        ['龙口粉丝', '1 把'],
        ['大蒜', '1 整头'],
        ['小米辣', '2 个'],
        ['生抽', '2 汤匙'],
        ['蚝油', '1 汤匙'],
        ['白糖', '半小勺'],
        ['食用油', '3 汤匙']
      ],
      steps: [
        '粉丝温水泡软，剪短铺在盘底。',
        '虾开背去虾线，保留尾部，摆在粉丝上。',
        '蒜切末，一半用三成热油炸到金黄，与另一半生蒜末混合。',
        '蒜蓉加生抽、蚝油、糖拌匀，铺在虾背上，撒小米辣。',
        '水开后上锅大火蒸 6 分钟，出锅淋一勺热油。'
      ]
    },
    {
      author: 'xiaoyu',
      title: '酸辣土豆丝：脆是唯一标准',
      category: '家常菜',
      difficulty: '简单',
      minutes: 15,
      servings: 2,
      description: '土豆丝发黏是因为淀粉没洗掉。切好之后清水淘洗三遍，再泡五分钟，炒出来才根根分明。',
      cover: 8,
      ingredients: [
        ['土豆', '2 个'],
        ['干辣椒', '4 个'],
        ['花椒', '10 粒'],
        ['白醋', '2 汤匙'],
        ['盐', '3g'],
        ['蒜末', '2 瓣'],
        ['青椒', '半个']
      ],
      steps: [
        '土豆去皮切细丝，越细越好，切好后清水淘洗三遍至水清。',
        '锅中烧水，水开下土豆丝焯 15 秒立刻捞出过凉水，这一步能让成品更脆。',
        '热锅冷油下花椒小火炸香后捞出，下干辣椒和蒜末。',
        '大火下土豆丝和青椒丝翻炒 30 秒，沿锅边淋白醋。',
        '加盐翻匀立刻出锅，全程不超过一分半。'
      ]
    },
    {
      author: 'sugar',
      title: '抹茶千层：二十层的耐心',
      category: '甜品',
      difficulty: '困难',
      minutes: 90,
      servings: 8,
      description: '千层蛋糕没有捷径，饼皮要薄、要均匀、要晾凉。面糊过筛两遍，静置半小时消泡，是饼皮不破的前提。',
      cover: 9,
      ingredients: [
        ['低筋面粉', '120g'],
        ['抹茶粉', '10g'],
        ['鸡蛋', '2 个'],
        ['牛奶', '400ml'],
        ['细砂糖', '40g'],
        ['黄油', '20g'],
        ['淡奶油', '400g'],
        ['糖粉', '35g']
      ],
      steps: [
        '低筋面粉和抹茶粉过筛，加鸡蛋、牛奶、糖和融化黄油搅成面糊，过筛两遍后静置 30 分钟。',
        '平底锅小火，舀一勺面糊迅速转匀，表面凝固即可出锅，不用翻面。',
        '饼皮晾凉，用慕斯圈裁掉不规则边缘。',
        '淡奶油加糖粉打发到八分发，能拉出小尖角。',
        '一层饼皮一层奶油，抹薄薄一层刮平，重复到用完。',
        '冷藏 4 小时后切块，刀用热水烫过再切，切面才干净。'
      ]
    },
    {
      author: 'green',
      title: '泰式冬阴功汤：酸辣鲜香的一碗',
      category: '汤羹',
      difficulty: '中等',
      minutes: 35,
      servings: 3,
      description: '冬阴功的酸来自青柠，辣来自小米辣，鲜来自虾头和香茅。椰奶最后放，煮久了会油水分离。',
      cover: 10,
      ingredients: [
        ['大虾', '8 只'],
        ['香茅', '2 根'],
        ['南姜', '4 片'],
        ['柠檬叶', '5 片'],
        ['小米辣', '4 个'],
        ['草菇', '100g'],
        ['冬阴功酱', '2 汤匙'],
        ['椰奶', '100ml'],
        ['青柠', '2 个']
      ],
      steps: [
        '虾去壳留头，虾头用油煸出红油，加 800ml 水煮 10 分钟成虾汤，捞出虾头。',
        '香茅拍扁切段，南姜切片，柠檬叶撕开，一起下汤煮 5 分钟。',
        '加冬阴功酱搅匀，下草菇煮 3 分钟。',
        '下虾仁煮到变色，倒入椰奶，小火加热但不要煮沸。',
        '关火后挤入青柠汁，加小米辣圈，尝味补盐。'
      ]
    },
    {
      author: 'noodle',
      title: '芝士焗意面：周末的碳水快乐',
      category: '西餐',
      difficulty: '简单',
      minutes: 35,
      servings: 2,
      description: '白酱自己熬比买现成的香得多。黄油面粉一比一，牛奶分三次加，每次搅到顺滑再加下一次。',
      cover: 11,
      ingredients: [
        ['意大利面', '200g'],
        ['鸡胸肉', '150g'],
        ['口蘑', '6 个'],
        ['黄油', '30g'],
        ['面粉', '30g'],
        ['牛奶', '400ml'],
        ['马苏里拉芝士', '150g'],
        ['黑胡椒', '适量']
      ],
      steps: [
        '意面煮到比包装时间少 2 分钟，捞出拌少许橄榄油。',
        '鸡胸切片煎熟，口蘑切片炒软。',
        '黄油融化加面粉小火炒 1 分钟，分三次加牛奶，每次搅到无颗粒。',
        '白酱里加盐和黑胡椒，拌入意面、鸡肉和蘑菇。',
        '装入烤盘，铺满马苏里拉，200 度烤 15 分钟至表面金黄。'
      ]
    },
    {
      author: 'sugar',
      title: '空气炸锅版葡式蛋挞',
      category: '甜品',
      difficulty: '简单',
      minutes: 30,
      servings: 6,
      description: '蛋挞液的黄金比例是奶:糖:蛋 = 100:25:50。空气炸锅比烤箱更容易烤出焦斑，前提是最后五分钟盯着。',
      cover: 12,
      ingredients: [
        ['蛋挞皮', '6 个'],
        ['牛奶', '100ml'],
        ['淡奶油', '100ml'],
        ['细砂糖', '25g'],
        ['蛋黄', '2 个'],
        ['炼乳', '1 小勺']
      ],
      steps: [
        '蛋挞皮提前 10 分钟从冷冻室取出室温回软。',
        '牛奶、淡奶油、糖小火加热到糖化，放凉。',
        '加入蛋黄和炼乳搅匀，过筛两遍。',
        '蛋挞液倒入挞皮七分满。',
        '空气炸锅 180 度预热 5 分钟，放入蛋挞烤 12 分钟，最后 3 分钟观察焦斑。'
      ]
    }
  ];

  const insertRecipe = db.prepare(`
    INSERT INTO recipes (author_id,title,description,cover,category,difficulty,minutes,servings,ingredients,steps,status,views,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `);

  const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();

  recipes.forEach((r, i) => {
    const ing = r.ingredients.map(([name, amount]) => ({ name, amount }));
    const steps = r.steps.map((text, idx) => ({
      text,
      image: `/img/step-${i + 1}-${idx + 1}.svg`
    }));
    insertRecipe.run(
      authorIds[r.author],
      r.title,
      r.description,
      `/img/cover-${r.cover}.svg`,
      r.category,
      r.difficulty,
      r.minutes,
      r.servings,
      JSON.stringify(ing),
      JSON.stringify(steps),
      'approved',
      200 + ((i * 137) % 1800),
      daysAgo(20 - i),
      daysAgo(20 - i)
    );
  });

  /* 一条待审核、一条被驳回，方便演示后台 */
  insertRecipe.run(
    authorIds.xiaoyu,
    '深夜食堂同款黄油拌饭',
    '一碗热米饭、一块黄油、几滴酱油，深夜的极简安慰。',
    '/img/cover-1.svg',
    '主食',
    '简单',
    5,
    1,
    JSON.stringify([{ name: '米饭', amount: '1 碗' }, { name: '黄油', amount: '10g' }, { name: '酱油', amount: '1 小勺' }]),
    JSON.stringify([{ text: '米饭趁热盛出，放上黄油。', image: '/img/step-1-1.svg' }, { text: '淋酱油，拌到黄油融化。', image: '/img/step-1-2.svg' }]),
    'pending',
    0,
    daysAgo(0),
    daysAgo(0)
  );
  insertRecipe.run(
    authorIds.chenchu,
    '祖传秘制万能辣椒油',
    '据说是从某位老师傅那里学来的配方，香而不燥。',
    '/img/cover-2.svg',
    '川菜',
    '中等',
    20,
    4,
    JSON.stringify([{ name: '辣椒面', amount: '100g' }, { name: '菜籽油', amount: '300ml' }]),
    JSON.stringify([{ text: '辣椒面装碗，分三次泼油。', image: '/img/step-2-1.svg' }]),
    'pending',
    0,
    daysAgo(1),
    daysAgo(1)
  );

  /* 点赞 / 收藏 / 评分 */
  const ids = db.prepare('SELECT id FROM recipes WHERE status = ?').all('approved').map((r) => Number(r.id));
  const uid = Object.values(authorIds);
  const insertLike = db.prepare('INSERT OR IGNORE INTO likes (user_id,recipe_id,created_at) VALUES (?,?,?)');
  const insertFav = db.prepare('INSERT OR IGNORE INTO favorites (user_id,recipe_id,created_at) VALUES (?,?,?)');
  const insertRate = db.prepare('INSERT OR IGNORE INTO ratings (user_id,recipe_id,score,created_at) VALUES (?,?,?,?)');

  ids.forEach((rid, i) => {
    // 用确定性的规则制造热度差异，保证排行榜有区分度
    uid.forEach((u, j) => {
      if ((i * 7 + j * 3) % 4 !== 0) insertLike.run(u, rid, daysAgo(10 - i));
      if ((i * 5 + j * 2) % 5 === 0) insertFav.run(u, rid, daysAgo(10 - i));
      if ((i + j) % 2 === 0) insertRate.run(u, rid, 3 + ((i + j) % 3), daysAgo(10 - i));
    });
  });

  /* 关注关系 */
  const insertFollow = db.prepare('INSERT OR IGNORE INTO follows (follower_id,following_id,created_at) VALUES (?,?,?)');
  insertFollow.run(authorIds.xiaoyu, authorIds.chenchu, daysAgo(15));
  insertFollow.run(authorIds.xiaoyu, authorIds.sugar, daysAgo(12));
  insertFollow.run(authorIds.green, authorIds.xiaoyu, daysAgo(9));
  insertFollow.run(authorIds.noodle, authorIds.chenchu, daysAgo(8));
  insertFollow.run(authorIds.sugar, authorIds.green, daysAgo(6));
  insertFollow.run(authorIds.chenchu, authorIds.xiaoyu, daysAgo(5));

  /* 评论 */
  const c1 = db.prepare('INSERT INTO comments (recipe_id,user_id,parent_id,content,created_at,updated_at) VALUES (?,?,?,?,?,?)');
  const r1 = ids[0];
  const r2 = ids[1];
  const first = c1.run(r1, authorIds.chenchu, null, '番茄去皮这个细节到位，很多人省了这步汤汁会发涩。', daysAgo(3), daysAgo(3));
  c1.run(r1, authorIds.xiaoyu, Number(first.lastInsertRowid), '对，去皮之后番茄更容易出沙。', daysAgo(3), daysAgo(3));
  c1.run(r1, authorIds.green, null, '按这个方子做了，糖确实要早放，酸甜平衡很多。', daysAgo(2), daysAgo(2));
  const f2 = c1.run(r2, authorIds.sugar, null, '牛肉末煸酥这步太关键了，之前一直软塌塌的。', daysAgo(2), daysAgo(2));
  c1.run(r2, authorIds.chenchu, Number(f2.lastInsertRowid), '煸到锅底没有水汽、肉末开始跳就对了。', daysAgo(1), daysAgo(1));
}

seed();

module.exports = { db, hashPassword, verifyPassword, now };
