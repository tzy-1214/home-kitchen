/* 菜谱详情：步骤轮播、评分、点赞收藏、评论树、采购清单 */
(function () {
  'use strict';

  const { api, esc, fmtNum, timeAgo, avatarHTML, toast, param, requireLogin, scanLazy } = Hana;

  const id = Number(param('id'));
  let recipe = null;
  let author = null;
  let me = null;
  let stepIndex = 0;

  document.addEventListener('DOMContentLoaded', () => {
    Hana.ready.then(init);
  });

  async function init() {
    me = Hana.getUser();
    if (!id) {
      document.getElementById('detailRoot').innerHTML = notFound('链接缺少菜谱编号');
      return;
    }
    try {
      const data = await api('/api/recipes/' + id);
      recipe = data.recipe;
      author = data.author;
      document.title = recipe.title + ' · 灶台边';
      render(data.related);
      bindEvents(data.related);
      loadComments();
      scanLazy();
    } catch (err) {
      document.getElementById('detailRoot').innerHTML = notFound(err.message);
    }
  }

  function notFound(message) {
    return `<div class="empty">
      <img src="/img/empty.svg" alt="">
      <p>${esc(message)}</p>
      <a class="btn btn-primary" href="/">回到首页</a>
    </div>`;
  }

  /* ---------------- 渲染主体 ---------------- */

  function render(related) {
    const isOwner = me && (me.id === recipe.author_id || me.role === 'admin');
    const pendingBanner =
      recipe.status !== 'approved'
        ? `<div class="card" style="padding:16px 20px;margin-bottom:20px;border-color:var(--gold);background:rgba(216,154,46,.08)">
             <b>${recipe.status === 'pending' ? '这篇菜谱正在等待审核' : '这篇菜谱未通过审核'}</b>
             <div class="tiny muted" style="margin-top:4px">
               ${recipe.status === 'pending' ? '审核通过后其他用户才能看到它。' : '驳回原因：' + esc(recipe.reject_reason || '内容不符合社区规范')}
             </div>
           </div>`
        : '';

    document.getElementById('detailRoot').innerHTML = `
      ${pendingBanner}
      <div class="detail-hero">
        <div class="detail-cover">
          <img src="${esc(recipe.cover)}" alt="${esc(recipe.title)}">
        </div>
        <div class="detail-info">
          <div class="row" style="flex-wrap:wrap">
            <span class="badge badge-accent">${esc(recipe.category)}</span>
            <span class="badge">${esc(recipe.difficulty)}</span>
            <span class="badge">⏱ ${recipe.minutes} 分钟</span>
            <span class="badge">🍽 ${recipe.servings} 人份</span>
          </div>
          <h1>${esc(recipe.title)}</h1>
          <p class="desc">${esc(recipe.description || '作者没有写简介，直接看步骤吧。')}</p>

          <div class="stat-row">
            <div class="item"><span class="num">${recipe.avg_score ? recipe.avg_score.toFixed(1) : '—'}</span><span class="lbl">评分</span></div>
            <div class="item"><span class="num" id="likeNum">${fmtNum(recipe.like_count)}</span><span class="lbl">点赞</span></div>
            <div class="item"><span class="num" id="favNum">${fmtNum(recipe.fav_count)}</span><span class="lbl">收藏</span></div>
            <div class="item"><span class="num">${fmtNum(recipe.views)}</span><span class="lbl">浏览</span></div>
            <div class="item"><span class="num">${recipe.comment_count}</span><span class="lbl">评论</span></div>
          </div>

          <div class="author-bar">
            ${avatarHTML({ avatar: author.avatar, nickname: author.nickname })}
            <div style="flex:1">
              <a class="name" href="/profile.html?id=${author.id}">${esc(author.nickname)}</a>
              <div class="sub">${author.recipe_count} 道菜谱 · ${author.follower_count} 位粉丝</div>
            </div>
            ${
              me && me.id === author.id
                ? '<span class="badge">这是你</span>'
                : `<button class="btn btn-sm ${author.following ? '' : 'btn-primary'}" id="followBtn">
                     ${author.following ? '已关注' : '＋ 关注'}
                   </button>`
            }
          </div>

          <div class="detail-actions">
            <button class="action-btn like ${recipe.liked ? 'active' : ''}" id="likeBtn">
              <span class="ico">${recipe.liked ? '♥' : '♡'}</span> 点赞
            </button>
            <button class="action-btn fav ${recipe.favorited ? 'active' : ''}" id="favBtn">
              <span class="ico">${recipe.favorited ? '🔖' : '🔖'}</span> ${recipe.favorited ? '已收藏' : '收藏'}
            </button>
            <button class="action-btn" id="shareBtn">↗ 分享</button>
            ${isOwner ? `<a class="action-btn" href="/publish.html?id=${recipe.id}">✎ 编辑</a>
              <button class="action-btn" id="delBtn" style="color:#c0392b">🗑 删除</button>` : ''}
          </div>
        </div>
      </div>

      <div class="detail-body">
        <section>
          <div class="section-head" style="margin-bottom:14px">
            <h2 class="section-title" style="font-size:22px">步骤<span class="en">HOW TO COOK</span></h2>
            <span class="tiny muted">共 ${recipe.steps.length} 步</span>
          </div>
          <div class="step-carousel">
            <div class="step-viewport">
              <div class="step-track" id="stepTrack">
                ${recipe.steps
                  .map(
                    (s, i) => `
                  <div class="step-slide">
                    <div class="step-img"><img src="${esc(s.image || recipe.cover)}" alt="步骤 ${i + 1}"></div>
                    <div class="step-text">
                      <span class="step-no">${String(i + 1).padStart(2, '0')}</span>
                      <div class="step-label">STEP ${String(i + 1).padStart(2, '0')}</div>
                      <div class="step-desc">${esc(s.text)}</div>
                    </div>
                  </div>`
                  )
                  .join('')}
              </div>
            </div>
            <div class="step-controls">
              <button class="icon-btn" id="stepPrev" aria-label="上一步">‹</button>
              <div class="step-thumbs" id="stepThumbs">
                ${recipe.steps
                  .map(
                    (s, i) => `
                  <button class="${i === 0 ? 'active' : ''}" data-i="${i}">
                    <img src="${esc(s.image || recipe.cover)}" alt="步骤 ${i + 1}">
                  </button>`
                  )
                  .join('')}
              </div>
              <span class="step-progress" id="stepProgress">1 / ${recipe.steps.length}</span>
              <button class="icon-btn" id="stepNext" aria-label="下一步">›</button>
            </div>
          </div>

          <div class="card" style="padding:24px;margin-top:26px">
            <div class="spread" style="margin-bottom:10px">
              <h3 style="font-family:var(--serif);margin:0;font-size:19px">给这道菜打个分</h3>
              <span class="tiny muted" id="rateSummary">${recipe.rate_count} 人评分 · 平均 ${recipe.avg_score ? recipe.avg_score.toFixed(1) : '暂无'}</span>
            </div>
            <div class="rate-box">
              <div class="star-input" id="starInput">
                ${[1, 2, 3, 4, 5].map((n) => `<span data-n="${n}" class="${n <= recipe.my_rating ? 'on' : ''}">★</span>`).join('')}
              </div>
              <span class="tiny muted" id="myRateText">${recipe.my_rating ? '你打了 ' + recipe.my_rating + ' 分' : '点击星星评分'}</span>
            </div>
          </div>
        </section>

        <aside>
          <div class="card ingredient-card" style="margin-top:0">
            <div class="ingredient-head">
              <h3>食材清单</h3>
              <span class="tiny muted">${recipe.servings} 人份</span>
            </div>
            <div id="ingList">
              ${recipe.ingredients
                .map(
                  (ing, i) => `
                <div class="ing-row" data-i="${i}">
                  <span class="box">✓</span>
                  <span class="name">${esc(ing.name)}</span>
                  <span class="amount">${esc(ing.amount)}</span>
                </div>`
                )
                .join('')}
            </div>
            <button class="btn btn-primary btn-block" id="addShopBtn" style="margin-top:16px">
              🛒 加入采购清单
            </button>
            <div class="tiny muted" style="margin-top:8px;text-align:center">点击食材可勾选，只把需要的带走</div>
          </div>

          ${
            related && related.length
              ? `<div class="side-card card" style="margin-top:20px">
                  <h3>同类菜谱</h3>
                  <div class="stack" style="gap:12px">
                    ${related
                      .map(
                        (r) => `<a class="row" href="/recipe.html?id=${r.id}" style="gap:10px">
                          <img src="${esc(r.cover)}" alt="" style="width:56px;height:44px;border-radius:8px;object-fit:cover">
                          <span style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.title)}</span>
                        </a>`
                      )
                      .join('')}
                  </div>
                </div>`
              : ''
          }
        </aside>
      </div>

      <section class="comment-section">
        <div class="section-head" style="margin-bottom:12px">
          <h2 class="section-title" style="font-size:22px">评论 <span class="tiny muted" id="commentCount" style="font-family:var(--sans);letter-spacing:0">(${recipe.comment_count})</span>
            <span class="en">DISCUSSION</span>
          </h2>
        </div>

        <div class="comment-form">
          ${avatarHTML(me || {})}
          <textarea class="textarea" id="commentInput" placeholder="${me ? '说说你做这道菜的心得…' : '登录后参与讨论'}" ${me ? '' : 'readonly'}></textarea>
          <button class="btn btn-primary" id="commentSubmit" style="align-self:flex-end">发表</button>
        </div>

        <div class="comment-list" id="commentList">
          <div class="skeleton" style="height:70px;margin-bottom:10px"></div>
          <div class="skeleton" style="height:70px"></div>
        </div>
      </section>

      <div class="section" style="padding-top:0">
        <div class="section-head">
          <h2 class="section-title" style="font-size:22px">你可能还想做<span class="en">MORE RECIPES</span></h2>
        </div>
        <div class="recipe-grid" id="moreGrid"></div>
      </div>
    `;

    if (related && related.length) {
      document.getElementById('moreGrid').innerHTML = related
        .map(
          (r) => `
        <a class="recipe-card" href="/recipe.html?id=${r.id}">
          <div class="cover-wrap"><img class="lazy" data-src="${esc(r.cover)}" alt="${esc(r.title)}"></div>
          <div class="card-body"><h3 class="card-title">${esc(r.title)}</h3>
          <div class="meta-row"><span class="stars">★ ${r.avg_score ? Number(r.avg_score).toFixed(1) : '新'}</span></div></div>
        </a>`
        )
        .join('');
      scanLazy();
    } else {
      document.getElementById('moreGrid').style.display = 'none';
    }
  }

  /* ---------------- 事件 ---------------- */

  function bindEvents(related) {
    // 步骤轮播
    const track = document.getElementById('stepTrack');
    const total = recipe.steps.length;
    const go = (i) => {
      stepIndex = (i + total) % total;
      track.style.transform = `translateX(-${stepIndex * 100}%)`;
      document.querySelectorAll('#stepThumbs button').forEach((b, idx) => b.classList.toggle('active', idx === stepIndex));
      document.getElementById('stepProgress').textContent = `${stepIndex + 1} / ${total}`;
    };
    document.getElementById('stepPrev').addEventListener('click', () => go(stepIndex - 1));
    document.getElementById('stepNext').addEventListener('click', () => go(stepIndex + 1));
    document.getElementById('stepThumbs').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) go(Number(b.dataset.i));
    });
    document.addEventListener('keydown', (e) => {
      if (e.target.matches('input, textarea')) return;
      if (e.key === 'ArrowLeft') go(stepIndex - 1);
      if (e.key === 'ArrowRight') go(stepIndex + 1);
    });

    // 点赞
    document.getElementById('likeBtn').addEventListener('click', async (e) => {
      if (!requireLogin()) return;
      const btn = e.currentTarget;
      try {
        const r = await api(`/api/recipes/${recipe.id}/like`, { method: recipe.liked ? 'DELETE' : 'POST' });
        recipe.liked = r.active;
        btn.classList.toggle('active', r.active);
        btn.querySelector('.ico').textContent = r.active ? '♥' : '♡';
        btn.classList.remove('pop');
        void btn.offsetWidth;
        btn.classList.add('pop');
        document.getElementById('likeNum').textContent = fmtNum(r.count);
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    // 收藏
    document.getElementById('favBtn').addEventListener('click', async (e) => {
      if (!requireLogin()) return;
      const btn = e.currentTarget;
      try {
        const r = await api(`/api/recipes/${recipe.id}/favorite`, { method: recipe.favorited ? 'DELETE' : 'POST' });
        recipe.favorited = r.active;
        btn.classList.toggle('active', r.active);
        btn.lastChild.textContent = ' ' + (r.active ? '已收藏' : '收藏');
        document.getElementById('favNum').textContent = fmtNum(r.count);
        toast(r.active ? '已收藏，可在个人主页查看' : '已取消收藏');
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    // 分享
    document.getElementById('shareBtn').addEventListener('click', async () => {
      const url = location.href;
      try {
        await navigator.clipboard.writeText(url);
        toast('链接已复制');
      } catch {
        prompt('复制下面的链接分享给朋友', url);
      }
    });

    // 关注
    const followBtn = document.getElementById('followBtn');
    if (followBtn) {
      followBtn.addEventListener('click', async () => {
        if (!requireLogin()) return;
        try {
          const r = await api(`/api/users/${author.id}/follow`, { method: author.following ? 'DELETE' : 'POST' });
          author.following = r.following;
          followBtn.textContent = r.following ? '已关注' : '＋ 关注';
          followBtn.classList.toggle('btn-primary', !r.following);
          author.follower_count = r.follower_count;
          document.querySelector('.author-bar .sub').textContent =
            `${author.recipe_count} 道菜谱 · ${r.follower_count} 位粉丝`;
          toast(r.following ? '关注成功' : '已取消关注');
        } catch (err) {
          toast(err.message, 'err');
        }
      });
    }

    // 删除
    const delBtn = document.getElementById('delBtn');
    if (delBtn) {
      delBtn.addEventListener('click', async () => {
        if (!confirm('确定删除这道菜谱吗？删除后无法恢复。')) return;
        try {
          await api('/api/recipes/' + recipe.id, { method: 'DELETE' });
          toast('已删除');
          setTimeout(() => (location.href = '/'), 500);
        } catch (err) {
          toast(err.message, 'err');
        }
      });
    }

    // 评分
    const stars = document.querySelectorAll('#starInput span');
    const paint = (n) => stars.forEach((s) => s.classList.toggle('on', Number(s.dataset.n) <= n));
    stars.forEach((s) => {
      s.addEventListener('mouseenter', () => paint(Number(s.dataset.n)));
      s.addEventListener('mouseleave', () => paint(recipe.my_rating || 0));
      s.addEventListener('click', async () => {
        if (!requireLogin()) return;
        const score = Number(s.dataset.n);
        try {
          const r = await api(`/api/recipes/${recipe.id}/rate`, { method: 'POST', body: { score } });
          recipe.my_rating = r.myRating;
          recipe.avg_score = r.avg;
          recipe.rate_count = r.count;
          paint(score);
          document.getElementById('myRateText').textContent = `你打了 ${score} 分`;
          document.getElementById('rateSummary').textContent = `${r.count} 人评分 · 平均 ${Number(r.avg).toFixed(1)}`;
          toast('评分已记录');
        } catch (err) {
          toast(err.message, 'err');
        }
      });
    });

    // 食材勾选与采购清单
    const ingList = document.getElementById('ingList');
    ingList.addEventListener('click', (e) => {
      const row = e.target.closest('.ing-row');
      if (row) row.classList.toggle('checked');
    });
    document.getElementById('addShopBtn').addEventListener('click', () => {
      const checked = [...ingList.querySelectorAll('.ing-row')].filter((r) => !r.classList.contains('checked'));
      const items = (checked.length ? checked : [...ingList.querySelectorAll('.ing-row')]).map((row) => {
        const i = Number(row.dataset.i);
        return recipe.ingredients[i];
      });
      addToShoppingList(items);
    });

    // 评论
    const input = document.getElementById('commentInput');
    if (input && !me) {
      input.addEventListener('click', () => {
        location.href = '/login.html?redirect=' + encodeURIComponent(location.pathname + location.search);
      });
    }
    document.getElementById('commentSubmit').addEventListener('click', async () => {
      if (!requireLogin()) return;
      const content = input.value.trim();
      if (!content) return toast('先写点什么吧', 'err');
      try {
        await api(`/api/recipes/${recipe.id}/comments`, { method: 'POST', body: { content } });
        input.value = '';
        toast('评论已发表');
        loadComments();
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    document.getElementById('commentList').addEventListener('click', onCommentAction);
  }

  /* ---------------- 采购清单 ---------------- */

  function addToShoppingList(items) {
    const key = Hana.LS.shopping;
    let groups = [];
    try {
      groups = JSON.parse(localStorage.getItem(key) || '[]');
    } catch {
      groups = [];
    }
    const idx = groups.findIndex((g) => g.recipeId === recipe.id);
    const payload = {
      recipeId: recipe.id,
      recipeTitle: recipe.title,
      items: items.map((i) => ({ name: i.name, amount: i.amount })),
      addedAt: Date.now()
    };
    if (idx >= 0) groups[idx] = payload;
    else groups.push(payload);
    localStorage.setItem(key, JSON.stringify(groups));
    const count = payload.items.length;
    toast(`已把 ${count} 种食材加入采购清单`);
    setTimeout(() => {
      if (confirm('食材已加入采购清单，现在去查看吗？')) location.href = '/shopping.html';
    }, 300);
  }

  /* ---------------- 评论树 ---------------- */

  async function loadComments() {
    try {
      const data = await api(`/api/recipes/${id}/comments`, { silent: true });
      document.getElementById('commentCount').textContent = `(${data.total})`;
      const list = document.getElementById('commentList');
      if (!data.comments.length) {
        list.innerHTML = `<div class="empty" style="padding:36px 0">
          <p>还没有人评论，来做第一个吧。</p></div>`;
        return;
      }
      list.innerHTML = data.comments.map((c) => commentHTML(c, false)).join('');
    } catch {
      document.getElementById('commentList').innerHTML = '<div class="empty"><p>评论加载失败</p></div>';
    }
  }

  function commentHTML(c, isReply) {
    const replies = (c.replies || []).map((r) => commentHTML(r, true)).join('');
    return `
      <div class="comment" data-id="${c.id}">
        ${avatarHTML({ avatar: c.avatar, nickname: c.nickname })}
        <div class="comment-main">
          <div class="comment-head">
            <a class="name" href="/profile.html?id=${c.user_id}">${esc(c.nickname)}</a>
            ${c.role === 'admin' ? '<span class="badge badge-accent tiny">管理员</span>' : ''}
            <span class="time">${timeAgo(c.created_at)}</span>
          </div>
          <div class="comment-body" data-body>${esc(c.content)}</div>
          <div class="comment-actions">
            ${isReply ? '' : `<button data-act="reply">回复</button>`}
            ${c.mine ? '<button data-act="edit">编辑</button><button data-act="del">删除</button>' : ''}
          </div>
          <div class="reply-form" data-reply>
            <textarea class="textarea" placeholder="回复 ${esc(c.nickname)}…"></textarea>
            <button class="btn btn-primary btn-sm" data-act="send">发送</button>
          </div>
          <div class="inline-edit" data-edit>
            <textarea class="textarea">${esc(c.content)}</textarea>
            <div class="row">
              <button class="btn btn-xs btn-primary btn-sm" data-act="save">保存</button>
              <button class="btn btn-sm" data-act="cancel">取消</button>
            </div>
          </div>
          ${replies ? `<div class="reply-list">${replies}</div>` : ''}
        </div>
      </div>`;
  }

  async function onCommentAction(e) {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const box = btn.closest('.comment');
    const cid = Number(box.dataset.id);
    const replyForm = box.querySelector('[data-reply]');
    const editForm = box.querySelector('[data-edit]');

    if (act === 'reply') {
      if (!requireLogin()) return;
      if (replyForm) {
        replyForm.classList.toggle('open');
        if (replyForm.classList.contains('open')) replyForm.querySelector('textarea').focus();
      }
      return;
    }

    if (act === 'send') {
      const textarea = replyForm.querySelector('textarea');
      const content = textarea.value.trim();
      if (!content) return toast('回复内容不能为空', 'err');
      try {
        await api(`/api/recipes/${id}/comments`, { method: 'POST', body: { content, parentId: cid } });
        toast('回复成功');
        loadComments();
      } catch (err) {
        toast(err.message, 'err');
      }
      return;
    }

    if (act === 'edit') {
      editForm.classList.toggle('open');
      if (editForm.classList.contains('open')) editForm.querySelector('textarea').focus();
      return;
    }

    if (act === 'cancel') {
      editForm.classList.remove('open');
      return;
    }

    if (act === 'save') {
      const content = editForm.querySelector('textarea').value.trim();
      if (!content) return toast('内容不能为空', 'err');
      try {
        await api('/api/comments/' + cid, { method: 'PUT', body: { content } });
        box.querySelector('[data-body]').textContent = content;
        editForm.classList.remove('open');
        toast('已修改');
      } catch (err) {
        toast(err.message, 'err');
      }
      return;
    }

    if (act === 'del') {
      if (!confirm('删除这条评论？其下的回复也会一起删除。')) return;
      try {
        await api('/api/comments/' + cid, { method: 'DELETE' });
        toast('已删除');
        loadComments();
      } catch (err) {
        toast(err.message, 'err');
      }
    }
  }
})();
