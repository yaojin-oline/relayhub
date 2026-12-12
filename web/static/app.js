'use strict';

/* ------------------------------------------------------------------ */
/* state & helpers                                                     */
/* ------------------------------------------------------------------ */

const state = {
  route: 'dashboard',
  sites: [],
  sitesLoaded: false,
  pendingAdds: [],
  siteTasks: new Map(),
  pendingPollTimer: null,
  pendingPollBusy: false,
  pendingSeq: 0,
  settings: null,
  settingsTab: 'network',
  settingsDraft: null,
  settingsSecretDraft: {
    captcha_api_key: '', clear_captcha_api_key: false,
    smtp_password: '', clear_smtp_password: false,
    qq_bot_secret: '', clear_qq_bot_secret: false,
  },
  notifyBindings: [],
  notifyEmailChallenge: null,
  notifyQQChallenge: null,
  settingsAdvancedCaptchaOpen: false,
  rulesJson: '{}',
  rulesDraft: '{}',
  syncRuns: [],
  selectedSites: new Set(),
  siteQuery: '',
  siteStatus: '',
  siteSortBy: 'name',
  siteSortOrder: 'asc',
  siteColumns: { name: true, account: true, balance: true, today: true, week: true, total: true, status: true },
  logsFilters: { site_id: '', model: '', from: '', to: '', page: 1, size: 50 },
  charts: [],
  syncing: false,
  meta: null,
  telemetryStatus: null,
  updateCheck: {
    status: 'idle', // 'idle' | 'checking' | 'available' | 'latest' | 'error'
    currentVersion: '',
    latestVersion: '',
    releaseName: '',
    releaseUrl: '',
    releaseNotes: '',
    publishedAt: '',
    checkedAt: '',
    error: '',
  },
  startupUpdatePrompted: false,
};

let shell = null;

const PALETTE = ['#2563eb', '#10b981', '#8b5cf6', '#f59e0b', '#e36d83', '#71717a', '#3b82f6', '#14b8a6', '#a855f7', '#a1a1aa'];
const DEFAULT_TAG_REGEX = '^\\s*\\[([^\\]]+)\\]\\s*(.+?)\\s*$';
const IGNORED_UPDATE_VERSION_KEY = 'rh-ignored-update-version-v1';
const PROJECT_INFO = {
  name: '联枢 RelayHub',
  repo: 'yaojin-oline/relayhub',
  repoUrl: 'https://github.com/yaojin-oline/relayhub',
  releasesUrl: 'https://github.com/yaojin-oline/relayhub/releases',
  latestReleaseApi: '/api/update/latest',
  qqGroup: '1126349285',
  qqGroupUrl: 'https://qm.qq.com/q/X5lSd6i5YQ',
};

const PAGE_META = {
  dashboard: { title: '仪表盘', sub: '聚合所有中转站的余额、消耗与模型价格' },
  sites: { title: '账号列表', sub: '登录状态、余额、用量与签到一目了然' },
  models: { title: '模型广场', sub: '发现精选 AI 模型，比较跨站价格与覆盖' },
  logs: { title: '调用记录', sub: '按站点、模型和时间检索历史调用' },
  analysis: { title: '用量画像', sub: '以首个 7 天为基准，工作日 / 周末分开建模' },
  settings: { title: '设置', sub: '网络、自动化、通知推送、模型标签、域名规则与关于' },
};

const ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  refresh: '<path d="M20 11a8 8 0 10-2.34 5.66"/><path d="M20 4v7h-7"/>',
  sync: '<path d="M4 12a8 8 0 0113.66-5.66L20 8"/><path d="M20 4v4h-4M20 12a8 8 0 01-13.66 5.66L4 16"/><path d="M4 20v-4h4"/>',
  checkin: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M7 13l3 3 6-6"/>',
  more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
  edit: '<path d="M4 20h4l10-10-4-4L4 16v4z"/><path d="M13 5l4 4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 4h4v4"/>',
  login: '<path d="M10 17l5-5-5-5"/><path d="M15 12H3"/><path d="M14 4h6v16h-6"/>',
  cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v6h8V4M8 20v-6h8v6"/>',
  download: '<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M4 21h16"/>',
  alert: '<path d="M12 3l9 17H3L12 3z"/><path d="M12 9v5M12 17v.5"/>',
  check: '<path d="M4 12l5 5L20 6"/>',
  external: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M19 14v6H4V5h6"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  chevronLeft: '<path d="M15 6l-6 6 6 6"/>',
  chevronDown: '<path d="M6 9l6 6 6-6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.6" cy="6" r="1.1"/><circle cx="3.6" cy="12" r="1.1"/><circle cx="3.6" cy="18" r="1.1"/>',
  sort: '<path d="M4 6h11M4 12h8M4 18h5"/><path d="M18 5v14"/><path d="M15 16l3 3 3-3"/>',
  shield: '<path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3z"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  moon: '<path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/>',
  activity: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M16 14h2"/>',
  bell: '<path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
  users: '<path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/>',
  github: '<path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 00-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0020 4.77 5.07 5.07 0 0019.91 1S18.73.65 16 2.48a13.38 13.38 0 00-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 005 4.77a5.44 5.44 0 00-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 009 18.13V22"/>',
  arrowUp: '<circle cx="12" cy="12" r="9"/><path d="M12 16V8M8.5 11.5L12 8l3.5 3.5"/>',
};

function isDarkTheme() {
  return document.documentElement.classList.contains('dark');
}

function syncThemeButton() {
  const btn = document.getElementById('themeToggleBtn');
  if (!btn) return;
  const dark = isDarkTheme();
  btn.innerHTML = icon(dark ? 'sun' : 'moon', 15);
  const label = dark ? '切换浅色主题' : '切换深色主题';
  btn.setAttribute('aria-label', label);
  btn.setAttribute('title', label);
}

function setTheme(dark) {
  document.documentElement.classList.toggle('dark', dark);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#09090B' : '#FAFAFA');
  try { localStorage.setItem('rh-plaza-theme', dark ? 'dark' : 'light'); } catch (e) {}
  syncThemeButton();
  if (state.route === 'dashboard') refreshDashboardQuiet();
  else if (state.route === 'analysis') refreshAnalysisQuiet();
}

function brandLogoSvg(size = 48) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">` +
    `<g transform="rotate(-15 32 32)"><path class="ls-fill-accent" d="M 32 10 A 22 22 0 0 1 53.78 28.92 A 5.5 5.5 0 0 1 43.00 30.46 A 11 11 0 0 0 32 21 A 5.5 5.5 0 0 1 32 10 Z"/></g>` +
    `<g transform="rotate(105 32 32)"><path class="ls-fill-primary" d="M 32 10 A 22 22 0 0 1 53.78 28.92 A 5.5 5.5 0 0 1 43.00 30.46 A 11 11 0 0 0 32 21 A 5.5 5.5 0 0 1 32 10 Z"/></g>` +
    `<g transform="rotate(225 32 32)"><path class="ls-fill-muted" d="M 32 10 A 22 22 0 0 1 53.78 28.92 A 5.5 5.5 0 0 1 43.00 30.46 A 11 11 0 0 0 32 21 A 5.5 5.5 0 0 1 32 10 Z"/></g>` +
    `<circle class="ls-fill-primary" cx="32" cy="32" r="4"/></svg>`;
}

function icon(name, size = 16) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
}

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function fmtMoney(v, digits = 2) {
  const n = num(v);
  const abs = Math.abs(n);
  let d = digits;
  if (abs > 0 && abs < 0.01) d = 4;
  return '￥' + n.toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: d });
}

function fmtMoneyPlain(v) {
  return num(v).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtNum(v) {
  return num(v).toLocaleString('zh-CN');
}

function fmtTokens(v) {
  const n = num(v);
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'k';
  return String(n);
}

function fmtPrice(v) {
  const n = num(v);
  if (!n) return '—';
  if (n >= 100) return '￥' + n.toFixed(0);
  if (n >= 1) return '￥' + n.toFixed(2);
  return '￥' + n.toFixed(4);
}

function fmtPct(v) {
  const n = num(v) * 100;
  return (n >= 0 ? '+' : '') + n.toFixed(1) + '%';
}

function shortDay(day) {
  return day ? day.slice(5) : '';
}

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  return `${fmtDate(iso)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function timeAgo(iso) {
  if (!iso) return '从未';
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t) || t <= 0) return '从未';
  const diff = Date.now() - t;
  if (diff < 0) return fmtDateTime(iso);
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return min + ' 分钟前';
  const h = Math.floor(min / 60);
  if (h < 24) return h + ' 小时前';
  const days = Math.floor(h / 24);
  if (days >= 7) return fmtDate(iso);
  return days + ' 天前';
}

const graphemeSegmenter = typeof Intl !== 'undefined' && Intl.Segmenter
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  : null;

function graphemeClusters(str) {
  if (graphemeSegmenter) {
    return Array.from(graphemeSegmenter.segment(str), s => s.segment);
  }
  return Array.from(str);
}

function initials(name) {
  const s = String(name || '').trim();
  if (!s) return '?';
  const clusters = graphemeClusters(s.replace(/\s+/g, ''));
  return clusters.slice(0, 2).join('').toUpperCase() || '?';
}

function avatarHtml(site, cls = '') {
  const name = site?.name || site?.site_name || site?.domain || '?';
  const avatar = site?.avatar || site?.site_avatar || '';
  const fallback = `<span class="avatar-fallback" aria-hidden="true">${esc(initials(name))}</span>`;
  if (avatar) {
    return `<span class="avatar ${cls}">${fallback}<img src="${esc(avatar)}" alt="" loading="lazy" decoding="async"></span>`;
  }
  return `<span class="avatar ${cls}">${fallback}</span>`;
}

function splitModelName(name) {
  const raw = String(name || '');
  const pattern = state.settings?.model_tag_regex || DEFAULT_TAG_REGEX;
  try {
    const re = new RegExp(pattern);
    const m = raw.match(re);
    if (m && m.length >= 3) return { tag: m[1], base: m[2] };
  } catch (e) { /* ignore bad regex */ }
  return { tag: '', base: raw };
}

function tagHtml(tag) {
  return tag ? `<span class="tag">${esc(tag)}</span>` : '';
}

function tagChips(group) {
  const tags = (group.tags && group.tags.length) ? group.tags : (group.tag ? [group.tag] : []);
  return tags.map(tagHtml).join('');
}

function normalizeBaseUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) throw new Error('站点地址不能为空');
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try {
    u = new URL(s);
  } catch (e) {
    throw new Error('站点地址格式不正确');
  }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || !u.hostname) {
    throw new Error('站点地址格式不正确');
  }
  const cleanPath = u.pathname.replace(/\/+$/, '');
  return `${u.protocol}//${u.host}${cleanPath}`;
}

function safeNormalizeBase(raw) {
  try { return normalizeBaseUrl(raw); } catch (e) { return String(raw || '').trim().replace(/\/+$/, ''); }
}

function domainOfUrl(baseUrl) {
  try { return new URL(baseUrl).hostname.toLowerCase(); } catch (e) { return String(baseUrl || ''); }
}

function siteTaskOf(site) {
  if (!site) return null;
  if (site._task) return site._task;
  return state.siteTasks.get(site.id) || null;
}

function statusPill(site) {
  const task = siteTaskOf(site);
  if (task) {
    return `<span class="pill blue busy"><span class="pill-spinner" aria-hidden="true"></span>${esc(task.label)}</span>`;
  }
  if (site.status === 'error') return `<span class="pill danger">异常</span>`;
  if (site.status === 'disabled') return `<span class="pill muted">停用</span>`;
  if (site.last_error) return `<span class="pill warn">同步告警</span>`;
  return `<span class="pill ok">正常</span>`;
}

function checkinPill(site) {
  if (!site.checkin_enabled) return '';
  return site.checked_in_today
    ? `<span class="pill ok">已签到</span>`
    : `<span class="pill warn">待签到</span>`;
}

/* ------------------------------------------------------------------ */
/* api / toast / custom popovers & modals                              */
/* ------------------------------------------------------------------ */

async function api(path, options = {}) {
  const opts = { ...options, headers: { 'Content-Type': 'application/json', ...(options.headers || {}) } };
  if (opts.body && typeof opts.body !== 'string') opts.body = JSON.stringify(opts.body);
  let res;
  try {
    res = await fetch('/api' + path, opts);
  } catch (e) {
    throw new Error('无法连接本地服务，请确认联枢服务正在运行');
  }
  let payload = null;
  try { payload = await res.json(); } catch (e) { /* ignore */ }
  if (!payload) {
    const err = new Error(`接口返回异常 (HTTP ${res.status})`);
    err.status = res.status;
    throw err;
  }
  if (!payload.ok) {
    const msg = payload.error || `请求失败 (HTTP ${res.status})`;
    if (!options.skipAuthIntercept && window.RelayHubMultiUser?.handleHttpAuthError) {
      window.RelayHubMultiUser.handleHttpAuthError(res.status, msg, path);
    }
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return payload.data;
}

function toast(message, type = 'info', timeout = 4200, options = {}) {
  const root = document.getElementById('toastRoot');
  const active = Array.from(root.querySelectorAll('.toast:not(.leaving)'));
  if (active.length >= 5 && active[0]._dismiss) active[0]._dismiss();

  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.setAttribute('role', type === 'err' ? 'alert' : 'status');

  const dot = document.createElement('span');
  dot.className = 'dot';
  const body = document.createElement('div');
  body.className = 'toast-body';
  const msgEl = document.createElement('div');
  msgEl.className = 'toast-msg';
  msgEl.textContent = String(message ?? '');
  body.appendChild(msgEl);

  let actionBtn = null;
  if (options && options.action && options.action.label) {
    actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'toast-action';
    actionBtn.textContent = options.action.label;
    actionBtn.addEventListener('click', () => {
      dismiss();
      if (typeof options.action.onClick === 'function') options.action.onClick();
    });
    body.appendChild(actionBtn);
  }

  el.appendChild(dot);
  el.appendChild(body);

  let remaining = Number(timeout);
  let startedAt = Date.now();
  let timer = null;
  let hovered = false;
  let dismissed = false;

  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisibility);
    el.classList.add('leaving');
    const cleanup = () => el.remove();
    el.addEventListener('transitionend', cleanup, { once: true });
    setTimeout(cleanup, 320);
  };
  el._dismiss = dismiss;

  if (!options || options.closable !== false) {
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', '关闭通知');
    closeBtn.innerHTML = icon('close', 13);
    closeBtn.addEventListener('click', dismiss);
    el.appendChild(closeBtn);
  }

  root.appendChild(el);

  const pause = () => {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    if (Number.isFinite(remaining)) {
      remaining = Math.max(0, remaining - (Date.now() - startedAt));
    }
  };

  const resume = () => {
    if (dismissed || hovered || document.hidden) return;
    if (!Number.isFinite(remaining) || remaining <= 0) return;
    startedAt = Date.now();
    clearTimeout(timer);
    timer = setTimeout(dismiss, remaining);
  };

  const onVisibility = () => {
    if (document.hidden) pause();
    else resume();
  };

  el.addEventListener('pointerenter', () => { hovered = true; pause(); });
  el.addEventListener('pointerleave', () => { hovered = false; resume(); });
  document.addEventListener('visibilitychange', onVisibility);
  resume();

  return {
    dismiss,
    update(nextMessage, nextType, nextTimeout) {
      if (dismissed) return;
      if (nextMessage !== undefined) msgEl.textContent = String(nextMessage ?? '');
      if (nextType) {
        el.className = `toast ${nextType}`;
        el.setAttribute('role', nextType === 'err' ? 'alert' : 'status');
      }
      if (nextTimeout !== undefined) {
        remaining = Number(nextTimeout);
        clearTimeout(timer);
        timer = null;
        resume();
      }
    },
  };
}

/* ---------- popover portal manager (select / combobox / datepicker) ---------- */

let activePopover = null;

function positionPopover(popoverEl, anchorEl, opts = {}) {
  const rect = anchorEl.getBoundingClientRect();
  const margin = 8;
  const gap = opts.gap ?? 6;
  if (opts.matchWidth) {
    const minW = Math.max(rect.width, opts.minWidth || 150);
    popoverEl.style.minWidth = minW + 'px';
    popoverEl.style.maxWidth = Math.min(opts.maxWidth || 420, window.innerWidth - margin * 2) + 'px';
  } else if (opts.minWidth) {
    popoverEl.style.minWidth = opts.minWidth + 'px';
  }
  const pw = popoverEl.offsetWidth;
  const ph = popoverEl.offsetHeight;
  const spaceBelow = window.innerHeight - rect.bottom - margin;
  const spaceAbove = rect.top - margin;
  const openUp = spaceBelow < ph + gap && spaceAbove > spaceBelow;
  const top = openUp
    ? Math.max(margin, rect.top - ph - gap)
    : Math.max(margin, Math.min(window.innerHeight - ph - margin, rect.bottom + gap));
  let left = opts.align === 'right' ? rect.right - pw : rect.left;
  left = Math.max(margin, Math.min(left, window.innerWidth - pw - margin));
  const originX = (left + pw / 2) <= (rect.left + rect.width / 2) ? 'left' : 'right';
  popoverEl.style.left = left + 'px';
  popoverEl.style.top = top + 'px';
  popoverEl.style.setProperty('--popover-origin', `${openUp ? 'bottom' : 'top'} ${originX}`);
}

function openPopover({ el, trigger, align = 'left', gap = 6, matchWidth = false, minWidth = 0, maxWidth = 420, onClose = null }) {
  closeActivePopover(false, true);
  closeMenu(true);
  const root = document.getElementById('popoverRoot');
  el.classList.add('ui-popover');
  root.appendChild(el);
  positionPopover(el, trigger, { align, gap, matchWidth, minWidth, maxWidth });

  const onDocPointerDown = (e) => {
    if (el.contains(e.target) || trigger.contains(e.target)) return;
    closeActivePopover(false);
  };
  const onDocScroll = (e) => {
    if (el.contains(e.target)) return;
    closeActivePopover(false);
  };
  const onWinResize = () => closeActivePopover(false);

  document.addEventListener('pointerdown', onDocPointerDown, true);
  document.addEventListener('scroll', onDocScroll, true);
  window.addEventListener('resize', onWinResize);

  activePopover = {
    el, trigger, onClose, closeTimer: null,
    cleanupListeners() {
      document.removeEventListener('pointerdown', onDocPointerDown, true);
      document.removeEventListener('scroll', onDocScroll, true);
      window.removeEventListener('resize', onWinResize);
    },
  };
}

function closeActivePopover(restoreFocus = false, immediate = false) {
  if (!activePopover) return;
  const cur = activePopover;
  activePopover = null;
  clearTimeout(cur.closeTimer);
  cur.cleanupListeners();
  if (typeof cur.onClose === 'function') cur.onClose();
  if (immediate) {
    cur.el.remove();
  } else {
    cur.el.classList.add('closing');
    const removeEl = () => cur.el.remove();
    cur.el.addEventListener('transitionend', removeEl, { once: true });
    cur.closeTimer = setTimeout(removeEl, 160);
  }
  if (restoreFocus && cur.trigger && cur.trigger.isConnected) {
    cur.trigger.focus({ preventScroll: true });
  }
}

/* ---------- custom dropdown select ---------- */

const selectRegistry = new Map();
let selectSeq = 0;

function selectHtml(cfg = {}) {
  const uid = `ui-sel-${++selectSeq}`;
  const opts = (cfg.options || []).map(o => ({
    value: String(o.value ?? ''),
    label: String(o.label ?? o.value ?? ''),
    sub: o.sub ? String(o.sub) : '',
    disabled: !!o.disabled,
  }));
  const val = cfg.value !== undefined && cfg.value !== null ? String(cfg.value) : (opts[0]?.value ?? '');
  const selected = opts.find(o => o.value === val);
  const placeholder = cfg.placeholder || '请选择';
  const labelText = selected ? selected.label : placeholder;
  selectRegistry.set(uid, { options: opts, placeholder, searchable: cfg.searchable });
  return `<div class="ui-select ${esc(cfg.className || '')}" ${cfg.id ? `id="${esc(cfg.id)}"` : ''} data-select-uid="${uid}">
    <input type="hidden" ${cfg.name ? `name="${esc(cfg.name)}"` : ''} value="${esc(val)}">
    <button type="button" class="ui-select-trigger" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="${uid}-menu" ${cfg.disabled ? 'disabled' : ''}>
      <span class="ui-select-label ${selected ? '' : 'placeholder'}">${esc(labelText)}</span>
      <span class="ui-select-caret" aria-hidden="true">${icon('chevronDown', 14)}</span>
    </button>
  </div>`;
}

function hydrateSelects(container = document) {
  container.querySelectorAll('[data-select-uid]').forEach(el => {
    if (el._uiSelectHydrated) return;
    const uid = el.dataset.selectUid;
    const cfg = selectRegistry.get(uid) || { options: [], placeholder: '请选择' };
    selectRegistry.delete(uid);
    el._uiSelectHydrated = true;

    const hidden = el.querySelector('input[type="hidden"]');
    const trigger = el.querySelector('.ui-select-trigger');
    const labelEl = el.querySelector('.ui-select-label');
    let options = cfg.options;
    let isOpen = false;
    let activeIdx = -1;
    let visibleIndices = [];
    let menuEl = null;
    let listEl = null;
    let searchEl = null;
    let typeBuffer = '';
    let typeTimer = null;

    const updateTriggerDisplay = () => {
      const sel = options.find(o => o.value === hidden.value);
      labelEl.textContent = sel ? sel.label : cfg.placeholder;
      labelEl.classList.toggle('placeholder', !sel);
    };

    const setValue = (nextVal, emit = false) => {
      const str = String(nextVal ?? '');
      const changed = hidden.value !== str;
      hidden.value = str;
      updateTriggerDisplay();
      if (emit && changed) {
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
    };

    Object.defineProperty(el, 'value', {
      get() { return hidden.value; },
      set(v) { setValue(v, false); },
      configurable: true,
    });
    el.setOptions = (nextOptions, nextVal) => {
      options = (nextOptions || []).map(o => ({
        value: String(o.value ?? ''),
        label: String(o.label ?? o.value ?? ''),
        sub: o.sub ? String(o.sub) : '',
        disabled: !!o.disabled,
      }));
      if (nextVal !== undefined) hidden.value = String(nextVal ?? '');
      updateTriggerDisplay();
    };

    const firstEnabledPos = () => visibleIndices.findIndex(idx => !options[idx].disabled);
    const lastEnabledPos = () => {
      for (let i = visibleIndices.length - 1; i >= 0; i--) {
        if (!options[visibleIndices[i]].disabled) return i;
      }
      return -1;
    };

    const syncActiveHighlight = (scroll = true) => {
      if (!listEl) return;
      const btns = listEl.querySelectorAll('.ui-select-option');
      let activeBtn = null;
      btns.forEach((btn, pos) => {
        const on = pos === activeIdx;
        btn.classList.toggle('active', on);
        if (on) activeBtn = btn;
      });
      if (activeBtn) {
        trigger.setAttribute('aria-activedescendant', activeBtn.id);
        if (searchEl) searchEl.setAttribute('aria-activedescendant', activeBtn.id);
        if (scroll) activeBtn.scrollIntoView({ block: 'nearest' });
      } else {
        trigger.removeAttribute('aria-activedescendant');
        if (searchEl) searchEl.removeAttribute('aria-activedescendant');
      }
    };

    const moveActive = (delta) => {
      if (!visibleIndices.length) return;
      const len = visibleIndices.length;
      let pos = activeIdx;
      for (let step = 0; step < len; step++) {
        if (pos < 0) pos = delta > 0 ? 0 : len - 1;
        else pos = (pos + delta + len) % len;
        if (!options[visibleIndices[pos]].disabled) {
          activeIdx = pos;
          syncActiveHighlight(true);
          return;
        }
      }
    };

    const commitPos = (pos) => {
      if (pos < 0 || pos >= visibleIndices.length) return;
      const opt = options[visibleIndices[pos]];
      if (!opt || opt.disabled) return;
      setValue(opt.value, true);
      closeActivePopover(true);
    };

    const renderOptionsList = (query = '') => {
      if (!listEl) return;
      const q = query.trim().toLowerCase();
      visibleIndices = [];
      options.forEach((o, i) => {
        if (!q || o.label.toLowerCase().includes(q) || o.sub.toLowerCase().includes(q) || o.value.toLowerCase().includes(q)) {
          visibleIndices.push(i);
        }
      });
      listEl.innerHTML = '';
      if (!visibleIndices.length) {
        listEl.innerHTML = '<div class="ui-select-empty">没有匹配的选项</div>';
        activeIdx = -1;
        syncActiveHighlight(false);
        return;
      }
      const curVal = hidden.value;
      let selectedPos = -1;
      visibleIndices.forEach((optIndex, pos) => {
        const o = options[optIndex];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ui-select-option' + (o.value === curVal ? ' selected' : '');
        btn.id = `${uid}-opt-${optIndex}`;
        btn.setAttribute('role', 'option');
        btn.setAttribute('aria-selected', o.value === curVal ? 'true' : 'false');
        btn.tabIndex = -1;
        if (o.disabled) btn.disabled = true;
        btn.innerHTML = `<span class="opt-main"><span class="opt-title">${esc(o.label)}</span>${o.sub ? `<span class="opt-sub">${esc(o.sub)}</span>` : ''}</span>
          <span class="opt-check" aria-hidden="true">${icon('check', 14)}</span>`;
        btn.addEventListener('pointermove', () => {
          if (activeIdx !== pos && !o.disabled) {
            activeIdx = pos;
            syncActiveHighlight(false);
          }
        });
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          commitPos(pos);
        });
        listEl.appendChild(btn);
        if (o.value === curVal && !o.disabled) selectedPos = pos;
      });
      activeIdx = selectedPos >= 0 ? selectedPos : firstEnabledPos();
      syncActiveHighlight(true);
    };

    const handleTypeAhead = (ch) => {
      typeBuffer += ch.toLowerCase();
      clearTimeout(typeTimer);
      typeTimer = setTimeout(() => { typeBuffer = ''; }, 500);
      const start = activeIdx >= 0 ? activeIdx + 1 : 0;
      const len = visibleIndices.length;
      for (let step = 0; step < len; step++) {
        const pos = (start + step) % len;
        const opt = options[visibleIndices[pos]];
        if (!opt.disabled && opt.label.toLowerCase().startsWith(typeBuffer)) {
          activeIdx = pos;
          syncActiveHighlight(true);
          return;
        }
      }
    };

    const openSelect = (preferredDir = 0) => {
      if (trigger.disabled || isOpen) return;
      isOpen = true;
      trigger.setAttribute('aria-expanded', 'true');

      menuEl = document.createElement('div');
      menuEl.className = 'ui-select-menu';
      menuEl.id = `${uid}-menu`;

      const showSearch = cfg.searchable === true || (cfg.searchable !== false && options.length > 8);
      if (showSearch) {
        searchEl = document.createElement('input');
        searchEl.type = 'text';
        searchEl.className = 'ui-select-search';
        searchEl.placeholder = '搜索选项…';
        searchEl.autocomplete = 'off';
        searchEl.addEventListener('input', () => renderOptionsList(searchEl.value));
        searchEl.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); moveActive(1); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); moveActive(-1); }
          else if (e.key === 'Enter') { e.preventDefault(); commitPos(activeIdx); }
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeActivePopover(true); }
          else if (e.key === 'Tab') { closeActivePopover(false); }
        });
        menuEl.appendChild(searchEl);
      } else {
        searchEl = null;
      }

      listEl = document.createElement('div');
      listEl.className = 'ui-select-list';
      listEl.setAttribute('role', 'listbox');
      menuEl.appendChild(listEl);

      renderOptionsList('');
      if (preferredDir < 0 && !options.some(o => o.value === hidden.value)) {
        const last = lastEnabledPos();
        if (last >= 0) { activeIdx = last; syncActiveHighlight(false); }
      }

      openPopover({
        el: menuEl,
        trigger,
        matchWidth: true,
        minWidth: 160,
        maxWidth: 380,
        onClose: () => {
          isOpen = false;
          trigger.setAttribute('aria-expanded', 'false');
          trigger.removeAttribute('aria-activedescendant');
          menuEl = null;
          listEl = null;
          searchEl = null;
        },
      });
      syncActiveHighlight(true);
      if (searchEl) searchEl.focus({ preventScroll: true });
    };

    trigger.addEventListener('click', () => {
      if (isOpen) closeActivePopover(true);
      else openSelect();
    });

    trigger.addEventListener('keydown', (e) => {
      if (trigger.disabled) return;
      if (!isOpen) {
        if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openSelect(1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          openSelect(-1);
        } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          openSelect(1);
          if (!searchEl) handleTypeAhead(e.key);
          else { searchEl.value = e.key; renderOptionsList(e.key); }
        }
        return;
      }
      if (e.key === 'ArrowDown') { e.preventDefault(); moveActive(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); moveActive(-1); }
      else if (e.key === 'Home') { e.preventDefault(); const f = firstEnabledPos(); if (f >= 0) { activeIdx = f; syncActiveHighlight(true); } }
      else if (e.key === 'End') { e.preventDefault(); const l = lastEnabledPos(); if (l >= 0) { activeIdx = l; syncActiveHighlight(true); } }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); commitPos(activeIdx); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeActivePopover(true); }
      else if (e.key === 'Tab') { closeActivePopover(false); }
      else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        handleTypeAhead(e.key);
      }
    });
  });
}

