/* 首页：轮播推荐、分类筛选、搜索历史、列表无限滚动 */
(function () {
  'use strict';

  const { api, esc, recipeCardHTML, scanLazy, toast, param, addHistory, getHistory, clearHistory } = Hana;

  const state = {
    q: '',
    category: '全部',
    sort: 'latest',
    nextPage: 1,
    pageSize: 8,
    hasMore: true,
    loading: false,
    total: 0,
    shown: 0
  };

  let observer = null;

  document.addEventListener('DOMContentLoaded', () => {
    Hana.ready.then(init);
  });

  async function init() {
    state.q = param('q') || '';
    if (state.q) addHistory(state.q);

    bindEvents();
    renderHistory();
    await Promise.allSettled([loadCategories(), loadHero(), loadRankMini(), loadList(true)]);
    setupInfiniteScroll();
  }

  function bindEvents() {
    document.getElementById('sortSelect').addEventListener('change', (e) => {
      state.sort = e.target.value;
      loadList(true);
    });

    document.getElementById('loadMoreBtn').addEventListener('click', () => loadList(false));

    document.getElementById('catRow').addEventListener('click', (e) => {
      const btn = e.target.closest('.chip');
      if (!btn) return;
      state.category = btn.dataset.cat;
      document.querySelectorAll('#catRow .chip').forEach((c) => c.classList.toggle('active', c === btn));
      loadList(true);
      document.getElementById('listTitle').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    document.getElementById('historyPanel').addEventListener('click', (e) => {
      const tag = e.target.closest('.h-tag');
      if (tag) {
        state.q = tag.dataset.k;
        state.category = '全部';
        document.querySelectorAll('#catRow .chip').forEach((c) => c.classList.toggle('active', c.dataset.cat === '全部'));
        history.replaceState(null, '', '/?q=' + encodeURIComponent(state.q));
        loadList(true);
        return;
      }
      if (e.target.id === 'clearHis') {
        clearHistory();
        renderHistory();
      }
    });
  }

  /* ---------------- 分类 ---------------- */

  async function loadCategories() {
    const data = await api('/api/categories');
    const row = document.getElementById('catRow');
    const cloud = document.getElementById('tagCloud');
    const all = [{ name: '全部', count: data.items.reduce((s, i) => s + i.count, 0) }, ...data.items];
    row.innerHTML = all
      .map(
        (c) =>
          `<button class="chip ${c.name === state.category ? 'active' : ''}" data-cat="${esc(c.name)}">${esc(
            c.name
          )}<span class="count">${c.count}</span></button>`
      )
      .join('');
    cloud.innerHTML = data.items
      .map((c) => `<a href="/explore.html?category=${encodeURIComponent(c.name)}">${esc(c.name)} · ${c.count}</a>`)
      .join('');
  }

  /* ---------------- 轮播 ---------------- */

  let heroIndex = 0;
  let heroCount = 0;
  let heroTimer = null;

  async function loadHero() {
    const data = await api('/api/recommend');
    const track = document.getElementById('heroTrack');
    const dots = document.getElementById('heroDots');
    heroCount = data.items.length;
    if (!heroCount) {
      document.getElementById('hero').style.display = 'none';
      return;
    }
    track.innerHTML = data.items
      .map(
        (r, i) => `
        <div class="hero-slide ${i === 0 ? 'active' : ''}">
          <img src="${esc(r.cover)}" alt="${esc(r.title)}">
          <div class="hero-caption">
            <div class="eyebrow">${esc(r.category)} · 编辑推荐</div>
            <h2>${esc(r.title)}</h2>
            <p>${esc(r.description || '')}</p>
            <a class="btn" href="/recipe.html?id=${r.id}">查看菜谱 →</a>
          </div>
        </div>`
      )
      .join('');
    dots.innerHTML = data.items
      .map((_, i) => `<button data-i="${i}" class="${i === 0 ? 'active' : ''}" aria-label="第 ${i + 1} 张"></button>`)
      .join('');

    dots.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      goHero(Number(b.dataset.i));
      restartAutoplay();
    });

    document.getElementById('heroPrev').addEventListener('click', () => {
      goHero(heroIndex - 1);
      restartAutoplay();
    });
    document.getElementById('heroNext').addEventListener('click', () => {
      goHero(heroIndex + 1);
      restartAutoplay();
    });

    const hero = document.getElementById('hero');
    hero.addEventListener('mouseenter', stopAutoplay);
    hero.addEventListener('mouseleave', startAutoplay);
    restartAutoplay();
  }

  function goHero(i) {
    heroIndex = (i + heroCount) % heroCount;
    document.getElementById('heroTrack').style.transform = `translateX(-${heroIndex * 100}%)`;
    document.querySelectorAll('.hero-slide').forEach((s, idx) => s.classList.toggle('active', idx === heroIndex));
    document.querySelectorAll('.hero-dots button').forEach((d, idx) => d.classList.toggle('active', idx === heroIndex));
  }

  function startAutoplay() {
    stopAutoplay();
    heroTimer = setInterval(() => goHero(heroIndex + 1), 5200);
  }
  function stopAutoplay() {
    if (heroTimer) clearInterval(heroTimer);
    heroTimer = null;
  }
  function restartAutoplay() {
    stopAutoplay();
    startAutoplay();
  }

  /* ---------------- 侧栏榜单 ---------------- */

  async function loadRankMini() {
    const data = await api('/api/ranking?limit=5&type=rating');
    document.getElementById('rankMini').innerHTML = data.items
      .map(
        (r) => `
        <a href="/recipe.html?id=${r.id}">
          <span class="no">${r.rank}</span>
          <span class="t">${esc(r.title)}</span>
          <span class="stars tiny" style="margin-left:auto">★ ${r.avg_score.toFixed(1)}</span>
        </a>`
      )
      .join('');
  }

  /* ---------------- 列表 ---------------- */

  async function loadList(reset) {
    if (state.loading) return;
    if (!reset && !state.hasMore) return;
    state.loading = true;

    if (reset) {
      state.nextPage = 1;
      state.shown = 0;
      state.hasMore = true;
      document.getElementById('recipeGrid').innerHTML = '';
      document.getElementById('gridEmpty').innerHTML = '';
      document.getElementById('loadZone').style.display = 'block';
    }
    setLoadZone('loading');

    try {
      const params = new URLSearchParams({
        page: state.nextPage,
        pageSize: state.pageSize,
        sort: state.sort
      });
      if (state.category !== '全部') params.set('category', state.category);
      if (state.q) params.set('q', state.q);

      const data = await api('/api/recipes?' + params.toString());
      const grid = document.getElementById('recipeGrid');
      grid.insertAdjacentHTML('beforeend', data.items.map(recipeCardHTML).join(''));
      scanLazy(grid);

      state.total = data.total;
      state.shown += data.items.length;
      state.hasMore = data.hasMore;
      state.nextPage = data.page + 1;

      updateListHeader();
      setLoadZone(state.hasMore ? 'idle' : 'end');

      if (!data.items.length && reset) {
        document.getElementById('gridEmpty').innerHTML = `
          <div class="empty">
            <img src="/img/empty.svg" alt="">
            <p>${state.q ? '没有找到和「' + esc(state.q) + '」相关的菜谱' : '这个分类下还没有菜谱'}</p>
            <a class="btn btn-primary" href="/publish.html">发布第一道菜</a>
          </div>`;
        document.getElementById('loadZone').style.display = 'none';
      }
    } catch (err) {
      toast(err.message, 'err');
      setLoadZone('error');
    } finally {
      state.loading = false;
    }
  }

  function setLoadZone(mode) {
    const zone = document.getElementById('loadZone');
    const btn = document.getElementById('loadMoreBtn');
    const meta = document.getElementById('loadMeta');
    zone.style.display = 'block';
    if (mode === 'loading') {
      btn.style.display = 'none';
      meta.innerHTML = '<span class="spin"></span>正在加载…';
    } else if (mode === 'idle') {
      btn.style.display = 'inline-flex';
      btn.textContent = '加载更多';
      meta.textContent = `共 ${state.total} 道菜，已展示 ${state.shown} 道`;
    } else if (mode === 'end') {
      btn.style.display = 'none';
      meta.innerHTML = `已经看到全部 ${state.total} 道菜了 · <a href="/publish.html" style="color:var(--accent)">发布你的拿手菜</a>`;
    } else if (mode === 'error') {
      btn.style.display = 'inline-flex';
      btn.textContent = '重新加载';
      meta.textContent = '加载失败，请稍后重试';
    }
  }

  function updateListHeader() {
    const title = document.getElementById('listTitle');
    const sub = document.getElementById('listSub');
    if (state.q) {
      title.innerHTML = `搜索「${esc(state.q)}」
        <button class="btn btn-sm btn-ghost" id="clearSearch" style="margin-left:8px;height:28px">清除</button>
        <span class="en">SEARCH RESULTS</span>`;
      sub.textContent = 'SEARCH RESULTS';
      const clear = document.getElementById('clearSearch');
      if (clear) {
        clear.addEventListener('click', () => {
          state.q = '';
          history.replaceState(null, '', '/');
          document.getElementById('navSearch').querySelector('input').value = '';
          loadList(true);
        });
      }
    } else {
      title.innerHTML = `${state.category === '全部' ? '今日上新' : esc(state.category)}
        <span class="en">${state.category === '全部' ? 'FRESH FROM THE KITCHEN' : 'CATEGORY'}</span>`;
    }
  }

  function setupInfiniteScroll() {
    if (!('IntersectionObserver' in window)) return;
    const sentinel = document.getElementById('sentinel');
    observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && state.hasMore && !state.loading) {
          loadList(false);
        }
      },
      { rootMargin: '300px 0px' }
    );
    observer.observe(sentinel);
  }

  /* ---------------- 搜索历史 ---------------- */

  function renderHistory() {
    const panel = document.getElementById('historyPanel');
    const list = getHistory();
    if (!list.length) {
      panel.classList.remove('show');
      panel.innerHTML = '';
      return;
    }
    panel.classList.add('show');
    panel.innerHTML =
      `<span>最近搜索</span>` +
      list.map((k) => `<button class="h-tag" data-k="${esc(k)}">${esc(k)}</button>`).join('') +
      `<button class="h-tag" id="clearHis" style="background:transparent;color:var(--muted)">清空</button>`;
  }
})();
