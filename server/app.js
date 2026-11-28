'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { URL } = require('node:url');
const { db, hashPassword, verifyPassword, now } = require('./db');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const UPLOAD_DIR = path.join(PUBLIC_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

/* ------------------------------------------------------------------ */
/* 基础工具                                                            */
/* ------------------------------------------------------------------ */

function sendJSON(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function fail(res, status, message) {
  sendJSON(res, status, { error: message });
}

function readBody(req, limit = 20 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('请求体过大'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('请求体不是合法 JSON'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function str(value, max = 5000) {
  if (value === undefined || value === null) return '';
  return String(value).trim().slice(0, max);
}

/* ------------------------------------------------------------------ */
/* 路由表                                                              */
/* ------------------------------------------------------------------ */

const routes = [];
function route(method, pattern, handler, opts = {}) {
  const keys = [];
  const regex = new RegExp(
    '^' +
      pattern.replace(/\/:([a-zA-Z]+)/g, (_, key) => {
        keys.push(key);
        return '/([^/]+)';
      }) +
      '/?$'
  );
  routes.push({ method, regex, keys, handler, opts });
}

function matchRoute(method, pathname) {
  for (const r of routes) {
    if (r.method !== method) continue;
    const m = pathname.match(r.regex);
    if (!m) continue;
    const params = {};
    r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
    return { route: r, params };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* 认证                                                                */
/* ------------------------------------------------------------------ */

function currentUser(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.nickname, u.avatar, u.bio, u.role, u.created_at
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`
    )
    .get(token);
  if (!row) return null;
  return { ...row, id: Number(row.id) };
}

function requireUser(ctx) {
  if (!ctx.user) throw Object.assign(new Error('请先登录'), { status: 401 });
  return ctx.user;
}

function requireAdmin(ctx) {
  const user = requireUser(ctx);
  if (user.role !== 'admin') throw Object.assign(new Error('需要管理员权限'), { status: 403 });
  return user;
}

/* ------------------------------------------------------------------ */
/* 数据拼装                                                            */
/* ------------------------------------------------------------------ */

const RECIPE_SELECT = `
  SELECT r.id, r.author_id, r.title, r.description, r.cover, r.category, r.difficulty,
         r.minutes, r.servings, r.ingredients, r.steps, r.status, r.reject_reason,
         r.views, r.created_at, r.updated_at,
         u.nickname AS author_name, u.avatar AS author_avatar, u.username AS author_username,
         (SELECT COUNT(*) FROM likes l WHERE l.recipe_id = r.id) AS like_count,
         (SELECT COUNT(*) FROM favorites f WHERE f.recipe_id = r.id) AS fav_count,
         (SELECT COUNT(*) FROM comments c WHERE c.recipe_id = r.id) AS comment_count,
         (SELECT COUNT(*) FROM ratings rt WHERE rt.recipe_id = r.id) AS rate_count,
         (SELECT ROUND(AVG(score), 1) FROM ratings rt WHERE rt.recipe_id = r.id) AS avg_score
  FROM recipes r JOIN users u ON u.id = r.author_id
`;

function shapeRecipe(row, user) {
  if (!row) return null;
  const recipe = {
    ...row,
    id: Number(row.id),
    author_id: Number(row.author_id),
    like_count: Number(row.like_count || 0),
    fav_count: Number(row.fav_count || 0),
    comment_count: Number(row.comment_count || 0),
    rate_count: Number(row.rate_count || 0),
    avg_score: row.avg_score === null ? 0 : Number(row.avg_score),
    ingredients: safeParse(row.ingredients, []),
    steps: safeParse(row.steps, [])
  };
  if (user) {
    recipe.liked = !!db
      .prepare('SELECT 1 FROM likes WHERE user_id = ? AND recipe_id = ?')
      .get(user.id, recipe.id);
    recipe.favorited = !!db
      .prepare('SELECT 1 FROM favorites WHERE user_id = ? AND recipe_id = ?')
      .get(user.id, recipe.id);
    const mine = db.prepare('SELECT score FROM ratings WHERE user_id = ? AND recipe_id = ?').get(user.id, recipe.id);
    recipe.my_rating = mine ? Number(mine.score) : 0;
  }
  return recipe;
}

function safeParse(text, fallback) {
  try {
    const v = JSON.parse(text);
    return v === null || v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

/* ------------------------------------------------------------------ */
/* 认证接口                                                            */
/* ------------------------------------------------------------------ */

route('POST', '/api/auth/register', async (ctx) => {
  const { username, password, nickname } = ctx.body;
  const name = str(username, 30);
  const pass = String(password || '');
  const nick = str(nickname, 30) || name;
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(name)) throw Object.assign(new Error('用户名需为 3-20 位字母、数字或下划线'), { status: 400 });
  if (pass.length < 6) throw Object.assign(new Error('密码至少 6 位'), { status: 400 });
  const exists = db.prepare('SELECT 1 FROM users WHERE username = ?').get(name);
  if (exists) throw Object.assign(new Error('该用户名已被注册'), { status: 409 });
  const res = db
    .prepare('INSERT INTO users (username, password_hash, nickname, avatar, bio, role, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(name, hashPassword(pass), nick, pickAvatar(name), '', 'user', now());
  const id = Number(res.lastInsertRowid);
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)').run(token, id, now());
  sendJSON(ctx.res, 201, {
    token,
    user: { id, username: name, nickname: nick, avatar: pickAvatar(name), bio: '', role: 'user' }
  });
});

route('POST', '/api/auth/login', async (ctx) => {
  const name = str(ctx.body.username, 30);
  const pass = String(ctx.body.password || '');
  const row = db.prepare('SELECT * FROM users WHERE username = ?').get(name);
  if (!row || !verifyPassword(pass, row.password_hash)) {
    throw Object.assign(new Error('用户名或密码不正确'), { status: 401 });
  }
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)').run(token, row.id, now());
  sendJSON(ctx.res, 200, {
    token,
    user: {
      id: Number(row.id),
      username: row.username,
      nickname: row.nickname,
      avatar: row.avatar,
      bio: row.bio,
      role: row.role
    }
  });
});

route('POST', '/api/auth/logout', async (ctx) => {
  const header = ctx.req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  sendJSON(ctx.res, 200, { ok: true });
});

route('GET', '/api/auth/me', async (ctx) => {
  if (!ctx.user) return sendJSON(ctx.res, 200, { user: null });
  sendJSON(ctx.res, 200, { user: ctx.user });
});

/* ------------------------------------------------------------------ */
/* 菜谱列表 / 详情                                                     */
/* ------------------------------------------------------------------ */

route('GET', '/api/recipes', async (ctx) => {
  const q = ctx.query;
  const page = Math.max(1, Number(q.get('page') || 1));
  const pageSize = Math.min(24, Math.max(1, Number(q.get('pageSize') || 8)));
  const category = str(q.get('category'), 20);
  const keyword = str(q.get('q'), 50);
  const author = Number(q.get('author') || 0);
  const sort = q.get('sort') || 'latest';
  const status = q.get('status') || 'approved';

  const where = [];
  const params = [];
  if (status === 'approved' || !ctx.user || ctx.user.role !== 'admin') {
    where.push("r.status = 'approved'");
  } else if (status !== 'all') {
    where.push('r.status = ?');
    params.push(status);
  }
  if (category && category !== '全部') {
    where.push('r.category = ?');
    params.push(category);
  }
  if (keyword) {
    where.push('(r.title LIKE ? OR r.description LIKE ? OR r.ingredients LIKE ? OR r.category LIKE ?)');
    const like = `%${keyword}%`;
    params.push(like, like, like, like);
  }
  if (author) {
    where.push('r.author_id = ?');
    params.push(author);
  }
  const whereSQL = where.length ? ' WHERE ' + where.join(' AND ') : '';

  let orderSQL = 'ORDER BY r.created_at DESC, r.id DESC';
  if (sort === 'hot') orderSQL = 'ORDER BY like_count DESC, r.views DESC, r.id DESC';
  if (sort === 'rating') orderSQL = 'ORDER BY avg_score DESC, rate_count DESC, r.id DESC';
  if (sort === 'views') orderSQL = 'ORDER BY r.views DESC, r.id DESC';

  const total = Number(db.prepare(`SELECT COUNT(*) AS c FROM recipes r ${whereSQL}`).get(...params).c);
  const rows = db
    .prepare(`${RECIPE_SELECT} ${whereSQL} ${orderSQL} LIMIT ? OFFSET ?`)
    .all(...params, pageSize, (page - 1) * pageSize);

  sendJSON(ctx.res, 200, {
    items: rows.map((r) => shapeRecipe(r, ctx.user)),
    total,
    page,
    pageSize,
    hasMore: page * pageSize < total
  });
});

route('GET', '/api/recipes/:id', async (ctx) => {
  const id = Number(ctx.params.id);
  const row = db.prepare(`${RECIPE_SELECT} WHERE r.id = ?`).get(id);
  if (!row) throw Object.assign(new Error('菜谱不存在'), { status: 404 });
  const isOwner = ctx.user && Number(row.author_id) === ctx.user.id;
  if (row.status !== 'approved' && !isOwner && !(ctx.user && ctx.user.role === 'admin')) {
    throw Object.assign(new Error('该菜谱正在审核中'), { status: 403 });
  }
  db.prepare('UPDATE recipes SET views = views + 1 WHERE id = ?').run(id);
  row.views = Number(row.views) + 1;
  const recipe = shapeRecipe(row, ctx.user);

  const author = db
    .prepare(
      `SELECT u.id, u.username, u.nickname, u.avatar, u.bio,
         (SELECT COUNT(*) FROM recipes WHERE author_id = u.id AND status='approved') AS recipe_count,
         (SELECT COUNT(*) FROM follows WHERE following_id = u.id) AS follower_count
       FROM users u WHERE u.id = ?`
    )
    .get(row.author_id);
  author.id = Number(author.id);
  author.recipe_count = Number(author.recipe_count || 0);
  author.follower_count = Number(author.follower_count || 0);
  author.following = ctx.user
    ? !!db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?').get(ctx.user.id, author.id)
    : false;

  const related = db
    .prepare(
      `SELECT r.id, r.title, r.cover, r.avg_score FROM (${RECIPE_SELECT} WHERE r.status='approved' AND r.category = ? AND r.id != ? ORDER BY like_count DESC LIMIT 4) r`
    )
    .all(recipe.category, id);

  sendJSON(ctx.res, 200, { recipe, author, related: related.map((r) => ({ ...r, id: Number(r.id) })) });
});

route('POST', '/api/recipes', async (ctx) => {
  const user = requireUser(ctx);
  const data = validateRecipe(ctx.body);
  const stamp = now();
  const status = user.role === 'admin' ? 'approved' : 'pending';
  const res = db
    .prepare(
      `INSERT INTO recipes (author_id,title,description,cover,category,difficulty,minutes,servings,ingredients,steps,status,views,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,0,?,?)`
    )
    .run(
      user.id,
      data.title,
      data.description,
      data.cover,
      data.category,
      data.difficulty,
      data.minutes,
      data.servings,
      JSON.stringify(data.ingredients),
      JSON.stringify(data.steps),
      status,
      stamp,
      stamp
    );
  sendJSON(ctx.res, 201, { id: Number(res.lastInsertRowid), status });
});

route('PUT', '/api/recipes/:id', async (ctx) => {
  const user = requireUser(ctx);
  const id = Number(ctx.params.id);
  const row = db.prepare('SELECT author_id, status FROM recipes WHERE id = ?').get(id);
  if (!row) throw Object.assign(new Error('菜谱不存在'), { status: 404 });
  if (Number(row.author_id) !== user.id && user.role !== 'admin') {
    throw Object.assign(new Error('只能编辑自己的菜谱'), { status: 403 });
  }
  const data = validateRecipe(ctx.body);
  const status = user.role === 'admin' ? 'approved' : 'pending';
  db.prepare(
    `UPDATE recipes SET title=?, description=?, cover=?, category=?, difficulty=?, minutes=?, servings=?,
     ingredients=?, steps=?, status=?, reject_reason='', updated_at=? WHERE id=?`
  ).run(
    data.title,
    data.description,
    data.cover,
    data.category,
    data.difficulty,
    data.minutes,
    data.servings,
    JSON.stringify(data.ingredients),
    JSON.stringify(data.steps),
    status,
    now(),
    id
  );
  sendJSON(ctx.res, 200, { ok: true, status });
});

route('DELETE', '/api/recipes/:id', async (ctx) => {
  const user = requireUser(ctx);
  const id = Number(ctx.params.id);
  const row = db.prepare('SELECT author_id FROM recipes WHERE id = ?').get(id);
  if (!row) throw Object.assign(new Error('菜谱不存在'), { status: 404 });
  if (Number(row.author_id) !== user.id && user.role !== 'admin') {
    throw Object.assign(new Error('只能删除自己的菜谱'), { status: 403 });
  }
  db.prepare('DELETE FROM recipes WHERE id = ?').run(id);
  sendJSON(ctx.res, 200, { ok: true });
});

function validateRecipe(body) {
  const title = str(body.title, 60);
  if (title.length < 2) throw Object.assign(new Error('请填写菜谱标题（至少 2 个字）'), { status: 400 });
  const ingredients = (Array.isArray(body.ingredients) ? body.ingredients : [])
    .map((it) => ({ name: str(it && it.name, 40), amount: str(it && it.amount, 40) }))
    .filter((it) => it.name);
  if (!ingredients.length) throw Object.assign(new Error('至少填写一种食材'), { status: 400 });
  const steps = (Array.isArray(body.steps) ? body.steps : [])
    .map((it) => ({ text: str(it && it.text, 1000), image: str(it && it.image, 300) }))
    .filter((it) => it.text);
  if (!steps.length) throw Object.assign(new Error('至少填写一个步骤'), { status: 400 });
  return {
    title,
    description: str(body.description, 500),
    cover: str(body.cover, 300) || steps[0].image || '/img/cover-1.svg',
    category: str(body.category, 20) || '家常菜',
    difficulty: ['简单', '中等', '困难'].includes(body.difficulty) ? body.difficulty : '简单',
    minutes: Math.min(1440, Math.max(1, Number(body.minutes) || 30)),
    servings: Math.min(50, Math.max(1, Number(body.servings) || 2)),
    ingredients,
    steps
  };
}

/* ------------------------------------------------------------------ */
/* 点赞 / 收藏 / 评分                                                  */
/* ------------------------------------------------------------------ */

function setAction(table, ctx, active) {
  const user = requireUser(ctx);
  const id = Number(ctx.params.id);
  if (!db.prepare('SELECT 1 FROM recipes WHERE id = ?').get(id)) {
    throw Object.assign(new Error('菜谱不存在'), { status: 404 });
  }
  if (active) {
    db.prepare(`INSERT OR IGNORE INTO ${table} (user_id, recipe_id, created_at) VALUES (?,?,?)`).run(
      user.id,
      id,
      now()
    );
  } else {
    db.prepare(`DELETE FROM ${table} WHERE user_id = ? AND recipe_id = ?`).run(user.id, id);
  }
  const count = Number(db.prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE recipe_id = ?`).get(id).c);
  sendJSON(ctx.res, 200, { active, count });
}

route('POST', '/api/recipes/:id/like', (ctx) => setAction('likes', ctx, true));
route('DELETE', '/api/recipes/:id/like', (ctx) => setAction('likes', ctx, false));
route('POST', '/api/recipes/:id/favorite', (ctx) => setAction('favorites', ctx, true));
route('DELETE', '/api/recipes/:id/favorite', (ctx) => setAction('favorites', ctx, false));

route('POST', '/api/recipes/:id/rate', async (ctx) => {
  const user = requireUser(ctx);
  const id = Number(ctx.params.id);
  const score = Number(ctx.body.score);
  if (!Number.isInteger(score) || score < 1 || score > 5) {
    throw Object.assign(new Error('评分需为 1-5 的整数'), { status: 400 });
  }
  if (!db.prepare('SELECT 1 FROM recipes WHERE id = ?').get(id)) {
    throw Object.assign(new Error('菜谱不存在'), { status: 404 });
  }
  db.prepare(
    `INSERT INTO ratings (user_id, recipe_id, score, created_at) VALUES (?,?,?,?)
     ON CONFLICT(user_id, recipe_id) DO UPDATE SET score = excluded.score, created_at = excluded.created_at`
  ).run(user.id, id, score, now());
  const stat = db
    .prepare('SELECT ROUND(AVG(score),1) AS avg, COUNT(*) AS c FROM ratings WHERE recipe_id = ?')
    .get(id);
  sendJSON(ctx.res, 200, { myRating: score, avg: Number(stat.avg), count: Number(stat.c) });
});

/* ------------------------------------------------------------------ */
/* 评论                                                                */
/* ------------------------------------------------------------------ */

route('GET', '/api/recipes/:id/comments', async (ctx) => {
  const id = Number(ctx.params.id);
  const rows = db
    .prepare(
      `SELECT c.id, c.recipe_id, c.user_id, c.parent_id, c.content, c.created_at, c.updated_at,
              u.nickname, u.avatar, u.role
       FROM comments c JOIN users u ON u.id = c.user_id
       WHERE c.recipe_id = ? ORDER BY c.created_at ASC, c.id ASC`
    )
    .all(id);
  const me = ctx.user;
  const list = rows.map((r) => ({
    ...r,
    id: Number(r.id),
    user_id: Number(r.user_id),
    parent_id: r.parent_id === null ? null : Number(r.parent_id),
    mine: me ? Number(r.user_id) === me.id || me.role === 'admin' : false
  }));
  const map = new Map(list.map((c) => [c.id, { ...c, replies: [] }]));
  const roots = [];
  for (const c of map.values()) {
    if (c.parent_id && map.has(c.parent_id)) map.get(c.parent_id).replies.push(c);
    else roots.push(c);
  }
  sendJSON(ctx.res, 200, { comments: roots, total: list.length });
});

route('POST', '/api/recipes/:id/comments', async (ctx) => {
  const user = requireUser(ctx);
  const id = Number(ctx.params.id);
  const content = str(ctx.body.content, 1000);
  if (!content) throw Object.assign(new Error('评论内容不能为空'), { status: 400 });
  if (!db.prepare("SELECT 1 FROM recipes WHERE id = ? AND status = 'approved'").get(id)) {
    throw Object.assign(new Error('菜谱不可评论'), { status: 404 });
  }
  const parentId = ctx.body.parentId ? Number(ctx.body.parentId) : null;
  if (parentId) {
    const parent = db.prepare('SELECT recipe_id FROM comments WHERE id = ?').get(parentId);
    if (!parent || Number(parent.recipe_id) !== id) {
      throw Object.assign(new Error('回复的评论不存在'), { status: 400 });
    }
  }
  const stamp = now();
  const res = db
    .prepare('INSERT INTO comments (recipe_id, user_id, parent_id, content, created_at, updated_at) VALUES (?,?,?,?,?,?)')
    .run(id, user.id, parentId, content, stamp, stamp);
  const row = db
    .prepare(
      `SELECT c.*, u.nickname, u.avatar, u.role FROM comments c JOIN users u ON u.id=c.user_id WHERE c.id = ?`
    )
    .get(Number(res.lastInsertRowid));
  sendJSON(ctx.res, 201, {
    comment: {
      ...row,
      id: Number(row.id),
      recipe_id: Number(row.recipe_id),
      user_id: Number(row.user_id),
      parent_id: row.parent_id === null ? null : Number(row.parent_id),
      mine: true,
      replies: []
    }
  });
});

route('PUT', '/api/comments/:id', async (ctx) => {
  const user = requireUser(ctx);
  const id = Number(ctx.params.id);
  const row = db.prepare('SELECT user_id FROM comments WHERE id = ?').get(id);
  if (!row) throw Object.assign(new Error('评论不存在'), { status: 404 });
  if (Number(row.user_id) !== user.id && user.role !== 'admin') {
    throw Object.assign(new Error('只能编辑自己的评论'), { status: 403 });
  }
  const content = str(ctx.body.content, 1000);
  if (!content) throw Object.assign(new Error('评论内容不能为空'), { status: 400 });
  db.prepare('UPDATE comments SET content = ?, updated_at = ? WHERE id = ?').run(content, now(), id);
  sendJSON(ctx.res, 200, { ok: true, content });
});

route('DELETE', '/api/comments/:id', async (ctx) => {
  const user = requireUser(ctx);
  const id = Number(ctx.params.id);
  const row = db.prepare('SELECT user_id FROM comments WHERE id = ?').get(id);
  if (!row) throw Object.assign(new Error('评论不存在'), { status: 404 });
  if (Number(row.user_id) !== user.id && user.role !== 'admin') {
    throw Object.assign(new Error('只能删除自己的评论'), { status: 403 });
  }
  db.prepare('DELETE FROM comments WHERE id = ?').run(id);
  sendJSON(ctx.res, 200, { ok: true });
});

/* ------------------------------------------------------------------ */
/* 用户 / 关注                                                         */
/* ------------------------------------------------------------------ */

route('GET', '/api/users/:id', async (ctx) => {
  const id = Number(ctx.params.id);
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.nickname, u.avatar, u.bio, u.role, u.created_at,
        (SELECT COUNT(*) FROM recipes WHERE author_id = u.id AND status='approved') AS recipe_count,
        (SELECT COUNT(*) FROM follows WHERE following_id = u.id) AS follower_count,
        (SELECT COUNT(*) FROM follows WHERE follower_id = u.id) AS following_count,
        (SELECT COUNT(*) FROM likes l JOIN recipes r ON r.id = l.recipe_id WHERE r.author_id = u.id) AS like_received
       FROM users u WHERE u.id = ?`
    )
    .get(id);
  if (!row) throw Object.assign(new Error('用户不存在'), { status: 404 });
  sendJSON(ctx.res, 200, {
    user: {
      ...row,
      id: Number(row.id),
      recipe_count: Number(row.recipe_count || 0),
      follower_count: Number(row.follower_count || 0),
      following_count: Number(row.following_count || 0),
      like_received: Number(row.like_received || 0),
      is_self: ctx.user ? ctx.user.id === id : false,
      is_following: ctx.user
        ? !!db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?').get(ctx.user.id, id)
        : false
    }
  });
});

route('GET', '/api/users/:id/recipes', async (ctx) => {
  const id = Number(ctx.params.id);
  const me = ctx.user;
  const isSelf = me && me.id === id;
  const status = isSelf ? ctx.query.get('status') || 'all' : 'approved';
  const params = [id];
  let sql = `${RECIPE_SELECT} WHERE r.author_id = ?`;
  if (status !== 'all') {
    sql += ' AND r.status = ?';
    params.push(status);
  }
  sql += ' ORDER BY r.created_at DESC';
  const rows = db.prepare(sql).all(...params);
  sendJSON(ctx.res, 200, { items: rows.map((r) => shapeRecipe(r, me)) });
});

route('GET', '/api/users/:id/favorites', async (ctx) => {
  const id = Number(ctx.params.id);
  const rows = db
    .prepare(
      `${RECIPE_SELECT} JOIN favorites f ON f.recipe_id = r.id AND f.user_id = ? WHERE r.status='approved' ORDER BY f.created_at DESC`
    )
    .all(id);
  sendJSON(ctx.res, 200, { items: rows.map((r) => shapeRecipe(r, ctx.user)) });
});

route('POST', '/api/users/:id/follow', async (ctx) => {
  const user = requireUser(ctx);
  const id = Number(ctx.params.id);
  if (id === user.id) throw Object.assign(new Error('不能关注自己'), { status: 400 });
  if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(id)) {
    throw Object.assign(new Error('用户不存在'), { status: 404 });
  }
  db.prepare('INSERT OR IGNORE INTO follows (follower_id, following_id, created_at) VALUES (?,?,?)').run(
    user.id,
    id,
    now()
  );
  sendJSON(ctx.res, 200, {
    following: true,
    follower_count: Number(db.prepare('SELECT COUNT(*) AS c FROM follows WHERE following_id = ?').get(id).c)
  });
});

route('DELETE', '/api/users/:id/follow', async (ctx) => {
  const user = requireUser(ctx);
  const id = Number(ctx.params.id);
  db.prepare('DELETE FROM follows WHERE follower_id = ? AND following_id = ?').run(user.id, id);
  sendJSON(ctx.res, 200, {
    following: false,
    follower_count: Number(db.prepare('SELECT COUNT(*) AS c FROM follows WHERE following_id = ?').get(id).c)
  });
});

route('GET', '/api/users/:id/following', async (ctx) => {
  const id = Number(ctx.params.id);
  const rows = db
    .prepare(
      `SELECT u.id, u.nickname, u.avatar, u.bio FROM follows f JOIN users u ON u.id = f.following_id
       WHERE f.follower_id = ? ORDER BY f.created_at DESC`
    )
    .all(id);
  sendJSON(ctx.res, 200, { items: rows.map((r) => ({ ...r, id: Number(r.id) })) });
});

route('GET', '/api/users/:id/followers', async (ctx) => {
  const id = Number(ctx.params.id);
  const rows = db
    .prepare(
      `SELECT u.id, u.nickname, u.avatar, u.bio FROM follows f JOIN users u ON u.id = f.follower_id
       WHERE f.following_id = ? ORDER BY f.created_at DESC`
    )
    .all(id);
  sendJSON(ctx.res, 200, { items: rows.map((r) => ({ ...r, id: Number(r.id) })) });
});

route('PUT', '/api/users/me', async (ctx) => {
  const user = requireUser(ctx);
  const nickname = str(ctx.body.nickname, 30) || user.nickname;
  const bio = str(ctx.body.bio, 200);
  const avatar = str(ctx.body.avatar, 300) || user.avatar;
  db.prepare('UPDATE users SET nickname = ?, bio = ?, avatar = ? WHERE id = ?').run(nickname, bio, avatar, user.id);
  sendJSON(ctx.res, 200, { user: { ...user, nickname, bio, avatar } });
});

/* ------------------------------------------------------------------ */
/* 排行榜 / 推荐位 / 分类                                              */
/* ------------------------------------------------------------------ */

route('GET', '/api/ranking', async (ctx) => {
  const type = ctx.query.get('type') || 'rating';
  const limit = Math.min(50, Math.max(1, Number(ctx.query.get('limit') || 10)));
  let order = 'avg_score DESC, rate_count DESC';
  if (type === 'likes') order = 'like_count DESC, views DESC';
  if (type === 'favorites') order = 'fav_count DESC, like_count DESC';
  const rows = db
    .prepare(`${RECIPE_SELECT} WHERE r.status = 'approved' ORDER BY ${order} LIMIT ?`)
    .all(limit);
  sendJSON(ctx.res, 200, {
    type,
    items: rows.map((r, i) => ({ ...shapeRecipe(r, ctx.user), rank: i + 1 }))
  });
});

route('GET', '/api/recommend', async (ctx) => {
  const rows = db
    .prepare(
      `${RECIPE_SELECT} WHERE r.status = 'approved' ORDER BY like_count DESC, avg_score DESC LIMIT 4`
    )
    .all();
  sendJSON(ctx.res, 200, { items: rows.map((r) => shapeRecipe(r, ctx.user)) });
});

route('GET', '/api/categories', async (ctx) => {
  const rows = db
    .prepare(
      `SELECT category AS name, COUNT(*) AS count FROM recipes WHERE status='approved' GROUP BY category ORDER BY count DESC`
    )
    .all();
  sendJSON(ctx.res, 200, { items: rows.map((r) => ({ name: r.name, count: Number(r.count) })) });
});

/* ------------------------------------------------------------------ */
/* 后台审核                                                            */
/* ------------------------------------------------------------------ */

route('GET', '/api/admin/stats', async (ctx) => {
  requireAdmin(ctx);
  const one = (sql, ...p) => Number(db.prepare(sql).get(...p).c);
  sendJSON(ctx.res, 200, {
    users: one('SELECT COUNT(*) AS c FROM users'),
    recipes: one('SELECT COUNT(*) AS c FROM recipes'),
    pending: one("SELECT COUNT(*) AS c FROM recipes WHERE status='pending'"),
    approved: one("SELECT COUNT(*) AS c FROM recipes WHERE status='approved'"),
    rejected: one("SELECT COUNT(*) AS c FROM recipes WHERE status='rejected'"),
    comments: one('SELECT COUNT(*) AS c FROM comments'),
    likes: one('SELECT COUNT(*) AS c FROM likes')
  });
});

route('GET', '/api/admin/recipes', async (ctx) => {
  requireAdmin(ctx);
  const status = ctx.query.get('status') || 'pending';
  const keyword = str(ctx.query.get('q'), 50);
  const params = [];
  let sql = `${RECIPE_SELECT} WHERE 1=1`;
  if (status !== 'all') {
    sql += ' AND r.status = ?';
    params.push(status);
  }
  if (keyword) {
    sql += ' AND r.title LIKE ?';
    params.push(`%${keyword}%`);
  }
  sql += ' ORDER BY r.created_at DESC';
  const rows = db.prepare(sql).all(...params);
  sendJSON(ctx.res, 200, { items: rows.map((r) => shapeRecipe(r, ctx.user)) });
});

route('POST', '/api/admin/recipes/:id/review', async (ctx) => {
  requireAdmin(ctx);
  const id = Number(ctx.params.id);
  const action = ctx.body.action;
  if (!['approve', 'reject'].includes(action)) {
    throw Object.assign(new Error('action 只能是 approve 或 reject'), { status: 400 });
  }
  const status = action === 'approve' ? 'approved' : 'rejected';
  const reason = action === 'reject' ? str(ctx.body.reason, 200) || '内容不符合社区规范' : '';
  const res = db
    .prepare('UPDATE recipes SET status = ?, reject_reason = ?, updated_at = ? WHERE id = ?')
    .run(status, reason, now(), id);
  if (!res.changes) throw Object.assign(new Error('菜谱不存在'), { status: 404 });
  sendJSON(ctx.res, 200, { ok: true, status });
});

/* ------------------------------------------------------------------ */
/* 图片上传（base64 落盘）                                             */
/* ------------------------------------------------------------------ */

route('POST', '/api/upload', async (ctx) => {
  requireUser(ctx);
  const dataUrl = String(ctx.body.dataUrl || '');
  const m = dataUrl.match(/^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw Object.assign(new Error('仅支持 png / jpg / webp / gif 图片'), { status: 400 });
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 6 * 1024 * 1024) throw Object.assign(new Error('图片不能超过 6MB'), { status: 413 });
  const name = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
  sendJSON(ctx.res, 201, { url: `/uploads/${name}` });
});

/* ------------------------------------------------------------------ */
/* 静态文件                                                            */
/* ------------------------------------------------------------------ */

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const filePath = path.join(PUBLIC_DIR, rel);
  const normalized = path.normalize(filePath);
  if (!normalized.startsWith(path.normalize(PUBLIC_DIR))) {
    return fail(res, 403, '禁止访问');
  }
  fs.stat(normalized, (err, stat) => {
    if (err || !stat.isFile()) {
      if (!path.extname(normalized)) {
        const alt = normalized + '.html';
        if (fs.existsSync(alt)) return streamFile(req, res, alt);
      }
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end('<h1>404</h1><p>页面不存在，<a href="/">返回首页</a></p>');
    }
    streamFile(req, res, normalized, stat);
  });
}

function streamFile(req, res, filePath, stat) {
  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const size = stat ? stat.size : fs.statSync(filePath).size;
  const headers = {
    'Content-Type': type,
    'Content-Length': size,
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600'
  };
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(filePath).pipe(res);
}

/* ------------------------------------------------------------------ */
/* 服务器                                                              */
/* ------------------------------------------------------------------ */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  if (!pathname.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, '方法不允许');
    return serveStatic(req, res, pathname);
  }

  const hit = matchRoute(req.method, pathname);
  if (!hit) return fail(res, 404, '接口不存在');

  const ctx = {
    req,
    res,
    params: hit.params,
    query: url.searchParams,
    body: {},
    user: currentUser(req)
  };

  try {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      ctx.body = await readBody(req);
    }
    await hit.route.handler(ctx);
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error('[500]', req.method, pathname, err);
    if (!res.headersSent) fail(res, status, err.message || '服务器内部错误');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\n  美食菜谱分享社区 已启动`);
  console.log(`  本机访问:  http://localhost:${PORT}`);
  console.log(`  管理员账号: admin / admin123`);
  console.log(`  普通账号:   xiaoyu / 123456\n`);
});

process.on('SIGINT', () => {
  console.log('\n正在关闭服务...');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500);
});

function pickAvatar(seed) {
  const list = ['🍜', '🍳', '🥘', '🍰', '🥗', '🍲', '🍱', '🧑‍🍳'];
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return list[h % list.length];
}