/* ---------- custom combobox (for model autocomplete) ---------- */

function initCombobox(inputEl, items, onSubmit) {
  if (!inputEl) return;
  if (inputEl._uiComboInit) {
    if (typeof inputEl._setItems === 'function') inputEl._setItems(items);
    return;
  }
  inputEl._uiComboInit = true;
  let allItems = (items || []).map(String);
  inputEl._setItems = (nextItems) => {
    allItems = (nextItems || []).map(String);
  };
  let isOpen = false;
  let matches = [];
  let activeIdx = -1;
  let menuEl = null;
  let listEl = null;

  inputEl.setAttribute('role', 'combobox');
  inputEl.setAttribute('aria-autocomplete', 'list');
  inputEl.setAttribute('aria-expanded', 'false');

  const syncActive = () => {
    if (!listEl) return;
    const btns = listEl.querySelectorAll('.ui-select-option');
    btns.forEach((b, i) => b.classList.toggle('active', i === activeIdx));
    if (activeIdx >= 0 && btns[activeIdx]) btns[activeIdx].scrollIntoView({ block: 'nearest' });
  };

  const renderMatches = () => {
    const q = inputEl.value.trim().toLowerCase();
    matches = (q ? allItems.filter(m => m.toLowerCase().includes(q)) : allItems).slice(0, 60);
    if (!matches.length) {
      if (isOpen) closeActivePopover(false);
      return;
    }
    if (!isOpen) {
      isOpen = true;
      inputEl.setAttribute('aria-expanded', 'true');
      menuEl = document.createElement('div');
      menuEl.className = 'ui-select-menu';
      listEl = document.createElement('div');
      listEl.className = 'ui-select-list';
      listEl.setAttribute('role', 'listbox');
      menuEl.appendChild(listEl);
      openPopover({
        el: menuEl,
        trigger: inputEl,
        matchWidth: true,
        minWidth: 200,
        maxWidth: 340,
        onClose: () => {
          isOpen = false;
          activeIdx = -1;
          inputEl.setAttribute('aria-expanded', 'false');
          menuEl = null;
          listEl = null;
        },
      });
    }
    listEl.innerHTML = '';
    activeIdx = -1;
    matches.forEach((val, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ui-select-option' + (inputEl.value === val ? ' selected' : '');
      btn.setAttribute('role', 'option');
      btn.tabIndex = -1;
      btn.innerHTML = `<span class="opt-main"><span class="opt-title mono small">${esc(val)}</span></span>
        <span class="opt-check" aria-hidden="true">${icon('check', 14)}</span>`;
      btn.addEventListener('pointermove', () => {
        if (activeIdx !== i) { activeIdx = i; syncActive(); }
      });
      btn.addEventListener('pointerdown', (e) => e.preventDefault());
      btn.addEventListener('click', () => {
        inputEl.value = val;
        closeActivePopover(true);
        if (typeof onSubmit === 'function') onSubmit();
      });
      listEl.appendChild(btn);
    });
    if (menuEl) positionPopover(menuEl, inputEl, { matchWidth: true, minWidth: 200, maxWidth: 340 });
  };

  inputEl.addEventListener('focus', renderMatches);
  inputEl.addEventListener('input', renderMatches);
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) renderMatches();
      if (matches.length) {
        activeIdx = (activeIdx + 1) % matches.length;
        syncActive();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) renderMatches();
      if (matches.length) {
        activeIdx = (activeIdx - 1 + matches.length) % matches.length;
        syncActive();
      }
    } else if (e.key === 'Enter') {
      if (isOpen && activeIdx >= 0 && matches[activeIdx] !== undefined) {
        e.preventDefault();
        inputEl.value = matches[activeIdx];
        closeActivePopover(true);
        if (typeof onSubmit === 'function') onSubmit();
      } else {
        if (isOpen) closeActivePopover(false);
        if (typeof onSubmit === 'function') onSubmit();
      }
    } else if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      e.stopPropagation();
      closeActivePopover(true);
    } else if (e.key === 'Tab' && isOpen) {
      closeActivePopover(false);
    }
  });
}

/* ---------- custom dark date picker ---------- */

function dateFieldHtml(cfg = {}) {
  return `<div class="ui-date" data-date-field>
    <input class="input ui-date-input" type="text" id="${esc(cfg.id || '')}" value="${esc(cfg.value || '')}" placeholder="${esc(cfg.placeholder || 'YYYY-MM-DD')}" maxlength="10" autocomplete="off" inputmode="numeric">
    <button type="button" class="ui-date-btn" aria-label="选择日期" aria-haspopup="dialog" aria-expanded="false">${icon('calendar', 15)}</button>
  </div>`;
}

function parseISODate(str) {
  const m = String(str || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]) - 1, d = Number(m[3]);
  const dt = new Date(y, mo, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo || dt.getDate() !== d) return null;
  return dt;
}

function formatISODate(dt) {
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function initDatePickers(container = document) {
  container.querySelectorAll('[data-date-field]').forEach(wrap => {
    if (wrap._uiDateInit) return;
    wrap._uiDateInit = true;
    const input = wrap.querySelector('.ui-date-input');
    const btn = wrap.querySelector('.ui-date-btn');
    let isOpen = false;
    let popEl = null;
    let viewYear = 0;
    let viewMonth = 0;
    let focusDate = null;

    const todayStr = formatISODate(new Date());

    const commitDate = (isoStr) => {
      input.value = isoStr;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      closeActivePopover(true);
    };

    const renderCalendar = () => {
      if (!popEl) return;
      const selectedStr = parseISODate(input.value) ? input.value.trim() : '';
      const focusStr = focusDate ? formatISODate(focusDate) : '';
      const first = new Date(viewYear, viewMonth, 1);
      const startOffset = (first.getDay() + 6) % 7; // Monday = 0
      const startDate = new Date(viewYear, viewMonth, 1 - startOffset);

      const dows = ['一', '二', '三', '四', '五', '六', '日'].map(d => `<div class="ui-date-dow">${d}</div>`).join('');
      let cells = '';
      for (let i = 0; i < 42; i++) {
        const dt = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
        const iso = formatISODate(dt);
        const cls = ['ui-date-day'];
        if (dt.getMonth() !== viewMonth) cls.push('other');
        if (iso === todayStr) cls.push('today');
        if (iso === selectedStr) cls.push('selected');
        if (iso === focusStr) cls.push('focused');
        cells += `<button type="button" class="${cls.join(' ')}" data-iso="${iso}" tabindex="${iso === focusStr ? '0' : '-1'}" aria-label="${iso}">${dt.getDate()}</button>`;
      }

      popEl.innerHTML = `
        <div class="ui-date-head">
          <button type="button" class="ui-date-nav" data-dir="-1" aria-label="上个月">${icon('chevronLeft', 14)}</button>
          <div class="ui-date-title">${viewYear} 年 ${String(viewMonth + 1).padStart(2, '0')} 月</div>
          <button type="button" class="ui-date-nav" data-dir="1" aria-label="下个月">${icon('chevron', 14)}</button>
        </div>
        <div class="ui-date-grid">${dows}${cells}</div>
        <div class="ui-date-foot">
          <button type="button" class="btn small plain" data-dp="clear">清除</button>
          <button type="button" class="btn small accent" data-dp="today">今天</button>
        </div>`;

      popEl.querySelectorAll('.ui-date-nav').forEach(nav => {
        nav.addEventListener('click', () => {
          const dir = Number(nav.dataset.dir);
          const next = new Date(viewYear, viewMonth + dir, 1);
          viewYear = next.getFullYear();
          viewMonth = next.getMonth();
          renderCalendar();
        });
      });
      popEl.querySelectorAll('.ui-date-day').forEach(dayBtn => {
        dayBtn.addEventListener('click', () => commitDate(dayBtn.dataset.iso));
      });
      popEl.querySelector('[data-dp="clear"]')?.addEventListener('click', () => commitDate(''));
      popEl.querySelector('[data-dp="today"]')?.addEventListener('click', () => commitDate(todayStr));
    };

    const moveFocusDays = (delta) => {
      const base = focusDate || new Date();
      focusDate = new Date(base.getFullYear(), base.getMonth(), base.getDate() + delta);
      viewYear = focusDate.getFullYear();
      viewMonth = focusDate.getMonth();
      renderCalendar();
      const targetBtn = popEl?.querySelector(`.ui-date-day[data-iso="${formatISODate(focusDate)}"]`);
      targetBtn?.focus({ preventScroll: true });
    };

    const openPicker = () => {
      if (isOpen) { closeActivePopover(true); return; }
      isOpen = true;
      btn.setAttribute('aria-expanded', 'true');
      const base = parseISODate(input.value) || new Date();
      viewYear = base.getFullYear();
      viewMonth = base.getMonth();
      focusDate = base;

      popEl = document.createElement('div');
      popEl.className = 'ui-date-popover';
      popEl.setAttribute('role', 'dialog');
      popEl.setAttribute('aria-label', '选择日期');
      popEl.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); moveFocusDays(-1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); moveFocusDays(1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); moveFocusDays(-7); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); moveFocusDays(7); }
        else if (e.key === 'PageUp') { e.preventDefault(); moveFocusDays(-30); }
        else if (e.key === 'PageDown') { e.preventDefault(); moveFocusDays(30); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeActivePopover(true); }
      });

      renderCalendar();
      openPopover({
        el: popEl,
        trigger: btn,
        minWidth: 272,
        onClose: () => {
          isOpen = false;
          btn.setAttribute('aria-expanded', 'false');
          popEl = null;
        },
      });
      const focusBtn = popEl.querySelector(`.ui-date-day[data-iso="${formatISODate(focusDate)}"]`);
      focusBtn?.focus({ preventScroll: true });
    };

    btn.addEventListener('click', openPicker);
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (!isOpen) openPicker(); }
    });
  });
}

/* ---------- custom modal / confirm / prompt ---------- */

const modalState = {
  closeTimer: null,
  onClose: null,
  restoreFocus: null,
};

function modalFocusable(modalEl) {
  return Array.from(modalEl.querySelectorAll(
    'button:not([disabled]), [href], input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )).filter(el => el.offsetParent !== null || el === document.activeElement);
}

function openModal(html, options = {}) {
  clearTimeout(modalState.closeTimer);
  closeActivePopover(false, true);
  closeMenu(true);
  shell?.closeDrawer({ restoreFocus: false, immediate: true });

  const root = document.getElementById('modalRoot');
  if (!root.firstElementChild) {
    modalState.restoreFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  } else if (typeof modalState.onClose === 'function') {
    const prevClose = modalState.onClose;
    modalState.onClose = null;
    prevClose('replaced');
  }
  modalState.onClose = typeof options.onClose === 'function' ? options.onClose : null;

  root.innerHTML = `<div class="modal-backdrop"><div class="modal ${options.wide ? 'wide' : ''}" role="dialog" aria-modal="true" tabindex="-1">${html}</div></div>`;
  const backdrop = root.firstElementChild;
  const modal = backdrop.firstElementChild;
  let pointerDownOnBackdrop = false;

  backdrop.addEventListener('pointerdown', (e) => {
    pointerDownOnBackdrop = (e.target === backdrop);
  });
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop && pointerDownOnBackdrop) closeModal('backdrop');
    pointerDownOnBackdrop = false;
    if (e.target.closest('[data-close]')) closeModal('cancel');
  });
  backdrop.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    if (activePopover) {
      closeActivePopover(false);
      return;
    }
    const list = modalFocusable(modal);
    if (!list.length) {
      e.preventDefault();
      modal.focus();
      return;
    }
    const first = list[0];
    const last = list[list.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first || !modal.contains(document.activeElement)) {
        e.preventDefault();
        last.focus();
      }
    } else if (document.activeElement === last || !modal.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    }
  });

  hydrateSelects(backdrop);
  initDatePickers(backdrop);
  if (options.onMount) options.onMount(backdrop);

  requestAnimationFrame(() => {
    if (!backdrop.isConnected) return;
    const preferred = (options.initialFocus && modal.querySelector(options.initialFocus))
      || modal.querySelector('[data-autofocus]')
      || modal.querySelector('.modal-body input:not([type="hidden"]):not([disabled]), .modal-body textarea:not([disabled]), .modal-body .ui-select-trigger:not([disabled]), .modal-foot button:not([disabled])')
      || modal;
    preferred?.focus({ preventScroll: true });
  });
  return backdrop;
}

function closeModal(reason = 'dismiss') {
  const root = document.getElementById('modalRoot');
  const backdrop = root.firstElementChild;
  closeActivePopover(false, true);
  if (!backdrop || backdrop.classList.contains('closing')) return;
  backdrop.classList.add('closing');
  const cb = modalState.onClose;
  modalState.onClose = null;
  if (cb) cb(reason);

  clearTimeout(modalState.closeTimer);
  const restoreEl = modalState.restoreFocus;
  modalState.restoreFocus = null;
  const cleanup = () => {
    clearTimeout(modalState.closeTimer);
    if (root.firstElementChild === backdrop) root.innerHTML = '';
    if (restoreEl && restoreEl.isConnected && !root.firstElementChild) {
      restoreEl.focus({ preventScroll: true });
    }
  };
  backdrop.addEventListener('transitionend', (e) => {
    if (e.target === backdrop) cleanup();
  }, { once: true });
  modalState.closeTimer = setTimeout(cleanup, 220);
}

function modalHead(title, subtitle) {
  return `<div class="modal-head"><div><h3>${esc(title)}</h3>${subtitle ? `<p>${subtitle}</p>` : ''}</div>
    <button type="button" class="btn icon plain modal-close" data-close title="关闭" aria-label="关闭">${icon('close')}</button></div>`;
}

function confirmModal(titleOrOpts, message, confirmText, onConfirm, danger = true) {
  const opts = (typeof titleOrOpts === 'object' && titleOrOpts !== null)
    ? titleOrOpts
    : { title: titleOrOpts, message, confirmText, onConfirm, tone: danger ? 'danger' : 'info' };
  const tone = opts.tone || (opts.danger === false ? 'info' : 'danger');
  const isDanger = tone === 'danger';
  const cancelLabel = opts.cancelText || '取消';
  const okLabel = opts.confirmText || '确认';

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    openModal(`${modalHead(opts.title || '确认操作', opts.subtitle || '')}
      <div class="modal-body"><div class="notice ${esc(tone)}">${opts.message || ''}</div></div>
      <div class="modal-foot">
        <button type="button" class="btn ghost" data-close ${isDanger ? 'data-autofocus' : ''}>${esc(cancelLabel)}</button>
        <button type="button" class="btn ${isDanger ? 'danger' : 'primary'}" id="confirmBtn" ${isDanger ? '' : 'data-autofocus'}>${esc(okLabel)}</button>
      </div>`, {
      onClose: () => finish(false),
      onMount: (backdrop) => {
        const btn = backdrop.querySelector('#confirmBtn');
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          try {
            if (typeof opts.onConfirm === 'function') await opts.onConfirm();
            finish(true);
            closeModal('confirmed');
          } catch (err) {
            toast(err.message, 'err');
            btn.disabled = false;
          }
        });
      },
    });
  });
}

function promptModal(options = {}) {
  const {
    title = '请输入',
    subtitle = '',
    label = '',
    placeholder = '',
    defaultValue = '',
    inputType = 'text',
    hint = '',
    required = false,
    validate = null,
    confirmText = '确定',
    cancelText = '取消',
    onConfirm = null,
    rows = 3,
  } = options;

  const isTextarea = inputType === 'textarea';
  const inputMarkup = isTextarea
    ? `<textarea class="input" id="promptInput" rows="${rows}" placeholder="${esc(placeholder)}" data-autofocus>${esc(defaultValue)}</textarea>`
    : `<input class="input" id="promptInput" type="${esc(inputType)}" value="${esc(defaultValue)}" placeholder="${esc(placeholder)}" autocomplete="off" data-autofocus>`;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    openModal(`${modalHead(title, subtitle)}
      <form id="promptForm">
        <div class="modal-body">
          <div class="field">
            ${label ? `<label for="promptInput">${esc(label)}</label>` : ''}
            ${inputMarkup}
            ${hint ? `<span class="hint">${esc(hint)}</span>` : ''}
          </div>
          <div id="promptFormError" style="margin-top:10px"></div>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn ghost" data-close>${esc(cancelText)}</button>
          <button type="submit" class="btn primary" id="promptSubmit">${esc(confirmText)}</button>
        </div>
      </form>`, {
      onClose: () => finish(null),
      onMount: (backdrop) => {
        const form = backdrop.querySelector('#promptForm');
        const input = backdrop.querySelector('#promptInput');
        const errBox = backdrop.querySelector('#promptFormError');
        const submitBtn = backdrop.querySelector('#promptSubmit');
        if (isTextarea) {
          input.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              form.requestSubmit();
            }
          });
        }
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const val = String(input.value ?? '');
          const trimmed = val.trim();
          errBox.innerHTML = '';
          if (required && !trimmed) {
            errBox.innerHTML = `<div class="notice danger">内容不能为空</div>`;
            input.focus();
            return;
          }
          if (typeof validate === 'function') {
            const msg = validate(val);
            if (msg) {
              errBox.innerHTML = `<div class="notice danger">${esc(msg)}</div>`;
              input.focus();
              return;
            }
          }
          submitBtn.disabled = true;
          submitBtn.textContent = '提交中…';
          try {
            if (typeof onConfirm === 'function') await onConfirm(val);
            finish(val);
            closeModal('confirmed');
          } catch (err) {
            errBox.innerHTML = `<div class="notice danger">${esc(err.message)}</div>`;
            submitBtn.disabled = false;
            submitBtn.textContent = confirmText;
            input.focus();
          }
        });
      },
    });
  });
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

/* ------------------------------------------------------------------ */
/* charts                                                              */
/* ------------------------------------------------------------------ */

function disposeCharts() {
  state.charts.forEach(c => { try { c.dispose(); } catch (e) {} });
  state.charts = [];
}

let echartsLoading = null;
// echarts is ~1 MB and only the analysis/dashboard charts need it. Loading it
// eagerly used to block shell.js and app.js, which is why the skeleton screen
// took forever to appear. It is now fetched on first actual chart request.
function ensureEcharts() {
  if (window.echarts) return Promise.resolve(window.echarts);
  if (!echartsLoading) {
    echartsLoading = new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = '/static/vendor/echarts.min.js';
      s.async = true;
      s.onload = () => resolve(window.echarts || null);
      s.onerror = () => resolve(null);
      document.head.appendChild(s);
    });
  }
  return echartsLoading;
}
function initChartEl(el, option) {
  const chart = window.echarts.init(el, null, { renderer: 'canvas' });
  chart.setOption(option);
  state.charts.push(chart);
  return chart;
}
function mountChart(id, option) {
  const el = document.getElementById(id);
  if (!el) return null;
  if (window.echarts) return initChartEl(el, option);
  ensureEcharts().then(() => {
    const again = document.getElementById(id);
    if (again && window.echarts) initChartEl(again, option);
  });
  return null;
}

