/* ============================================================
   站长后台 · 下载统计 admin-stats.js
   —— 数据走 dl_stats() RPC（内部判权，客户端读不到 downloads 表）。
   —— 等 admin.js 判权通过后（admin:ready）才加载。
   ============================================================ */
(function (window, document) {
  'use strict';
  if (!window.SiteCore) return;
  var core = window.SiteCore;

  var host = document.querySelector('[data-stats]');
  var timelineHost = document.querySelector('[data-dl-timeline]');
  if (!host && !timelineHost) return;

  var sb = null;
  try { sb = core.getClient(); } catch (err) {
    host.innerHTML = '';
    host.appendChild(el('p', 'form-hint', '统计不可用：' + err.message));
    return;
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function load() {
    if (!host) return;
    host.innerHTML = '';
    host.appendChild(el('p', 'form-hint', '加载中…'));
    sb.rpc('dl_stats').then(function (res) {
      if (res.error) {
        host.innerHTML = '';
        host.appendChild(el('p', 'form-hint', '统计读取失败：' + core.errorText(res.error)));
        return;
      }
      render(res.data || {});
    });
  }

  function render(data) {
    host.innerHTML = '';
    var total = data.total || 0;
    var top = data.top || [];
    var days = data.days || [];

    // ---- 概览卡片 ----
    var grid = el('div', 'adm-stat-grid');
    grid.appendChild(stat(total, '总下载次数'));
    grid.appendChild(stat(top.length, '被下载的项目数'));
    var todayCnt = days.length ? days[days.length - 1].cnt : 0;
    grid.appendChild(stat(todayCnt, '今天下载'));
    grid.appendChild(stat(top.length ? top[0].cnt : 0, '最高单项'));
    host.appendChild(grid);

    // ---- 近 30 天趋势 ----
    var trendTitle = el('h3', 'adm-card-title', '近 30 天下载趋势');
    trendTitle.style.marginTop = '26px';
    host.appendChild(trendTitle);
    host.appendChild(trend(days));

  }

  function stat(n, label) {
    var box = el('div', 'adm-stat');
    box.appendChild(el('b', null, String(n)));
    box.appendChild(el('span', null, label));
    return box;
  }

  function trend(days) {
    if (!days || !days.length) return el('p', 'form-hint', '还没有下载记录。');
    var max = 1;
    days.forEach(function (d) { if (d.cnt > max) max = d.cnt; });

    var W = 640, H = 200;
    var padL = 6, padR = 6, padT = 10, padB = 24;
    var n = days.length;
    var stepX = n > 1 ? (W - padL - padR) / (n - 1) : 0;
    var innerH = H - padT - padB;

    function px(i) { return padL + i * stepX; }
    function py(v) { return padT + innerH - (v / max) * innerH; }

    var NS = 'http://www.w3.org/2000/svg';
    function svgEl(tag, attrs) {
      var node = document.createElementNS(NS, tag);
      for (var k in attrs) node.setAttribute(k, attrs[k]);
      return node;
    }

    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, width: '100%' });
    svg.style.display = 'block';

    // 渐变面积填充
    var defs = svgEl('defs');
    var grad = svgEl('linearGradient', { id: 'trendFill', x1: '0', y1: '0', x2: '0', y2: '1' });
    var s1 = svgEl('stop', { offset: '0', 'stop-color': '#e3c274', 'stop-opacity': '0.32' });
    var s2 = svgEl('stop', { offset: '1', 'stop-color': '#e3c274', 'stop-opacity': '0' });
    grad.appendChild(s1);
    grad.appendChild(s2);
    defs.appendChild(grad);
    svg.appendChild(defs);

    // 面积
    var areaPts = padL + ',' + (padT + innerH);
    days.forEach(function (d, i) { areaPts += ' ' + px(i) + ',' + py(d.cnt); });
    areaPts += ' ' + px(n - 1) + ',' + (padT + innerH);
    svg.appendChild(svgEl('polygon', { points: areaPts, fill: 'url(#trendFill)', stroke: 'none' }));

    // 折线
    var linePts = '';
    days.forEach(function (d, i) { linePts += (i ? ' ' : '') + px(i) + ',' + py(d.cnt); });
    svg.appendChild(svgEl('polyline', {
      points: linePts, fill: 'none', stroke: '#e3c274',
      'stroke-width': '2', 'stroke-linejoin': 'round', 'stroke-linecap': 'round'
    }));

    // 数据点（带悬停提示）
    days.forEach(function (d, i) {
      if (!d.cnt) return;
      var c = svgEl('circle', { cx: px(i), cy: py(d.cnt), r: '2.6', fill: '#e3c274' });
      var t = svgEl('title');
      t.textContent = d.day + ' · ' + d.cnt + ' 次';
      c.appendChild(t);
      svg.appendChild(c);
    });

    // 日期标签
    var labels = el('div', 'adm-bar-labels');
    days.forEach(function (d, i) {
      var span = el('span');
      if (i % 5 === 0 || i === days.length - 1) span.textContent = shortDay(d.day);
      labels.appendChild(span);
    });

    var wrap = el('div');
    wrap.appendChild(svg);
    wrap.appendChild(labels);
    return wrap;
  }

  function shortDay(day) {
    var m = /^\d{4}-(\d{2})-(\d{2})$/.exec(day || '');
    return m ? m[1] + '-' + m[2] : day;
  }

  /* ---------- 下载时间轴：最近 100 条，含下载人 ---------- */
  function loadTimeline() {
    if (!timelineHost) return;
    timelineHost.innerHTML = '';
    timelineHost.appendChild(el('p', 'form-hint', '加载中…'));
    sb.rpc('dl_timeline', { p_limit: 100 }).then(function (res) {
      if (res.error) {
        timelineHost.innerHTML = '';
        timelineHost.appendChild(el('p', 'form-hint', '时间轴读取失败：' + core.errorText(res.error)));
        return;
      }
      renderTimeline(res.data || []);
    });
  }

  function renderTimeline(rows) {
    if (!timelineHost) return;
    timelineHost.innerHTML = '';
    if (!rows.length) {
      timelineHost.appendChild(el('p', 'form-hint', '还没有下载记录。'));
      return;
    }

    var table = el('table', 'adm-table');
    var thead = el('thead');
    var hr = el('tr');
    hr.appendChild(el('th', null, '时间'));
    hr.appendChild(el('th', null, '下载人'));
    hr.appendChild(el('th', null, '软件 / 文件'));
    thead.appendChild(hr);
    table.appendChild(thead);

    var tbody = el('tbody');
    rows.forEach(function (r) {
      var tr = el('tr');
      tr.appendChild(el('td', 'dim', core.fmtTime(r.ts)));
      tr.appendChild(el('td', null, r.username || '未知'));
      tr.appendChild(el('td', null, r.key || 'unknown'));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    timelineHost.appendChild(table);
  }

  document.addEventListener('admin:ready', function () {
    load();
    loadTimeline();
  });
})(window, document);
