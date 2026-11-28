'use strict';

/* 端到端接口自测：node scripts/api-test.js（需要服务已在 3000 端口运行） */
const BASE = process.env.BASE || 'http://localhost:3000';

let pass = 0;
let fail = 0;
const failures = [];

async function req(path, options = {}) {
  const { method = 'GET', body, token } = options;
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  let data = null;
  try {
    data = await res.json();
  } catch {}
  return { status: res.status, data };
}

function check(name, cond, extra) {
  if (cond) {
    pass++;
    console.log('PASS  ' + name);
  } else {
    fail++;
    failures.push(name + (extra ? ' :: ' + JSON.stringify(extra) : ''));
    console.log('FAIL  ' + name + (extra ? ' :: ' + JSON.stringify(extra) : ''));
  }
}

(async () => {
  // 1. 分类
  const cats = await req('/api/categories');
  check('分类接口返回列表', cats.status === 200 && cats.data.items.length >= 6, cats.data);

  // 2. 列表分页
  const list = await req('/api/recipes?page=1&pageSize=8');
  check('列表分页 pageSize 生效', list.status === 200 && list.data.items.length === 8, list.data && list.data.items && list.data.items.length);
  check('列表 hasMore 为 true', list.data.hasMore === true);
  const list2 = await req('/api/recipes?page=2&pageSize=8');
  check('第二页有数据且不重复', list2.data.items.length > 0 && list2.data.items[0].id !== list.data.items[0].id);

  // 3. 搜索
  const search = await req('/api/recipes?q=' + encodeURIComponent('番茄'));
  check('搜索命中番茄相关菜谱', search.data.items.length >= 1);

  // 4. 分类筛选
  const byCat = await req('/api/recipes?category=' + encodeURIComponent('甜品'));
  check('分类筛选只返回甜品', byCat.data.items.every((r) => r.category === '甜品') && byCat.data.items.length > 0);

  // 5. 登录
  const login = await req('/api/auth/login', { method: 'POST', body: { username: 'admin', password: 'admin123' } });
  check('管理员登录成功', login.status === 200 && !!login.data.token, login.data);
  const adminToken = login.data.token;

  const login2 = await req('/api/auth/login', { method: 'POST', body: { username: 'xiaoyu', password: '123456' } });
  check('普通用户登录成功', login2.status === 200 && !!login2.data.token);
  const userToken = login2.data.token;

  const badLogin = await req('/api/auth/login', { method: 'POST', body: { username: 'xiaoyu', password: 'wrong' } });
  check('错误密码返回 401', badLogin.status === 401);

  // 6. 详情
  const rid = list.data.items[0].id;
  const detail = await req('/api/recipes/' + rid, { token: userToken });
  check('详情返回步骤与食材', detail.status === 200 && detail.data.recipe.steps.length > 0 && detail.data.recipe.ingredients.length > 0);
  check('详情包含作者与相关推荐', !!detail.data.author && Array.isArray(detail.data.related));

  // 7. 点赞 / 取消
  const like1 = await req(`/api/recipes/${rid}/like`, { method: 'POST', token: userToken });
  check('点赞返回 active=true', like1.status === 200 && like1.data.active === true, like1.data);
  const like2 = await req(`/api/recipes/${rid}/like`, { method: 'DELETE', token: userToken });
  check('取消点赞返回 active=false', like2.status === 200 && like2.data.active === false);

  // 8. 收藏（先确保未收藏，避免种子数据干扰）
  await req(`/api/recipes/${rid}/favorite`, { method: 'DELETE', token: userToken });
  const fav1 = await req(`/api/recipes/${rid}/favorite`, { method: 'POST', token: userToken });
  check('收藏成功', fav1.status === 200 && fav1.data.active === true);
  const favList = await req('/api/users/2/favorites');
  check('收藏列表包含该菜谱', favList.data.items.some((r) => r.id === rid));
  await req(`/api/recipes/${rid}/favorite`, { method: 'DELETE', token: userToken });

  // 9. 评分
  const rate = await req(`/api/recipes/${rid}/rate`, { method: 'POST', token: userToken, body: { score: 5 } });
  check('评分返回平均数', rate.status === 200 && rate.data.myRating === 5 && rate.data.avg > 0, rate.data);
  const rateBad = await req(`/api/recipes/${rid}/rate`, { method: 'POST', token: userToken, body: { score: 9 } });
  check('非法评分被拒绝', rateBad.status === 400);

  // 10. 评论 CRUD
  const c1 = await req(`/api/recipes/${rid}/comments`, { method: 'POST', token: userToken, body: { content: '自动化测试评论' } });
  check('发表评论成功', c1.status === 201 && c1.data.comment.id > 0, c1.data);
  const cid = c1.data.comment.id;
  const c2 = await req(`/api/recipes/${rid}/comments`, { method: 'POST', token: userToken, body: { content: '自动化测试回复', parentId: cid } });
  check('回复评论成功', c2.status === 201 && c2.data.comment.parent_id === cid, c2.data);
  const clist = await req(`/api/recipes/${rid}/comments`);
  const root = clist.data.comments.find((x) => x.id === cid);
  check('评论树挂载回复', !!root && root.replies.length >= 1);
  const cedit = await req(`/api/comments/${cid}`, { method: 'PUT', token: userToken, body: { content: '自动化测试评论（已编辑）' } });
  check('编辑自己的评论成功', cedit.status === 200);
  const cdel = await req(`/api/comments/${cid}`, { method: 'DELETE', token: userToken });
  check('删除自己的评论成功', cdel.status === 200);

  // 11. 关注
  const follow = await req('/api/users/3/follow', { method: 'POST', token: userToken });
  check('关注成功', follow.status === 200 && follow.data.following === true);
  const following = await req('/api/users/2/following');
  check('关注列表包含目标用户', following.data.items.some((u) => u.id === 3));
  const unfollow = await req('/api/users/3/follow', { method: 'DELETE', token: userToken });
  check('取消关注成功', unfollow.status === 200 && unfollow.data.following === false);

  // 12. 发布菜谱（普通用户 → pending）
  const create = await req('/api/recipes', {
    method: 'POST',
    token: userToken,
    body: {
      title: '自动化测试菜谱',
      description: '测试用',
      category: '家常菜',
      difficulty: '简单',
      minutes: 10,
      servings: 1,
      ingredients: [{ name: '测试食材', amount: '1 份' }],
      steps: [{ text: '这是一步测试', image: '' }]
    }
  });
  check('普通用户发布进入待审核', create.status === 201 && create.data.status === 'pending', create.data);
  const newId = create.data.id;
  const beforeReview = await req('/api/recipes/' + newId);
  check('未审核菜谱对游客不可见', beforeReview.status === 403);

  // 13. 后台审核
  const pending = await req('/api/admin/recipes?status=pending', { token: adminToken });
  check('后台能看到待审核列表', pending.status === 200 && pending.data.items.some((r) => r.id === newId));
  const review = await req(`/api/admin/recipes/${newId}/review`, { method: 'POST', token: adminToken, body: { action: 'approve' } });
  check('审核通过成功', review.status === 200 && review.data.status === 'approved');
  const afterReview = await req('/api/recipes/' + newId);
  check('审核通过后游客可见', afterReview.status === 200);

  const noAuth = await req('/api/admin/stats');
  check('未登录访问后台返回 401', noAuth.status === 401);
  const notAdmin = await req('/api/admin/stats', { token: userToken });
  check('普通用户访问后台返回 403', notAdmin.status === 403);

  // 14. 上传
  const png =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const upload = await req('/api/upload', { method: 'POST', token: userToken, body: { dataUrl: png } });
  check('图片上传返回 URL', upload.status === 201 && /^\/uploads\//.test(upload.data.url), upload.data);
  if (upload.status === 201) {
    const img = await fetch(BASE + upload.data.url);
    check('上传的图片可访问', img.status === 200);
    // 清理测试上传
    const fs = require('node:fs');
    const path = require('node:path');
    try {
      fs.unlinkSync(path.join(__dirname, '..', 'public', upload.data.url));
    } catch {}
  }

  // 15. 排行榜
  const rank = await req('/api/ranking?type=rating&limit=5');
  check('评分排行榜按分数降序', rank.data.items.length === 5 && rank.data.items[0].avg_score >= rank.data.items[4].avg_score);
  const rankLikes = await req('/api/ranking?type=likes&limit=5');
  check('点赞排行榜按点赞降序', rankLikes.data.items[0].like_count >= rankLikes.data.items[4].like_count);

  // 16. 推荐位
  const rec = await req('/api/recommend');
  check('推荐位返回 4 条', rec.data.items.length === 4);

  // 17. 静态页面
  for (const p of ['/', '/explore.html', '/recipe.html', '/publish.html', '/profile.html', '/ranking.html', '/shopping.html', '/admin.html', '/login.html', '/register.html', '/css/style.css', '/js/common.js']) {
    const r = await fetch(BASE + p);
    check('静态资源 ' + p, r.status === 200);
  }

  // 18. 清理测试菜谱
  await req('/api/recipes/' + newId, { method: 'DELETE', token: adminToken });

  console.log('\n================================');
  console.log(`通过 ${pass} 项，失败 ${fail} 项`);
  if (failures.length) {
    console.log('失败列表：');
    failures.forEach((f) => console.log(' - ' + f));
  }
  process.exit(fail ? 1 : 0);
})().catch((err) => {
  console.error('测试脚本异常:', err);
  process.exit(2);
});