function chartBase() {
  const dark = isDarkTheme();
  return {
    animation: false,
    backgroundColor: 'transparent',
    textStyle: { fontFamily: 'Inter, "PingFang SC", "Microsoft YaHei", sans-serif' },
    tooltip: {
      trigger: 'axis',
      backgroundColor: dark ? 'rgba(20, 20, 23, 0.96)' : 'rgba(255, 255, 255, 0.98)',
      borderColor: dark ? 'rgba(63, 63, 70, 0.9)' : 'rgba(228, 228, 231, 0.95)',
      textStyle: { color: dark ? '#f4f4f5' : '#18181b', fontSize: 12 },
      axisPointer: { type: 'shadow', shadowStyle: { color: dark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(24, 24, 27, 0.04)' } },
    },
    grid: { left: 8, right: 12, top: 34, bottom: 6, containLabel: true },
    xAxis: {
      type: 'category',
      axisLine: { lineStyle: { color: dark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(24, 24, 27, 0.12)' } },
      axisTick: { show: false },
      axisLabel: { color: '#71717a', fontSize: 10.5, fontFamily: 'JetBrains Mono, ui-monospace, monospace' },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: dark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(24, 24, 27, 0.07)', type: 'dashed' } },
      axisLabel: { color: '#71717a', fontSize: 10.5, fontFamily: 'JetBrains Mono, ui-monospace, monospace' },
    },
  };
}

window.addEventListener('resize', () => {
  state.charts.forEach(c => { try { c.resize(); } catch (e) {} });
});

/* ------------------------------------------------------------------ */
/* routing                                                             */
/* ------------------------------------------------------------------ */

const ROUTES = {
  dashboard: renderDashboard,
  sites: renderSitesPage,
  models: () => { location.replace('/plaza/'); },
  logs: renderLogsPage,
  analysis: renderAnalysisPage,
  settings: renderSettingsPage,
};


/* ------------------------------------------------------------------ */
/* version check & update prompt                                       */
/* ------------------------------------------------------------------ */

function normalizeVersion(v) {
  return String(v || '').trim().replace(/^v/i, '');
}

function displayVersion(v) {
  const norm = normalizeVersion(v);
  return norm ? `v${norm}` : '—';
}

function parseSemver(v) {
  const clean = normalizeVersion(v).split('+')[0];
  if (!clean) return null;
  const dashIdx = clean.indexOf('-');
  const coreStr = dashIdx >= 0 ? clean.slice(0, dashIdx) : clean;
  const preStr = dashIdx >= 0 ? clean.slice(dashIdx + 1) : '';
  const coreParts = coreStr.split('.').map(part => {
    const n = parseInt(part, 10);
    return Number.isFinite(n) ? n : 0;
  });
  while (coreParts.length < 3) coreParts.push(0);
  const preParts = preStr ? preStr.split('.') : [];
  return { core: coreParts, pre: preParts };
}

function compareVersions(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  const maxCore = Math.max(pa.core.length, pb.core.length);
  for (let i = 0; i < maxCore; i++) {
    const va = pa.core[i] || 0;
    const vb = pb.core[i] || 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  if (!pa.pre.length && !pb.pre.length) return 0;
  if (!pa.pre.length) return 1;
  if (!pb.pre.length) return -1;
  const maxPre = Math.max(pa.pre.length, pb.pre.length);
  for (let i = 0; i < maxPre; i++) {
    if (i >= pa.pre.length) return -1;
    if (i >= pb.pre.length) return 1;
    const xa = pa.pre[i];
    const xb = pb.pre[i];
    const na = /^\d+$/.test(xa);
    const nb = /^\d+$/.test(xb);
    if (na && nb) {
      const diff = Number(xa) - Number(xb);
      if (diff !== 0) return diff > 0 ? 1 : -1;
    } else if (na !== nb) {
      return na ? -1 : 1;
    } else if (xa !== xb) {
      return xa > xb ? 1 : -1;
    }
  }
  return 0;
}

function getCurrentVersion() {
  return normalizeVersion(state.meta?.version || '1.0.0') || '1.0.0';
}

function getIgnoredUpdateVersion() {
  try {
    return normalizeVersion(localStorage.getItem(IGNORED_UPDATE_VERSION_KEY) || '');
  } catch (e) {
    return '';
  }
}

function setIgnoredUpdateVersion(version) {
  const norm = normalizeVersion(version);
  try {
    if (norm) localStorage.setItem(IGNORED_UPDATE_VERSION_KEY, norm);
    else localStorage.removeItem(IGNORED_UPDATE_VERSION_KEY);
  } catch (e) { /* ignore */ }
}

function isVersionIgnored(version) {
  const norm = normalizeVersion(version);
  return !!norm && getIgnoredUpdateVersion() === norm;
}

function updateAboutNavIndicator() {
  const btn = document.querySelector('.settings-nav-btn[data-settings-tab="about"]');
  if (!btn) return;
  const hasUpdate = state.updateCheck?.status === 'available';
  let dot = btn.querySelector('.settings-update-dot');
  if (hasUpdate && !dot) {
    dot = document.createElement('span');
    dot.className = 'settings-update-dot';
    dot.title = `发现新版本 ${displayVersion(state.updateCheck.latestVersion)}`;
    btn.appendChild(dot);
  } else if (!hasUpdate && dot) {
    dot.remove();
  }
}

function openUpdateModal(info) {
  const u = info || state.updateCheck;
  if (!u || !u.latestVersion) return;
  const curVer = displayVersion(u.currentVersion || getCurrentVersion());
  const newVer = displayVersion(u.latestVersion);
  const releaseUrl = u.releaseUrl || PROJECT_INFO.releasesUrl;
  const notes = (u.releaseNotes || '').trim() || '请前往 GitHub Release 页面查看本次版本的详细更新日志与下载安装包。';
  const pubText = u.publishedAt ? `发布于 ${fmtDateTime(u.publishedAt)}` : '';
  const alreadyIgnored = isVersionIgnored(u.latestVersion);

  const html = `${modalHead('发现新版本', `${u.releaseName && u.releaseName !== newVer ? `${esc(u.releaseName)} · ` : ''}${pubText || '有新的 RelayHub 版本可供更新'}`)}
    <div class="modal-body">
      <div class="update-modal-versions">
        <div class="update-version-cell">
          <div class="label">当前版本</div>
          <div class="val">${esc(curVer)}</div>
        </div>
        <div class="update-version-cell latest">
          <div class="label">最新版本</div>
          <div class="val">${esc(newVer)}</div>
        </div>
      </div>
      <div class="field">
        <label>更新说明</label>
        <div class="update-modal-notes">${esc(notes)}</div>
      </div>
    </div>
    <div class="modal-foot update-modal-foot">
      <button type="button" class="btn ghost update-ignore-btn" id="modalIgnoreUpdateBtn">${alreadyIgnored ? '恢复启动提醒' : '忽略此次更新'}</button>
      <button type="button" class="btn ghost" data-close>稍后提醒</button>
      <a class="btn primary" id="modalGetUpdateBtn" href="${esc(releaseUrl)}" target="_blank" rel="noopener noreferrer">${icon('external', 14)} 获取更新</a>
    </div>`;

  openModal(html, {
    initialFocus: '#modalGetUpdateBtn',
  });

  document.getElementById('modalIgnoreUpdateBtn')?.addEventListener('click', () => {
    if (alreadyIgnored) {
      setIgnoredUpdateVersion('');
      closeModal('restore-update');
      if (state.route === 'settings' && state.settingsTab === 'about') {
        paintSettingsPanel('about');
      }
      toast('已恢复启动更新提醒', 'ok', 2400);
      return;
    }
    setIgnoredUpdateVersion(u.latestVersion);
    closeModal('ignore-update');
    if (state.route === 'settings' && state.settingsTab === 'about') {
      paintSettingsPanel('about');
    }
    toast(`已忽略 ${newVer} 的启动更新提醒，可随时在「设置 - 关于」中手动获取`, 'info', 4200);
  });

  document.getElementById('modalGetUpdateBtn')?.addEventListener('click', () => {
    closeModal('get-update');
  });
}

function scheduleStartupUpdateModal(info) {
  const tryOpen = () => {
    if (state.startupUpdatePrompted) return;
    if (isVersionIgnored(info.latestVersion)) return;
    const modalRoot = document.getElementById('modalRoot');
    if (modalRoot && modalRoot.children.length > 0) return;
    state.startupUpdatePrompted = true;
    openUpdateModal(info);
  };
  const splash = document.getElementById('ls-splash');
  if (splash) {
    // Wait until cold-start splash finishes revealing the app before showing the dialog.
    setTimeout(tryOpen, 1850);
  } else {
    tryOpen();
  }
}

let updateCheckInFlight = null;

async function checkForUpdates({ manual = false, showModalOnUpdate = false } = {}) {
  if (updateCheckInFlight) return updateCheckInFlight;
  const currentVersion = getCurrentVersion();
  state.updateCheck = {
    ...state.updateCheck,
    status: 'checking',
    currentVersion,
    error: '',
  };
  if (state.route === 'settings' && state.settingsTab === 'about') {
    paintSettingsPanel('about');
  }

  updateCheckInFlight = (async () => {
    try {
      const resp = await fetch(PROJECT_INFO.latestReleaseApi, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
      });
      if (!resp.ok) {
        if (resp.status === 404) {
          throw new Error('仓库暂未发布 Release 版本');
        }
        if (resp.status === 403 || resp.status === 429) {
          throw new Error('GitHub API 请求频率受限，请稍后再试');
        }
        throw new Error(`检查更新失败（HTTP ${resp.status}）`);
      }
      const data = await resp.json();
      const latestVersion = normalizeVersion(data?.tag_name || data?.name || '');
      if (!latestVersion) {
        throw new Error('未获取到有效的远程版本号');
      }
      const hasUpdate = compareVersions(latestVersion, currentVersion) > 0;
      const nextState = {
        status: hasUpdate ? 'available' : 'latest',
        currentVersion,
        latestVersion,
        releaseName: String(data?.name || data?.tag_name || '').trim(),
        releaseUrl: String(data?.html_url || PROJECT_INFO.releasesUrl).trim(),
        releaseNotes: String(data?.body || '').trim(),
        publishedAt: String(data?.published_at || '').trim(),
        checkedAt: new Date().toISOString(),
        error: '',
      };
      state.updateCheck = nextState;
      updateAboutNavIndicator();
      if (state.route === 'settings' && state.settingsTab === 'about') {
        paintSettingsPanel('about');
      }

      if (hasUpdate) {
        if (manual) {
          toast(`发现新版本 ${displayVersion(latestVersion)}`, 'info', 4000);
          if (showModalOnUpdate) openUpdateModal(nextState);
        } else if (showModalOnUpdate && !isVersionIgnored(latestVersion)) {
          scheduleStartupUpdateModal(nextState);
        }
      } else if (manual) {
        toast(`当前已是最新版本（${displayVersion(currentVersion)}）`, 'ok', 3000);
      }
      return nextState;
    } catch (err) {
      const message = err?.message || '网络异常，无法连接 GitHub 检查更新';
      state.updateCheck = {
        ...state.updateCheck,
        status: 'error',
        currentVersion,
        checkedAt: new Date().toISOString(),
        error: message,
      };
      updateAboutNavIndicator();
      if (state.route === 'settings' && state.settingsTab === 'about') {
        paintSettingsPanel('about');
      }
      if (manual) {
        toast(message, 'err', 5000);
      }
      return state.updateCheck;
    } finally {
      updateCheckInFlight = null;
    }
  })();

  return updateCheckInFlight;
}

const SETTINGS_SECTIONS = [
  { id: 'network', label: '网络与验证', desc: '指纹、代理与人机验证', icon: 'shield', dirtyGroup: 'settings' },
  { id: 'auto', label: '自动化与同步', desc: '调度、签到与日志分页', icon: 'sync', dirtyGroup: 'settings' },
  { id: 'model', label: '模型与画像', desc: '标签正则与消费基准', icon: 'cube', dirtyGroup: 'settings' },
  { id: 'notify', label: '通知推送', desc: 'SMTP 邮件与 QQ Bot 告警', icon: 'bell', dirtyGroup: 'settings' },
  { id: 'account', label: '账号与用户', desc: '登录安全、多用户模式与成员管理', icon: 'users' },
  { id: 'rules', label: '域名规则', desc: '按域名覆盖二改接口', icon: 'sliders', dirtyGroup: 'rules' },
  { id: 'data', label: '数据与备份', desc: '数据库统计与导出', icon: 'download' },
  { id: 'runs', label: '同步记录', desc: '最近 30 条后台任务', icon: 'list' },
  { id: 'about', label: '关于', desc: '项目链接、官方群与检查更新', icon: 'info' },
];

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const qIdx = raw.indexOf('?');
  const path = (qIdx >= 0 ? raw.slice(0, qIdx) : raw).replace(/\/+$/, '');
  const query = qIdx >= 0 ? new URLSearchParams(raw.slice(qIdx + 1)) : new URLSearchParams();
  if (path === 'settings' || path.startsWith('settings/')) {
    const sub = path === 'settings' ? '' : path.slice('settings/'.length).split('/')[0];
    return { route: 'settings', sub, query };
  }
  return { route: ROUTES[path] ? path : 'dashboard', sub: '', query };
}

function resolveSettingsTab(sub) {
  return SETTINGS_SECTIONS.some(s => s.id === sub) ? sub : 'network';
}

function syncShellSubNav(activeSub) {
  if (!shell || typeof shell.setSubNav !== 'function') return;
  shell.setSubNav(
    'settings',
    SETTINGS_SECTIONS.map(sec => ({
      id: sec.id,
      label: sec.label,
      href: `/#/settings/${sec.id}`,
      icon: icon(sec.icon, 14),
    })),
    activeSub || ''
  );
}

function currentRoute() {
  return parseHash().route;
}

function currentQuery() {
  return parseHash().query;
}

async function refreshTelemetryBanner(status = null) {
  const el = document.getElementById('telemetryUpdateBanner');
  if (!el) return;
  try { const t = status || await api('/telemetry/status'); if (t?.update_required) { el.textContent = `当前版本低于最低支持版本 ${t.latest_version || ''}，请更新 RelayHub。此提示不会阻断功能。`; el.hidden = false; } else { el.hidden = true; } } catch (_) { el.hidden = true; }
}

async function renderRoute(forceReload = false) {
  const parsed = parseHash();
  const route = parsed.route;
  if (route === 'models') {
    // The model plaza is a standalone React page styled identically to RelayHub.
    location.replace('/plaza/');
    return;
  }
  const settingsTab = route === 'settings' ? resolveSettingsTab(parsed.sub) : '';
  if (route === 'settings' && parsed.sub !== settingsTab) {
    history.replaceState(null, '', `#/settings/${settingsTab}`);
  }
  if (
    route === 'settings' &&
    !forceReload &&
    state.route === 'settings' &&
    document.getElementById('settingsPanel')
  ) {
    collectSettingsPanelToDraft();
    state.settingsTab = settingsTab;
    shell?.setActiveRoute('settings');
    syncShellSubNav(settingsTab);
    closeMenu(true);
    closeActivePopover(false, true);
    shell?.closeDrawer({ restoreFocus: false });
    paintSettingsPanel(settingsTab);
    return;
  }

  state.route = route;
  if (route === 'settings') {
    state.settingsTab = settingsTab;
  }
  shell?.setActiveRoute(route);
  syncShellSubNav(route === 'settings' ? settingsTab : '');
  const meta = PAGE_META[route];
  document.getElementById('pageTitle').textContent = meta.title;
  document.getElementById('pageSub').textContent = meta.sub;
  refreshTelemetryBanner();
  closeMenu(true);
  closeActivePopover(false, true);
  shell?.closeDrawer({ restoreFocus: false });
  disposeCharts();
  const view = document.getElementById('view');
  view.innerHTML = loadingHtml();
  try {
    await ROUTES[route](route === 'settings' ? settingsTab : undefined);
    if (route === 'sites' && currentQuery().get('add') === '1') {
      history.replaceState(null, '', '#/sites');
      openSiteModal();
    }
  } catch (err) {
    view.innerHTML = errorHtml(err.message || String(err));
  }
}

function loadingHtml() {
  return `<div class="loading-page">
    <div class="loading-row">
      <div class="skeleton loading-block"></div><div class="skeleton loading-block"></div>
      <div class="skeleton loading-block"></div><div class="skeleton loading-block"></div>
    </div>
    <div class="skeleton loading-wide"></div>
  </div>`;
}

function errorHtml(message) {
  return `<div class="card pad"><div class="empty">
    <div class="empty-icon">${icon('alert', 24)}</div>
    <h3>加载失败</h3><p>${esc(message)}</p>
    <button class="btn primary" data-action="retry">重试</button>
  </div></div>`;
}

function emptyHtml(title, text, action = '') {
  return `<div class="empty"><div class="empty-icon">${icon('cube', 24)}</div>
    <h3>${esc(title)}</h3><p>${esc(text)}</p>${action}</div>`;
}

/* ------------------------------------------------------------------ */
/* dashboard                                                           */
/* ------------------------------------------------------------------ */

async function renderDashboard() {
  const [data, sites] = await Promise.all([api('/dashboard?days=14&top=10'), api('/sites')]);
  state.sites = sites;
  state.sitesLoaded = true;
  reconcilePendingWithServerSites();
  updateNavCount();
  updateSyncIndicator();
  paintDashboard(data);
}

async function refreshDashboardQuiet() {
  if (state.route !== 'dashboard') return;
  try {
    const [data, sites] = await Promise.all([api('/dashboard?days=14&top=10'), api('/sites')]);
    if (state.route !== 'dashboard') return;
    state.sites = sites;
    state.sitesLoaded = true;
    reconcilePendingWithServerSites();
    updateNavCount();
    updateSyncIndicator();
    disposeCharts();
    paintDashboard(data);
  } catch (e) { /* keep current view on silent refresh error */ }
}

function paintDashboard(data) {
  const view = document.getElementById('view');
  const allSites = mergedSites();

  if (!allSites.length) {
    view.innerHTML = `<div class="card pad" style="padding:64px 28px;text-align:center;max-width:760px;margin:30px auto">
      <div style="margin:0 auto 18px;width:56px;height:56px;display:grid;place-items:center">${brandLogoSvg(56)}</div>
      <h2 style="margin:0 0 8px;font-size:22px;font-weight:650;letter-spacing:-0.02em">从第一个中转站开始</h2>
      <p class="muted" style="margin:0 auto 22px;max-width:500px;line-height:1.7">添加 new-api / sub2api 站点后，联枢会每 5 分钟自动同步余额与调用记录，每天 1 点抓取模型价格。</p>
      <button class="btn primary" data-action="add-site">${icon('plus')} 添加中转站</button>
      <div class="profile-strip" style="margin-top:34px;text-align:left">
        <div class="profile-cell"><div class="label">余额汇总</div><div class="value">多站点</div><div class="hint">统一换算为 ￥</div></div>
        <div class="profile-cell"><div class="label">用量画像</div><div class="value">工作日/周末</div><div class="hint">自动更新基准</div></div>
        <div class="profile-cell"><div class="label">模型广场</div><div class="value">跨站比价</div><div class="hint">[标签] 自动识别</div></div>
        <div class="profile-cell"><div class="label">签到 / 改密</div><div class="value">批量</div><div class="hint">改密默认关闭</div></div>
      </div>
    </div>`;
    return;
  }

  const kpi = (label, value, sub, iconName, badge = '', badgeTone = '') => `<div class="card kpi">
    <div class="kpi-top">
      <span class="kpi-label">${label}</span>
      <span class="kpi-icon ${badgeTone}">${icon(iconName, 15)}</span>
    </div>
    <div class="kpi-main">
      <div class="kpi-value num">${value}</div>
      ${badge ? `<span class="kpi-delta ${badgeTone}">${badge}</span>` : ''}
    </div>
    <div class="kpi-sub">${sub}</div>
  </div>`;

  const topModels = (data.top_models || []).map((m, i) => {
    const split = splitModelName(m.model);
    const max = Math.max(...(data.top_models || []).map(x => num(x.cost)), 0.000001);
    const width = Math.max(2, (num(m.cost) / max) * 100);
    return `<div class="rank-row">
      <div class="rank-idx ${i < 3 ? 'top' : ''}">${String(i + 1).padStart(2, '0')}</div>
      <div class="rank-main">
        <div class="rank-name">${tagHtml(split.tag)}<span title="${esc(m.model)}">${esc(split.base)}</span></div>
        <div class="rank-bar"><i style="width:${width}%"></i></div>
      </div>
      <div class="rank-cost">${fmtMoney(m.cost)}<div class="tiny dim">${fmtNum(m.requests)} 次</div></div>
    </div>`;
  }).join('') || `<div class="empty" style="padding:28px 0"><p>暂无模型消耗数据</p></div>`;

  const maxSiteCost = Math.max(...(data.top_sites || []).map(x => num(x.cost)), 0.000001);
  const topSites = (data.top_sites || []).map(s => {
    const pct = Math.max(2, (num(s.cost) / maxSiteCost) * 100);
    return `<div class="site-mini-row">
      ${avatarHtml(s, 'sm')}
      <div class="grow">
        <div class="site-name" title="${esc(s.name || s.domain)}">${esc(s.name || s.domain)}</div>
        <div class="site-domain" title="${esc(s.domain || '')}">${num(s.requests) > 0 ? fmtNum(s.requests) + ' 次请求' : '站点快照'} · 余额 ${fmtMoney(s.balance)}</div>
        <div class="site-mini-progress"><i style="width:${pct}%"></i></div>
      </div>
      <div class="cost"><div class="num" style="font-weight:600">${fmtMoney(s.cost)}</div><div class="tiny dim">近 7 天</div></div>
    </div>`;
  }).join('') || `<div class="empty" style="padding:28px 0"><p>暂无站点用量</p></div>`;

  const p = data.profile || {};
  const dev = num(p.recent_7_expected) > 0 ? (num(p.recent_7_actual) - num(p.recent_7_expected)) / num(p.recent_7_expected) : 0;
  const devWarn = Math.abs(dev) > 0.5;
  const profileStrip = `<div>
    <div class="profile-strip" style="grid-template-columns:repeat(2,minmax(0,1fr))">
      <div class="profile-cell"><div class="label">工作日基准</div><div class="value num">${fmtMoney(p.baseline_weekday)}</div><div class="hint">首个 7 天 / 天</div></div>
      <div class="profile-cell"><div class="label">周末基准</div><div class="value num">${fmtMoney(p.baseline_weekend)}</div><div class="hint">首个 7 天 / 天</div></div>
      <div class="profile-cell"><div class="label">当前工作日画像</div><div class="value num">${fmtMoney(p.weekday_avg)}</div><div class="hint">${fmtNum(p.weekday_samples)} 个样本</div></div>
      <div class="profile-cell"><div class="label">近 7 天偏差</div><div class="value num" style="color:${devWarn ? 'var(--warn)' : 'var(--accent)'}">${fmtPct(dev)}</div><div class="hint">预期 ${fmtMoney(p.recent_7_expected)}</div></div>
    </div>
  </div>
  <div class="flex gap-6" style="margin-top:14px;flex-wrap:wrap">
    <span class="pill ${p.warming_up ? 'warn' : 'blue'}">${p.warming_up ? '预热中（不足 7 天）' : '画像已稳定'}</span>
    <span class="pill ok">计入 ${fmtNum(p.accepted_days)} 天</span>
    <span class="pill ${num(p.rejected_days) ? 'warn' : 'muted'}">剔除 ${fmtNum(p.rejected_days)} 天</span>
    <span class="pill muted">阈值 ±${Math.round(num(p.threshold || 1.5) * 100)}%</span>
  </div>`;

  const estDays = num(data.week_cost) > 0 ? `≈ ${Math.max(1, Math.round(num(data.total_balance) / (num(data.week_cost) / 7)))} 天` : '';

  view.innerHTML = `
    <div class="kpis">
      ${kpi('今日消耗', fmtMoney(data.today_cost), `近 7 天累计 ${fmtMoney(data.week_cost)}`, 'activity', dev ? fmtPct(dev) : '', devWarn ? 'warn' : 'blue')}
      ${kpi('账户总余额', fmtMoney(data.total_balance), `历史累计使用 ${fmtMoney(data.total_used)}`, 'wallet', estDays, 'blue')}
      ${kpi('站点健康', `${data.healthy_sites} / ${data.site_count}`, data.error_sites ? `${data.error_sites} 个站点需要检查` : '全部站点在线正常', 'sync', data.error_sites ? `${data.error_sites} 异常` : '全部在线', data.error_sites ? 'warn' : 'ok')}
      ${kpi('今日签到', `${data.checkin.done} / ${data.checkin.available}`, data.checkin.available ? '已开启自动/手动签到站点' : '暂无开启签到的站点', 'checkin', data.checkin.available && data.checkin.done === data.checkin.available ? '已完成' : '', data.checkin.available && data.checkin.done === data.checkin.available ? 'ok' : '')}
    </div>
    <div class="dash-hero">
      <section class="card">
        <div class="card-head"><div><h3>用量趋势</h3><p>最近 14 天各站点每日消耗（单位 ￥）</p></div>
          <span class="pill blue right">按站点堆叠</span></div>
        <div class="card-body">${(data.series || []).length ? `<div class="chart" id="trendChart"></div>` : emptyHtml('暂无趋势数据', '同步成功后，调用记录会按天聚合到这里')}</div>
      </section>
      <section class="card">
        <div class="card-head"><div><h3>用量画像</h3><p>基准与近 7 天消耗对比</p></div>
          <button type="button" class="btn small plain right" data-action="goto-analysis">查看详情 →</button></div>
        <div class="card-body">${profileStrip}</div>
      </section>
    </div>
    <div class="dash-split">
      <section class="card">
        <div class="card-head"><div><h3>站点用量排行</h3><p>近 7 天消耗 TOP 5 中转站</p></div>
          <button type="button" class="btn small plain right" data-action="goto-sites">管理站点 →</button></div>
        <div class="card-body site-mini">${topSites}</div>
      </section>
      <section class="card">
        <div class="card-head"><div><h3>模型消耗排行</h3><p>近 7 天模型消耗 TOP 10</p></div></div>
        <div class="card-body rank-list">${topModels}</div>
      </section>
    </div>`;

  if ((data.series || []).length) {
    const days = data.days || [];
    const series = (data.series || []).slice(0, 12).map((s, i) => ({
      name: s.name || s.domain,
      type: 'bar',
      stack: 'total',
      barMaxWidth: 22,
      itemStyle: { color: PALETTE[i % PALETTE.length], borderRadius: [2, 2, 0, 0] },
      emphasis: { focus: 'series' },
      data: (s.data || []).map(v => num(v)),
    }));
    const base = chartBase();
    base.legend = { top: 0, right: 0, textStyle: { color: isDarkTheme() ? '#a1a1aa' : '#52525b', fontSize: 11 }, icon: 'roundRect', itemWidth: 9, itemHeight: 9, type: 'scroll' };
    base.tooltip.valueFormatter = (v) => fmtMoney(v);
    base.xAxis.data = days.map(shortDay);
    base.yAxis.axisLabel.formatter = (v) => v >= 1000 ? (v / 1000) + 'k' : v;
    base.series = series;
    mountChart('trendChart', base);
  }
}

/* ------------------------------------------------------------------ */
/* sites & background login/sync orchestration                         */
/* ------------------------------------------------------------------ */

function reconcilePendingWithServerSites() {
  if (!state.pendingAdds.length && !state.siteTasks.size) return;
  const byKey = new Map();
  state.sites.forEach(s => {
    byKey.set(safeNormalizeBase(s.base_url) + '\0' + s.account, s);
  });

  state.pendingAdds = state.pendingAdds.filter(entry => {
    const match = byKey.get(entry.key);
    if (!match) return entry.inFlight;
    if (entry.inFlight) {
      const bulkDone = entry.mode === 'bulk' && (Boolean(match.last_sync_at) || match.status === 'error');
      if (!bulkDone && !state.siteTasks.has(match.id)) {
        state.siteTasks.set(match.id, {
          kind: 'add-login',
          label: '登录中',
          detail: '后台登录与首次同步…',
          startedAt: entry.startedAt,
          fromAdd: true,
          mode: entry.mode,
          key: entry.key,
        });
      }
    }
    return false;
  });

  state.siteTasks.forEach((task, id) => {
    if (task.mode === 'bulk' || task.mode === 'watch') {
      const match = state.sites.find(s => s.id === id);
      if (match && (match.last_sync_at || match.status === 'error')) {
        state.siteTasks.delete(id);
      } else if (task.mode === 'watch' && Date.now() - task.startedAt > 5 * 60 * 1000) {
        state.siteTasks.delete(id);
      }
    }
  });
}

function removePendingEntry(entry) {
  state.pendingAdds = state.pendingAdds.filter(p => p.tempId !== entry.tempId);
}

function clearTaskByKey(key) {
  state.siteTasks.forEach((task, id) => {
    if (task.key === key) state.siteTasks.delete(id);
  });
}

function mergedSites() {
  const seen = new Set(state.sites.map(s => safeNormalizeBase(s.base_url) + '\0' + s.account));
  const extras = state.pendingAdds
    .filter(p => !seen.has(p.key))
    .map(p => ({
      id: p.tempId,
      _pending: true,
      name: '',
      remark: p.remark || '',
      avatar: '',
      base_url: p.base_url,
      domain: p.domain,
      adapter: p.adapter || 'auto',
      account: p.account,
      currency_rate: p.currency_rate || 1,
      status: 'logging_in',
      last_error: '',
      checkin_enabled: false,
      checked_in_today: false,
      last_login_at: '',
      last_sync_at: '',
      balance_cny: 0,
      today_used_cny: 0,
      week_used_cny: 0,
      total_used_cny: 0,
      _task: { kind: 'add-login', label: '登录中', detail: '正在创建并登录…', startedAt: p.startedAt, fromAdd: true, mode: p.mode },
    }));
  return state.sites.concat(extras);
}

function siteSyncSnapshot(sites) {
  const map = new Map();
  (sites || []).forEach(s => {
    map.set(s.id, `${s.last_sync_at || ''}|${s.status || ''}|${s.last_error || ''}`);
  });
  return map;
}

function hasAnySiteSyncChanged(prevMap, sites) {
  for (const s of (sites || [])) {
    const cur = `${s.last_sync_at || ''}|${s.status || ''}|${s.last_error || ''}`;
    if (prevMap.get(s.id) !== cur && (s.last_sync_at || s.status === 'error')) {
      return true;
    }
  }
  return false;
}

function trackRecentUnsyncedSites() {
  const now = Date.now();
  (state.sites || []).forEach(s => {
    if (s.last_sync_at || s.status !== 'active' || state.siteTasks.has(s.id)) return;
    const createdAt = Date.parse(s.created_at || '');
    if (Number.isFinite(createdAt) && now - createdAt < 5 * 60 * 1000) {
      state.siteTasks.set(s.id, {
        kind: 'add-login',
        label: '登录中',
        detail: '后台登录与首次同步…',
        startedAt: createdAt,
        fromAdd: true,
        mode: 'watch',
        key: safeNormalizeBase(s.base_url) + '\0' + s.account,
      });
    }
  });
}

function hasPendingPollerWork() {
  if (state.pendingAdds.length > 0) return true;
  for (const t of state.siteTasks.values()) {
    if (t.mode === 'bulk' || t.mode === 'watch') return true;
  }
  return false;
}

function ensurePendingPoller() {
  if (state.pendingPollTimer || !hasPendingPollerWork()) return;
  state.pendingPollTimer = setInterval(async () => {
    if (!hasPendingPollerWork()) {
      clearInterval(state.pendingPollTimer);
      state.pendingPollTimer = null;
      return;
    }
    if (state.pendingPollBusy) return;
    state.pendingPollBusy = true;
    try {
      const prevMap = siteSyncSnapshot(state.sites);
      await refreshSitesFromServer();
      if (state.route !== 'sites' && hasAnySiteSyncChanged(prevMap, state.sites)) {
        await refreshActiveViewQuiet();
      }
    } catch (e) { /* ignore transient poll error */ }
    finally {
      state.pendingPollBusy = false;
      if (!hasPendingPollerWork() && state.pendingPollTimer) {
        clearInterval(state.pendingPollTimer);
        state.pendingPollTimer = null;
      }
    }
  }, 1500);
}

async function loadSites(force = false) {
  if (!force && state.sites.length) return state.sites;
  state.sites = await api('/sites');
  state.sitesLoaded = true;
  reconcilePendingWithServerSites();
  trackRecentUnsyncedSites();
  updateNavCount();
  updateSyncIndicator();
  ensurePendingPoller();
  return state.sites;
}

function syncShellSummary() {
  if (!shell || !window.RelayHubShell) return;
  let loginTasks = state.pendingAdds.length;
  let otherTasks = 0;
  state.siteTasks.forEach(t => {
    if (t.kind === 'add-login' || t.kind === 'login') loginTasks++;
    else otherTasks++;
  });
  const merged = mergedSites();
  const summary = window.RelayHubShell.deriveSiteSummary(state.sites, {
    totalCount: merged.length,
    syncing: state.syncing,
    loginTasks,
    otherTasks,
  });
  summary.loaded = state.sitesLoaded || state.sites.length > 0;
  shell.setSyncSummary(summary);
}

function updateNavCount() {
  syncShellSummary();
}

function updateSyncIndicator() {
  syncShellSummary();
}

function filteredSites() {
  const q = state.siteQuery.trim().toLowerCase();
  let filtered = mergedSites().filter(s => {
    if (state.siteStatus && s.status !== state.siteStatus) return false;
    if (!q) return true;
    return [s.name, s.remark, s.domain, s.account, s.base_url].join(' ').toLowerCase().includes(q);
  });

  // 排序
  const { siteSortBy, siteSortOrder } = state;
  if (siteSortBy) {
    filtered.sort((a, b) => {
      let valA, valB;
      switch (siteSortBy) {
        case 'name':
          valA = (a.name || a.domain || '').toLowerCase();
          valB = (b.name || b.domain || '').toLowerCase();
          break;
        case 'account':
          valA = (a.account || '').toLowerCase();
          valB = (b.account || '').toLowerCase();
          break;
        case 'balance':
          valA = a.balance_cny || 0;
          valB = b.balance_cny || 0;
          break;
        case 'today':
          valA = a.today_used_cny || 0;
          valB = b.today_used_cny || 0;
          break;
        case 'week':
          valA = a.week_used_cny || 0;
          valB = b.week_used_cny || 0;
          break;
        case 'total':
          valA = a.total_used_cny || 0;
          valB = b.total_used_cny || 0;
          break;
        case 'status':
          valA = a.status || '';
          valB = b.status || '';
          break;
        case 'sync':
          valA = a.last_sync_at ? (Date.parse(a.last_sync_at) || 0) : 0;
          valB = b.last_sync_at ? (Date.parse(b.last_sync_at) || 0) : 0;
          break;
        default:
          return 0;
      }

      let cmp;
      if (typeof valA === 'string') {
        cmp = valA.localeCompare(valB, 'zh-CN');
      } else {
        cmp = valA - valB;
      }

      return siteSortOrder === 'asc' ? cmp : -cmp;
    });
  }

  return filtered;
}

function sitesTableHtml(list) {
  if (!list.length) {
    return `<div class="table-wrap">${emptyHtml('没有匹配的站点', '调整搜索或筛选条件，或添加一个新的中转站', `<button class="btn primary" data-action="add-site">${icon('plus')} 添加中转站</button>`)}</div>`;
  }

  const cols = state.siteColumns;
  const rows = list.map(site => {
    const checked = !site._pending && state.selectedSites.has(site.id) ? 'checked' : '';
    const name = site.name || site.domain;
    const task = siteTaskOf(site);
    const awaitingFirstSync = site._pending || (task && task.fromAdd && !site.last_sync_at && !site.latest);
    const metric = (val, dimCls = '') => awaitingFirstSync
      ? `<td class="right num dim">—</td>`
      : `<td class="right num ${dimCls}">${fmtMoney(val)}</td>`;
    const subStatus = task
      ? `<div class="tiny dim" style="margin-top:4px">${esc(task.detail)}</div>`
      : `<div class="tiny dim" style="margin-top:4px">${timeAgo(site.last_sync_at)}</div>`;

    return `<tr class="${checked ? 'selected' : ''}">
      <td style="width:34px"><input class="checkbox site-select" type="checkbox" data-id="${site.id}" ${checked} ${site._pending ? 'disabled' : ''}></td>
      ${cols.name ? `<td><div class="cell-site">
        ${avatarHtml(site)}
        <div class="grow"><div class="site-name" title="${esc(name)}">${esc(name)}</div>
          <div class="site-domain" title="${esc(site.domain)}${site.remark ? ' · ' + esc(site.remark) : ''}">${esc(site.domain)}${site.remark ? ' · ' + esc(site.remark) : ''}</div></div>
      </div></td>` : ''}
      ${cols.account ? `<td><div style="font-weight:550">${esc(site.account)}</div>
        <div class="flex gap-6" style="margin-top:5px;flex-wrap:wrap">
          <span class="pill muted">${esc(site.adapter === 'auto' ? '自动识别' : site.adapter)}</span>
          ${checkinPill(site)}
        </div></td>` : ''}
      ${cols.balance ? metric(site.balance_cny) : ''}
      ${cols.today ? metric(site.today_used_cny) : ''}
      ${cols.week ? metric(site.week_used_cny) : ''}
      ${cols.total ? metric(site.total_used_cny, 'dim') : ''}
      ${cols.status ? `<td><div title="${esc(task ? task.detail : (site.last_error || ''))}">${statusPill(site)}</div>${subStatus}</td>` : ''}
      <td><div class="cell-actions">
        <button class="btn icon plain" title="${task ? esc(task.detail) : '立即同步'}" data-action="site-sync" data-id="${site.id}" ${task || site._pending ? 'disabled' : ''}>${icon('sync')}</button>
        ${site.checkin_enabled ? `<button class="btn icon plain" title="签到" data-action="site-checkin" data-id="${site.id}" ${task || site._pending ? 'disabled' : ''}>${icon('checkin')}</button>` : ''}
        <button class="btn icon plain" title="更多" data-action="site-menu" data-id="${site.id}" ${site._pending ? 'disabled' : ''}>${icon('more')}</button>
      </div></td>
    </tr>`;
  }).join('');

  const sortIcon = (col) => {
    if (state.siteSortBy !== col) return '<span class="sort-indicator"></span>';
    return state.siteSortOrder === 'asc'
      ? '<span class="sort-indicator active">↑</span>'
      : '<span class="sort-indicator active">↓</span>';
  };

  return `<div class="table-wrap"><table class="data">
    <thead><tr>
      <th><input class="checkbox" type="checkbox" id="selectAll"></th>
      ${cols.name ? `<th><button class="th-sort" data-sort="name">站点 / 备注${sortIcon('name')}</button></th>` : ''}
      ${cols.account ? `<th><button class="th-sort" data-sort="account">账号${sortIcon('account')}</button></th>` : ''}
      ${cols.balance ? `<th class="right"><button class="th-sort" data-sort="balance">余额${sortIcon('balance')}</button></th>` : ''}
      ${cols.today ? `<th class="right"><button class="th-sort" data-sort="today">今日已用${sortIcon('today')}</button></th>` : ''}
      ${cols.week ? `<th class="right"><button class="th-sort" data-sort="week">近 7 天${sortIcon('week')}</button></th>` : ''}
      ${cols.total ? `<th class="right"><button class="th-sort" data-sort="total">历史使用${sortIcon('total')}</button></th>` : ''}
      ${cols.status ? `<th><button class="th-sort" data-sort="status">状态${sortIcon('status')}</button></th>` : ''}
      <th class="right">操作</th>
    </tr></thead><tbody>${rows}</tbody></table></div>`;
}

function batchBarHtml() {
  const n = state.selectedSites.size;
  if (!n) return '';
  return `<div class="card pad" style="margin-bottom:12px;display:flex;align-items:center;gap:12px;flex-wrap:wrap">
    <span class="pill ok">已选 ${n} 个站点</span>
    <span class="tiny dim">批量改密会为每个站点生成 20 位强密码并写回本地库</span>
    <div class="right flex gap-8">
      <button class="btn small ghost" data-action="clear-selection">取消选择</button>
      <button class="btn small danger" data-action="batch-password">${icon('key')} 批量改密</button>
    </div>
  </div>`;
}

function sitesSummaryBarHtml() {
  const all = mergedSites();
  const counts = { '': all.length, active: 0, error: 0, disabled: 0 };
  let totalBal = 0;
  let totalToday = 0;
  all.forEach(s => {
    if (s.status === 'active') counts.active++;
    else if (s.status === 'error') counts.error++;
    else if (s.status === 'disabled') counts.disabled++;
    if (!s._pending) {
      totalBal += num(s.balance_cny);
      totalToday += num(s.today_used_cny);
    }
  });
  const tabs = [
    { v: '', label: '全部', n: counts[''] },
    { v: 'active', label: '正常', n: counts.active },
    { v: 'error', label: '异常', n: counts.error },
    { v: 'disabled', label: '停用', n: counts.disabled },
  ];
  return `<div class="seg-tabs" role="tablist" aria-label="站点状态筛选">
      ${tabs.map(t => `<button type="button" role="tab" class="seg-tab ${state.siteStatus === t.v ? 'active' : ''}" data-site-status="${t.v}" aria-selected="${state.siteStatus === t.v}">${t.label}<span class="cnt">${t.n}</span></button>`).join('')}
    </div>
    <div class="summary-metrics">
      <span>汇总余额<b>${fmtMoney(totalBal)}</b></span>
      <span>今日消耗<b>${fmtMoney(totalToday)}</b></span>
    </div>`;
}

function sitesPageHtml() {
  const list = filteredSites();
  const cols = state.siteColumns;
  return `<div class="sites-summary-bar" id="sitesSummaryBar">${sitesSummaryBarHtml()}</div>
    <div class="toolbar">
      <div class="search">${icon('search')}<input id="siteSearch" placeholder="搜索站点、域名、账号、备注…" value="${esc(state.siteQuery)}"></div>
      <div class="right flex gap-8">
        <div class="dropdown">
          <button type="button" class="btn small ghost" data-action="toggle-columns" aria-haspopup="true" aria-expanded="false">${icon('sliders')} 显示列</button>
          <div class="dropdown-menu" id="columnMenu">
            <label class="dropdown-item"><input type="checkbox" data-col="name" ${cols.name ? 'checked' : ''}> 站点 / 备注</label>
            <label class="dropdown-item"><input type="checkbox" data-col="account" ${cols.account ? 'checked' : ''}> 账号</label>
            <label class="dropdown-item"><input type="checkbox" data-col="balance" ${cols.balance ? 'checked' : ''}> 余额</label>
            <label class="dropdown-item"><input type="checkbox" data-col="today" ${cols.today ? 'checked' : ''}> 今日已用</label>
            <label class="dropdown-item"><input type="checkbox" data-col="week" ${cols.week ? 'checked' : ''}> 近 7 天</label>
            <label class="dropdown-item"><input type="checkbox" data-col="total" ${cols.total ? 'checked' : ''}> 历史使用</label>
            <label class="dropdown-item"><input type="checkbox" data-col="status" ${cols.status ? 'checked' : ''}> 状态</label>
          </div>
        </div>
        <button type="button" class="btn small ghost" data-action="checkin-all">${icon('checkin')} 一键签到</button>
        <button type="button" class="btn small ghost" data-action="bulk-add">${icon('download')} 批量导入</button>
      </div>
    </div>
    <div id="batchBar">${batchBarHtml()}</div>
    <div id="sitesTableWrap">${sitesTableHtml(list)}</div>
    <p class="tiny dim" style="margin-top:10px">余额与用量按站点「货币汇率」换算为 ￥（默认 1:1）；点击行末「更多」可重新登录、刷新模型或改密。</p>`;
}

async function renderSitesPage() {
  await loadSites(true);
  const view = document.getElementById('view');
  view.innerHTML = sitesPageHtml();
  hydrateSelects(view);
  bindSitesToolbarEvents();
  bindSitesTableEvents();
}

function bindSitesToolbarEvents() {
  const search = document.getElementById('siteSearch');
  if (search) {
    search.addEventListener('input', () => {
      state.siteQuery = search.value;
      refreshSitesTable();
    });
  }
  const summaryBar = document.getElementById('sitesSummaryBar');
  if (summaryBar) {
    summaryBar.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-site-status]');
      if (!tab) return;
      state.siteStatus = tab.dataset.siteStatus || '';
      summaryBar.innerHTML = sitesSummaryBarHtml();
      refreshSitesTable();
    });
  }

  // 列显示控制（使用 class 切换并避免重复注册全局监听器）
  const toggleBtn = document.querySelector('[data-action="toggle-columns"]');
  const menu = document.getElementById('columnMenu');
  if (toggleBtn && menu) {
    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const next = !menu.classList.contains('show');
      menu.classList.toggle('show', next);
      toggleBtn.setAttribute('aria-expanded', String(next));
    });

    menu.querySelectorAll('input[type="checkbox"]').forEach(cb => {
      cb.addEventListener('change', () => {
        const col = cb.dataset.col;
        const visibleCount = Object.values(state.siteColumns).filter(Boolean).length;
        if (!cb.checked && visibleCount <= 1) {
          cb.checked = true;
          toast('至少保留 1 个显示列', 'warn', 2000);
          return;
        }
        state.siteColumns[col] = cb.checked;
        try {
          localStorage.setItem('siteColumns', JSON.stringify(state.siteColumns));
        } catch (e) { /* ignore */ }
        refreshSitesTable();
      });
    });

    menu.addEventListener('click', (e) => e.stopPropagation());
  }
}

