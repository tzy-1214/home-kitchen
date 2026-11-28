/* 排行榜：评分 / 点赞 / 收藏 */
(function () {
  'use strict';

  const { api, esc, fmtNum, toast, param } = Hana;
  let type = param('type') || 'rating';

  document.addEventListener('DOMContentLoaded', () => {
    Hana.ready.then(init);
  });

  function init() {
    setChips();
    document.getElementById('rankTabs').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      type = chip.dataset.type;
      setChips();
      history.replaceState(null, '', '/ranking.html?type=' + type);
      load();
    });
    load();
  }

  function setChips() {
    document.querySelectorAll('#rankTabs .chip').forEach((c) => c.classList.toggle('active', c.dataset.type === type));
  }

  async function load() {
    const list = document.getElementById('rankList');
    list.innerHTML = '<div class="skeleton" style="height:96px"></div><div class="skeleton" style="height:96px"></div><div class="skeleton" style="height:96px"></div>';
    try {
      const data = await api(`/api/ranking?type=${type}&limit=20`);
      if (!data.items.length) {
        list.innerHTML = '<div class="empty"><p>还没有足够的数据</p></div>';
        return;
      }
      list.innerHTML = data.items
        .map((r) => {
          const score = type === 'rating' ? r.avg_score.toFixed(1) : type === 'likes' ? fmtNum(r.like_count) : fmtNum(r.fav_count);
          const label = type === 'rating' ? `${r.rate_count} 人评分` : type === 'likes' ? '次点赞' : '人收藏';
          const extra =
            type === 'rating'
              ? `♥ ${fmtNum(r.like_count)} · 🔖 ${fmtNum(r.fav_count)}`
              : `★ ${r.avg_score ? r.avg_score.toFixed(1) : '暂无'} · 👁 ${fmtNum(r.views)}`;
          return `
            <a class="rank-item" href="/recipe.html?id=${r.id}">
              <span class="rank-no">${r.rank}</span>
              <img class="lazy" data-src="${esc(r.cover)}" alt="${esc(r.title)}">
              <div class="info">
                <h3>${esc(r.title)}</h3>
                <div class="sub">${esc(r.category)} · ${esc(r.difficulty)} · ${extra}</div>
              </div>
              <div class="rank-score">
                <div class="v">${score}</div>
                <div class="l">${label}</div>
              </div>
            </a>`;
        })
        .join('');
      Hana.scanLazy(list);
    } catch (err) {
      toast(err.message, 'err');
      list.innerHTML = `<div class="empty"><p>${esc(err.message)}</p></div>`;
    }
  }
})();
