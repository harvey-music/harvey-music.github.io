/* ============================================================
   Arthur Studio · 后台「系统健康」真实监测 admin-health.js
   —— 进入后台自动探测四项服务，显示状态与响应时间。
   —— 前三项为真实 HTTP 状态；COS 因未开跨域，仅判断连通性。
   ============================================================ */
(function (window, document) {
  'use strict';

  var host = document.querySelector('[data-as-health]');
  if (!host) return;

  var core = window.SiteCore;
  var sb = null;
  try { sb = (core && typeof core.getClient === 'function') ? core.getClient() : null; }
  catch (err) { sb = null; }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  var COS_URL = 'https://arthur-soft-1527701355.cos.ap-beijing.myqcloud.com/TransferSetup_V1.2.1.exe';

  var services = [
    {
      name: 'GitHub Pages 托管',
      desc: '静态页面托管与发布',
      probe: function () {
        return fetch('index.html', { cache: 'no-store' }).then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
        });
      }
    },
    {
      name: '静态资源',
      desc: 'logo / 图片等站点资源',
      probe: function () {
        return fetch('logo-mark.png', { cache: 'no-store' }).then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
        });
      }
    },
    {
      name: '数据服务（Supabase）',
      desc: '账号、留言与公告数据',
      probe: function () {
        if (!sb) return Promise.reject(new Error('Supabase 客户端未加载'));
        return sb.from('notices').select('id').limit(1).then(function (res) {
          if (res.error) throw res.error;
        });
      }
    },
    {
      name: '下载存储（COS）',
      desc: '软件安装包对象存储',
      cosOnly: true,
      probe: function () {
        // COS 未开跨域，用 no-cors 判断「能否连上」；拿不到状态码。
        return fetch(COS_URL, { method: 'HEAD', mode: 'no-cors', cache: 'no-store' });
      }
    }
  ];

  // 渲染卡片
  var grid = el('div', 'adm2-demo-grid');
  var items = [];

  services.forEach(function (s) {
    var card = el('div', 'adm2-demo-card');
    card.appendChild(el('h4', null, s.name));
    card.appendChild(el('p', null, s.desc));
    var dot = el('span', 'adm2-dot adm2-dot--na', '等待检测');
    card.appendChild(dot);
    grid.appendChild(card);
    items.push({ s: s, dot: dot });
  });
  host.appendChild(grid);

  // 重新检测按钮
  var btnWrap = el('div');
  btnWrap.style.marginTop = '16px';
  var recheck = el('button', 'btn btn-ghost btn--sm', '重新检测');
  recheck.type = 'button';
  btnWrap.appendChild(recheck);
  host.appendChild(btnWrap);

  var meta = el('p', 'form-hint', '进入后台自动检测一次；前三项为真实状态与响应时间，COS 因未开跨域仅判断连通性。');
  meta.style.marginTop = '12px';
  host.appendChild(meta);

  function setState(dot, state, text) {
    dot.className = 'adm2-dot adm2-dot--' + state;
    dot.textContent = text;
  }

  function run() {
    items.forEach(function (it) {
      setState(it.dot, 'na', '检测中…');
      var t0 = Date.now();
      Promise.resolve(it.s.probe())
        .then(function () {
          var ms = Date.now() - t0;
          if (it.s.cosOnly) {
            setState(it.dot, 'ok', '可达 · ' + ms + 'ms');
          } else {
            setState(it.dot, 'ok', '正常 · ' + ms + 'ms');
          }
        })
        .catch(function () {
          var ms = Date.now() - t0;
          setState(it.dot, 'err', it.s.cosOnly ? '连不上 · ' + ms + 'ms' : '异常 · ' + ms + 'ms');
        });
    });
  }

  recheck.addEventListener('click', run);
  document.addEventListener('admin:ready', run);
})(window, document);