function bindSitesTableEvents() {
  // 排序按钮事件
  document.querySelectorAll('.th-sort').forEach(btn => {
    btn.addEventListener('click', () => {
      const col = btn.dataset.sort;
      if (state.siteSortBy === col) {
        state.siteSortOrder = state.siteSortOrder === 'asc' ? 'desc' : 'asc';
      } else {
        state.siteSortBy = col;
        state.siteSortOrder = 'asc';
      }
      refreshSitesTable();
    });
  });

  // 选择框事件
  document.querySelectorAll('.site-select').forEach(cb => {
    cb.addEventListener('change', () => {
      const id = Number(cb.dataset.id);
      if (cb.checked) state.selectedSites.add(id); else state.selectedSites.delete(id);
      refreshSitesTable();
    });
  });
  const all = document.getElementById('selectAll');
  if (all) {
    const selectable = filteredSites().filter(s => !s._pending);
    all.disabled = selectable.length === 0;
    all.checked = selectable.length > 0 && selectable.every(s => state.selectedSites.has(s.id));
    all.addEventListener('change', () => {
      selectable.forEach(s => {
        if (all.checked) state.selectedSites.add(s.id); else state.selectedSites.delete(s.id);
      });
      refreshSitesTable();
    });
  }
}

function refreshSitesTable() {
  const summaryBar = document.getElementById('sitesSummaryBar');
  if (summaryBar) summaryBar.innerHTML = sitesSummaryBarHtml();
  const wrap = document.getElementById('sitesTableWrap');
  if (!wrap) return;
  wrap.innerHTML = sitesTableHtml(filteredSites());
  const bar = document.getElementById('batchBar');
  if (bar) bar.innerHTML = batchBarHtml();
  bindSitesTableEvents();
}

async function refreshSitesFromServer() {
  await loadSites(true);
  if (state.route === 'sites') {
    refreshSitesTable();
  }
}

async function refreshActiveViewQuiet() {
  if (state.route === 'sites') {
    refreshSitesTable();
  } else if (state.route === 'dashboard') {
    await refreshDashboardQuiet();
  } else if (state.route === 'logs') {
    await refreshLogsQuiet();
  } else if (state.route === 'analysis') {
    await refreshAnalysisQuiet();
  }
}

function showAddedSitesInView(hadZeroSites) {
  if (state.siteStatus) {
    state.siteStatus = '';
    const filter = document.getElementById('siteStatusFilter');
    if (filter) filter.value = '';
  }
  updateNavCount();
  updateSyncIndicator();
  ensurePendingPoller();
  if (hadZeroSites && state.route === 'dashboard') {
    location.hash = '#/sites';
  } else if (state.route === 'sites') {
    refreshSitesTable();
  } else if (state.route === 'dashboard') {
    refreshDashboardQuiet();
  }
}

function startBackgroundAddSite(payload, hadZeroSites) {
  const domain = domainOfUrl(payload.base_url);
  const key = `${payload.base_url}\0${payload.account}`;
  const tempId = -(++state.pendingSeq);
  const entry = {
    tempId,
    key,
    base_url: payload.base_url,
    domain,
    account: payload.account,
    remark: payload.remark || '',
    adapter: payload.adapter || 'auto',
    currency_rate: payload.currency_rate || 1,
    startedAt: Date.now(),
    mode: 'single',
    inFlight: true,
  };
  state.pendingAdds.push(entry);
  showAddedSitesInView(hadZeroSites);

  toast(`已添加 ${domain}，正在后台登录并同步…`, 'info', 4000,
    state.route !== 'sites' ? { action: { label: '查看列表', onClick: () => { location.hash = '#/sites'; } } } : {});

  api('/sites', { method: 'POST', body: payload })
    .then(async (res) => {
      entry.inFlight = false;
      removePendingEntry(entry);
      if (res?.site?.id) state.siteTasks.delete(res.site.id);
      clearTaskByKey(entry.key);
      await refreshSitesFromServer();
      if (state.route !== 'sites') await refreshActiveViewQuiet();
      const label = res?.site?.name || res?.site?.domain || domain;
      if (res?.warning) {
        toast(`${label} 已添加，但登录失败：${res.warning}`, 'err', 7000);
      } else if (res?.site?.last_error) {
        toast(`${label} 登录成功，${res.site.last_error}`, 'warn', 6000);
      } else {
        toast(`${label} 登录成功，已完成首次同步`, 'ok', 4500);
      }
    })
    .catch(async (err) => {
      entry.inFlight = false;
      removePendingEntry(entry);
      clearTaskByKey(entry.key);
      await refreshSitesFromServer();
      if (state.route !== 'sites') await refreshActiveViewQuiet();
      toast(`添加 ${domain} 失败：${err.message}`, 'err', 7000);
    });
}

function openSiteModal(site = null) {
  const isEdit = !!site;
  const s = site || {};
  const proxyPoolReady = Number(state.settings?.proxy_sub_node_count || 0) > 0 || !!(state.settings?.proxy || '').trim();
  const html = `${modalHead(isEdit ? '编辑站点' : '添加中转站', isEdit ? '保存如涉及凭据或配置变更，会立即重新登录并同步数据' : '提交后立即加入列表，后台异步完成登录与首次同步')}
    <form id="siteForm">
      <div class="modal-body">
        <div class="form-grid">
          <div class="field full"><label>站点地址 *</label>
            <input class="input" name="base_url" placeholder="https://relay.example.com" value="${esc(s.base_url || '')}" required data-autofocus></div>
          <div class="field"><label>账号 / 邮箱（可选）</label>
            <input class="input" name="account" placeholder="留空 = 只探测公开信息" value="${esc(s.account || '')}" autocomplete="off"></div>
          <div class="field"><label>密码 ${isEdit ? '（留空不修改）' : ''}</label>
            <input class="input" name="password" type="password" placeholder="${isEdit ? '留空则保持原密码' : '登录密码（可留空）'}" autocomplete="new-password"></div>
          <div class="field"><label>货币汇率</label>
            <input class="input" name="currency_rate" type="number" step="0.0001" min="0" value="${num(s.currency_rate || 1)}">
            <span class="hint">站点货币 → ￥。默认 1:1；美元站点可填 7.2 等。</span></div>
          <div class="field"><label>站点类型</label>
            ${selectHtml({
              name: 'adapter',
              value: s.adapter || 'auto',
              searchable: false,
              options: [
                { value: 'auto', label: '自动识别' },
                { value: 'newapi', label: 'new-api / one-api' },
                { value: 'sub2api', label: 'sub2api' },
              ],
            })}</div>
          <div class="field"><label>使用代理进行链接</label>
            <div style="display:flex;align-items:center;gap:10px;margin-top:6px">
              <label class="switch"><input type="checkbox" name="use_proxy" ${s.use_proxy ? 'checked' : ''} ${proxyPoolReady ? '' : 'disabled'}><span></span></label>
              <span class="muted small">${proxyPoolReady ? '该站点走海外代理' : '设置里还没有可用代理，开关保持关闭'}</span>
            </div>
            <span class="hint">用于对中国 IP 屏蔽的站点，必须使用海外出口才能连接。</span></div>
          <div class="field full"><label>备注</label>
            <input class="input" name="remark" placeholder="例如：主力站 / 备用 / 只跑 Claude" value="${esc(s.remark || '')}"></div>
        </div>
        <details class="form-advanced-toggle" style="margin-top:20px">
          <summary class="muted small" style="cursor:pointer;user-select:none;display:flex;align-items:center;gap:7px;transition:color 160ms ease">
            <svg style="width:14px;height:14px;transition:transform 200ms var(--ease-out)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
            高级：Cookie 导入 / Access Token / 额度单位
          </summary>
          <div class="form-grid form-advanced-body">
            <div class="field full"><label>浏览器 Cookie</label>
              <textarea class="input" name="cookies" rows="3" placeholder="可粘贴 a=b; c=d 或 JSON。用于 Cloudflare / Turnstile 站点。"></textarea>
              <span class="hint">${isEdit ? '填写后会覆盖已保存的会话。' : '只填 Cookie 也可以添加站点。'}</span></div>
            <div class="field full"><label>Access Token</label>
              <input class="input" name="access_token" placeholder="可选，Authorization: Bearer 后的值"></div>
            <div class="field"><label>额度单位 quota_per_unit</label>
              <input class="input" name="quota_per_unit" type="number" step="1" min="0" value="${num(s.quota_per_unit || 0)}">
              <span class="hint">new-api 默认 500000 = $1，一般留 0 自动获取。</span></div>
          </div>
        </details>
        <div id="siteFormError" style="margin-top:12px"></div>
      </div>
      <div class="modal-foot"><button type="button" class="btn ghost" data-close>取消</button>
        <button type="submit" class="btn primary" id="siteSubmit">${isEdit ? '保存' : '添加站点'}</button></div>
    </form>`;
  openModal(html, {
    onMount: (root) => {
      const form = root.querySelector('#siteForm');
      const errBox = root.querySelector('#siteFormError');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        errBox.innerHTML = '';
        const fd = new FormData(form);
        const rawUrl = String(fd.get('base_url') || '').trim();
        const payload = {
          base_url: rawUrl,
          account: String(fd.get('account') || '').trim(),
          password: String(fd.get('password') || ''),
          remark: String(fd.get('remark') || '').trim(),
          currency_rate: Number(fd.get('currency_rate') || 1),
          adapter: String(fd.get('adapter') || 'auto'),
          cookies: String(fd.get('cookies') || '').trim(),
          access_token: String(fd.get('access_token') || '').trim(),
          quota_per_unit: Number(fd.get('quota_per_unit') || 0),
          use_proxy: !!fd.get('use_proxy'),
        };
        try {
          payload.base_url = normalizeBaseUrl(rawUrl);
        } catch (err) {
          errBox.innerHTML = `<div class="notice danger">${esc(err.message)}</div>`;
          form.querySelector('[name="base_url"]')?.focus();
          return;
        }

        if (!isEdit) {
          const dup = mergedSites().find(item => safeNormalizeBase(item.base_url) === payload.base_url && item.account === payload.account);
          if (dup) {
            errBox.innerHTML = `<div class="notice danger">该站点地址和账号已存在</div>`;
            return;
          }
          const hadZeroSites = mergedSites().length === 0;
          closeModal('submitted');
          startBackgroundAddSite(payload, hadZeroSites);
          return;
        }

        if (!payload.password) delete payload.password;
        const btn = root.querySelector('#siteSubmit');
        btn.disabled = true;
        btn.textContent = '保存并同步中…';
        try {
          const updated = await api('/sites/' + site.id, { method: 'PUT', body: payload });
          if (updated?.status === 'error') {
            toast('站点已保存，但登录同步失败：' + (updated.last_error || '请检查配置'), 'warn', 7000);
          } else if (updated?.last_error) {
            toast('站点已保存，' + updated.last_error, 'warn', 6000);
          } else {
            toast('站点已保存并完成同步', 'ok');
          }
          closeModal('submitted');
          await refreshSitesFromServer();
          if (state.route !== 'sites') await refreshActiveViewQuiet();
        } catch (err) {
          errBox.innerHTML = `<div class="notice danger">${esc(err.message)}</div>`;
          btn.disabled = false;
          btn.textContent = '保存';
        }
      });
    },
  });
}

function parseBulkCsvLine(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { cur += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function normalizeBulkSite(raw) {
  let src = raw;
  if (typeof raw === 'string') src = { base_url: raw };
  if (!src || typeof src !== 'object') return null;
  return {
    base_url: String(src.base_url || src.url || src.address || '').trim(),
    account: String(src.account || src.email || src.username || '').trim(),
    password: String(src.password || src.pass || ''),
    currency_rate: Number(src.currency_rate ?? src.rate ?? 1) || 1,
    remark: String(src.remark || src.note || '').trim(),
    adapter: String(src.adapter || 'auto').trim() || 'auto',
    cookies: String(src.cookies || '').trim(),
    access_token: String(src.access_token || src.token || '').trim(),
    quota_per_unit: Number(src.quota_per_unit || 0),
  };
}

function parseBulkSites(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) throw new Error('请先粘贴站点列表');
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed);
    const list = Array.isArray(parsed) ? parsed : (parsed.sites || parsed.data);
    if (!Array.isArray(list)) throw new Error('JSON 必须是数组，或包含 sites 数组');
    return list.map(normalizeBulkSite).filter(Boolean);
  }
  const rows = [];
  trimmed.split(/\r?\n/).forEach(line => {
    const raw = line.trim();
    if (!raw || raw.startsWith('#')) return;
    let cells;
    if (raw.includes('\t')) cells = raw.split('\t');
    else if (raw.includes('|')) cells = raw.split('|');
    else cells = parseBulkCsvLine(raw);
    cells = cells.map(c => c.trim());
    rows.push(normalizeBulkSite({
      base_url: cells[0], account: cells[1], password: cells[2],
      currency_rate: cells[3], remark: cells[4], adapter: cells[5],
    }));
  });
  return rows.filter(Boolean);
}

function startBackgroundBulkAdd(rawSites, hadZeroSites) {
  const existingKeys = new Set(mergedSites().map(s => safeNormalizeBase(s.base_url) + '\0' + s.account));
  const entries = [];
  rawSites.forEach(item => {
    let baseUrl;
    try { baseUrl = normalizeBaseUrl(item.base_url); } catch (e) { return; }
    const key = `${baseUrl}\0${item.account}`;
    if (existingKeys.has(key)) return;
    existingKeys.add(key);
    const entry = {
      tempId: -(++state.pendingSeq),
      key,
      base_url: baseUrl,
      domain: domainOfUrl(baseUrl),
      account: item.account,
      remark: item.remark || '',
      adapter: item.adapter || 'auto',
      currency_rate: item.currency_rate || 1,
      startedAt: Date.now(),
      mode: 'bulk',
      inFlight: true,
    };
    entries.push(entry);
    state.pendingAdds.push(entry);
  });

  showAddedSitesInView(hadZeroSites);

  toast(`已提交 ${rawSites.length} 个站点，正在后台并发登录与同步…`, 'info', 4500,
    state.route !== 'sites' ? { action: { label: '查看列表', onClick: () => { location.hash = '#/sites'; } } } : {});

  api('/sites/bulk', { method: 'POST', body: { sites: rawSites, concurrency: 3 } })
    .then(async (data) => {
      entries.forEach(entry => {
        entry.inFlight = false;
        removePendingEntry(entry);
        clearTaskByKey(entry.key);
      });
      await refreshSitesFromServer();
      if (state.route !== 'sites') await refreshActiveViewQuiet();
      const firstFail = (data.results || []).find(r => !r.ok);
      const suffix = firstFail?.error ? `（例如 ${firstFail.base_url || ''}：${firstFail.error}）` : '';
      toast(`批量导入完成：成功 ${data.created} / ${rawSites.length}${data.failed ? `，失败 ${data.failed}` : ''}${suffix}`,
        data.failed ? 'warn' : 'ok', data.failed ? 7000 : 5000);
    })
    .catch(async (err) => {
      entries.forEach(entry => {
        entry.inFlight = false;
        removePendingEntry(entry);
        clearTaskByKey(entry.key);
      });
      await refreshSitesFromServer();
      if (state.route !== 'sites') await refreshActiveViewQuiet();
      toast('批量导入失败：' + err.message, 'err', 7000);
    });
}

