/* 菜谱大全：分类 + 搜索 + 分页 */
(function () {
  'use strict';

  const { api, esc, toast, param, addHistory, recipeCardHTML, scanLazy } = Hana;

  const PAGE_SIZE = 12;
  const state = {
    q: param('q') || '',
    category: param('category') || '全部',
    sort: 'latest',
    page: Number(param('page')) || 1,
    total: 0
  };

  document.addEventListener('DOMContentLoaded', () => {
    Hana.ready.then(init);
  });

  async function init() {
    document.getElementById('searchInput').value = state.q;
    if (state.q) addHistory(state.q);

    try {
      const cat = await api('/api/categories');
      const all = [{ name: '全部', count: cat.items.reduce((s, i) => s + i.count, 0) }, ...cat.items];
      document.getElementById('catRow').innerHTML = all
        .map(
          (c) =>
            `<button class="chip ${c.name === state.category ? 'active' : ''}" data-cat="${esc(c.name)}">${esc(
              c.name
            )}<span class="count">${c.count}</span></button>`
        )
        .join('');
    } catch {
      /* 分类加载失败不影响列表 */
    }

    bind();
    load();
  }

  function bind() {
    document.getElementById('filterForm').addEventListener('submit', (e) => {
      e.preventDefault();
      state.q = document.getElementById('searchInput').value.trim();
      state.page = 1;
      if (state.q) addHistory(state.q);
      load();
    });

    document.getElementById('sortSel').addEventListener('change', (e) => {
      state.sort = e.target.value;
      state.page = 1;
      load();
    });

    document.getElementById('catRow').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      state.category = chip.dataset.cat;
      state.page = 1;
      document.querySelectorAll('#catRow .chip').forEach((c) => c.classList.toggle('active', c === chip));
      load();
    });

    document.getElementById('pager').addEventListener('click', (e) => {
      const btn = e.target.closest('.page-btn');
      if (!btn || btn.disabled) return;
      const p = Number(btn.dataset.page);
      if (!p) return;
      state.page = p;
      load();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  async function load() {
    const grid = document.getElementById('grid');
    grid.innerHTML = Array.from({ length: 8 }, () => '<div class="skeleton skeleton-card"></div>').join('');
    document.getElementById('emptyBox').innerHTML = '';
    document.getElementById('pager').innerHTML = '';
    updateUrl();

    const params = new URLSearchParams({ page: state.page, pageSize: PAGE_SIZE, sort: state.sort });
    if (state.category !== '全部') params.set('category', state.category);
    if (state.q) params.set('q', state.q);

    try {
      const data = await api('/api/recipes?' + params.toString());
      state.total = data.total;
      document.getElementById('totalNum').textContent = data.total;
      document.getElementById('pageInfo').textContent = data.total
        ? `第 ${data.page} / ${Math.max(1, Math.ceil(data.total / PAGE_SIZE))} 页`
        : '';

      grid.innerHTML = data.items.map(recipeCardHTML).join('');
      scanLazy(grid);

      if (!data.items.length) {
        grid.innerHTML = '';
        document.getElementById('emptyBox').innerHTML = `
          <div class="empty">
            <img src="/img/empty.svg" alt="">
            <p>${state.q ? '没有找到和「' + esc(state.q) + '」相关的菜谱' : '这个分类下还没有菜谱'}</p>
            <a class="btn btn-primary" href="/publish.html">发布一道菜</a>
          </div>`;
      }

      renderPager(data.page, Math.ceil(data.total / PAGE_SIZE));
      renderTitle();
    } catch (err) {
      grid.innerHTML = '';
      toast(err.message, 'err');
      document.getElementById('emptyBox').innerHTML = `<div class="empty"><p>${esc(err.message)}</p></div>`;
    }
  }

  function renderTitle() {
    const title = document.getElementById('resultTitle');
    const label = state.q ? `搜索「${esc(state.q)}」` : state.category === '全部' ? '全部菜谱' : state.category;
    const en = state.q ? 'SEARCH RESULTS' : state.category === '全部' ? 'ALL RECIPES' : 'CATEGORY';
    title.innerHTML = `${label}<span class="en">${en}</span>`;
  }

  function renderPager(page, pages) {
    const pager = document.getElementById('pager');
    if (pages <= 1) {
      pager.innerHTML = '';
      return;
    }
    const nums = [];
    for (let i = 1; i <= pages; i++) {
      if (i === 1 || i === pages || Math.abs(i - page) <= 2) nums.push(i);
      else if (nums[nums.length - 1] !== '…') nums.push('…');
    }
    pager.innerHTML =
      `<button class="page-btn" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>‹ 上一页</button>` +
      nums
        .map((n) =>
          n === '…'
            ? '<span class="page-dots">…</span>'
            : `<button class="page-btn ${n === page ? 'active' : ''}" data-page="${n}">${n}</button>`
        )
        .join('') +
      `<button class="page-btn" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>下一页 ›</button>`;
  }

  function updateUrl() {
    const params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== '全部') params.set('category', state.category);
    if (state.page > 1) params.set('page', state.page);
    const qs = params.toString();
    history.replaceState(null, '', '/explore.html' + (qs ? '?' + qs : ''));
  }
})();
