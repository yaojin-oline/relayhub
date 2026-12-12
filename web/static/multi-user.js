;(function (global) {
  'use strict';

  const authState = {
    checked: false,
    authenticated: false,
    user: null,
    users: [],
    usersLoaded: false,
    usersLoading: false,
    usersError: '',
    regChallenge: null,
    resetChallenge: null,
    regCooldownUntil: 0,
    resetCooldownUntil: 0,
    gateMode: 'login', // 'login' | 'register' | 'reset' | 'force-password'
    gateOpen: false,
    gateRequired: false,
    pendingResolve: null,
  };

  function app() {
    return global.RelayHubApp || {};
  }

  function esc(v) {
    return app().esc ? app().esc(v) : String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function icon(name, size = 16) {
    return app().icon ? app().icon(name, size) : '';
  }

  function toast(msg, type = 'info', timeout = 4200) {
    if (app().toast) app().toast(msg, type, timeout);
  }

  function api(path, options = {}) {
    return app().api(path, options);
  }

  function fmtDateTime(iso) {
    return app().fmtDateTime ? app().fmtDateTime(iso) : (iso || '—');
  }

  function isOwner() {
    return !!(authState.authenticated && authState.user && authState.user.role === 'owner');
  }

  function brandLogoMark(size = 28) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">
      <g transform="rotate(-15 32 32)"><path d="M 32 10 A 22 22 0 0 1 53.78 28.92 A 5.5 5.5 0 0 1 43.00 30.46 A 11 11 0 0 0 32 21 A 5.5 5.5 0 0 1 32 10 Z" fill="#60A5FA"/></g>
      <g transform="rotate(105 32 32)"><path d="M 32 10 A 22 22 0 0 1 53.78 28.92 A 5.5 5.5 0 0 1 43.00 30.46 A 11 11 0 0 0 32 21 A 5.5 5.5 0 0 1 32 10 Z" fill="currentColor"/></g>
      <g transform="rotate(225 32 32)"><path d="M 32 10 A 22 22 0 0 1 53.78 28.92 A 5.5 5.5 0 0 1 43.00 30.46 A 11 11 0 0 0 32 21 A 5.5 5.5 0 0 1 32 10 Z" fill="#71717A"/></g>
      <circle cx="32" cy="32" r="4" fill="currentColor"/>
    </svg>`;
  }

  function roleBadge(role) {
    return role === 'owner'
      ? '<span class="pill blue">管理员</span>'
      : '<span class="pill muted">成员</span>';
  }

  function enabledBadge(enabled) {
    return enabled
      ? '<span class="pill ok">启用</span>'
      : '<span class="pill danger">已停用</span>';
  }

  async function refreshMe() {
    try {
      const data = await api('/auth/me', { skipAuthIntercept: true });
      authState.checked = true;
      authState.authenticated = !!(data && data.authenticated && data.user);
      authState.user = authState.authenticated ? data.user : null;
    } catch (_) {
      authState.checked = true;
      authState.authenticated = false;
      authState.user = null;
    }
    renderTopbarAccount();
    return authState;
  }

  function renderTopbarAccount() {
    const slot = document.getElementById('rhAccountSlot');
    if (!slot) return;
    if (authState.authenticated && authState.user) {
      const u = authState.user;
      const roleText = u.role === 'owner' ? '管理员' : '成员';
      slot.innerHTML = `<button type="button" class="rh-btn ghost rh-account-chip" id="rhAccountBtn" title="当前登录账号：${esc(u.username)}（${roleText}）">
        ${icon('users', 14)}
        <span class="rh-account-name">${esc(u.username)}</span>
        <span class="rh-account-role${u.role === 'owner' ? ' owner' : ''}">${roleText}</span>
      </button>`;
      document.getElementById('rhAccountBtn')?.addEventListener('click', (e) => {
        openAccountPopover(e.currentTarget);
      });
    } else {
      slot.innerHTML = `<button type="button" class="rh-btn ghost rh-account-chip" id="rhLoginTopBtn" title="登录账号或管理多用户设置">
        ${icon('login', 14)}
        <span>登录</span>
      </button>`;
      document.getElementById('rhLoginTopBtn')?.addEventListener('click', () => {
        openAuthGate('login', { required: false });
      });
    }
  }

  function openAccountPopover(triggerEl) {
    const u = authState.user;
    if (!u) return;
    const popoverApi = app();
    if (!popoverApi.openPopover) {
      location.hash = '#/settings/account';
      return;
    }
    const el = document.createElement('div');
    el.className = 'popover-menu rh-account-menu';
    el.innerHTML = `
      <div class="rh-account-menu-head">
        <div class="rh-account-menu-user">${esc(u.username)}</div>
        <div class="rh-account-menu-meta">${roleBadge(u.role)} <span class="tiny dim">ID #${u.id}</span></div>
      </div>
      <div class="popover-sep"></div>
      <button type="button" class="menu-item" data-acc-act="settings">${icon('users', 14)}<span>账号与用户设置</span></button>
      <button type="button" class="menu-item" data-acc-act="password">${icon('key', 14)}<span>修改我的密码</span></button>
      <div class="popover-sep"></div>
      <button type="button" class="menu-item danger" data-acc-act="logout">${icon('login', 14)}<span>退出登录</span></button>
    `;
    el.addEventListener('click', async (ev) => {
      const btn = ev.target.closest('[data-acc-act]');
      if (!btn) return;
      popoverApi.closeActivePopover?.(false, true);
      const act = btn.dataset.accAct;
      if (act === 'settings') {
        location.hash = '#/settings/account';
      } else if (act === 'password') {
        openSelfPasswordModal();
      } else if (act === 'logout') {
        await handleLogout();
      }
    });
    popoverApi.openPopover({ el, trigger: triggerEl, align: 'right', minWidth: 210 });
  }

  async function handleLogout() {
    try {
      await api('/auth/logout', { method: 'POST', body: {}, skipAuthIntercept: true });
    } catch (err) {
      toast(err.message || '退出登录失败', 'err');
      return;
    }
    authState.authenticated = false;
    authState.user = null;
    authState.users = [];
    authState.usersLoaded = false;
    renderTopbarAccount();
    toast('已退出登录', 'info', 2500);
    const st = app().state;
    const multiOn = !!(st && st.settings && st.settings.multi_user_enabled);
    if (multiOn) {
      openAuthGate('login', { required: true });
    } else if (st && st.route === 'settings' && st.settingsTab === 'account') {
      app().paintSettingsPanel?.('account');
    }
  }

  function closeAuthGate(resolved = false) {
    const el = document.getElementById('rhAuthGateOverlay');
    if (el) el.remove();
    authState.gateOpen = false;
    authState.gateRequired = false;
    if (authState.pendingResolve) {
      const fn = authState.pendingResolve;
      authState.pendingResolve = null;
      fn(resolved);
    }
  }

  function startCooldown(btnId, untilTs, defaultLabel) {
    const tick = () => {
      const btn = document.getElementById(btnId);
      if (!btn) return;
      const left = Math.ceil((untilTs - Date.now()) / 1000);
      if (left > 0) {
        btn.disabled = true;
        btn.textContent = `${left}s 后重发`;
        setTimeout(tick, 1000);
      } else {
        btn.disabled = false;
        btn.textContent = defaultLabel;
      }
    };
    tick();
  }

  function openAuthGate(mode = 'login', { required = true, notice = '', noticeType = 'info' } = {}) {
    if (authState.gateOpen) {
      authState.gateMode = mode;
      authState.gateRequired = authState.gateRequired || required;
      paintAuthGate(notice, noticeType);
      return Promise.resolve(true);
    }
    authState.gateOpen = true;
    authState.gateMode = mode;
    authState.gateRequired = required;
    return new Promise((resolve) => {
      authState.pendingResolve = resolve;
      let overlay = document.getElementById('rhAuthGateOverlay');
      if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'rhAuthGateOverlay';
        overlay.className = 'terms-gate-overlay auth-gate-overlay';
        document.body.appendChild(overlay);
      }
      paintAuthGate(notice, noticeType);
    });
  }

  function paintAuthGate(notice = '', noticeType = 'info') {
    const overlay = document.getElementById('rhAuthGateOverlay');
    if (!overlay) return;
    const mode = authState.gateMode;
    const isForce = mode === 'force-password';
    const canDismiss = !authState.gateRequired && !isForce;

    const tabsHtml = isForce ? '' : `
      <div class="auth-tabs" role="tablist">
        <button type="button" class="auth-tab${mode === 'login' ? ' active' : ''}" data-auth-tab="login">登录</button>
        <button type="button" class="auth-tab${mode === 'register' ? ' active' : ''}" data-auth-tab="register">邮箱注册</button>
        <button type="button" class="auth-tab${mode === 'reset' ? ' active' : ''}" data-auth-tab="reset">找回密码</button>
      </div>`;

    const noticeHtml = notice
      ? `<div class="notice ${esc(noticeType)}" id="authGateNotice" style="margin-bottom:14px">${esc(notice)}</div>`
      : `<div class="notice danger" id="authGateNotice" hidden style="margin-bottom:14px"></div>`;

    let bodyHtml = '';
    if (mode === 'login') {
      bodyHtml = `
        <form id="authLoginForm" class="auth-form">
          <div class="field">
            <label for="authLoginUser">用户名</label>
            <input class="input" id="authLoginUser" name="username" autocomplete="username" placeholder="请输入用户名（初始管理员为 admin）" required>
          </div>
          <div class="field">
            <label for="authLoginPass">密码</label>
            <input class="input" id="authLoginPass" name="password" type="password" autocomplete="current-password" placeholder="请输入登录密码" required>
          </div>
          <button type="submit" class="btn primary auth-submit" id="authLoginSubmit">登录联枢</button>
        </form>`;
    } else if (mode === 'register') {
      const hasChallenge = !!(authState.regChallenge && authState.regChallenge.id);
      bodyHtml = `
        <form id="authRegisterForm" class="auth-form">
          <div class="field">
            <label for="authRegEmail">注册邮箱</label>
            <div class="auth-inline-row">
              <input class="input" id="authRegEmail" type="email" autocomplete="email" placeholder="you@example.com" value="${esc(authState.regChallenge?.email || '')}" required>
              <button type="button" class="btn ghost nowrap" id="authRegSendBtn">发送验证码</button>
            </div>
            <span class="hint">需要管理员已开启多用户模式并配置 SMTP 邮件服务。</span>
          </div>
          <div class="field">
            <label for="authRegCode">邮件验证码</label>
            <input class="input mono" id="authRegCode" placeholder="${hasChallenge ? '输入邮件中的 32 位验证码' : '请先发送验证码'}" autocomplete="one-time-code" required>
          </div>
          <div class="field">
            <label for="authRegUser">用户名</label>
            <input class="input" id="authRegUser" autocomplete="username" placeholder="不超过 64 个字符" maxlength="64" required>
          </div>
          <div class="form-grid">
            <div class="field">
              <label for="authRegPass">登录密码</label>
              <input class="input" id="authRegPass" type="password" autocomplete="new-password" placeholder="最多 72 字节" required>
            </div>
            <div class="field">
              <label for="authRegPass2">确认密码</label>
              <input class="input" id="authRegPass2" type="password" autocomplete="new-password" placeholder="再次输入密码" required>
            </div>
          </div>
          <button type="submit" class="btn primary auth-submit" id="authRegSubmit">完成注册并登录</button>
        </form>`;
    } else if (mode === 'reset') {
      bodyHtml = `
        <form id="authResetForm" class="auth-form">
          <div class="field">
            <label for="authResetEmail">注册或已验证绑定邮箱</label>
            <div class="auth-inline-row">
              <input class="input" id="authResetEmail" type="email" autocomplete="email" placeholder="you@example.com" value="${esc(authState.resetChallenge?.email || '')}" required>
              <button type="button" class="btn ghost nowrap" id="authResetSendBtn">发送验证码</button>
            </div>
            <span class="hint">验证码 10 分钟内有效，重置后将自动注销该账号所有历史会话。</span>
          </div>
          <div class="field">
            <label for="authResetCode">邮件验证码</label>
            <input class="input mono" id="authResetCode" placeholder="输入邮件中的验证码" autocomplete="one-time-code" required>
          </div>
          <div class="form-grid">
            <div class="field">
              <label for="authResetPass">新密码</label>
              <input class="input" id="authResetPass" type="password" autocomplete="new-password" placeholder="输入新密码" required>
            </div>
            <div class="field">
              <label for="authResetPass2">确认新密码</label>
              <input class="input" id="authResetPass2" type="password" autocomplete="new-password" placeholder="再次输入新密码" required>
            </div>
          </div>
          <button type="submit" class="btn primary auth-submit" id="authResetSubmit">重置密码</button>
        </form>`;
    } else if (mode === 'force-password') {
      const uname = authState.user?.username || 'admin';
      bodyHtml = `
        <div class="notice warn" style="margin-bottom:14px">
          账号 <b>${esc(uname)}</b> 正在使用初始密码。为保障实例安全，请先修改密码后再继续使用业务功能。
        </div>
        <form id="authForcePassForm" class="auth-form">
          <div class="field">
            <label for="authForceOld">当前初始密码</label>
            <input class="input" id="authForceOld" type="password" autocomplete="current-password" placeholder="请输入当前密码" required>
          </div>
          <div class="field">
            <label for="authForceNew">新密码</label>
            <input class="input" id="authForceNew" type="password" autocomplete="new-password" placeholder="不可与旧密码相同，最多 72 字节" required>
          </div>
          <div class="field">
            <label for="authForceNew2">确认新密码</label>
            <input class="input" id="authForceNew2" type="password" autocomplete="new-password" placeholder="再次输入新密码" required>
          </div>
          <div class="flex gap-8">
            <button type="button" class="btn ghost" id="authForceLogoutBtn">退出账号</button>
            <button type="submit" class="btn primary auth-submit" id="authForceSubmit" style="flex:1">保存新密码并重新登录</button>
          </div>
        </form>`;
    }

    const subtitleMap = {
      login: '登录以管理你的中转站、消费画像与同步任务',
      register: '通过邮箱验证码创建独立成员账号',
      reset: '验证绑定邮箱并重设登录密码',
      'force-password': '首次使用前必须更换初始管理员密码',
    };

    overlay.innerHTML = `
      <div class="terms-gate-card auth-gate-card" role="dialog" aria-modal="true" aria-labelledby="authGateTitle">
        <div class="terms-gate-head">
          <div class="flex gap-10" style="align-items:center;justify-content:space-between;width:100%">
            <div class="flex gap-10" style="align-items:center">
              <div class="terms-logo-box">${brandLogoMark(26)}</div>
              <div>
                <h2 id="authGateTitle">${isForce ? '修改初始密码' : '联枢 · RelayHub'}</h2>
                <p>${subtitleMap[mode] || ''}</p>
              </div>
            </div>
            ${canDismiss ? `<button type="button" class="btn icon ghost" id="authGateCloseBtn" aria-label="关闭">${icon('close', 16)}</button>` : ''}
          </div>
        </div>
        <div class="auth-gate-body">
          ${tabsHtml}
          ${noticeHtml}
          ${bodyHtml}
        </div>
      </div>`;

    bindAuthGateEvents();
  }

  function showGateNotice(msg, type = 'danger') {
    const el = document.getElementById('authGateNotice');
    if (!el) return;
    el.className = `notice ${type}`;
    el.textContent = msg;
    el.hidden = false;
  }

  function bindAuthGateEvents() {
    document.getElementById('authGateCloseBtn')?.addEventListener('click', () => closeAuthGate(false));
    document.querySelectorAll('[data-auth-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        authState.gateMode = btn.dataset.authTab;
        paintAuthGate();
      });
    });

    if (authState.gateMode === 'register' && authState.regCooldownUntil > Date.now()) {
      startCooldown('authRegSendBtn', authState.regCooldownUntil, '发送验证码');
    }
    if (authState.gateMode === 'reset' && authState.resetCooldownUntil > Date.now()) {
      startCooldown('authResetSendBtn', authState.resetCooldownUntil, '发送验证码');
    }

    document.getElementById('authLoginForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = (document.getElementById('authLoginUser')?.value || '').trim();
      const password = document.getElementById('authLoginPass')?.value || '';
      const btn = document.getElementById('authLoginSubmit');
      if (!username || !password) { showGateNotice('请输入用户名和密码'); return; }
      btn.disabled = true;
      try {
        const res = await api('/auth/login', { method: 'POST', body: { username, password }, skipAuthIntercept: true });
        authState.checked = true;
        authState.authenticated = true;
        authState.user = res?.user || null;
        renderTopbarAccount();
        if (authState.user?.must_change_password) {
          authState.gateMode = 'force-password';
          authState.gateRequired = true;
          paintAuthGate();
          return;
        }
        toast(`欢迎回来，${authState.user?.username || username}`, 'ok', 2600);
        closeAuthGate(true);
        await reloadAppAfterAuth();
      } catch (err) {
        showGateNotice(err.message || '登录失败');
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.getElementById('authRegSendBtn')?.addEventListener('click', async () => {
      const email = (document.getElementById('authRegEmail')?.value || '').trim();
      if (!email) { showGateNotice('请先输入邮箱地址', 'warn'); return; }
      const btn = document.getElementById('authRegSendBtn');
      btn.disabled = true;
      try {
        const res = await api('/auth/register/code', { method: 'POST', body: { email }, skipAuthIntercept: true });
        authState.regChallenge = { id: res.id, email, expires_at: res.expires_at };
        authState.regCooldownUntil = Date.now() + 60000;
        startCooldown('authRegSendBtn', authState.regCooldownUntil, '发送验证码');
        showGateNotice('注册验证码已发送至邮箱，10 分钟内有效。', 'info');
      } catch (err) {
        btn.disabled = false;
        showGateNotice(err.message || '发送验证码失败');
      }
    });

    document.getElementById('authRegisterForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = (document.getElementById('authRegEmail')?.value || '').trim();
      const code = (document.getElementById('authRegCode')?.value || '').trim();
      const username = (document.getElementById('authRegUser')?.value || '').trim();
      const password = document.getElementById('authRegPass')?.value || '';
      const password2 = document.getElementById('authRegPass2')?.value || '';
      if (!authState.regChallenge?.id) { showGateNotice('请先点击「发送验证码」获取验证凭证', 'warn'); return; }
      if (password !== password2) { showGateNotice('两次输入的密码不一致', 'warn'); return; }
      const btn = document.getElementById('authRegSubmit');
      btn.disabled = true;
      try {
        await api('/auth/register', {
          method: 'POST',
          body: { id: authState.regChallenge.id, email, code, username, password },
          skipAuthIntercept: true,
        });
        authState.regChallenge = null;
        const loginRes = await api('/auth/login', { method: 'POST', body: { username, password }, skipAuthIntercept: true });
        authState.checked = true;
        authState.authenticated = true;
        authState.user = loginRes?.user || null;
        renderTopbarAccount();
        toast('注册成功，已自动登录', 'ok', 3000);
        closeAuthGate(true);
        await reloadAppAfterAuth();
      } catch (err) {
        showGateNotice(err.message || '注册失败');
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.getElementById('authResetSendBtn')?.addEventListener('click', async () => {
      const email = (document.getElementById('authResetEmail')?.value || '').trim();
      if (!email) { showGateNotice('请先输入邮箱地址', 'warn'); return; }
      const btn = document.getElementById('authResetSendBtn');
      btn.disabled = true;
      try {
        const res = await api('/auth/password/reset/code', { method: 'POST', body: { email }, skipAuthIntercept: true });
        authState.resetChallenge = { id: res.id, email, expires_at: res.expires_at };
        authState.resetCooldownUntil = Date.now() + 60000;
        startCooldown('authResetSendBtn', authState.resetCooldownUntil, '发送验证码');
        showGateNotice('若该邮箱已绑定有效账号，重置验证码已发送，请查收邮件。', 'info');
      } catch (err) {
        btn.disabled = false;
        showGateNotice(err.message || '发送验证码失败');
      }
    });

    document.getElementById('authResetForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = (document.getElementById('authResetEmail')?.value || '').trim();
      const code = (document.getElementById('authResetCode')?.value || '').trim();
      const password = document.getElementById('authResetPass')?.value || '';
      const password2 = document.getElementById('authResetPass2')?.value || '';
      if (!authState.resetChallenge?.id) { showGateNotice('请先发送重置验证码', 'warn'); return; }
      if (password !== password2) { showGateNotice('两次输入的新密码不一致', 'warn'); return; }
      const btn = document.getElementById('authResetSubmit');
      btn.disabled = true;
      try {
        await api('/auth/password/reset', {
          method: 'POST',
          body: { id: authState.resetChallenge.id, email, code, password },
          skipAuthIntercept: true,
        });
        authState.resetChallenge = null;
        authState.gateMode = 'login';
        paintAuthGate('密码已重置，请使用新密码登录。', 'info');
      } catch (err) {
        showGateNotice(err.message || '重置密码失败');
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.getElementById('authForceLogoutBtn')?.addEventListener('click', async () => {
      await api('/auth/logout', { method: 'POST', body: {}, skipAuthIntercept: true }).catch(() => {});
      authState.authenticated = false;
      authState.user = null;
      renderTopbarAccount();
      authState.gateMode = 'login';
      paintAuthGate('已退出账号，请重新登录。', 'info');
    });

    document.getElementById('authForcePassForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const old_password = document.getElementById('authForceOld')?.value || '';
      const new_password = document.getElementById('authForceNew')?.value || '';
      const confirm = document.getElementById('authForceNew2')?.value || '';
      if (!old_password || !new_password) { showGateNotice('请填写旧密码与新密码', 'warn'); return; }
      if (new_password !== confirm) { showGateNotice('两次输入的新密码不一致', 'warn'); return; }
      if (new_password === old_password) { showGateNotice('新密码不能与旧密码相同', 'warn'); return; }
      const btn = document.getElementById('authForceSubmit');
      btn.disabled = true;
      try {
        await api('/auth/password', { method: 'PUT', body: { old_password, new_password }, skipAuthIntercept: true });
        authState.authenticated = false;
        authState.user = null;
        renderTopbarAccount();
        authState.gateMode = 'login';
        paintAuthGate('初始密码已修改，历史会话已失效，请使用新密码重新登录。', 'info');
      } catch (err) {
        showGateNotice(err.message || '修改密码失败');
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  }

  async function reloadAppAfterAuth() {
    const a = app();
    try {
      const [settings] = await Promise.all([
        api('/settings').catch(() => null),
        a.loadSites ? a.loadSites(true).catch(() => []) : Promise.resolve([]),
      ]);
      if (settings && a.state) a.state.settings = settings;
      if (a.renderRoute) await a.renderRoute(true);
    } catch (_) {
      // handled by renderRoute
    }
  }

  function openSelfPasswordModal() {
    const a = app();
    if (!a.openModal) return;
    const html = `${a.modalHead('修改我的密码', '修改成功后将撤销所有已登录会话，需使用新密码重新登录')}
      <form id="selfPassModalForm">
        <div class="modal-body">
          <div class="field" style="margin-bottom:12px">
            <label for="modalOldPass">当前密码</label>
            <input class="input" id="modalOldPass" type="password" autocomplete="current-password" required>
          </div>
          <div class="field" style="margin-bottom:12px">
            <label for="modalNewPass">新密码</label>
            <input class="input" id="modalNewPass" type="password" autocomplete="new-password" placeholder="不可与旧密码相同，最多 72 字节" required>
          </div>
          <div class="field">
            <label for="modalNewPass2">确认新密码</label>
            <input class="input" id="modalNewPass2" type="password" autocomplete="new-password" required>
          </div>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn ghost" data-close>取消</button>
          <button type="submit" class="btn primary" id="modalSelfPassSubmit">确认修改</button>
        </div>
      </form>`;
    a.openModal(html);
    document.getElementById('selfPassModalForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const old_password = document.getElementById('modalOldPass')?.value || '';
      const new_password = document.getElementById('modalNewPass')?.value || '';
      const confirm = document.getElementById('modalNewPass2')?.value || '';
      if (new_password !== confirm) { toast('两次输入的新密码不一致', 'warn'); return; }
      const btn = document.getElementById('modalSelfPassSubmit');
      btn.disabled = true;
      try {
        await api('/auth/password', { method: 'PUT', body: { old_password, new_password }, skipAuthIntercept: true });
        a.closeModal('submit');
        authState.authenticated = false;
        authState.user = null;
        renderTopbarAccount();
        toast('密码修改成功，请重新登录', 'ok', 4000);
        openAuthGate('login', { required: !!(a.state?.settings?.multi_user_enabled), notice: '密码已更新，请使用新密码登录。', noticeType: 'info' });
      } catch (err) {
        toast(err.message || '修改密码失败', 'err', 5000);
      } finally {
        btn.disabled = false;
      }
    });
  }

  async function loadUsersList(force = false) {
    if (!isOwner()) {
      authState.users = [];
      authState.usersLoaded = false;
      return;
    }
    if (authState.usersLoading && !force) return;
    authState.usersLoading = true;
    authState.usersError = '';
    try {
      const list = await api('/users');
      authState.users = Array.isArray(list) ? list : [];
      authState.usersLoaded = true;
    } catch (err) {
      authState.usersError = err.message || '读取用户列表失败';
    } finally {
      authState.usersLoading = false;
    }
  }

  function openUserEditorModal(user = null) {
    const a = app();
    if (!a.openModal) return;
    const isEdit = !!user;
    const lockedAdmin = isEdit && (user.id === 1 || user.id === authState.user?.id);
    const html = `${a.modalHead(isEdit ? `编辑用户 · ${user.username}` : '新建用户', isEdit ? '可调整用户名、角色与启用状态' : '创建可独立隔离站点与用量的成员或管理员账号')}
      <form id="userEditorForm">
        <div class="modal-body">
          <div class="form-grid">
            <div class="field full">
              <label for="ueUsername">用户名</label>
              <input class="input" id="ueUsername" maxlength="64" value="${esc(user?.username || '')}" placeholder="如 alice" required>
            </div>
            ${isEdit ? '' : `
            <div class="field full">
              <label for="uePassword">初始密码</label>
              <input class="input" id="uePassword" type="password" autocomplete="new-password" placeholder="不能为空，最多 72 字节" required>
            </div>`}
            <div class="field">
              <label for="ueRole">角色</label>
              ${a.selectHtml({
                id: 'ueRole',
                value: user?.role || 'member',
                searchable: false,
                disabled: lockedAdmin,
                options: [
                  { value: 'member', label: 'member（普通成员）' },
                  { value: 'owner', label: 'owner（管理员）' },
                ],
              })}
              ${lockedAdmin ? '<span class="hint">当前管理员或初始管理员不可降级。</span>' : ''}
            </div>
            <div class="field">
              <label>账号状态</label>
              <label class="flex gap-8" style="align-items:center;height:36px">
                <span class="switch">
                  <input type="checkbox" id="ueEnabled" ${(!isEdit || user.enabled) ? 'checked' : ''} ${lockedAdmin ? 'disabled' : ''}>
                  <span></span>
                </span>
                <span class="small">${(!isEdit || user.enabled) ? '允许登录' : '已停用'}</span>
              </label>
              ${lockedAdmin ? '<span class="hint">当前管理员或初始管理员不可停用。</span>' : ''}
            </div>
          </div>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn ghost" data-close>取消</button>
          <button type="submit" class="btn primary" id="ueSubmitBtn">${isEdit ? '保存修改' : '创建用户'}</button>
        </div>
      </form>`;
    a.openModal(html);
    a.hydrateSelects?.(document.getElementById('modalRoot'));

    document.getElementById('userEditorForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = (document.getElementById('ueUsername')?.value || '').trim();
      const role = document.getElementById('ueRole')?.value || (user?.role || 'member');
      const enabled = !!document.getElementById('ueEnabled')?.checked;
      const btn = document.getElementById('ueSubmitBtn');
      btn.disabled = true;
      try {
        if (isEdit) {
          await api(`/users/${user.id}`, { method: 'PUT', body: { username, role, enabled } });
          toast(`用户 ${username} 已更新`, 'ok');
        } else {
          const password = document.getElementById('uePassword')?.value || '';
          await api('/users', { method: 'POST', body: { username, password, role, enabled } });
          toast(`用户 ${username} 已创建`, 'ok');
        }
        a.closeModal('submit');
        await loadUsersList(true);
        if (authState.user && isEdit && user.id === authState.user.id) {
          await refreshMe();
        }
        a.paintSettingsPanel?.('account');
      } catch (err) {
        toast(err.message || '保存用户失败', 'err', 5000);
      } finally {
        btn.disabled = false;
      }
    });
  }

  function openAdminResetPasswordModal(user) {
    const a = app();
    if (!a.openModal) return;
    const html = `${a.modalHead(`重置密码 · ${user.username}`, '重置后该用户需使用新密码登录')}
      <form id="adminPassForm">
        <div class="modal-body">
          <div class="field">
            <label for="apNewPass">新密码</label>
            <input class="input" id="apNewPass" type="password" autocomplete="new-password" placeholder="请输入新密码（最多 72 字节）" required>
          </div>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn ghost" data-close>取消</button>
          <button type="submit" class="btn primary" id="apSubmitBtn">重置密码</button>
        </div>
      </form>`;
    a.openModal(html);
    document.getElementById('adminPassForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const password = document.getElementById('apNewPass')?.value || '';
      const btn = document.getElementById('apSubmitBtn');
      btn.disabled = true;
      try {
        await api(`/users/${user.id}/password`, { method: 'PUT', body: { password } });
        toast(`已重置 ${user.username} 的密码`, 'ok');
        a.closeModal('submit');
        await loadUsersList(true);
        a.paintSettingsPanel?.('account');
      } catch (err) {
        toast(err.message || '重置密码失败', 'err', 5000);
      } finally {
        btn.disabled = false;
      }
    });
  }

  function accountSettingsHtml() {
    const a = app();
    const multiOn = !!(a.state?.settings?.multi_user_enabled);
    const u = authState.user;
    const owner = isOwner();

    const accountCard = u ? `
      <section class="card" style="margin-bottom:14px">
        <div class="card-head">
          <div>
            <h3>当前登录账号</h3>
            <p>会话采用 HttpOnly Cookie（7 天有效），修改密码将自动撤销全部已登录设备</p>
          </div>
          <div class="flex gap-8 right">
            <button type="button" class="btn small ghost" id="accChangePassBtn">${icon('key', 14)} 修改密码</button>
            <button type="button" class="btn small danger" id="accLogoutBtn">${icon('login', 14)} 退出登录</button>
          </div>
        </div>
        <div class="card-body">
          <div class="account-hero">
            <div class="account-avatar" aria-hidden="true">${esc((u.username || 'U').slice(0, 2).toUpperCase())}</div>
            <div style="min-width:0;flex:1">
              <div class="flex gap-8" style="align-items:center;flex-wrap:wrap">
                <strong style="font-size:15px">${esc(u.username)}</strong>
                ${roleBadge(u.role)}
                ${enabledBadge(u.enabled !== false)}
                ${u.must_change_password ? '<span class="pill warn">待修改初始密码</span>' : ''}
              </div>
              <div class="tiny dim mono" style="margin-top:4px">User ID #${u.id} · 创建于 ${esc(fmtDateTime(u.created_at))}</div>
            </div>
          </div>
        </div>
      </section>` : `
      <section class="card" style="margin-bottom:14px">
        <div class="card-head">
          <div>
            <h3>当前未登录</h3>
            <p>单用户模式下可直接管理本地站点；如需开启多用户模式、修改全局配置或管理用户，请先使用管理员账号登录。</p>
          </div>
          <button type="button" class="btn primary small right" id="accLoginNowBtn">${icon('login', 14)} 管理员登录</button>
        </div>
      </section>`;

    const multiUserCard = `
      <section class="card" style="margin-bottom:14px">
        <div class="card-head">
          <div>
            <h3>云端多用户模式</h3>
            <p>开启后，所有业务接口均需登录后访问，各用户的中转站、消费记录、用量画像与通知设置相互独立隔离。</p>
          </div>
          <label class="switch right" title="${owner ? '切换多用户模式' : '仅管理员可切换'}">
            <input type="checkbox" id="toggleMultiUserSwitch" ${multiOn ? 'checked' : ''} ${owner ? '' : 'disabled'}>
            <span></span>
          </label>
        </div>
        <div class="card-body" style="padding-top:10px">
          <div class="notice ${multiOn ? 'info' : 'warn'}" style="margin:0">
            ${multiOn
              ? '多用户模式已开启。若在「通知推送」中启用并配置了 SMTP，访客可在登录页通过邮箱验证码自助注册普通成员（member）账号。'
              : '当前处于单用户模式。开启多用户模式前，请确认你已记住管理员账号与密码。'}
            ${!owner ? '（需管理员登录才可修改此开关）' : ''}
          </div>
        </div>
      </section>`;

    let usersCard = '';
    if (owner) {
      let tableBody = '';
      if (authState.usersLoading && !authState.usersLoaded) {
        tableBody = `<tr><td colspan="6" class="dim" style="text-align:center;padding:24px">正在加载用户列表…</td></tr>`;
      } else if (authState.usersError) {
        tableBody = `<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--danger)">${esc(authState.usersError)}</td></tr>`;
      } else if (!authState.users.length) {
        tableBody = `<tr><td colspan="6" class="dim" style="text-align:center;padding:24px">暂无用户记录</td></tr>`;
      } else {
        tableBody = authState.users.map(item => {
          const isSelf = authState.user && item.id === authState.user.id;
          const protectedUser = item.id === 1 || isSelf;
          return `<tr>
            <td class="mono dim">#${item.id}</td>
            <td>
              <strong>${esc(item.username)}</strong>
              ${isSelf ? '<span class="pill blue" style="margin-left:6px">当前</span>' : ''}
              ${item.must_change_password ? '<span class="pill warn" style="margin-left:6px">初始密码</span>' : ''}
            </td>
            <td>${roleBadge(item.role)}</td>
            <td>${enabledBadge(item.enabled)}</td>
            <td class="mono small dim nowrap">${esc(fmtDateTime(item.created_at))}</td>
            <td class="nowrap">
              <div class="flex gap-6">
                <button type="button" class="btn small ghost" data-u-edit="${item.id}">${icon('edit', 13)} 编辑</button>
                <button type="button" class="btn small ghost" data-u-pass="${item.id}">${icon('key', 13)} 改密</button>
                <button type="button" class="btn small danger" data-u-del="${item.id}" ${protectedUser ? 'disabled title="不可删除当前或初始管理员"' : ''}>${icon('trash', 13)} 删除</button>
              </div>
            </td>
          </tr>`;
        }).join('');
      }

      usersCard = `
        <section class="card">
          <div class="card-head">
            <div>
              <h3>用户管理</h3>
              <p>管理员可创建、停用、修改角色或重置成员密码；初始管理员（#1）受保护不可降级或删除。</p>
            </div>
            <div class="flex gap-8 right">
              <button type="button" class="btn small ghost" id="refreshUsersBtn">${icon('refresh', 14)} 刷新</button>
              <button type="button" class="btn small primary" id="createUserBtn">${icon('plus', 14)} 新建用户</button>
            </div>
          </div>
          <div class="card-body" style="padding-top:12px">
            <div class="table-wrap">
              <table class="data">
                <thead>
                  <tr><th>ID</th><th>用户名</th><th>角色</th><th>状态</th><th>创建时间</th><th>操作</th></tr>
                </thead>
                <tbody>${tableBody}</tbody>
              </table>
            </div>
          </div>
        </section>`;
    }

    return accountCard + multiUserCard + usersCard;
  }

  function bindAccountSettingsEvents() {
    const a = app();
    document.getElementById('accLoginNowBtn')?.addEventListener('click', () => {
      openAuthGate('login', { required: false });
    });
    document.getElementById('accChangePassBtn')?.addEventListener('click', () => {
      openSelfPasswordModal();
    });
    document.getElementById('accLogoutBtn')?.addEventListener('click', () => {
      handleLogout();
    });

    document.getElementById('toggleMultiUserSwitch')?.addEventListener('change', async (e) => {
      const input = e.currentTarget;
      const next = !!input.checked;
      input.disabled = true;
      try {
        const updated = await api('/settings/multi-user', { method: 'POST', body: { enabled: next } });
        if (a.state) a.state.settings = updated;
        toast(next ? '已开启多用户模式' : '已关闭多用户模式', 'ok');
        a.paintSettingsPanel?.('account');
      } catch (err) {
        input.checked = !next;
        toast(err.message || '切换多用户模式失败', 'err', 5000);
        input.disabled = false;
      }
    });

    if (isOwner()) {
      if (!authState.usersLoaded && !authState.usersLoading) {
        loadUsersList(true).then(() => {
          if (a.state?.route === 'settings' && a.state?.settingsTab === 'account') {
            a.paintSettingsPanel?.('account');
          }
        });
      }

      document.getElementById('refreshUsersBtn')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        await loadUsersList(true);
        btn.disabled = false;
        a.paintSettingsPanel?.('account');
        toast('用户列表已刷新', 'ok', 1800);
      });

      document.getElementById('createUserBtn')?.addEventListener('click', () => {
        openUserEditorModal(null);
      });

      document.querySelectorAll('[data-u-edit]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.uEdit);
          const target = authState.users.find(x => x.id === id);
          if (target) openUserEditorModal(target);
        });
      });

      document.querySelectorAll('[data-u-pass]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.uPass);
          const target = authState.users.find(x => x.id === id);
          if (target) openAdminResetPasswordModal(target);
        });
      });

      document.querySelectorAll('[data-u-del]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.uDel);
          const target = authState.users.find(x => x.id === id);
          if (!target) return;
          a.confirmModal?.({
            title: `删除用户 ${target.username}`,
            subtitle: '此操作不可恢复',
            message: `确定永久删除用户「${target.username}」（#${target.id}）及其关联的站点、用量和通知配置吗？`,
            confirmText: '确认删除',
            danger: true,
            onConfirm: async () => {
              await api(`/users/${target.id}`, { method: 'DELETE' });
              toast(`已删除用户 ${target.username}`, 'info');
              await loadUsersList(true);
              a.paintSettingsPanel?.('account');
            },
          });
        });
      });
    }
  }

  function handleHttpAuthError(status, message, path) {
    if (path.startsWith('/auth/')) return;
    if (status === 401) {
      authState.authenticated = false;
      authState.user = null;
      renderTopbarAccount();
      openAuthGate('login', { required: true, notice: message || '登录已失效，请重新登录。', noticeType: 'warn' });
    } else if (status === 403 && String(message || '').includes('初始密码')) {
      openAuthGate('force-password', { required: true });
    }
  }

  async function bootstrap() {
    await refreshMe();
    if (authState.authenticated && authState.user?.must_change_password) {
      await openAuthGate('force-password', { required: true });
      return;
    }
    try {
      await api('/settings', { skipAuthIntercept: true });
    } catch (err) {
      const msg = String(err?.message || '');
      if (err?.status === 401 || msg.includes('请先登录')) {
        await openAuthGate('login', { required: true, notice: msg.includes('初始密码') ? msg : '', noticeType: 'warn' });
      } else if (err?.status === 403 && msg.includes('初始密码')) {
        await openAuthGate('force-password', { required: true });
      }
    }
  }

  global.RelayHubMultiUser = {
    state: authState,
    isOwner,
    refreshMe,
    bootstrap,
    openAuthGate,
    openSelfPasswordModal,
    handleHttpAuthError,
    accountSettingsHtml,
    bindAccountSettingsEvents,
    renderTopbarAccount,
  };
})(window);