function openBulkAddModal() {
  const html = `${modalHead('批量导入中转站', '提交后立即落入列表并收起弹窗，后台并发登录与同步')}
    <div class="modal-body">
      <div class="notice info" style="margin-bottom:12px">
        支持 JSON 数组，也支持每行一条：<code>地址 &lt;Tab&gt; 账号 &lt;Tab&gt; 密码 &lt;Tab&gt; 汇率 &lt;Tab&gt; 备注 &lt;Tab&gt; 类型</code>。<br>
        汇率和备注可留空；也兼容逗号或竖线分隔。密码含逗号时请用 Tab 分隔。
      </div>
      <textarea class="input code-area" id="bulkSites" rows="11" spellcheck="false" data-autofocus placeholder="https://relay-a.com&#9;you@example.com&#9;password&#9;1&#9;主力站&#9;auto
https://relay-b.com&#9;you@example.com&#9;password&#9;7.2&#9;美元站&#9;sub2api"></textarea>
      <div id="bulkError" style="margin-top:10px"></div>
    </div>
    <div class="modal-foot">
      <button type="button" class="btn ghost" data-close>取消</button>
      <button type="button" class="btn primary" id="bulkRun">${icon('login')} 添加并批量登录</button>
    </div>`;
  openModal(html, {
    onMount: (root) => {
      root.querySelector('#bulkRun').addEventListener('click', () => {
        const errorBox = root.querySelector('#bulkError');
        errorBox.innerHTML = '';
        let sites;
        try {
          sites = parseBulkSites(root.querySelector('#bulkSites').value);
        } catch (err) {
          errorBox.innerHTML = `<div class="notice danger">${esc(err.message)}</div>`;
          return;
        }
        if (!sites.length) {
          errorBox.innerHTML = `<div class="notice danger">没有解析到有效站点</div>`;
          return;
        }
        if (sites.length > 200) {
          errorBox.innerHTML = `<div class="notice danger">单次最多导入 200 个站点</div>`;
          return;
        }
        const invalid = sites.findIndex(s => !s.base_url);
        if (invalid >= 0) {
          errorBox.innerHTML = `<div class="notice danger">第 ${invalid + 1} 条缺少站点地址</div>`;
          return;
        }
        const badUrlIdx = sites.findIndex(s => {
          try { s.base_url = normalizeBaseUrl(s.base_url); return false; } catch (e) { return true; }
        });
        if (badUrlIdx >= 0) {
          errorBox.innerHTML = `<div class="notice danger">第 ${badUrlIdx + 1} 条站点地址格式不正确</div>`;
          return;
        }
        const hadZeroSites = mergedSites().length === 0;
        closeModal('submitted');
        startBackgroundBulkAdd(sites, hadZeroSites);
      });
    },
  });
}

function editSiteRemark(site) {
  if (!site) return;
  const label = site.name || site.domain;
  promptModal({
    title: '修改站点备注',
    subtitle: `${label} · ${site.account}`,
    label: '备注内容',
    placeholder: '例如：主力站 / 备用 / 只跑 Claude（留空清除备注）',
    defaultValue: site.remark || '',
    confirmText: '保存备注',
    onConfirm: async (val) => {
      await api('/sites/' + site.id, { method: 'PUT', body: { remark: val.trim() } });
      toast('备注已更新', 'ok');
      await refreshSitesFromServer();
    },
  });
}

function showSiteMenu(anchor, site) {
  const busy = !!siteTaskOf(site);
  const items = [
    { label: busy ? '重新登录 (进行中)' : '重新登录', iconName: 'login', disabled: busy, onClick: () => runSiteAction(site, 'login', '重新登录并完成全量同步') },
    { label: busy ? '立即同步 (进行中)' : '立即同步', iconName: 'sync', disabled: busy, onClick: () => runSiteAction(site, 'sync', '同步完成') },
    { label: '刷新模型价格', iconName: 'cube', disabled: busy, onClick: () => runSiteAction(site, 'models', '模型价格已刷新') },
    { label: '修改备注', iconName: 'edit', onClick: () => editSiteRemark(site) },
    { label: '编辑站点', iconName: 'edit', onClick: () => openSiteModal(site) },
    { label: '修改密码', iconName: 'key', disabled: busy, onClick: () => openPasswordModal([site.id]) },
    { label: '删除站点', iconName: 'trash', danger: true, onClick: () => deleteSite(site) },
  ];
  showMenu(anchor, items);
}

async function runSiteAction(site, kind, successMsg) {
  if (!site) { toast('站点不存在，请刷新列表', 'err'); return; }
  if (state.siteTasks.has(site.id)) { toast('该站点正在执行后台任务，请稍候', 'info'); return; }
  const map = {
    login: `/sites/${site.id}/login`,
    sync: `/sites/${site.id}/sync`,
    models: `/sites/${site.id}/models`,
    checkin: `/sites/${site.id}/checkin`,
  };
  const metaMap = {
    login: { label: '登录中', detail: '正在重新登录并全量同步…' },
    sync: { label: '同步中', detail: '正在同步余额与消费日志…' },
    models: { label: '刷新模型', detail: '正在抓取模型价格…' },
    checkin: { label: '签到中', detail: '正在执行站点签到…' },
  };
  const taskMeta = metaMap[kind] || { label: '处理中', detail: '后台任务执行中…' };
  state.siteTasks.set(site.id, { kind, ...taskMeta, startedAt: Date.now() });
  updateSyncIndicator();
  if (state.route === 'sites') refreshSitesTable();
  const siteLabel = site.name || site.domain;
  if (kind === 'login' || kind === 'sync') {
    toast(`${siteLabel}：${taskMeta.detail}`, 'info', 2500);
  }
  try {
    const res = await api(map[kind], { method: 'POST' });
    if (kind === 'models') toast(`${siteLabel}：${successMsg}（${res.models} 个）`, 'ok');
    else if (kind === 'checkin') {
      if (res && res.success) toast(`${siteLabel} 签到成功${res.quota ? '，获得额度 ' + fmtNum(res.quota) : ''}`, 'ok');
      else toast((res && res.message) || `${siteLabel} 签到未完成`, 'warn', 5000);
    } else if (kind === 'login' && res && res.last_error) toast(`${siteLabel} 登录成功，${res.last_error}`, 'warn', 6000);
    else if (kind === 'sync' && res && res.message) toast(`${siteLabel}：${res.message}`, 'warn');
    else toast(`${siteLabel}：${successMsg}`, 'ok');
  } catch (err) {
    toast(`${siteLabel}：${err.message}`, 'err', 6000);
  } finally {
    state.siteTasks.delete(site.id);
    updateSyncIndicator();
    try { await refreshSitesFromServer(); } catch (e) { /* ignore */ }
    if (state.route !== 'sites') await refreshActiveViewQuiet();
  }
}

function deleteSite(site) {
  const name = site.name || site.domain;
  confirmModal('删除站点', `确定删除 <b>${esc(name)}</b>？该站点的余额快照、调用记录和模型价格会一并删除，且不可恢复。`, '确认删除', async () => {
    await api('/sites/' + site.id, { method: 'DELETE' });
    state.selectedSites.delete(site.id);
    state.siteTasks.delete(site.id);
    toast('站点已删除', 'ok');
    await loadSites(true);
    await refreshActiveViewQuiet();
  });
}

async function openPasswordModal(ids) {
  let settings = state.settings;
  if (!settings) {
    try { settings = await api('/settings'); state.settings = settings; } catch (e) {}
  }
  const enabled = !!settings?.password_change_enabled;
  const sites = state.sites.filter(s => ids.includes(s.id));
  const list = sites.map(s => `<div class="flex gap-8" style="padding:7px 0"><span class="rh-sync-dot"></span><span>${esc(s.name || s.domain)}</span><span class="dim tiny">${esc(s.account)}</span></div>`).join('');
  const html = `${modalHead('批量修改密码', '为每个站点生成 20 位强密码，修改成功后自动写回本地加密库')}
    <div class="modal-body">
      ${enabled ? '' : `<div class="notice danger" style="margin-bottom:14px">批量改密默认关闭。请先在 <a href="#/settings/auto" data-close style="font-weight:600;text-decoration:underline">设置 → 自动化与同步</a> 中开启“允许批量改密”，否则无法执行。</div>`}
      <div class="notice warn" style="margin-bottom:14px">${icon('alert')} 改密会立即改变站点账号密码。请确认这些账号属于你本人，并妥善保存生成的新密码。联枢不会自动重试或回滚。</div>
      <div class="form-section-title">目标站点（${sites.length}）</div>
      <div style="max-height:170px;overflow:auto">${list || '<div class="dim">未选择站点</div>'}</div>
      <label class="flex gap-8" style="margin-top:14px;font-size:12.5px"><input type="checkbox" id="pwDryRun" class="checkbox" checked> 仅预览，不实际修改</label>
      <label class="flex gap-8" style="margin-top:9px;font-size:12.5px"><input type="checkbox" id="pwConfirm" class="checkbox" ${enabled ? '' : 'disabled'}> 我确认这些是我本人的账号，并已知晓风险</label>
      <div id="pwResults" style="margin-top:16px"></div>
    </div>
    <div class="modal-foot"><button class="btn ghost" data-close>关闭</button>
      <button class="btn danger" id="pwRun" ${enabled ? '' : 'disabled'}>${icon('key')} 生成并修改</button></div>`;
  openModal(html, {
    onMount: (root) => {
      root.querySelector('#pwRun').addEventListener('click', async (e) => {
        const dry = root.querySelector('#pwDryRun').checked;
        if (!dry && !root.querySelector('#pwConfirm').checked) {
          toast('请先勾选确认项', 'warn');
          return;
        }
        const btn = e.currentTarget;
        btn.disabled = true;
        btn.textContent = dry ? '生成中…' : '正在改密…';
        try {
          const results = await api('/sites/password-change', { method: 'POST', body: { site_ids: ids, dry_run: dry } });
          const rows = results.map(r => `<div class="offer-row" style="align-items:flex-start">
            <div class="grow"><div style="font-weight:600">${esc(r.site_name || ('站点 ' + r.site_id))} ${r.ok ? '<span class="pill ok">成功</span>' : '<span class="pill danger">失败</span>'}</div>
              <div class="tiny dim" style="margin-top:3px">${esc(r.message)}</div>
              ${r.new_password && (r.ok || r.dry_run) ? `<div class="copy-field" style="margin-top:7px"><span>${esc(r.new_password)}</span><button class="btn icon plain" data-copy="${esc(r.new_password)}" title="复制">${icon('copy', 14)}</button></div>` : ''}</div>
          </div>`).join('');
          root.querySelector('#pwResults').innerHTML = `<div class="form-section-title">执行结果</div>${rows}`;
          toast(dry ? '预览密码已生成，未修改站点' : '改密流程已完成', dry ? 'info' : 'ok');
          if (!dry) await refreshSitesFromServer();
        } catch (err) {
          toast(err.message, 'err', 6000);
        } finally {
          btn.disabled = false;
          btn.innerHTML = icon('key') + ' 生成并修改';
        }
      });
    },
  });
}

/* ------------------------------------------------------------------ */
/* logs                                                                */
/* ------------------------------------------------------------------ */

async function renderLogsPage() {
  const [sites, models] = await Promise.all([loadSites(), api('/logs/models')]);
  const f = state.logsFilters;
  const data = await api('/logs?' + logsQuery());
  const view = document.getElementById('view');
  const siteOptions = [
    { value: '', label: '全部站点' },
    ...sites.map(s => ({ value: String(s.id), label: s.name || s.domain, sub: s.domain })),
  ];
  view.innerHTML = `<div class="filter-card">
      ${selectHtml({
        id: 'logSite',
        value: String(f.site_id || ''),
        searchable: sites.length > 6,
        options: siteOptions,
      })}
      <input class="input" id="logModel" placeholder="按模型名称筛选…" value="${esc(f.model)}" autocomplete="off" style="width:190px;height:34px">
      ${dateFieldHtml({ id: 'logFrom', value: f.from, placeholder: '开始日期' })}
      <span class="dim tiny">至</span>
      ${dateFieldHtml({ id: 'logTo', value: f.to, placeholder: '结束日期' })}
      ${selectHtml({
        id: 'logSize',
        value: String(f.size || 50),
        searchable: false,
        options: [25, 50, 100, 200].map(n => ({ value: String(n), label: `${n} 条 / 页` })),
      })}
      <button type="button" class="btn small primary" id="logApply">${icon('search', 14)} 筛选</button>
      <button type="button" class="btn small ghost" id="logReset">重置</button>
      <div class="right tiny dim mono" id="logTotalCount">共 ${fmtNum(data.total)} 条</div>
    </div>
    <div id="logsContent">${logsTableHtml(data)}</div>`;
  hydrateSelects(view);
  initDatePickers(view);
  initCombobox(document.getElementById('logModel'), models, applyLogFilters);
  bindLogsEvents();
}

async function refreshLogsQuiet() {
  if (state.route !== 'logs') return;
  try {
    const [sites, models, data] = await Promise.all([loadSites(), api('/logs/models'), api('/logs?' + logsQuery())]);
    if (state.route !== 'logs') return;
    const siteEl = document.getElementById('logSite');
    if (siteEl && typeof siteEl.setOptions === 'function') {
      siteEl.setOptions([
        { value: '', label: '全部站点' },
        ...sites.map(s => ({ value: String(s.id), label: s.name || s.domain, sub: s.domain })),
      ], String(state.logsFilters.site_id || ''));
    }
    const modelInput = document.getElementById('logModel');
    if (modelInput) initCombobox(modelInput, models, applyLogFilters);
    const totalEl = document.getElementById('logTotalCount');
    if (totalEl) totalEl.textContent = `共 ${fmtNum(data.total)} 条记录`;
    const content = document.getElementById('logsContent');
    if (content) content.innerHTML = logsTableHtml(data);
  } catch (e) { /* keep current view on silent refresh error */ }
}

function logsQuery() {
  const f = state.logsFilters;
  const p = new URLSearchParams();
  if (f.site_id) p.set('site_id', f.site_id);
  if (f.model) p.set('model', f.model);
  if (f.from) p.set('from', f.from);
  if (f.to) p.set('to', f.to);
  p.set('page', f.page || 1);
  p.set('size', f.size || 50);
  return p.toString();
}

function logsTableHtml(data) {
  const items = data.items || [];
  if (!items.length) return `<div class="card pad">${emptyHtml('暂无调用记录', '同步站点后，new-api 的消费日志会增量落库')}</div>`;
  const rows = items.map(e => `<tr>
    <td class="nowrap mono small">${fmtDateTime(new Date(e.ts * 1000).toISOString())}</td>
    <td><div class="flex gap-8">${avatarHtml({ name: e.site_name, avatar: e.site_avatar }, 'sm')}<span class="nowrap">${esc(e.site_name)}</span></div></td>
    <td><span class="mono small">${esc(e.model || '—')}</span></td>
    <td class="right num" style="font-weight:600">${fmtMoney(e.cost)}</td>
    <td class="right num small"><span class="dim">↑</span>${fmtTokens(e.prompt_tokens)} <span class="dim">↓</span>${fmtTokens(e.completion_tokens)}</td>
    <td class="dim small">${esc(e.token_name || '—')}</td>
    <td class="nowrap">${e.request_id ? `<button type="button" class="copy-chip" data-copy="${esc(e.request_id)}" title="点击复制：${esc(e.request_id)}"><span>${esc(e.request_id)}</span></button>` : '<span class="dim tiny">—</span>'}</td>
  </tr>`).join('');
  const totalPages = Math.max(1, Math.ceil(data.total / data.size));
  return `<div class="table-wrap"><table class="data">
    <thead><tr><th>时间</th><th>站点</th><th>模型</th><th class="right">消耗</th><th class="right">Tokens</th><th>令牌</th><th>Request ID</th></tr></thead>
    <tbody>${rows}</tbody></table></div>
    <div class="pager">
      <span class="info">第 ${data.page} / ${totalPages} 页 · 共 ${fmtNum(data.total)} 条</span>
      <button class="btn small ghost" data-action="log-prev" ${data.page <= 1 ? 'disabled' : ''}>上一页</button>
      <button class="btn small ghost" data-action="log-next" ${data.page >= totalPages ? 'disabled' : ''}>下一页</button>
    </div>`;
}

function bindLogsEvents() {
  const apply = document.getElementById('logApply');
  if (apply) apply.addEventListener('click', applyLogFilters);
  const reset = document.getElementById('logReset');
  if (reset) {
    reset.addEventListener('click', async () => {
      state.logsFilters = { site_id: '', model: '', from: '', to: '', page: 1, size: state.logsFilters.size || 50 };
      await renderLogsPage();
    });
  }
  ['logSite', 'logSize'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', applyLogFilters);
  });
  ['logFrom', 'logTo'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyLogFilters(); });
  });
}

async function applyLogFilters() {
  const f = state.logsFilters;
  f.site_id = document.getElementById('logSite')?.value || '';
  f.model = document.getElementById('logModel')?.value || '';
  f.from = document.getElementById('logFrom')?.value || '';
  f.to = document.getElementById('logTo')?.value || '';
  f.size = Number(document.getElementById('logSize')?.value || 50);
  f.page = 1;
  await reloadLogs();
}

async function reloadLogs() {
  const content = document.getElementById('logsContent');
  if (!content) return;
  content.style.opacity = '.5';
  try {
    const data = await api('/logs?' + logsQuery());
    const totalEl = document.getElementById('logTotalCount');
    if (totalEl) totalEl.textContent = `共 ${fmtNum(data.total)} 条记录`;
    content.innerHTML = logsTableHtml(data);
  } catch (err) {
    content.innerHTML = errorHtml(err.message);
  } finally {
    content.style.opacity = '1';
  }
}

/* ------------------------------------------------------------------ */
/* analysis                                                            */
/* ------------------------------------------------------------------ */

async function renderAnalysisPage() {
  const data = await api('/analysis');
  paintAnalysisPage(data);
}

async function refreshAnalysisQuiet() {
  if (state.route !== 'analysis') return;
  try {
    const data = await api('/analysis');
    if (state.route !== 'analysis') return;
    disposeCharts();
    paintAnalysisPage(data);
  } catch (e) { /* keep current view on silent refresh error */ }
}

function paintAnalysisPage(data) {
  const p = data.profile || {};
  const view = document.getElementById('view');
  if (!data.daily || !data.daily.length) {
    view.innerHTML = `<div class="card pad">${emptyHtml('画像数据还不够', '至少需要 1 天的调用记录。首个 7 天会作为初始基准，之后自动滚动更新。')}</div>`;
    return;
  }
  const kpi = (label, value, sub, tone = '') => `<div class="card kpi">
    <div class="kpi-label">${label}</div><div class="kpi-value num" ${tone ? `style="color:${tone}"` : ''}>${value}</div><div class="kpi-sub">${sub}</div></div>`;
  const events = (p.events || []).slice(-30).reverse();
  const eventRows = events.map(ev => `<tr>
    <td>${esc(ev.day)}</td>
    <td class="right num">${fmtMoney(ev.actual)}</td>
    <td class="right num dim">${fmtMoney(ev.expected)}</td>
    <td class="right num" style="color:${ev.accepted ? 'var(--accent)' : 'var(--danger)'}">${fmtPct(ev.ratio)}</td>
    <td>${ev.weekend ? '<span class="pill blue">周末</span>' : '<span class="pill muted">工作日</span>'}</td>
    <td>${ev.accepted ? '<span class="pill ok">已计入画像</span>' : '<span class="pill danger">偏差过大 · 已剔除</span>'}</td>
  </tr>`).join('') || `<tr><td colspan="6" class="dim" style="text-align:center;padding:30px">暂无画像更新记录（仍在首个 7 天基准期内）</td></tr>`;
  const topModels = (data.top_models || []).map((m, i) => {
    const split = splitModelName(m.model);
    const max = Math.max(...(data.top_models || []).map(x => num(x.cost)), 0.000001);
    return `<div class="rank-row"><div class="rank-idx ${i < 3 ? 'top' : ''}">${i + 1}</div>
      <div class="rank-main"><div class="rank-name">${tagHtml(split.tag)}<span title="${esc(m.model)}">${esc(split.base)}</span></div>
        <div class="rank-bar"><i style="width:${Math.max(2, num(m.cost) / max * 100)}%"></i></div></div>
      <div class="rank-cost">${fmtMoney(m.cost)}</div></div>`;
  }).join('') || '<div class="dim small">暂无数据</div>';
  const siteShare = (data.site_share || []).map(s => `<div class="site-mini-row">${avatarHtml(s, 'sm')}
    <div class="grow"><div class="site-name">${esc(s.name || s.domain)}</div><div class="site-domain">${fmtNum(s.requests)} 次请求</div></div>
    <div class="cost"><div class="num" style="font-weight:600">${fmtMoney(s.cost)}</div><div class="tiny dim">近 30 天</div></div></div>`).join('') || '<div class="dim small">暂无数据</div>';

  view.innerHTML = `
    <div class="kpis">
      ${kpi('工作日基准', fmtMoney(p.baseline_weekday), '首个 7 天平均 / 天')}
      ${kpi('周末基准', fmtMoney(p.baseline_weekend), '首个 7 天平均 / 天')}
      ${kpi('当前工作日画像', fmtMoney(p.weekday_avg), `已更新 ${fmtNum(p.weekday_samples)} 个样本`, 'var(--accent)')}
      ${kpi('近 7 天偏差', fmtPct(data.deviation), `实际 ${fmtMoney(p.recent_7_actual)} / 预期 ${fmtMoney(p.recent_7_expected)}`, Math.abs(num(data.deviation)) > 0.5 ? 'var(--warn)' : 'var(--accent)')}
    </div>
    <div class="dash-hero">
      <section class="card">
        <div class="card-head"><div><h3>每日用量与画像预期</h3><p>绿色 = 已计入，红色 = 偏差超阈值剔除，蓝色线 = 当日预期</p></div></div>
        <div class="card-body"><div class="chart" id="analysisChart"></div></div>
      </section>
      <section class="card">
        <div class="card-head"><div><h3>基准 vs 当前</h3><p>工作日与周末分开建模</p></div>
          <span class="pill ${p.warming_up ? 'warn' : 'ok'} right">${p.warming_up ? '预热中' : '已稳定'}</span></div>
        <div class="card-body">
          <div class="chart tiny" id="compareChart"></div>
          <div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line-subtle)">
            <div class="flex gap-6" style="flex-wrap:wrap;margin-bottom:8px">
              <span class="pill ok">计入 ${fmtNum(p.accepted_days)} 天</span>
              <span class="pill ${num(p.rejected_days) ? 'warn' : 'muted'}">剔除 ${fmtNum(p.rejected_days)} 天</span>
              <span class="pill muted">阈值 ±${Math.round(num(p.threshold || 1.5) * 100)}%</span>
            </div>
            <p class="tiny muted" style="margin:0;line-height:1.65">以首个 7 天为基准，偏差小于阈值时指数加权更新画像，异常峰值自动剔除。</p>
          </div>
        </div>
      </section>
    </div>
    <div class="dash-split">
      <section class="card">
        <div class="card-head"><div><h3>模型结构</h3><p>近 30 天消耗 TOP 10</p></div></div>
        <div class="card-body rank-list">${topModels}</div>
      </section>
      <section class="card">
        <div class="card-head"><div><h3>站点结构</h3><p>近 30 天消耗 TOP 5</p></div></div>
        <div class="card-body site-mini">${siteShare}</div>
      </section>
    </div>
    <section class="card">
      <div class="card-head"><div><h3>画像更新记录</h3><p>最近 30 个评估日 · 阈值 ±${Math.round(num(p.threshold || 1.5) * 100)}%</p></div></div>
      <div class="card-body" style="padding-top:12px"><div class="table-wrap"><table class="data">
        <thead><tr><th>日期</th><th class="right">实际</th><th class="right">预期</th><th class="right">偏差</th><th>类型</th><th>结果</th></tr></thead>
        <tbody>${eventRows}</tbody></table></div></div>
    </section>`;

  const days = data.daily.map(d => d.day);
  const base = chartBase();
  base.tooltip.formatter = (params) => {
    const list = Array.isArray(params) ? params : [params];
    const day = list[0]?.axisValue || '';
    return `<b>${day}</b><br>` + list.map(x => `${x.marker}${x.seriesName}: ${x.value == null ? '无数据' : fmtMoney(x.value)}`).join('<br>');
  };
  base.legend = { top: 0, right: 0, textStyle: { color: isDarkTheme() ? '#a1a1aa' : '#52525b', fontSize: 11 }, icon: 'roundRect', itemWidth: 9, itemHeight: 9 };
  base.xAxis.data = days.map(shortDay);
  base.yAxis.axisLabel.formatter = (v) => v >= 1000 ? (v / 1000) + 'k' : v;
  base.series = [
    {
      name: '每日消耗', type: 'bar', barMaxWidth: 18,
      data: data.daily.map(d => ({
        value: d.no_data ? null : d.cost,
        itemStyle: { color: d.no_data ? 'rgba(113, 113, 122, 0.22)' : (d.accepted ? (d.weekend ? '#2563eb' : '#4ec492') : '#e36d83'), borderRadius: [3, 3, 0, 0], opacity: d.baseline ? .55 : 1 },
      })),
      markArea: {
        silent: true,
        itemStyle: { color: isDarkTheme() ? 'rgba(255, 255, 255, 0.03)' : 'rgba(24, 24, 27, 0.035)' },
        data: data.daily.filter(d => d.weekend).map(d => [{ xAxis: shortDay(d.day) }, { xAxis: shortDay(d.day) }]),
      },
    },
    { name: '画像预期', type: 'line', smooth: true, symbol: 'none', lineStyle: { color: '#3b82f6', width: 2 }, itemStyle: { color: '#3b82f6' }, data: data.daily.map(d => d.no_data ? null : d.expected) },
  ];
  mountChart('analysisChart', base);

  const compare = chartBase();
  compare.grid = { left: 8, right: 12, top: 30, bottom: 4, containLabel: true };
  compare.legend = { top: 0, right: 0, textStyle: { color: isDarkTheme() ? '#a1a1aa' : '#52525b', fontSize: 11 }, icon: 'roundRect', itemWidth: 9, itemHeight: 9 };
  compare.xAxis.data = ['工作日', '周末'];
  compare.yAxis.axisLabel.formatter = (v) => v >= 1000 ? (v / 1000) + 'k' : v;
  compare.tooltip.valueFormatter = (v) => fmtMoney(v);
  compare.series = [
    { name: '初始基准', type: 'bar', barMaxWidth: 26, itemStyle: { color: 'rgba(161, 161, 170, 0.35)', borderRadius: [4, 4, 0, 0] }, data: [p.baseline_weekday, p.baseline_weekend] },
    { name: '当前画像', type: 'bar', barMaxWidth: 26, itemStyle: { color: '#2563eb', borderRadius: [4, 4, 0, 0] }, data: [p.weekday_avg, p.weekend_avg] },
  ];
  mountChart('compareChart', compare);
}

