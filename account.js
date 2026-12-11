/* ============================================================
   账号页：登录 / 注册 / 个人主页
   —— 登录用 Supabase Auth（邮箱 + 密码），全程不发邮件；
   —— 昵称、简介存在 public.profiles，靠 RLS 限制只能改自己的。
   ============================================================ */
(function (window, document) {
  'use strict';

  if (!window.SiteCore) return;
  var core = window.SiteCore;

  var guestPanel = document.querySelector('[data-auth-guest]');
  var userPanel = document.querySelector('[data-auth-user]');
  var guestMsg = document.querySelector('[data-guest-msg]');
  var userMsg = document.querySelector('[data-user-msg]');
  var loginForm = document.querySelector('[data-form-login]');
  var signupForm = document.querySelector('[data-form-signup]');
  var profileForm = document.querySelector('[data-form-profile]');
  var myList = document.querySelector('[data-my-list]');
  var logoutBtn = document.querySelector('[data-action-logout]');

  var sb = null;
  try {
    sb = core.getClient();
  } catch (err) {
    setMsg(guestMsg, err.message, 'error');
    return;
  }

  var currentUser = null;

  function setMsg(node, text, kind) {
    if (!node) return;
    node.textContent = text || '';
    node.className = 'form-msg' + (kind ? ' is-' + kind : '');
  }

  /* ---------- 提交中：按钮转圈 + 表单 aria-busy ----------
     label 可以指定阶段文案（正在登录… / 正在进入…），
     第一次调用时把原始文案存进 data-label，恢复时还原。 */
  function busy(form, on, label) {
    if (!form) return;
    var btn = form.querySelector('button[type="submit"]');
    if (!btn) return;
    if (on) {
      if (!btn.dataset.label) btn.dataset.label = btn.textContent;
      btn.disabled = true;
      btn.classList.add('is-loading');
      btn.textContent = label || '处理中…';
      form.setAttribute('aria-busy', 'true');
    } else {
      btn.disabled = false;
      btn.classList.remove('is-loading');
      btn.textContent = btn.dataset.label || '提交';
      form.removeAttribute('aria-busy');
    }
  }

  /* ---------- 登录 / 注册切换 ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function (tab) {
    tab.addEventListener('click', function () {
      var want = tab.getAttribute('data-tab');
      Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function (t) {
        t.classList.toggle('is-active', t === tab);
      });
      if (loginForm) loginForm.hidden = want !== 'login';
      if (signupForm) signupForm.hidden = want !== 'signup';
      setMsg(guestMsg, '');
    });
  });

  /* ---------- 登录 ---------- */
  if (loginForm) {
    loginForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = loginForm.elements.email.value.trim();
      var password = loginForm.elements.password.value;

      setMsg(guestMsg, '正在验证账号，请稍候…');
      busy(loginForm, true, '正在登录…');

      sb.auth.signInWithPassword({ email: email, password: password }).then(function (res) {
        if (res.error) {
          busy(loginForm, false);
          setMsg(guestMsg, core.errorText(res.error), 'error');
          return;
        }
        // 成功后不急着跳：先把按钮换成"正在进入…"，让反馈看得见
        var next = new URLSearchParams(window.location.search).get('next');
        busy(loginForm, true, '正在进入…');
        setMsg(guestMsg, '登录成功，正在进入…', 'ok');
        window.setTimeout(function () {
          window.location.href = core.safeNext(next, 'account.html');
        }, 600);
      });
    });
  }

  /* ---------- 注册 ---------- */
  /* 密码强度：监听密码输入，实时显示 弱(红)/一般(黄)/不错(绿) */
  var pwInput = signupForm ? signupForm.elements.password : null;
  var pwMeter = document.querySelector('[data-pw-meter]');
  var pwBar = document.querySelector('[data-pw-bar]');
  var pwText = document.querySelector('[data-pw-text]');

  function pwStrength(pw) {
    var types = 0;
    if (/[a-z]/.test(pw)) types++;
    if (/[A-Z]/.test(pw)) types++;
    if (/\d/.test(pw)) types++;
    if (/[^a-zA-Z0-9]/.test(pw)) types++;
    if (pw.length < 8 || types <= 1) return 0;  // 弱
    if (types >= 3) return 2;                    // 强
    return 1;                                     // 中
  }

  if (pwInput && pwMeter && pwBar && pwText) {
    pwInput.addEventListener('input', function () {
      var pw = pwInput.value;
      if (!pw) { pwMeter.hidden = true; return; }
      pwMeter.hidden = false;
      var level = pwStrength(pw);
      var cls = level === 0 ? 'is-weak' : (level === 1 ? 'is-mid' : 'is-strong');
      var txt = level === 0 ? '密码较弱' : (level === 1 ? '密码一般' : '密码不错');
      pwBar.className = cls;
      pwText.className = 'pw-meter-text ' + cls;
      pwText.textContent = txt;
    });
  }

  if (signupForm) {
    signupForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var username = signupForm.elements.username.value.trim();
      var email = signupForm.elements.email.value.trim();
      var password = signupForm.elements.password.value;

      if (username.length < 3 || username.length > 20) {
        setMsg(guestMsg, '昵称要 3–20 个字符', 'error');
        return;
      }
      if (password.length < 8) {
        setMsg(guestMsg, '密码至少 8 位', 'error');
        return;
      }
      var confirm = signupForm.elements.confirm.value;
      if (password !== confirm) {
        setMsg(guestMsg, '两次密码不一致，请重新输入', 'error');
        return;
      }

      setMsg(guestMsg, '正在创建账号，请稍候…');
      busy(signupForm, true, '正在注册…');

      sb.auth.signUp({
        email: email,
        password: password,
        options: { data: { username: username } }
      }).then(function (res) {
        if (res.error) {
          busy(signupForm, false);
          setMsg(guestMsg, core.errorText(res.error), 'error');
          return;
        }

        // 站点配置成"不发确认邮件"时，这里会直接带回 session
        if (res.data && res.data.session) {
          var next = new URLSearchParams(window.location.search).get('next');
          busy(signupForm, true, '正在进入…');
          setMsg(guestMsg, '注册成功，正在进入你的主页…', 'ok');
          window.setTimeout(function () {
            window.location.href = core.safeNext(next, 'account.html');
          }, 700);
          return;
        }

        busy(signupForm, false);
        setMsg(guestMsg,
          '账号已创建，但项目的"确认邮件"还开着，而本站不发送邮件。请到 Supabase 控制台关闭 Confirm email 后再登录，或联系站长手动确认。',
          'error');
      });
    });
  }

  /* ---------- 退出登录 ---------- */
  if (logoutBtn) {
    logoutBtn.addEventListener('click', function () {
      if (logoutBtn.disabled) return;
      logoutBtn.disabled = true;
      logoutBtn.classList.add('is-loading');
      logoutBtn.textContent = '正在退出…';
      setMsg(userMsg, '正在退出登录，请稍候…');
      sb.auth.signOut().then(function () {
        window.location.href = 'index.html';
      });
    });
  }
  /* ---------- 已登录：个人主页 ---------- */
  function showGuest() {
    if (guestPanel) guestPanel.hidden = false;
    if (userPanel) userPanel.hidden = true;
  }

  function fillProfile(user, profile) {
    var name = (profile && profile.username) ? profile.username : '未命名用户';

    var nameEl = document.querySelector('[data-profile-name]');
    if (nameEl) nameEl.textContent = name;

    var av = document.querySelector('[data-profile-avatar]');
    if (av) {
      av.textContent = core.firstChar(name);
      av.style.setProperty('--gb-hue', core.hueOf(name));
    }

    var meta = document.querySelector('[data-profile-meta]');
    if (meta) {
      var parts = [];
      if (user.email) parts.push(user.email);
      if (profile && profile.created_at) parts.push('注册于 ' + core.fmtTime(profile.created_at).slice(0, 10));
      if (profile && profile.trust_level >= 1) parts.push('信任用户');
      if (profile && profile.is_banned) {
        parts.push(profile.banned_until
          ? '封禁至 ' + core.fmtTime(profile.banned_until)
          : '已限制发言');
      }
      meta.textContent = parts.join(' · ');
    }

    // 封禁提示条：写清楚到什么时候、封多久、怎么申诉
    var banNote = document.querySelector('[data-ban-note]');
    if (banNote) {
      if (profile && profile.is_banned) {
        var line = '该账号正在封禁期';
        if (profile.banned_until) line += '，' + core.fmtTime(profile.banned_until) + ' 自动解除';
        else line += '（永久限制）';
        line += '。期间不能发留言、不能用站内下载。';
        if (profile.ban_reason) line += '原因：' + profile.ban_reason + '。';
        line += '申诉请发邮件到 13220182156@163.com。';
        banNote.hidden = false;
        banNote.textContent = line;
      } else {
        banNote.hidden = true;
        banNote.textContent = '';
      }
    }

    if (profileForm) {
      var isGuest = !!(profile && profile.is_guest);
      profileForm.elements.username.value = name;
      profileForm.elements.bio.value = (profile && profile.bio) || '';

      // 游客号改不了资料：数据库那边 RLS 也挡着（10_guest_pass.sql），
      // 这里把表单禁掉，免得点了保存没反应还以为是坏了。
      profileForm.elements.username.disabled = isGuest;
      profileForm.elements.bio.disabled = isGuest;

      var saveBtn = profileForm.querySelector('button[type="submit"]');
      if (saveBtn) {
        saveBtn.disabled = isGuest;
        saveBtn.textContent = isGuest ? '游客号不能改资料' : '保存';
      }

      var guestHint = document.querySelector('[data-guest-hint]');
      if (guestHint) guestHint.hidden = !isGuest;
    }
  }

  function withdrawMine(id, btnEl) {
    btnEl.disabled = true;
    btnEl.classList.add('is-loading');
    btnEl.textContent = '撤回中…';
    sb.from('messages').update({ status: 'withdrawn' }).eq('id', id).then(function (res) {
      if (res.error) {
        btnEl.disabled = false;
        btnEl.classList.remove('is-loading');
        btnEl.textContent = '撤回这条留言';
        setMsg(userMsg, '撤回失败：' + core.errorText(res.error), 'error');
        return;
      }
      setMsg(userMsg, '已撤回。', 'ok');
      loadMine(currentUser);
    });
  }

  function loadMine(user) {
    if (!myList) return;
    myList.innerHTML = '<li class="gb-empty">正在加载…</li>';

    sb.from('messages')
      .select('id,body,status,created_at,author_id,profiles!messages_author_fkey(username)')
      .eq('author_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50)
      .then(function (res) {
        if (res.error) {
          myList.innerHTML = '';
          setMsg(userMsg, '留言读取失败：' + core.errorText(res.error), 'error');
          return;
        }

        var rows = res.data || [];
        if (!rows.length) {
          myList.innerHTML = '<li class="gb-empty">还没发过留言。</li>';
          return;
        }
        if (!window.GBUI) {
          myList.innerHTML = '<li class="gb-empty">渲染脚本没加载成功，请刷新页面。</li>';
          return;
        }
        window.GBUI.renderList(myList, rows, { mine: true, onWithdraw: withdrawMine });
      });
  }

  function loadProfile(user) {
    if (userPanel) userPanel.hidden = false;
    if (guestPanel) guestPanel.hidden = true;

    loadProfileRow(user).then(function (res) {
      if (res.error || !res.data) {
        fillProfile(user, null);
        setMsg(userMsg, res.error
          ? '资料读取失败：' + core.errorText(res.error)
          : '你的资料行不存在（多半是注册时的建资料触发器没生效），重新执行一次 01_schema.sql 即可', 'error');
        return;
      }
      fillProfile(user, res.data);
      loadMine(user);
    });
  }

  /* 读自己的资料。
     07_hide_profile_flags.sql 之后 trust_level / is_banned 不再对表开放，
     要走 gb_my_profile()；函数不存在（07 还没执行）时退回直读。 */
  function loadProfileRow(user) {
    return Promise.resolve(sb.rpc('gb_my_profile')).then(function (res) {
      if (!res.error) {
        return { data: (res.data || [])[0] || null, error: null };
      }
      return Promise.resolve(
        sb.from('profiles')
          .select('username,bio,trust_level,is_banned,created_at')
          .eq('id', user.id)
          .single()
      ).then(function (r2) {
        return { data: r2.data || null, error: r2.error || null };
      });
    });
  }

  /* ---------- 保存昵称 / 简介 ---------- */
  if (profileForm) {
    profileForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!currentUser) return;

      var username = profileForm.elements.username.value.trim();
      var bio = profileForm.elements.bio.value.trim();

      if (username.length < 3 || username.length > 20) {
        setMsg(userMsg, '昵称要 3–20 个字符', 'error');
        return;
      }

      setMsg(userMsg, '正在保存…');
      busy(profileForm, true, '正在保存…');

      sb.from('profiles')
        .update({ username: username, bio: bio })
        .eq('id', currentUser.id)
        .then(function (res) {
          busy(profileForm, false);
          if (res.error) {
            setMsg(userMsg, '保存失败：' + core.errorText(res.error), 'error');
            return;
          }
          // trust_level / is_banned 已经不对表开放，update 之后重新读一次（走 RPC）
          loadProfileRow(currentUser).then(function (r2) {
            fillProfile(currentUser, r2.data || null);
            setMsg(userMsg, '已保存。', 'ok');
          });
        });
    });
  }

  /* ---------- 启动 ---------- */
  core.session().then(function (s) {
    if (!s || !s.user) {
      showGuest();
      return;
    }
    currentUser = s.user;
    loadProfile(s.user);
  });

  core.onAuthChange(function (s, event) {
    if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return;
    if (!s || !s.user) {
      currentUser = null;
      showGuest();
      return;
    }
    currentUser = s.user;
    loadProfile(s.user);
  });
})(window, document);
