/* 后台审核：统计、筛选、通过/驳回/删除 */
(function () {
  'use strict';

  const { api, esc, timeAgo, toast } = Hana;

  let me = null;
  let status = 'pending';
  let keyword = '';
  let stats = null;
  let rows = [];

  document.addEventListener('DOMContentLoaded', () => {
    Hana.ready.then(init);
  });

  async function init() {
    me = Hana.getUser();
    if (!me) {
      location.href = '/login.html?redirect=' + encodeURIComponent('/admin.html');
      return;
    }
    if (me.role !== 'admin') {
      document.getElementById('adminRoot').innerHTML = `
        <div class="empty">
          <img src="/img/empty.svg" alt="">
          <p>这个页面只有管理员可以访问</p>
          <div class="tiny muted" style="margin-bottom:14px">演示用管理员账号：admin / admin123</div>
          <a class="btn btn-primary" href="/">回到首页</a>
        </div>`;
      return;
    }
    renderSkeleton();
    await Promise.all([loadStats(), loadList()]);
  }

  function renderSkeleton() {
    document.getElementById('adminRoot').innerHTML = `
      <div class="admin-stats" id="stats">
        ${Array.from({ length: 4 }, () => '<div class="skeleton" style="height:86px;border-radius:16px"></div>').join('')}
      </div>
      <div class="admin-toolbar">
        <div class="chip-row" id="statusTabs" style="padding:0">
          <button class="chip active" data-status="pending">待审核</button>
          <button class="chip" data-status="approved">已通过</button>
          <button class="chip" data-status="rejected">已驳回</button>
          <button class="chip" data-status="all">全部</button>
        </div>
        <form class="row" id="searchForm" style="margin-left:auto">
          <input class="input" id="adminSearch" placeholder="搜索标题" style="width:200px;height:38px">
          <button class="btn btn-sm" type="submit">搜索</button>
        </form>
      </div>
      <div class="admin-table">
        <div class="admin-row admin-head">
          <div>封面</div><div>标题 / 分类</div><div>作者</div><div>状态</div><div>提交时间</div><div style="text-align:right">操作</div>
        </div>
        <div id="rows"><div class="admin-empty">加载中…</div></div>
      </div>`;

    document.getElementById('statusTabs').addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      status = chip.dataset.status;
      document.querySelectorAll('#statusTabs .chip').forEach((c) => c.classList.toggle('active', c === chip));
      loadList();
    });

    document.getElementById('searchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      keyword = document.getElementById('adminSearch').value.trim();
      loadList();
    });

    document.getElementById('rows').addEventListener('click', onRowAction);
  }

  async function loadStats() {
    try {
      stats = await api('/api/admin/stats');
      const cards = [
        ['待审核', stats.pending, 'var(--accent)'],
        ['已通过', stats.approved, 'var(--green)'],
        ['已驳回', stats.rejected, 'var(--gold)'],
        ['用户 / 评论', `${stats.users} / ${stats.comments}`, 'var(--text)']
      ];
      document.getElementById('stats').innerHTML = cards
        .map(
          ([label, value, color]) => `
          <div class="stat-card">
            <div class="v" style="color:${color}">${value}</div>
            <div class="l">${label}</div>
          </div>`
        )
        .join('');
    } catch (err) {
      toast(err.message, 'err');
    }
  }

  async function loadList() {
    const box = document.getElementById('rows');
    if (!box) return;
    box.innerHTML = '<div class="admin-empty">加载中…</div>';
    try {
      const params = new URLSearchParams({ status });
      if (keyword) params.set('q', keyword);
      const data = await api('/api/admin/recipes?' + params.toString());
      rows = data.items;
      if (!rows.length) {
        box.innerHTML = `<div class="admin-empty">${keyword ? '没有匹配的菜谱' : '这里空空如也'}</div>`;
        return;
      }
      box.innerHTML = rows.map(rowHTML).join('');
    } catch (err) {
      box.innerHTML = `<div class="admin-empty">${esc(err.message)}</div>`;
    }
  }

  function statusBadge(s) {
    if (s === 'pending') return '<span class="badge badge-gold">待审核</span>';
    if (s === 'approved') return '<span class="badge badge-green">已通过</span>';
    return '<span class="badge badge-red">已驳回</span>';
  }

  function rowHTML(r) {
    return `
      <div class="admin-row" data-id="${r.id}">
        <div><img src="${esc(r.cover)}" alt=""></div>
        <div>
          <div style="font-weight:600;margin-bottom:3px">${esc(r.title)}</div>
          <div class="tiny muted">${esc(r.category)} · ${esc(r.difficulty)} · ${r.ingredients.length} 种食材</div>
        </div>
        <div class="tiny">${esc(r.author_name)}</div>
        <div>${statusBadge(r.status)}</div>
        <div class="tiny muted">${timeAgo(r.created_at)}</div>
        <div class="admin-actions">
          <a class="btn btn-sm btn-ghost" href="/recipe.html?id=${r.id}" target="_blank" rel="noopener">查看</a>
          ${
            r.status !== 'approved'
              ? `<button class="btn btn-sm" data-act="approve" style="color:var(--green);border-color:rgba(75,122,82,.35)">通过</button>`
              : ''
          }
          ${
            r.status !== 'rejected'
              ? `<button class="btn btn-sm" data-act="reject" style="color:var(--gold);border-color:rgba(216,154,46,.35)">驳回</button>`
              : ''
          }
          <button class="btn btn-sm btn-ghost" data-act="delete" style="color:#c0392b">删除</button>
        </div>
      </div>`;
  }

  async function onRowAction(e) {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const id = Number(btn.closest('.admin-row').dataset.id);
    const act = btn.dataset.act;
    const row = rows.find((r) => r.id === id);
    if (!row) return;

    if (act === 'approve') {
      if (!confirm(`通过《${row.title}》？通过后会立即公开。`)) return;
      await review(id, 'approve');
    } else if (act === 'reject') {
      const reason = prompt('填写驳回原因（会显示给作者）：', '内容描述过于简单，建议补充步骤细节');
      if (reason === null) return;
      await review(id, 'reject', reason);
    } else if (act === 'delete') {
      if (!confirm(`彻底删除《${row.title}》？该操作不可恢复。`)) return;
      try {
        await api('/api/recipes/' + id, { method: 'DELETE' });
        toast('已删除');
        afterChange();
      } catch (err) {
        toast(err.message, 'err');
      }
    }
  }

  async function review(id, action, reason) {
    try {
      await api(`/api/admin/recipes/${id}/review`, { method: 'POST', body: { action, reason } });
      toast(action === 'approve' ? '已通过审核' : '已驳回');
      afterChange();
    } catch (err) {
      toast(err.message, 'err');
    }
  }

  function afterChange() {
    loadStats();
    loadList();
  }
})();