/* ------------------------------------------------------------------ */
/* settings                                                            */
/* ------------------------------------------------------------------ */

function normalizeSettingsDraft(s) {
  const src = s || {};
  return {
    cf_impersonate: src.cf_impersonate || 'chrome_131',
    proxy: src.proxy || '',
    proxy_subscription: src.proxy_subscription || '',
    proxy_nodes: src.proxy_nodes || '',
    flaresolverr_url: src.flaresolverr_url || '',
    captcha_provider: src.captcha_provider || '',
    captcha_base_url: src.captcha_base_url || '',
    captcha_timeout: num(src.captcha_timeout, 120),
    request_timeout: num(src.request_timeout, 30),
    verify_tls: src.verify_tls !== false,
    sync_concurrency: num(src.sync_concurrency, 4),
    auto_checkin: !!src.auto_checkin,
    password_change_enabled: !!src.password_change_enabled,
    model_tag_regex: src.model_tag_regex || DEFAULT_TAG_REGEX,
    profile_threshold: num(src.profile_threshold, 1.5),
    profile_min_samples: num(src.profile_min_samples, 3),
    log_backfill_days: num(src.log_backfill_days, 30),
    log_page_size: num(src.log_page_size, 100),
    max_pages_per_sync: num(src.max_pages_per_sync, 5),
    sync_interval_minutes: num(src.sync_interval_minutes, 5),
    model_square_interval_minutes: num(src.model_square_interval_minutes, 5),
    model_sync_hour: num(src.model_sync_hour, 1),
    notify_enabled: !!src.notify_enabled,
    notify_min_level: src.notify_min_level || 'warning',
    notify_dedupe_minutes: num(src.notify_dedupe_minutes, 1440),
    notify_daily_limit: num(src.notify_daily_limit, 10),
    notify_retry_count: num(src.notify_retry_count, 3),
    smtp_enabled: !!src.smtp_enabled,
    smtp_host: src.smtp_host || '',
    smtp_port: num(src.smtp_port, 587),
    smtp_username: src.smtp_username || '',
    smtp_from: src.smtp_from || '',
    smtp_tls_mode: src.smtp_tls_mode || 'starttls',
    smtp_timeout_seconds: num(src.smtp_timeout_seconds, 15),
    qq_bot_enabled: !!src.qq_bot_enabled,
    qq_bot_appid: src.qq_bot_appid || '',
    qq_bot_ws_url: src.qq_bot_ws_url || '',
    qq_bot_sandbox: !!src.qq_bot_sandbox,
    qq_bot_timeout_seconds: num(src.qq_bot_timeout_seconds, 15),
    telemetry_endpoint: src.telemetry_endpoint || '',
  };
}

function isSettingsDirty() {
  if (!state.settings || !state.settingsDraft) return false;
  if (
    state.settingsSecretDraft.captcha_api_key || state.settingsSecretDraft.clear_captcha_api_key ||
    state.settingsSecretDraft.smtp_password || state.settingsSecretDraft.clear_smtp_password ||
    state.settingsSecretDraft.qq_bot_secret || state.settingsSecretDraft.clear_qq_bot_secret
  ) {
    return true;
  }
  const base = normalizeSettingsDraft(state.settings);
  const draft = state.settingsDraft;
  return Object.keys(base).some(k => base[k] !== draft[k]);
}

function isRulesDirty() {
  return (state.rulesDraft ?? '') !== (state.rulesJson ?? '');
}

function collectSettingsPanelToDraft() {
  if (!state.settingsDraft) return;
  const d = state.settingsDraft;
  const val = (id) => document.getElementById(id)?.value;
  const el = (id) => document.getElementById(id);

  if (el('telemetryEndpoint')) d.telemetry_endpoint = String(val('telemetryEndpoint') || '').trim();
  if (el('setImpersonate')) d.cf_impersonate = val('setImpersonate');
  if (el('setTimeout')) d.request_timeout = Number(val('setTimeout') || 30);
  if (el('setProxy')) d.proxy = String(val('setProxy') || '').trim();
  if (el('setProxySub')) d.proxy_subscription = String(val('setProxySub') || '').trim();
  if (el('setProxyNodes')) d.proxy_nodes = String(val('setProxyNodes') || '').trim();
  if (el('setFlare')) d.flaresolverr_url = String(val('setFlare') || '').trim();
  if (el('setCaptchaTimeout')) d.captcha_timeout = Number(val('setCaptchaTimeout') || 120);
  if (el('setCaptchaProvider')) d.captcha_provider = val('setCaptchaProvider');
  if (el('setCaptchaBase')) d.captcha_base_url = String(val('setCaptchaBase') || '').trim();
  if (el('setCaptchaKey')) state.settingsSecretDraft.captcha_api_key = String(val('setCaptchaKey') || '').trim();
  if (el('setCaptchaClear')) state.settingsSecretDraft.clear_captcha_api_key = !!el('setCaptchaClear').checked;
  if (el('setConcurrency')) d.sync_concurrency = Number(val('setConcurrency') || 4);
  if (el('setVerify')) d.verify_tls = val('setVerify') === 'true';

  if (el('setAutoCheckin')) d.auto_checkin = !!el('setAutoCheckin').checked;
  if (el('setPasswordChange')) d.password_change_enabled = !!el('setPasswordChange').checked;
  if (el('setInterval')) d.sync_interval_minutes = Number(val('setInterval') || 5);
  if (el('setModelSquareInterval')) d.model_square_interval_minutes = Number(val('setModelSquareInterval') || 5);
  if (el('setModelHour')) {
    const rawHour = val('setModelHour');
    d.model_sync_hour = rawHour === '' ? 1 : Number(rawHour);
  }
  if (el('setBackfill')) d.log_backfill_days = Number(val('setBackfill') || 30);
  if (el('setPageSize')) d.log_page_size = Number(val('setPageSize') || 100);
  if (el('setMaxPages')) d.max_pages_per_sync = Number(val('setMaxPages') || 5);

  if (el('setTagRegex')) d.model_tag_regex = val('setTagRegex');
  if (el('setThreshold')) d.profile_threshold = Number(val('setThreshold') || 1.5);
  if (el('setProfileMinSamples')) d.profile_min_samples = Number(val('setProfileMinSamples') || 3);

  if (el('setNotifyEnabled')) d.notify_enabled = !!el('setNotifyEnabled').checked;
  if (el('setNotifyMinLevel')) d.notify_min_level = val('setNotifyMinLevel');
  if (el('setNotifyDedupe')) d.notify_dedupe_minutes = Number(val('setNotifyDedupe') || 1440);
  if (el('setNotifyDailyLimit')) d.notify_daily_limit = Number(val('setNotifyDailyLimit') || 10);
  if (el('setNotifyRetry')) d.notify_retry_count = Number(val('setNotifyRetry') ?? 3);

  if (el('setSmtpEnabled')) d.smtp_enabled = !!el('setSmtpEnabled').checked;
  if (el('setSmtpHost')) d.smtp_host = String(val('setSmtpHost') || '').trim();
  if (el('setSmtpPort')) d.smtp_port = Number(val('setSmtpPort') || 587);
  if (el('setSmtpTlsMode')) d.smtp_tls_mode = val('setSmtpTlsMode');
  if (el('setSmtpFrom')) d.smtp_from = String(val('setSmtpFrom') || '').trim();
  if (el('setSmtpUsername')) d.smtp_username = String(val('setSmtpUsername') || '').trim();
  if (el('setSmtpPassword')) state.settingsSecretDraft.smtp_password = String(val('setSmtpPassword') || '');
  if (el('setSmtpClearPassword')) state.settingsSecretDraft.clear_smtp_password = !!el('setSmtpClearPassword').checked;
  if (el('setSmtpTimeout')) d.smtp_timeout_seconds = Number(val('setSmtpTimeout') || 15);

  if (el('setQQEnabled')) d.qq_bot_enabled = !!el('setQQEnabled').checked;
  if (el('setQQAppID')) d.qq_bot_appid = String(val('setQQAppID') || '').trim();
  if (el('setQQSecret')) state.settingsSecretDraft.qq_bot_secret = String(val('setQQSecret') || '');
  if (el('setQQClearSecret')) state.settingsSecretDraft.clear_qq_bot_secret = !!el('setQQClearSecret').checked;
  if (el('setQQWsUrl')) d.qq_bot_ws_url = String(val('setQQWsUrl') || '').trim();
  if (el('setQQSandbox')) d.qq_bot_sandbox = !!el('setQQSandbox').checked;
  if (el('setQQTimeout')) d.qq_bot_timeout_seconds = Number(val('setQQTimeout') || 15);

  if (el('rulesJson')) state.rulesDraft = val('rulesJson');
}

function updateSettingsDirtyIndicators() {
  const sDirty = isSettingsDirty();
  const rDirty = isRulesDirty();

  document.querySelectorAll('.settings-nav-btn').forEach(btn => {
    const sec = SETTINGS_SECTIONS.find(item => item.id === btn.dataset.settingsTab);
    if (!sec) return;
    const dirty = (sec.dirtyGroup === 'settings' && sDirty) || (sec.dirtyGroup === 'rules' && rDirty);
    let dot = btn.querySelector('.settings-nav-dot');
    if (dirty && !dot) {
      dot = document.createElement('span');
      dot.className = 'settings-nav-dot';
      dot.title = '有未保存更改';
      btn.appendChild(dot);
    } else if (!dirty && dot) {
      dot.remove();
    }
  });

  const statusWrap = document.getElementById('settingsDirtyStatus');
  if (statusWrap) {
    statusWrap.innerHTML = sDirty
      ? `<span class="pill warn">有未保存更改</span><button type="button" class="btn small ghost" id="resetSettingsDraft">放弃更改</button>`
      : `<span class="tiny dim">当前配置已与本地库同步</span>`;
    document.getElementById('resetSettingsDraft')?.addEventListener('click', () => {
      state.settingsDraft = normalizeSettingsDraft(state.settings);
      state.settingsSecretDraft = { captcha_api_key: '', clear_captcha_api_key: false, smtp_password: '', clear_smtp_password: false, qq_bot_secret: '', clear_qq_bot_secret: false };
      paintSettingsPanel(state.settingsTab);
      toast('已恢复为已保存的设置', 'info', 2200);
    });
  }
}

function switchRowHtml(id, title, desc, checked) {
  return `<div class="setting-row"><div class="text"><b>${title}</b><span>${desc}</span></div>
    <label class="switch"><input type="checkbox" id="${id}" ${checked ? 'checked' : ''}><span></span></label></div>`;
}

function settingsActionsHtml() {
  return `<div class="settings-actions">
    <div class="settings-status" id="settingsDirtyStatus"></div>
    <button type="button" class="btn primary" id="saveSettings">${icon('save')} 保存设置</button>
  </div>`;
}

function proxyStatusText(s) {
  const src = s || {};
  const usable = Number(src.proxy_sub_node_count || 0);
  const err = String(src.proxy_sub_error || '').trim();
  const at = String(src.proxy_sub_fetched_at || '').trim();
  const parts = [`可用代理节点：<b class="${usable > 0 ? 'ok' : 'warn'}">${usable}</b> 个`];
  if (at) parts.push(`最近刷新：${esc(at.replace('T', ' ').slice(0, 19))}`);
  if (err) parts.push(`<span class="warn">订阅错误：${esc(err)}</span>`);
  if (!usable) parts.push(`<span class="dim">站点列表里的“使用代理进行链接”开关会保持不可用</span>`);
  return parts.join(' · ');
}

function telemetryCardHtml() {
  const t = state.telemetryStatus || {};
  const required = !!t.update_required;
  return `<section class="card pad telemetry-card" style="margin-bottom:14px;border-color:${required ? 'var(--warn-border)' : 'var(--line)'}">
    ${required ? `<div class="notice warn" role="alert" style="margin-bottom:14px">当前版本低于最低支持版本 ${esc(t.latest_version || '')}，请更新 RelayHub。此提示不会阻断功能。</div>` : ''}
    <div class="settings-card-head"><div><h3>匿名遥测</h3><p>仅发送匿名统计，帮助改进兼容性。站点域名、账号、密码、token、Cookie、金额、模型名、IP、机器名、用户名、路径和错误堆栈永不上报。</p></div></div>
    ${switchRowHtml('telemetryEnabled', '发送匿名统计', '默认开启，可随时一键关闭；关闭后不会发送心跳。配置拉取仍可用。', !!t.enabled)}
    <div class="field" style="margin-top:12px"><label>遥测端点（可选）</label><input class="input" id="telemetryEndpoint" value="${esc(state.settingsDraft?.telemetry_endpoint || '')}" placeholder="留空使用官方默认端点"><span class="hint">仅接受 HTTPS 端点；不会改变上报字段。</span></div>
    <div class="preview-box tiny" style="margin-top:12px"><div class="flex gap-8" style="align-items:center;flex-wrap:wrap"><span class="dim">安装 ID</span><code id="telemetryInstallID">${esc(t.install_id || '')}</code><button type="button" class="btn small ghost" id="copyTelemetryID">${icon('copy',13)} 复制</button><button type="button" class="btn small ghost" id="resetTelemetryID">重置</button></div><div class="hint" style="margin-top:8px">端点：${esc(t.endpoint || '')} · 上次上报：${esc(t.last_beat_at || '尚未上报')}</div></div>
    ${t.update_available && !required ? `<div class="notice info" style="margin-top:12px">有新版本可用：${esc(t.latest_version || '')}</div>` : ''}
  </section>`;
}

function settingsSectionHtml(tab) {
  const d = state.settingsDraft || normalizeSettingsDraft(state.settings);
  const s = state.settings || {};
  const meta = state.meta || {};
  const runs = state.syncRuns || [];

  if (tab === 'network') {
    const advOpen = !!state.settingsAdvancedCaptchaOpen || !!d.captcha_provider || !!state.settingsSecretDraft.captcha_api_key || !!state.settingsSecretDraft.clear_captcha_api_key;
    return `${telemetryCardHtml()}<section class="card pad">
      <div class="settings-card-head">
        <div><h3>网络与验证</h3><p>按连接基础、代理节点池与人机验证分组配置</p></div>
      </div>
      <div class="form-section-title">基础连接与并发</div>
      <div class="form-grid">
        <div class="field"><label>浏览器指纹</label>${selectHtml({
          id: 'setImpersonate',
          value: d.cf_impersonate || 'chrome_131',
          searchable: false,
          options: ['chrome_131', 'chrome_120', 'chrome_133', 'chrome_124'].map(v => ({ value: v, label: v })),
        })}<span class="hint">使用 uTLS 模拟 Chrome 握手指纹。</span></div>
        <div class="field"><label>校验 TLS 证书</label>${selectHtml({
          id: 'setVerify',
          value: String(!!d.verify_tls),
          searchable: false,
          options: [
            { value: 'true', label: '校验（推荐）' },
            { value: 'false', label: '跳过校验' },
          ],
        })}</div>
        <div class="field"><label>请求超时（秒）</label><input class="input" id="setTimeout" type="number" min="5" max="300" inputmode="numeric" value="${num(d.request_timeout, 30)}"></div>
        <div class="field"><label>同步并发</label><input class="input" id="setConcurrency" type="number" min="1" max="32" inputmode="numeric" value="${num(d.sync_concurrency, 4)}"></div>
      </div>

      <div class="settings-subhead">代理与节点池</div>
      <div class="form-grid">
        <div class="field full"><label>默认代理（可选）</label>
          <input class="input" id="setProxy" placeholder="socks5://127.0.0.1:1080 或 http://user:pass@host:8080" value="${esc(d.proxy || '')}">
          <span class="hint">支持 http / https / socks5 / socks4；仅开启「使用代理进行链接」的站点生效。</span></div>
        <div class="field full"><label>代理订阅链接（通用订阅，可选）</label>
          <input class="input" id="setProxySub" placeholder="https://example.com/api/v1/client/subscribe?token=…" value="${esc(d.proxy_subscription || '')}">
          <span class="hint">支持 v2ray / clash 通用订阅，自动解析可直连的 http / socks5 节点。</span></div>
        <div class="field full"><label>手动节点列表（每行一个，可选）</label>
          <textarea class="input" id="setProxyNodes" rows="3" placeholder="socks5://1.2.3.4:1080&#10;http://user:pass@5.6.7.8:8080">${esc(d.proxy_nodes || '')}</textarea></div>
        <div class="field full"><label>节点池状态</label>
          <div class="preview-box tiny flex gap-10" style="justify-content:space-between;flex-wrap:wrap">
            <span id="proxyStatusBox">${proxyStatusText(d)}</span>
            <button type="button" class="btn small ghost" id="refreshProxyBtn">↻ 刷新订阅</button>
          </div></div>
      </div>

      <div class="settings-subhead">Cloudflare 与人机验证</div>
      <div class="form-grid">
        <div class="field"><label>FlareSolverr 地址（可选）</label><input class="input" id="setFlare" placeholder="http://127.0.0.1:8191" value="${esc(d.flaresolverr_url || '')}"><span class="hint">未配置时默认调用本机 Chrome / Edge 自动验证。</span></div>
        <div class="field"><label>自动验证超时（秒）</label><input class="input" id="setCaptchaTimeout" type="number" min="30" max="600" inputmode="numeric" value="${num(d.captcha_timeout, 120)}"></div>
        <div class="field full">
          <div class="ui-disclosure">
            <button type="button" class="ui-disclosure-btn" id="toggleAdvCaptcha" aria-expanded="${advOpen ? 'true' : 'false'}" aria-controls="advCaptchaBody">
              <span class="ui-disclosure-caret" aria-hidden="true">${icon('chevron', 14)}</span>
              <span>高级后备：无本机浏览器时使用第三方验证码服务（可选）</span>
            </button>
            <div class="ui-disclosure-body" id="advCaptchaBody" ${advOpen ? '' : 'hidden'}>
              <div class="form-grid">
                <div class="field"><label>后备服务</label>${selectHtml({
                  id: 'setCaptchaProvider',
                  value: d.captcha_provider || '',
                  searchable: false,
                  options: [
                    { value: '', label: '不使用' },
                    { value: '2captcha', label: '2Captcha' },
                    { value: 'capsolver', label: 'CapSolver' },
                  ],
                })}</div>
                <div class="field"><label>服务 Base URL（可选）</label><input class="input" id="setCaptchaBase" placeholder="https://2captcha.com 或 https://api.capsolver.com" value="${esc(d.captcha_base_url || '')}"></div>
                <div class="field full"><label>API Key</label><input class="input" id="setCaptchaKey" type="password" autocomplete="new-password" value="${esc(state.settingsSecretDraft.captcha_api_key || '')}" placeholder="${s.captcha_api_key_configured ? '已配置，留空保持不变' : '仅在启用后备服务时填写'}"><span class="hint">以 AES-256-GCM 加密保存，不会再明文返回。</span></div>
                ${s.captcha_api_key_configured ? `<label class="flex gap-8 tiny" style="grid-column:1/-1"><input type="checkbox" class="checkbox" id="setCaptchaClear" ${state.settingsSecretDraft.clear_captcha_api_key ? 'checked' : ''}> 清除已保存的验证码 API Key</label>` : ''}
              </div>
            </div>
          </div>
        </div>
      </div>
      ${settingsActionsHtml()}
    </section>`;
  }

  if (tab === 'auto') {
    return `<section class="card pad">
      <div class="settings-card-head">
        <div><h3>自动化与同步</h3><p>后台调度器随程序启动，按上次水位线增量拉取并支持断点续传</p></div>
      </div>
      ${switchRowHtml('setAutoCheckin', '自动签到', '同步时检测到站点开启签到且今日未签到，自动执行签到。默认关闭。', d.auto_checkin)}
      ${switchRowHtml('setPasswordChange', '允许批量改密', '默认关闭。开启后仍需在账号列表手动选择站点并确认，调度器不会自动改密。', d.password_change_enabled)}
      <div class="form-grid" style="margin-top:14px">
        <div class="field"><label>自动同步间隔（分钟）</label><input class="input" id="setInterval" type="number" min="1" max="1440" inputmode="numeric" value="${num(d.sync_interval_minutes, 5)}"></div>
        <div class="field"><label>模型广场刷新间隔（分钟）</label><input class="input" id="setModelSquareInterval" type="number" min="1" max="1440" inputmode="numeric" value="${num(d.model_square_interval_minutes, 5)}"><span class="hint">默认每 5 分钟刷新公开模型、状态与价格，独立于日志同步。</span></div>
        <div class="field"><label>模型价格同步时间（点）</label><input class="input" id="setModelHour" type="number" min="0" max="23" inputmode="numeric" value="${num(d.model_sync_hour, 1)}"><span class="hint">默认每天 1:00；错过会在启动后补跑一次。</span></div>
      </div>
      <div class="settings-subhead">日志增量与风控分页</div>
      <div class="form-grid">
        <div class="field"><label>首次回溯天数</label><input class="input" id="setBackfill" type="number" min="1" max="365" inputmode="numeric" value="${num(d.log_backfill_days, 30)}"><span class="hint">仅首次接入站点时按 7 天切片回溯，之后按水位线增量同步。</span></div>
        <div class="field"><label>每页日志条数</label><input class="input" id="setPageSize" type="number" min="20" max="1000" inputmode="numeric" value="${num(d.log_page_size, 100)}"><span class="hint">new-api 上限 100 条/页，sub2api 上限 1000 条/页。</span></div>
        <div class="field"><label>单次增量最多翻页</label><input class="input" id="setMaxPages" type="number" min="1" max="100" inputmode="numeric" value="${num(d.max_pages_per_sync, 5)}"><span class="hint">达到上限或触发限流时保存游标断点，下次自动续传不漏数据。</span></div>
      </div>
      ${settingsActionsHtml()}
    </section>`;
  }

  if (tab === 'model') {
    return `<section class="card pad">
      <div class="settings-card-head">
        <div><h3>模型与画像</h3><p>标签正则作用于所有站点抓取到的模型名，消费画像按工作日与周末分开建模</p></div>
      </div>
      <div class="form-grid">
        <div class="field full"><label>模型标签正则</label><input class="input" id="setTagRegex" value="${esc(d.model_tag_regex || DEFAULT_TAG_REGEX)}"><span class="hint">默认把 <code>[Claude]claude-sonnet-4</code> 解析为标签 <b>Claude</b> 与模型 <b>claude-sonnet-4</b>。第 1 个捕获组为标签，第 2 个为模型名。</span></div>
        <div class="field full"><label>正则预览</label>
          <input class="input" id="regexSample" value="[Claude]claude-sonnet-4-5" placeholder="输入模型名">
          <div class="preview-box" id="regexPreview" style="margin-top:8px"></div>
        </div>
        <div class="field"><label>画像更新阈值</label><input class="input" id="setThreshold" type="number" step="0.05" min="0.1" inputmode="decimal" value="${num(d.profile_threshold, 1.5)}"><span class="hint">1.5 = 偏差 150% 以内计入画像。</span></div>
        <div class="field"><label>画像最少基准样本</label><input class="input" id="setProfileMinSamples" type="number" min="1" max="30" inputmode="numeric" value="${num(d.profile_min_samples, 3)}"><span class="hint">基准期内至少有这么多天有日志数据，画像才不再预热。</span></div>
      </div>
      ${settingsActionsHtml()}
    </section>`;
  }

  if (tab === 'account') {
    window.RelayHubMultiUser?.bindAccountSettingsEvents();
  }

  if (tab === 'notify') {
    document.getElementById('smtpTestSendBtn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      if (isSettingsDirty()) { toast('请先点击下方「保存设置」使 SMTP 配置生效', 'warn', 4500); return; }
      const email = (document.getElementById('smtpTestEmailInput')?.value || '').trim();
      btn.disabled = true;
      try {
        await api('/notification/test', { method: 'POST', body: email ? { email } : {} });
        toast(email ? `测试邮件已发送至 ${email}` : '测试邮件已发送至发件人邮箱', 'ok', 4200);
      } catch (err) {
        toast(err.message || 'SMTP 测试失败', 'err', 6000);
      } finally {
        btn.disabled = false;
      }
    });
    const bindings = Array.isArray(state.notifyBindings) ? state.notifyBindings : [];
    const emailBind = bindings.find(b => b.channel === 'email' && b.verified_at);
    const qqBind = bindings.find(b => b.channel === 'qq' && b.verified_at);
    const smtpConfigured = s.smtp_password === '***';
    const qqConfigured = s.qq_bot_secret === '***';
    const ec = state.notifyEmailChallenge;
    const qc = state.notifyQQChallenge;
    return `<section class="card pad">
      <div class="settings-card-head">
        <div><h3>通知推送</h3><p>配置异常用量告警规则，支持联枢风格 HTML 邮件（SMTP）与 QQ Bot 推送</p></div>
        <button type="button" class="btn small ghost" id="previewEmailTemplateBtn">预览邮件样式</button>
      </div>
      ${switchRowHtml('setNotifyEnabled', '启用异常用量通知', '当消费画像检测到异常突增或偏离时，自动通过已绑定的渠道推送告警。', d.notify_enabled)}
      <div class="form-grid" style="margin-top:14px">
        <div class="field"><label>最低触发等级</label>${selectHtml({
          id: 'setNotifyMinLevel',
          value: d.notify_min_level || 'warning',
          searchable: false,
          options: [
            { value: 'warning', label: 'Warning 及以上（推荐）' },
            { value: 'critical', label: '仅 Critical 严重告警' },
          ],
        })}</div>
        <div class="field"><label>去重窗口（分钟）</label><input class="input" id="setNotifyDedupe" type="number" min="1" max="10080" inputmode="numeric" value="${num(d.notify_dedupe_minutes, 1440)}"><span class="hint">同一事件在窗口内仅发送一次，默认 1440 分钟（24 小时）。</span></div>
        <div class="field"><label>每日推送上限</label><input class="input" id="setNotifyDailyLimit" type="number" min="1" max="1000" inputmode="numeric" value="${num(d.notify_daily_limit, 10)}"></div>
        <div class="field"><label>失败重试次数</label><input class="input" id="setNotifyRetry" type="number" min="0" max="10" inputmode="numeric" value="${num(d.notify_retry_count, 3)}"></div>
      </div>

      <div class="settings-subhead">SMTP 邮件发送</div>
      ${switchRowHtml('setSmtpEnabled', '启用 SMTP 邮件渠道', '发送联枢 · RelayHub 同风格 HTML 告警邮件与邮箱绑定验证码。', d.smtp_enabled)}
      <div class="form-grid" style="margin-top:12px">
        <div class="field"><label>SMTP 服务器地址</label><input class="input" id="setSmtpHost" placeholder="smtp.qq.com 或 smtp.gmail.com" value="${esc(d.smtp_host || '')}"></div>
        <div class="field"><label>端口</label><input class="input" id="setSmtpPort" type="number" min="1" max="65535" inputmode="numeric" value="${num(d.smtp_port, 587)}"></div>
        <div class="field"><label>加密模式</label>${selectHtml({
          id: 'setSmtpTlsMode',
          value: d.smtp_tls_mode || 'starttls',
          searchable: false,
          options: [
            { value: 'starttls', label: 'STARTTLS（常用 587）' },
            { value: 'tls', label: 'SMTPS / TLS（常用 465）' },
            { value: 'plain', label: '不加密（仅内网调试）' },
          ],
        })}</div>
        <div class="field"><label>超时时间（秒）</label><input class="input" id="setSmtpTimeout" type="number" min="1" max="120" inputmode="numeric" value="${num(d.smtp_timeout_seconds, 15)}"></div>
        <div class="field full">
          <label>SMTP 连通性测试</label>
          <div class="flex gap-8" style="flex-wrap:wrap">
            <input class="input" id="smtpTestEmailInput" type="email" placeholder="可选：测试收件邮箱（留空则发往发件人地址）" style="flex:1;min-width:220px">
            <button type="button" class="btn ghost" id="smtpTestSendBtn">${icon('bell', 14)} 发送测试邮件</button>
          </div>
          <span class="hint">使用已保存的 SMTP 配置发信（独立于业务通知总开关），修改配置后请先点击底部「保存设置」。</span>
        </div>
        <div class="field"><label>发件人地址 (From)</label><input class="input" id="setSmtpFrom" placeholder="RelayHub <noreply@example.com>" value="${esc(d.smtp_from || '')}"></div>
        <div class="field"><label>SMTP 用户名</label><input class="input" id="setSmtpUsername" placeholder="通常是发件邮箱账号" value="${esc(d.smtp_username || '')}"></div>
        <div class="field full"><label>SMTP 密码 / 授权码</label><input class="input" id="setSmtpPassword" type="password" autocomplete="new-password" value="${esc(state.settingsSecretDraft.smtp_password || '')}" placeholder="${smtpConfigured ? '已加密保存，留空保持不变' : '填写邮箱授权码或密码'}"><span class="hint">以 AES-256-GCM 加密保存在本地库，不会再明文返回。</span></div>
        ${smtpConfigured ? `<label class="flex gap-8 tiny" style="grid-column:1/-1"><input type="checkbox" class="checkbox" id="setSmtpClearPassword" ${state.settingsSecretDraft.clear_smtp_password ? 'checked' : ''}> 清除已保存的 SMTP 密码</label>` : ''}
      </div>

      <div class="notify-bind-box">
        <div class="notify-bind-head">
          <div>
            <b>收件邮箱绑定</b>
            <div class="tiny dim">${emailBind ? `已绑定：<span class="mono" style="color:var(--ok)">${esc(emailBind.address)}</span>` : '保存上方 SMTP 配置并开启开关后，发送验证码完成收件邮箱绑定'}</div>
          </div>
          ${emailBind ? `<button type="button" class="btn small danger" id="unbindEmailBtn">解除绑定</button>` : ''}
        </div>
        <div class="notify-bind-row">
          <input class="input" id="bindEmailInput" type="email" placeholder="输入接收告警的邮箱地址，如 user@example.com" value="${esc(emailBind?.address || '')}">
          <button type="button" class="btn accent" id="sendEmailBindBtn">发送验证码</button>
        </div>
        ${ec ? `<div class="notify-bind-row" style="margin-top:10px">
          <input class="input mono" id="verifyEmailCodeInput" placeholder="输入邮件中收到的验证码">
          <button type="button" class="btn primary" id="verifyEmailBindBtn">验证并绑定</button>
        </div>` : ''}
      </div>

      <div class="settings-subhead">QQ Bot 推送</div>
      ${switchRowHtml('setQQEnabled', '启用 QQ Bot 渠道', '通过 QQ 官方机器人开放平台 Gateway 接收绑定指令并推送异常告警。', d.qq_bot_enabled)}
      <div class="form-grid" style="margin-top:12px">
        <div class="field"><label>Bot AppID</label><input class="input mono" id="setQQAppID" placeholder="QQ 开放平台机器人 AppID" value="${esc(d.qq_bot_appid || '')}"></div>
        <div class="field"><label>超时时间（秒）</label><input class="input" id="setQQTimeout" type="number" min="1" max="120" inputmode="numeric" value="${num(d.qq_bot_timeout_seconds, 15)}"></div>
        <div class="field full"><label>Bot AppSecret</label><input class="input" id="setQQSecret" type="password" autocomplete="new-password" value="${esc(state.settingsSecretDraft.qq_bot_secret || '')}" placeholder="${qqConfigured ? '已加密保存，留空保持不变' : '填写 QQ 机器人 AppSecret'}"><span class="hint">以 AES-256-GCM 加密保存在本地库。</span></div>
        ${qqConfigured ? `<label class="flex gap-8 tiny" style="grid-column:1/-1"><input type="checkbox" class="checkbox" id="setQQClearSecret" ${state.settingsSecretDraft.clear_qq_bot_secret ? 'checked' : ''}> 清除已保存的 QQ Bot Secret</label>` : ''}
        <div class="field full"><label>自定义 Gateway / WebSocket 地址（可选）</label><input class="input mono" id="setQQWsUrl" placeholder="留空默认使用 https://api.bot.qq.com/gateway" value="${esc(d.qq_bot_ws_url || '')}"></div>
      </div>
      <div style="margin-top:10px">
        ${switchRowHtml('setQQSandbox', '沙箱模式', '测试环境调试时可开启沙箱标记。', d.qq_bot_sandbox)}
      </div>

      <div class="notify-bind-box">
        <div class="notify-bind-head">
          <div>
            <b>QQ Bot 账号绑定</b>
            <div class="tiny dim">${qqBind ? `已绑定 OpenID：<span class="mono" style="color:var(--ok)">${esc(qqBind.address)}</span>` : '保存上方 QQ Bot 凭据并启用后，生成绑定口令并发送给机器人即可完成绑定'}</div>
          </div>
          <div class="flex gap-8">
            <button type="button" class="btn small ghost" id="refreshBindingsBtn">刷新状态</button>
            ${qqBind ? `<button type="button" class="btn small danger" id="unbindQQBtn">解除绑定</button>` : ''}
          </div>
        </div>
        <div class="notify-bind-row">
          <button type="button" class="btn accent" id="genQQBindBtn">生成绑定口令</button>
          <span class="tiny dim">在 QQ 私聊发送或群内 @机器人 发送 <code>绑定 &lt;口令&gt;</code>（10 分钟内有效）</span>
        </div>
        ${qc ? `<div class="copy-field" style="margin-top:10px">
          <span class="mono">绑定 ${esc(qc.code)}</span>
          <button type="button" class="btn small ghost" data-copy="绑定 ${esc(qc.code)}">${icon('copy', 13)} 复制指令</button>
        </div>` : ''}
      </div>

      ${settingsActionsHtml()}
    </section>`;
  }

  if (tab === 'rules') {
    return `<section class="card pad">
      <div class="settings-card-head">
        <div><h3>域名规则（预留）</h3><p>为二改 fork 覆盖接口路径、字段与额度单位；默认全部 disabled</p></div>
      </div>
      <div class="notice info" style="margin-bottom:12px">键为域名（支持后缀匹配）。<code>enabled: true</code> 时才生效；未启用的规则不会影响自动识别。</div>
      <textarea class="input code-area" id="rulesJson" spellcheck="false">${esc(state.rulesDraft ?? state.rulesJson ?? '{}')}</textarea>
      <div class="settings-actions">
        <div class="settings-status"><span class="tiny dim" id="rulesDirtyLabel">${isRulesDirty() ? '规则有未保存修改' : '保存后立即重新加载'}</span></div>
        <button type="button" class="btn ghost" id="formatRules">格式化 JSON</button>
        <button type="button" class="btn primary" id="saveRules">${icon('save')} 保存域名规则</button>
      </div>
    </section>`;
  }

  if (tab === 'data') {
    const dbPath = `${meta.data_dir || ''}/relayhub.db`;
    return `<section class="card pad">
      <div class="settings-card-head">
        <div><h3>数据与备份</h3><p>所有凭据以 AES-256-GCM 加密保存在本地 SQLite 数据库</p></div>
      </div>
      <div class="profile-strip" style="margin-bottom:16px">
        <div class="profile-cell"><div class="label">已接入站点</div><div class="value num">${fmtNum(meta.db_counts?.sites || 0)}</div></div>
        <div class="profile-cell"><div class="label">余额快照</div><div class="value num">${fmtNum(meta.db_counts?.snapshots || 0)}</div></div>
        <div class="profile-cell"><div class="label">调用记录</div><div class="value num">${fmtNum(meta.db_counts?.usage_records || 0)}</div></div>
        <div class="profile-cell"><div class="label">模型缓存</div><div class="value num">${fmtNum(meta.db_counts?.models || 0)}</div></div>
      </div>
      <div class="field"><label>数据库路径</label>
        <div class="copy-field"><span>${esc(dbPath)}</span><button type="button" class="btn small ghost" data-copy="${esc(dbPath)}">${icon('copy', 13)} 复制</button></div>
      </div>
      <div class="settings-actions">
        <div class="settings-status"><span class="tiny dim">导出内容不包含站点密码与加密会话</span></div>
        <button type="button" class="btn ghost" id="openTermsBtn">查看使用条款</button>
        <button type="button" class="btn primary" id="exportData">${icon('download')} 导出数据 JSON</button>
      </div>
    </section>`;
  }

  if (tab === 'account') {
    return window.RelayHubMultiUser ? window.RelayHubMultiUser.accountSettingsHtml() : '';
  }

  if (tab === 'about') {
    const curVer = getCurrentVersion();
    const u = state.updateCheck || {};
    const checking = u.status === 'checking';
    const hasUpdate = u.status === 'available' && !!u.latestVersion;
    const isLatest = u.status === 'latest';
    const hasError = u.status === 'error';
    const ignored = hasUpdate && isVersionIgnored(u.latestVersion);
    const releaseUrl = u.releaseUrl || PROJECT_INFO.releasesUrl;

    let statusPill = '<span class="pill neutral">尚未检查更新</span>';
    if (checking) statusPill = '<span class="pill info"><span class="pill-spinner" aria-hidden="true"></span>正在检查更新…</span>';
    else if (hasUpdate) statusPill = `<span class="pill warn">发现新版本 ${esc(displayVersion(u.latestVersion))}</span>`;
    else if (isLatest) statusPill = '<span class="pill ok">已是最新版本</span>';
    else if (hasError) statusPill = '<span class="pill danger">检查失败</span>';

    const updateBoxHtml = hasUpdate ? `
      <div class="about-update-box">
        <div class="about-update-head">
          <div class="about-update-title">
            ${icon('arrowUp', 16)}
            <span>新版本 ${esc(displayVersion(u.latestVersion))} 已发布</span>
            ${ignored ? '<span class="pill neutral">已忽略启动弹窗</span>' : ''}
          </div>
          ${u.publishedAt ? `<span class="about-update-meta">发布于 ${esc(fmtDateTime(u.publishedAt))}</span>` : ''}
        </div>
        ${u.releaseNotes ? `<div class="about-update-notes">${esc(u.releaseNotes)}</div>` : ''}
        <div class="about-update-actions">
          <button type="button" class="btn primary small" id="openUpdateModalBtn">${icon('download', 14)} 获取更新</button>
          <a class="btn ghost small" href="${esc(releaseUrl)}" target="_blank" rel="noopener noreferrer">${icon('external', 13)} 前往 GitHub Release</a>
          ${ignored
            ? '<button type="button" class="btn ghost small" id="restoreUpdateBtn">恢复启动提醒</button>'
            : '<button type="button" class="btn ghost small" id="ignoreUpdateBtn">忽略此次更新</button>'}
        </div>
      </div>` : '';

    const errorBoxHtml = hasError ? `
      <div class="notice warn" style="margin-bottom:16px">
        ${esc(u.error || '检查更新失败')}。你也可以直接前往 <a href="${esc(PROJECT_INFO.releasesUrl)}" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:underline">GitHub Releases</a> 查看最新版本。
      </div>` : '';

    return `<section class="card pad">
      <div class="settings-card-head">
        <div><h3>关于 ${esc(PROJECT_INFO.name)}</h3><p>版本信息、自动更新检查、项目仓库与官方交流群</p></div>
      </div>

      <div class="about-hero">
        <div class="about-brand">
          <div class="about-logo">${brandLogoSvg(32)}</div>
          <div class="about-brand-info">
            <div class="about-brand-title">
              <h4>${esc(PROJECT_INFO.name)}</h4>
              <span class="tag">${esc(displayVersion(curVer))}</span>
              ${statusPill}
            </div>
            <p class="about-brand-sub">
              多中转站余额、用量与模型价格聚合面板${u.checkedAt ? ` · 上次检查 ${esc(fmtDateTime(u.checkedAt))}` : ''}
            </p>
          </div>
        </div>
        <div class="about-hero-actions">
          <button type="button" class="btn ${hasUpdate ? 'ghost' : 'primary'}" id="checkUpdateBtn" ${checking ? 'disabled' : ''}>
            ${icon('refresh', 14)} ${checking ? '检查中…' : '检查更新'}
          </button>
          ${hasUpdate
            ? `<button type="button" class="btn primary" id="heroGetUpdateBtn">${icon('download', 14)} 获取更新</button>`
            : `<a class="btn ghost" href="${esc(PROJECT_INFO.releasesUrl)}" target="_blank" rel="noopener noreferrer">${icon('external', 14)} Releases</a>`}
        </div>
      </div>

      ${updateBoxHtml}
      ${errorBoxHtml}

      <div class="settings-subhead">项目与社区</div>
      <div class="about-links">
        <div class="about-link-card">
          <div class="about-link-head">
            <div class="about-link-icon">${icon('github', 18)}</div>
            <div>
              <div class="about-link-title">项目地址（GitHub）</div>
              <div class="about-link-desc">查看源码、提交反馈或获取最新版本</div>
            </div>
          </div>
          <div class="copy-field">
            <span>${esc(PROJECT_INFO.repoUrl)}</span>
            <button type="button" class="btn small ghost" data-copy="${esc(PROJECT_INFO.repoUrl)}">${icon('copy', 13)} 复制</button>
          </div>
          <div class="about-link-actions">
            <a class="btn small primary" href="${esc(PROJECT_INFO.repoUrl)}" target="_blank" rel="noopener noreferrer">${icon('external', 13)} 打开项目主页</a>
            <a class="btn small ghost" href="${esc(PROJECT_INFO.releasesUrl)}" target="_blank" rel="noopener noreferrer">查看发行版</a>
          </div>
        </div>

        <div class="about-link-card">
          <div class="about-link-head">
            <div class="about-link-icon">${icon('users', 18)}</div>
            <div>
              <div class="about-link-title">官方交流群（QQ 群）</div>
              <div class="about-link-desc">群号：<b class="num">${esc(PROJECT_INFO.qqGroup)}</b> · 使用交流、问题反馈与更新通知</div>
            </div>
          </div>
          <div class="copy-field">
            <span>QQ 群：${esc(PROJECT_INFO.qqGroup)}</span>
            <button type="button" class="btn small ghost" data-copy="${esc(PROJECT_INFO.qqGroup)}">${icon('copy', 13)} 复制群号</button>
          </div>
          <div class="about-link-actions">
            <a class="btn small primary" href="${esc(PROJECT_INFO.qqGroupUrl)}" target="_blank" rel="noopener noreferrer">${icon('external', 13)} 一键加群</a>
            <button type="button" class="btn small ghost" data-copy="${esc(PROJECT_INFO.qqGroupUrl)}">${icon('copy', 13)} 复制加群链接</button>
          </div>
        </div>
      </div>
    </section>`;
  }

  const kindLabel = { sync: '同步', login: '登录', models: '模型', checkin: '签到' };
  const runRows = runs.map(r => `<tr>
    <td class="nowrap">${fmtDateTime(r.started_at)}</td>
    <td>${esc(kindLabel[r.kind] || r.kind)}</td>
    <td>${r.status === 'success' || r.status === 'active' ? '<span class="pill ok">成功</span>' : r.status === 'running' ? '<span class="pill warn">进行中</span>' : '<span class="pill danger">失败</span>'}</td>
    <td class="small muted">${esc(r.message || '—')}</td>
  </tr>`).join('') || `<tr><td colspan="4" class="dim" style="text-align:center;padding:26px">暂无同步记录</td></tr>`;

  return `<section class="card">
    <div class="card-head">
      <div><h3>同步记录</h3><p>最近 30 条后台登录、增量同步、模型抓取与签到任务</p></div>
      <button type="button" class="btn small ghost right" id="refreshSyncRuns">${icon('refresh', 14)} 刷新记录</button>
    </div>
    <div class="card-body" style="padding-top:12px">
      <div class="table-wrap" style="max-height:540px"><table class="data">
        <thead><tr><th>开始时间</th><th>类型</th><th>状态</th><th>消息</th></tr></thead>
        <tbody id="syncRunsBody">${runRows}</tbody>
      </table></div>
    </div>
  </section>`;
}

function paintSettingsPanel(tab) {
  const activeTab = resolveSettingsTab(tab);
  state.settingsTab = activeTab;
  const activeSec = SETTINGS_SECTIONS.find(item => item.id === activeTab);
  const subEl = document.getElementById('pageSub');
  if (subEl && activeSec) {
    subEl.textContent = `${activeSec.label} · ${activeSec.desc}`;
  }

  document.querySelectorAll('.settings-nav-btn').forEach(btn => {
    const on = btn.dataset.settingsTab === activeTab;
    btn.classList.toggle('active', on);
    if (on) {
      btn.setAttribute('aria-current', 'page');
      btn.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    } else {
      btn.removeAttribute('aria-current');
    }
  });

  const panel = document.getElementById('settingsPanel');
  if (!panel) return;
  panel.innerHTML = settingsSectionHtml(activeTab);
  hydrateSelects(panel);
  bindSettingsPanelEvents(activeTab);
  updateSettingsDirtyIndicators();
  updateAboutNavIndicator();
}

async function renderSettingsPage(tab = 'network') {
  const [settings, rules, meta, runs, bindings, telemetryStatus] = await Promise.all([
    api('/settings'), api('/rules'), api('/meta'), api('/sync-runs?limit=30'), api('/notifications/bindings').catch(() => []), api('/telemetry/status'),
  ]);
  state.notifyBindings = Array.isArray(bindings) ? bindings : [];
  state.settings = settings;
  state.settingsDraft = normalizeSettingsDraft(settings);
  state.settingsSecretDraft = { captcha_api_key: '', clear_captcha_api_key: false, smtp_password: '', clear_smtp_password: false, qq_bot_secret: '', clear_qq_bot_secret: false };
  state.rulesJson = rules?.json || '{}';
  state.rulesDraft = state.rulesJson;
  state.meta = meta;
  state.syncRuns = runs || [];
  state.telemetryStatus = telemetryStatus || null;
  refreshTelemetryBanner(state.telemetryStatus);

  const activeTab = resolveSettingsTab(tab || parseHash().sub);
  state.settingsTab = activeTab;
  syncShellSubNav(activeTab);

  const navHtml = SETTINGS_SECTIONS.map(sec => `
    <button type="button" class="settings-nav-btn${sec.id === activeTab ? ' active' : ''}" data-settings-tab="${sec.id}"${sec.id === activeTab ? ' aria-current="page"' : ''}>
      ${icon(sec.icon, 16)}
      <span class="settings-nav-text">
        <span class="settings-nav-title">${sec.label}</span>
        <span class="settings-nav-desc">${sec.desc}</span>
      </span>
    </button>
  `).join('');

  const view = document.getElementById('view');
  view.innerHTML = `<div class="settings-grid">
    <nav class="settings-nav" aria-label="设置分类">${navHtml}</nav>
    <div class="settings-panel" id="settingsPanel"></div>
  </div>`;

  document.querySelectorAll('.settings-nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.settingsTab;
      if (!targetTab) return;
      const targetHash = `#/settings/${targetTab}`;
      if (location.hash !== targetHash) {
        location.hash = targetHash;
      } else {
        paintSettingsPanel(targetTab);
      }
    });
  });

  paintSettingsPanel(activeTab);
}

function bindSettingsPanelEvents(tab) {
  const panel = document.getElementById('settingsPanel');
  if (!panel) return;

  const onFieldChange = () => {
    collectSettingsPanelToDraft();
    updateSettingsDirtyIndicators();
    const rulesLabel = document.getElementById('rulesDirtyLabel');
    if (rulesLabel) {
      rulesLabel.textContent = isRulesDirty() ? '规则有未保存修改（保存后立即生效）' : '保存后立即重新加载';
    }
  };
  panel.addEventListener('input', onFieldChange);
  panel.addEventListener('change', onFieldChange);

  if (tab === 'network') {
    document.getElementById('telemetryEnabled')?.addEventListener('change', async (e) => {
      const input = e.currentTarget; input.disabled = true;
      try { state.telemetryStatus = await api('/telemetry/toggle', {method:'POST', body:{enabled:!!input.checked}}); refreshTelemetryBanner(state.telemetryStatus); toast(input.checked ? '匿名遥测已开启' : '匿名遥测已关闭', 'ok'); paintSettingsPanel('network'); }
      catch (err) { input.checked = !input.checked; toast(err.message, 'err'); input.disabled = false; }
    });
    document.getElementById('copyTelemetryID')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(state.telemetryStatus?.install_id || ''); toast('安装 ID 已复制','ok',1800); } catch { toast('复制失败，请手动选择安装 ID','warn'); } });
    document.getElementById('resetTelemetryID')?.addEventListener('click', async () => { if (!confirm('重置后将生成新的安装 ID，继续吗？')) return; try { state.telemetryStatus = await api('/telemetry/reset-id',{method:'POST',body:{}}); paintSettingsPanel('network'); toast('安装 ID 已重置','ok'); } catch (err) { toast(err.message,'err'); } });
    const toggleBtn = document.getElementById('toggleAdvCaptcha');
    const bodyEl = document.getElementById('advCaptchaBody');
    toggleBtn?.addEventListener('click', () => {
      const next = !bodyEl.hidden ? false : true;
      bodyEl.hidden = !next;
      state.settingsAdvancedCaptchaOpen = next;
      toggleBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
    });
  }

  if (tab === 'model') {
    const preview = () => {
      const regex = document.getElementById('setTagRegex')?.value || DEFAULT_TAG_REGEX;
      const sample = document.getElementById('regexSample')?.value || '';
      const box = document.getElementById('regexPreview');
      if (!box) return;
      try {
        const m = sample.match(new RegExp(regex));
        if (m && m.length >= 3) box.innerHTML = `标签 <span class="tag">${esc(m[1])}</span> &nbsp; 模型 <b>${esc(m[2])}</b>`;
        else box.innerHTML = `<span class="dim">未匹配，模型名将原样显示</span>`;
      } catch (err) {
        box.innerHTML = `<span style="color:var(--danger)">正则错误：${esc(err.message)}</span>`;
      }
    };
    ['setTagRegex', 'regexSample'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', preview);
    });
    preview();
  }

  if (tab === 'notify') {
    const reloadBindings = async () => {
      try {
        const list = await api('/notifications/bindings');
        state.notifyBindings = Array.isArray(list) ? list : [];
        paintSettingsPanel('notify');
      } catch (err) {
        toast(err.message, 'err');
      }
    };

    document.getElementById('sendEmailBindBtn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const address = (document.getElementById('bindEmailInput')?.value || '').trim();
      if (!address) { toast('请先输入接收告警的邮箱地址', 'warn'); return; }
      if (isSettingsDirty()) { toast('请先点击下方「保存设置」使 SMTP 配置生效', 'warn', 4500); return; }
      btn.disabled = true;
      try {
        const res = await api('/notifications/bind', { method: 'POST', body: { channel: 'email', address } });
        state.notifyEmailChallenge = res;
        paintSettingsPanel('notify');
        toast('验证邮件已发送，请查收并输入验证码', 'ok', 5000);
      } catch (err) {
        toast(err.message, 'err', 6000);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById('verifyEmailBindBtn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const code = (document.getElementById('verifyEmailCodeInput')?.value || '').trim();
      if (!code || !state.notifyEmailChallenge?.id) { toast('请输入邮件中的验证码', 'warn'); return; }
      btn.disabled = true;
      try {
        await api('/notifications/verify', { method: 'POST', body: { id: state.notifyEmailChallenge.id, code } });
        state.notifyEmailChallenge = null;
        await reloadBindings();
        toast('邮箱绑定验证成功', 'ok');
      } catch (err) {
        toast(err.message, 'err', 5000);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById('unbindEmailBtn')?.addEventListener('click', async (e) => {
      e.currentTarget.disabled = true;
      try {
        await api('/notifications/bindings/email', { method: 'DELETE' });
        state.notifyEmailChallenge = null;
        await reloadBindings();
        toast('已解除邮箱绑定', 'info');
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    document.getElementById('genQQBindBtn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      if (isSettingsDirty()) { toast('请先点击下方「保存设置」使 QQ Bot 配置生效', 'warn', 4500); return; }
      btn.disabled = true;
      try {
        const res = await api('/notifications/bind', { method: 'POST', body: { channel: 'qq', address: '' } });
        state.notifyQQChallenge = res;
        paintSettingsPanel('notify');
        toast('已生成 QQ 绑定口令，请 10 分钟内发送给机器人', 'ok', 5000);
      } catch (err) {
        toast(err.message, 'err', 6000);
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById('refreshBindingsBtn')?.addEventListener('click', async () => {
      await reloadBindings();
      toast('绑定状态已刷新', 'info', 2000);
    });

    document.getElementById('unbindQQBtn')?.addEventListener('click', async (e) => {
      e.currentTarget.disabled = true;
      try {
        await api('/notifications/bindings/qq', { method: 'DELETE' });
        state.notifyQQChallenge = null;
        await reloadBindings();
        toast('已解除 QQ Bot 绑定', 'info');
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    document.getElementById('previewEmailTemplateBtn')?.addEventListener('click', () => {
      openEmailPreviewModal();
    });
  }

  document.getElementById('openTermsBtn')?.addEventListener('click', () => {
    openTermsModal(true);
  });

  document.getElementById('saveSettings')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    collectSettingsPanelToDraft();
    const d = state.settingsDraft;
    const payload = {
      ...d,
      captcha_api_key: state.settingsSecretDraft.captcha_api_key || '',
      clear_captcha_api_key: !!state.settingsSecretDraft.clear_captcha_api_key,
      smtp_password: state.settingsSecretDraft.smtp_password || '',
      clear_smtp_password: !!state.settingsSecretDraft.clear_smtp_password,
      qq_bot_secret: state.settingsSecretDraft.qq_bot_secret || '',
      clear_qq_bot_secret: !!state.settingsSecretDraft.clear_qq_bot_secret,
    };
    btn.disabled = true;
    try {
      const saved = await api('/settings', { method: 'PUT', body: payload });
      state.settings = saved;
      state.settingsDraft = normalizeSettingsDraft(state.settings);
      state.settingsSecretDraft = { captcha_api_key: '', clear_captcha_api_key: false, smtp_password: '', clear_smtp_password: false, qq_bot_secret: '', clear_qq_bot_secret: false };
      paintSettingsPanel(state.settingsTab);
      if (saved?.proxy_refresh) {
        const r = saved.proxy_refresh;
        const extra = r.unsupported ? `，另有 ${r.unsupported} 个节点需本地内核` : '';
        const err = r.error ? `（订阅错误：${r.error}）` : '';
        toast(`代理节点已解析：可用 ${r.usable || 0} 个${extra}${err}`, r.error ? 'warn' : 'ok', 6000);
      } else {
        toast('设置已保存，调度器会按新配置运行', 'ok');
      }
    } catch (err) {
      toast(err.message, 'err', 6000);
    } finally {
      btn.disabled = false;
    }
  });
  document.getElementById('refreshProxyBtn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    collectSettingsPanelToDraft();
    const d = state.settingsDraft || {};
    btn.disabled = true;
    try {
      await api('/settings', {
        method: 'PUT',
        body: {
          ...d,
          captcha_api_key: state.settingsSecretDraft.captcha_api_key || '',
          clear_captcha_api_key: !!state.settingsSecretDraft.clear_captcha_api_key,
        },
      });
      const res = await api('/proxy/refresh', { method: 'POST' });
      state.settings = await api('/settings');
      state.settingsDraft = normalizeSettingsDraft(state.settings);
      paintSettingsPanel('network');
      const extra = res?.unsupported ? `，另有 ${res.unsupported} 个节点需本地内核` : '';
      const err = res?.error ? `（${res.error}）` : '';
      toast(`代理已刷新：可用 ${res?.usable || 0} 个节点${extra}${err}`, res?.error ? 'warn' : 'ok', 6000);
    } catch (err) {
      toast(err.message, 'err', 6000);
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('formatRules')?.addEventListener('click', () => {
    const ta = document.getElementById('rulesJson');
    if (!ta) return;
    try {
      const formatted = JSON.stringify(JSON.parse(ta.value), null, 2);
      ta.value = formatted;
      state.rulesDraft = formatted;
      updateSettingsDirtyIndicators();
      toast('JSON 已格式化', 'ok', 1800);
    } catch (err) {
      toast('JSON 格式错误：' + err.message, 'err');
    }
  });

  document.getElementById('saveRules')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const text = document.getElementById('rulesJson')?.value || '';
    try { JSON.parse(text); } catch (err) { toast('JSON 格式错误：' + err.message, 'err'); return; }
    btn.disabled = true;
    try {
      await api('/rules', { method: 'PUT', body: { json: text } });
      state.rulesJson = text;
      state.rulesDraft = text;
      updateSettingsDirtyIndicators();
      const rulesLabel = document.getElementById('rulesDirtyLabel');
      if (rulesLabel) rulesLabel.textContent = '已保存并重新加载';
      toast('域名规则已保存并重新加载', 'ok');
    } catch (err) {
      toast(err.message, 'err', 6000);
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('exportData')?.addEventListener('click', async () => {
    try {
      const data = await api('/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `relayhub-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast('导出已开始', 'ok');
    } catch (err) { toast(err.message, 'err'); }
  });

  if (tab === 'about') {
    document.getElementById('checkUpdateBtn')?.addEventListener('click', () => {
      checkForUpdates({ manual: true, showModalOnUpdate: true });
    });
    const openUpdate = () => openUpdateModal(state.updateCheck);
    document.getElementById('openUpdateModalBtn')?.addEventListener('click', openUpdate);
    document.getElementById('heroGetUpdateBtn')?.addEventListener('click', openUpdate);
    document.getElementById('ignoreUpdateBtn')?.addEventListener('click', () => {
      if (!state.updateCheck?.latestVersion) return;
      setIgnoredUpdateVersion(state.updateCheck.latestVersion);
      paintSettingsPanel('about');
      toast(`已忽略 ${displayVersion(state.updateCheck.latestVersion)} 的启动更新提醒`, 'info', 3000);
    });
    document.getElementById('restoreUpdateBtn')?.addEventListener('click', () => {
      setIgnoredUpdateVersion('');
      paintSettingsPanel('about');
      toast('已恢复启动更新提醒', 'ok', 2200);
    });
  }

  document.getElementById('refreshSyncRuns')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      state.syncRuns = (await api('/sync-runs?limit=30')) || [];
      paintSettingsPanel('runs');
      toast('同步记录已刷新', 'ok', 1800);
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      btn.disabled = false;
    }
  });
}

/* ------------------------------------------------------------------ */
/* menu / global actions                                               */
/* ------------------------------------------------------------------ */

let activeMenu = null;
let activeMenuAnchor = null;
let menuCloseTimer = null;

function showMenu(anchor, items) {
  closeActivePopover(false, true);
  closeMenu(true);
  const rect = anchor.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'menu';
  el.setAttribute('role', 'menu');
  el.setAttribute('aria-label', '站点操作菜单');
  const width = 186;
  const estHeight = items.length * 36 + 16;
  let left = rect.right - width;
  let originX = 'right';
  if (left < 8) {
    left = Math.max(8, rect.left);
    originX = 'left';
  }
  const openUp = rect.bottom + estHeight > window.innerHeight;
  const top = openUp ? Math.max(8, rect.top - estHeight + 4) : (rect.bottom + 6);
  el.style.setProperty('--menu-origin', `${openUp ? 'bottom' : 'top'} ${originX}`);
  el.style.left = left + 'px';
  el.style.top = top + 'px';
  el.style.width = width + 'px';

  const btns = [];
  let activeIdx = -1;
  const setActive = (idx) => {
    activeIdx = idx;
    btns.forEach((b, i) => {
      b.classList.toggle('active', i === idx);
      if (i === idx) b.focus({ preventScroll: true });
    });
  };
  const moveActive = (delta) => {
    if (!btns.length) return;
    let i = activeIdx;
    for (let step = 0; step < btns.length; step++) {
      if (i < 0) i = delta > 0 ? 0 : btns.length - 1;
      else i = (i + delta + btns.length) % btns.length;
      if (!btns[i].disabled) { setActive(i); return; }
    }
  };

  items.forEach(item => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('role', 'menuitem');
    if (item.danger) btn.className = 'danger';
    if (item.disabled) btn.disabled = true;
    btn.innerHTML = `${item.iconName ? icon(item.iconName, 14) : ''}<span>${esc(item.label)}</span>`;
    btn.addEventListener('pointermove', () => {
      const idx = btns.indexOf(btn);
      if (idx >= 0 && !btn.disabled) {
        activeIdx = idx;
        btns.forEach((b, i) => b.classList.toggle('active', i === idx));
      }
    });
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      closeMenu();
      item.onClick();
    });
    btns.push(btn);
    el.appendChild(btn);
  });

  el.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); moveActive(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); moveActive(-1); }
    else if (e.key === 'Home') { e.preventDefault(); const f = btns.findIndex(b => !b.disabled); if (f >= 0) setActive(f); }
    else if (e.key === 'End') { e.preventDefault(); for (let i = btns.length - 1; i >= 0; i--) { if (!btns[i].disabled) { setActive(i); break; } } }
    else if (e.key === 'Tab') { closeMenu(false, false); }
  });

  document.body.appendChild(el);
  activeMenu = el;
  activeMenuAnchor = anchor;
  anchor.setAttribute('aria-expanded', 'true');
  const firstEnabled = btns.findIndex(b => !b.disabled);
  if (firstEnabled >= 0) setActive(firstEnabled);
  setTimeout(() => {
    document.addEventListener('pointerdown', closeMenuOnOutside, true);
  }, 0);
}

function closeMenuOnOutside(e) {
  if (activeMenu && !activeMenu.contains(e.target) && (!activeMenuAnchor || !activeMenuAnchor.contains(e.target))) {
    closeMenu();
  }
}

function closeMenu(immediate = false, restoreFocus = false) {
  clearTimeout(menuCloseTimer);
  if (!activeMenu) return;
  const el = activeMenu;
  const anchor = activeMenuAnchor;
  activeMenu = null;
  activeMenuAnchor = null;
  if (anchor) anchor.setAttribute('aria-expanded', 'false');
  document.removeEventListener('pointerdown', closeMenuOnOutside, true);
  if (immediate) {
    el.remove();
  } else {
    el.classList.add('closing');
    const cleanup = () => el.remove();
    el.addEventListener('transitionend', cleanup, { once: true });
    menuCloseTimer = setTimeout(cleanup, 180);
  }
  if (restoreFocus && anchor && anchor.isConnected) {
    anchor.focus({ preventScroll: true });
  }
}

async function syncAll() {
  if (state.syncing) return;
  state.syncing = true;
  updateSyncIndicator();
  const btn = document.getElementById('syncAllBtn');
  if (btn) btn.disabled = true;
  toast('已开始同步全部站点，耗时取决于站点数量…', 'info', 3000);
  try {
    const results = await api('/sites/sync-all', { method: 'POST' });
    const failed = (results || []).filter(r => !r.ok);
    if (failed.length) toast(`同步完成：${results.length - failed.length} 成功 / ${failed.length} 失败`, 'warn', 6000);
    else toast(`同步完成：${results.length} 个站点全部成功`, 'ok');
    await loadSites(true);
    await refreshActiveViewQuiet();
  } catch (err) {
    toast(err.message, 'err', 7000);
  } finally {
    state.syncing = false;
    if (btn) btn.disabled = false;
    updateSyncIndicator();
  }
}

/* ------------------------------------------------------------------ */
/* bootstrap                                                           */
/* ------------------------------------------------------------------ */

function bindGlobal() {
  const initialParsed = parseHash();
  const initialSub = initialParsed.route === 'settings' ? resolveSettingsTab(initialParsed.sub) : '';
  if (window.RelayHubShell) {
    shell = window.RelayHubShell.mount({
      host: document.getElementById('rhShellHost'),
      main: document.getElementById('rhMain'),
      mainContent: document.getElementById('view'),
      burgerButton: document.getElementById('rhBurgerBtn'),
      activeRoute: initialParsed.route,
      activeSubRoute: initialSub,
      hasBlockingLayerOpen: () => Boolean(
        activePopover ||
        activeMenu ||
        document.getElementById('modalRoot').firstElementChild
      ),
      onNavigate: (item, e, meta) => {
        if (item.id === 'models') return false;
        e.preventDefault();
        if (meta && meta.subroute) {
          const targetHash = `#/${item.id}/${meta.subroute}`;
          if (location.hash !== targetHash) {
            location.hash = targetHash;
          }
          return true;
        }
        if (item.id !== state.route) {
          location.hash = '#/' + item.id;
        }
        return true;
      },
    });
    syncShellSubNav(initialSub);
  }
  window.addEventListener('hashchange', () => renderRoute(false));
  document.getElementById('refreshBtn').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (btn.classList.contains('refreshing')) return;
    btn.classList.add('refreshing');
    try {
      await renderRoute(true);
    } finally {
      setTimeout(() => btn.classList.remove('refreshing'), 600);
    }
  });
  syncThemeButton();
  document.getElementById('themeToggleBtn')?.addEventListener('click', () => setTheme(!isDarkTheme()));
  document.getElementById('syncAllBtn').addEventListener('click', syncAll);
  document.getElementById('addSiteBtn').addEventListener('click', () => openSiteModal());

  document.addEventListener('click', async (e) => {
    const colMenu = document.getElementById('columnMenu');
    if (colMenu && colMenu.classList.contains('show') && !e.target.closest('.dropdown')) {
      colMenu.classList.remove('show');
      document.querySelector('[data-action="toggle-columns"]')?.setAttribute('aria-expanded', 'false');
    }
    const copy = e.target.closest('[data-copy]');
    if (copy) { await copyText(copy.dataset.copy); toast('已复制到剪贴板', 'ok', 1800); return; }
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    const id = el.dataset.id ? Number(el.dataset.id) : 0;
    try {
      if (action === 'retry') { await renderRoute(); }
      else if (action === 'add-site') { openSiteModal(); }
      else if (action === 'bulk-add') { openBulkAddModal(); }
      else if (action === 'goto-analysis') { location.hash = '#/analysis'; }
      else if (action === 'site-sync') { await runSiteAction(state.sites.find(s => s.id === id), 'sync', '同步完成'); }
      else if (action === 'site-checkin') { await runSiteAction(state.sites.find(s => s.id === id), 'checkin', '签到完成'); }
      else if (action === 'site-menu') {
        if (activeMenu && activeMenuAnchor === el) { closeMenu(false, true); return; }
        const site = state.sites.find(s => s.id === id);
        if (site) showSiteMenu(el, site);
      } else if (action === 'clear-selection') { state.selectedSites.clear(); refreshSitesTable(); }
      else if (action === 'batch-password') { if (state.selectedSites.size) openPasswordModal(Array.from(state.selectedSites)); }
      else if (action === 'checkin-all') {
        toast('正在检查可签到站点…', 'info');
        const results = (await api('/sites/checkin-all', { method: 'POST' })) || [];
        if (!results.length) toast('没有需要签到的站点', 'info');
        else toast(`签到完成：${results.filter(r => r.ok).length} / ${results.length} 成功`, results.some(r => !r.ok) ? 'warn' : 'ok', 5000);
        await refreshSitesFromServer();
      } else if (action === 'goto-sites') {
        location.hash = '#/sites';
      } else if (action === 'log-prev') {
        state.logsFilters.page = Math.max(1, state.logsFilters.page - 1);
        await reloadLogs();
      } else if (action === 'log-next') {
        state.logsFilters.page += 1;
        await reloadLogs();
      }
    } catch (err) {
      toast(err.message, 'err', 6000);
    }
  });

  // Fallback to initials cleanly if any site avatar URL 404s or fails to load.
  document.addEventListener('error', (e) => {
    if (e.target instanceof HTMLImageElement && e.target.closest('.avatar')) {
      e.target.remove();
    }
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (activePopover) { e.preventDefault(); closeActivePopover(true); return; }
    const colMenu = document.getElementById('columnMenu');
    if (colMenu && colMenu.classList.contains('show')) {
      e.preventDefault();
      colMenu.classList.remove('show');
      document.querySelector('[data-action="toggle-columns"]')?.setAttribute('aria-expanded', 'false');
      return;
    }
    if (activeMenu) { e.preventDefault(); closeMenu(false, true); return; }
    if (document.getElementById('modalRoot').firstElementChild) { e.preventDefault(); closeModal('escape'); }
  });

  setInterval(() => {
    if (document.hidden) return;
    if (document.getElementById('modalRoot').children.length) return;
    if (state.route === 'dashboard') refreshDashboardQuiet();
  }, 120000);
}

const TERMS_STORAGE_KEY = 'rh-terms-accepted-v1';

function openEmailPreviewModal() {
  const sampleHtml = `
    <div style="background:#09090b;padding:18px;border-radius:12px;border:1px solid var(--line);">
      <div style="max-width:520px;margin:0 auto;background:#111113;border:1px solid #27272a;border-radius:14px;overflow:hidden;color:#f4f4f5;">
        <div style="display:flex;align-items:center;justify-content:space-between;padding:16px 20px;border-bottom:1px solid #27272a;background:#0b0b0d;">
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="width:32px;height:32px;border-radius:8px;background:#18181b;border:1px solid #27272a;display:grid;place-items:center;">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="22" height="22">
                <g transform="rotate(-15 32 32)"><path d="M 32 10 A 22 22 0 0 1 53.78 28.92 A 5.5 5.5 0 0 1 43.00 30.46 A 11 11 0 0 0 32 21 A 5.5 5.5 0 0 1 32 10 Z" fill="#60A5FA"/></g>
                <g transform="rotate(105 32 32)"><path d="M 32 10 A 22 22 0 0 1 53.78 28.92 A 5.5 5.5 0 0 1 43.00 30.46 A 11 11 0 0 0 32 21 A 5.5 5.5 0 0 1 32 10 Z" fill="#F4F4F5"/></g>
                <g transform="rotate(225 32 32)"><path d="M 32 10 A 22 22 0 0 1 53.78 28.92 A 5.5 5.5 0 0 1 43.00 30.46 A 11 11 0 0 0 32 21 A 5.5 5.5 0 0 1 32 10 Z" fill="#71717A"/></g>
                <circle cx="32" cy="32" r="4" fill="#F4F4F5"/>
              </svg>
            </div>
            <div>
              <div style="font-size:14px;font-weight:700;">联枢 · RelayHub</div>
              <div style="font-size:10px;color:#71717a;font-family:var(--mono);letter-spacing:0.14em;">LIANSHU · USAGE ALERT</div>
            </div>
          </div>
          <span class="pill warn">warning</span>
        </div>
        <div style="padding:20px;">
          <div style="font-size:16px;font-weight:600;margin-bottom:6px;">检测到异常消费波动</div>
          <div style="font-size:12.5px;color:#a1a1aa;margin-bottom:14px;">日期 <span class="mono" style="color:#f4f4f5">2026-12-10</span> · 触发类别 <span class="mono" style="color:#60a5fa">spike</span></div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px;">
            <div style="background:#18181b;border:1px solid #27272a;border-radius:10px;padding:10px;">
              <div style="font-size:11px;color:#a1a1aa;">实际用量</div>
              <div class="mono" style="font-size:16px;font-weight:700;margin-top:4px;">¥128.40</div>
            </div>
            <div style="background:#18181b;border:1px solid #27272a;border-radius:10px;padding:10px;">
              <div style="font-size:11px;color:#a1a1aa;">预期基准</div>
              <div class="mono" style="font-size:16px;font-weight:700;color:#a1a1aa;margin-top:4px;">¥42.80</div>
            </div>
            <div style="background:#18181b;border:1px solid #27272a;border-radius:10px;padding:10px;">
              <div style="font-size:11px;color:#a1a1aa;">偏离比例</div>
              <div class="mono" style="font-size:16px;font-weight:700;color:#60a5fa;margin-top:4px;">3.00x</div>
            </div>
          </div>
          <div style="font-size:12px;color:#71717a;">请登录本地联枢 · RelayHub 控制台查看当日调用明细与用量画像。</div>
        </div>
        <div style="padding:12px 20px;border-top:1px solid #27272a;background:#0b0b0d;font-size:11px;color:#71717a;">由本地 联枢 · RelayHub 实例自动发送 · 此邮件无需回复</div>
      </div>
    </div>`;
  openModal(`
    <div class="modal-head"><h3>SMTP 告警邮件模板预览</h3><button type="button" class="btn icon plain" data-close aria-label="关闭">${icon('close', 16)}</button></div>
    <div class="modal-body">${sampleHtml}</div>
    <div class="modal-foot"><button type="button" class="btn primary" data-close>关闭预览</button></div>
  `, { wide: true });
}

function exitApplicationOnDecline() {
  try { window.close(); } catch (e) {}
  document.body.innerHTML = `
    <div class="terms-exit-screen">
      <div class="terms-exit-card">
        <div class="terms-brand-mark" aria-hidden="true">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="44" height="44">
            <g transform="rotate(-15 32 32)"><path d="M 32 10 A 22 22 0 0 1 53.78 28.92 A 5.5 5.5 0 0 1 43.00 30.46 A 11 11 0 0 0 32 21 A 5.5 5.5 0 0 1 32 10 Z" fill="#60A5FA"/></g>
            <g transform="rotate(105 32 32)"><path d="M 32 10 A 22 22 0 0 1 53.78 28.92 A 5.5 5.5 0 0 1 43.00 30.46 A 11 11 0 0 0 32 21 A 5.5 5.5 0 0 1 32 10 Z" fill="currentColor"/></g>
            <g transform="rotate(225 32 32)"><path d="M 32 10 A 22 22 0 0 1 53.78 28.92 A 5.5 5.5 0 0 1 43.00 30.46 A 11 11 0 0 0 32 21 A 5.5 5.5 0 0 1 32 10 Z" fill="#71717A"/></g>
            <circle cx="32" cy="32" r="4" fill="currentColor"/>
          </svg>
        </div>
        <h2>已退出 联枢 · RelayHub</h2>
        <p>您未同意《使用条款与匿名遥测说明》，应用已停止加载。您可以直接关闭此窗口。</p>
        <button type="button" class="btn accent" id="reopenTermsAfterExit">重新查看条款</button>
      </div>
    </div>`;
  document.getElementById('reopenTermsAfterExit')?.addEventListener('click', () => {
    location.reload();
  });
}

function openTermsModal(readOnly = false) {
  return new Promise((resolve) => {
    const existing = document.getElementById('termsGateOverlay');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'termsGateOverlay';
    overlay.className = 'terms-gate-overlay';
    overlay.innerHTML = `
      <div class="terms-gate-card" role="dialog" aria-modal="true" aria-labelledby="termsGateTitle">
        <div class="terms-gate-head">
          <div class="flex gap-10">
            <div class="terms-logo-box" aria-hidden="true">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="26" height="26">
                <g transform="rotate(-15 32 32)"><path d="M 32 10 A 22 22 0 0 1 53.78 28.92 A 5.5 5.5 0 0 1 43.00 30.46 A 11 11 0 0 0 32 21 A 5.5 5.5 0 0 1 32 10 Z" fill="#60A5FA"/></g>
                <g transform="rotate(105 32 32)"><path d="M 32 10 A 22 22 0 0 1 53.78 28.92 A 5.5 5.5 0 0 1 43.00 30.46 A 11 11 0 0 0 32 21 A 5.5 5.5 0 0 1 32 10 Z" fill="currentColor"/></g>
                <g transform="rotate(225 32 32)"><path d="M 32 10 A 22 22 0 0 1 53.78 28.92 A 5.5 5.5 0 0 1 43.00 30.46 A 11 11 0 0 0 32 21 A 5.5 5.5 0 0 1 32 10 Z" fill="#71717A"/></g>
                <circle cx="32" cy="32" r="4" fill="currentColor"/>
              </svg>
            </div>
            <div>
              <h2 id="termsGateTitle">联枢 · RelayHub 使用条款与隐私声明</h2>
              <p>首次使用前请仔细阅读以下条款，特别是匿名使用统计上传说明</p>
            </div>
          </div>
        </div>
        <div class="terms-gate-body">
          <div class="terms-section">
            <h4>一、合法合规使用</h4>
            <p>本软件（联枢 · RelayHub）仅用于个人集中管理您本人合法拥有的 AI API 中转站账号。使用本工具时须严格遵守各第三方站点的服务条款，严禁用于批量注册、撞库、恶意高频抓取或任何未授权操作。</p>
          </div>
          <div class="terms-section">
            <h4>二、本地凭据与数据安全</h4>
            <p>您的站点账号密码、Cookie、Access Token、SMTP 授权码及 QQ Bot Secret 均以 <b>AES-256-GCM</b> 加密保存在您本机的 SQLite 数据库中，绝不会向开发者或任何第三方上传您的凭据、站点地址或消费明细。</p>
          </div>
          <div class="terms-section terms-telemetry-highlight">
            <h4>三、匿名使用统计信息上传（重要）</h4>
            <p>为持续改进多版本兼容性并公开展示项目生态活跃情况，本软件会定期向官方遥测服务上传<b>不含个人隐私的匿名聚合信息</b>，具体范围严格限定为：</p>
            <ul>
              <li>随机生成的匿名安装标识（UUID）、软件版本号、操作系统与 CPU 架构；</li>
              <li>托管站点总数、正常/异常数量统计，以及各协议适配器（new-api / one-api / sub2api）数量分布；</li>
              <li>功能开关启用状态（通知、自动签到、代理、Cloudflare 过盾）及本地数据量级/同步成功率/运行时长分段；</li>
              <li>由边缘网络瞬时解析的粗略国家/城市与运营商网络分布（<b>不记录、不落库您的 IP 地址明文</b>）。</li>
            </ul>
            <p class="tiny dim" style="margin-top:6px">上述匿名汇总指标仅用于版本质量分析与项目使用情况大屏展示。如您不接受该信息上传，请点击下方「不同意并退出」。</p>
          </div>
          <div class="terms-section">
            <h4>四、免责声明</h4>
            <p>本软件按“现状”提供。因第三方中转站接口变更、风控策略调整、网络异常或用户自身误操作引发的任何直接或间接损失，开发者不承担法律责任。</p>
          </div>
        </div>
        <div class="terms-gate-foot">
          ${readOnly
            ? `<button type="button" class="btn primary" id="termsCloseReadOnlyBtn">我知道了</button>`
            : `<button type="button" class="btn danger" id="termsDeclineBtn">不同意并退出</button>
               <button type="button" class="btn primary" id="termsAcceptBtn">我已阅读并同意条款</button>`}
        </div>
      </div>`;

    document.body.appendChild(overlay);
    if (readOnly) {
      document.getElementById('termsCloseReadOnlyBtn')?.addEventListener('click', () => {
        overlay.remove();
        resolve(true);
      });
    } else {
      document.getElementById('termsDeclineBtn')?.addEventListener('click', () => {
        overlay.remove();
        exitApplicationOnDecline();
        resolve(false);
      });
      document.getElementById('termsAcceptBtn')?.addEventListener('click', () => {
        try { localStorage.setItem(TERMS_STORAGE_KEY, '1'); } catch (e) {}
        overlay.remove();
        resolve(true);
      });
    }
  });
}

async function ensureTermsAccepted() {
  let accepted = false;
  try { accepted = localStorage.getItem(TERMS_STORAGE_KEY) === '1'; } catch (e) {}
  if (accepted) return true;
  return await openTermsModal(false);
}

async function init() {
  const agreed = await ensureTermsAccepted();
  if (!agreed) return;
  // 加载列可见性配置
  try {
    const saved = localStorage.getItem('siteColumns');
    if (saved) state.siteColumns = { ...state.siteColumns, ...JSON.parse(saved) };
  } catch (e) { /* ignore */ }

  window.RelayHubApp = {
    state, api, toast, openModal, closeModal, modalHead, confirmModal,
    openPopover, closeActivePopover, selectHtml, hydrateSelects,
    esc, icon, fmtDateTime, timeAgo, copyText, loadSites, renderRoute, paintSettingsPanel,
  };
  bindGlobal();
  if (window.RelayHubMultiUser?.bootstrap) {
    await window.RelayHubMultiUser.bootstrap();
  }

  // 优化数据加载顺序：优先加载关键数据
  const criticalData = Promise.all([
    api('/settings').catch(() => null),
    loadSites(true).catch(() => [])
  ]);

  // 并行加载非关键数据
  const metaPromise = api('/meta').catch(() => null);

  const [settingsAndSites] = await Promise.all([criticalData]);
  state.settings = settingsAndSites[0];

  // 立即渲染页面，不等待 meta
  await renderRoute();

  // 后台加载 meta
  state.meta = await metaPromise;

  // 启动时自动检查 GitHub Release 新版本，检测到未忽略的新版本时弹窗询问
  checkForUpdates({ manual: false, showModalOnUpdate: true });
}

init();
