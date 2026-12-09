;(function (global) {
  'use strict';

  var CACHE_KEY = 'rh-shell-site-summary-v1';
  var SIDEBAR_COLLAPSED_KEY = 'rh-shell-sidebar-collapsed-v1';
  var DESKTOP_MQ = '(min-width: 981px)';
  var SWIPE_THRESHOLD_PX = 72;
  var SWIPE_VELOCITY_THRESHOLD = 0.11;

  var NAV_ITEMS = [
    {
      id: 'dashboard',
      label: '仪表盘',
      href: '/#/dashboard',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/></svg>',
    },
    {
      id: 'sites',
      label: '账号列表',
      href: '/#/sites',
      hasCount: true,
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10"/><circle cx="19" cy="17" r="2.5"/></svg>',
    },
    {
      id: 'models',
      label: '模型广场',
      href: '/plaza/',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/></svg>',
    },
    {
      id: 'logs',
      label: '调用记录',
      href: '/#/logs',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h14v16H5z"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
    },
    {
      id: 'analysis',
      label: '用量画像',
      href: '/#/analysis',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19V5M4 19h16"/><path d="M7 15l3-4 3 2 4-6"/><circle cx="17" cy="7" r="1.4"/></svg>',
    },
    {
      id: 'settings',
      label: '设置',
      href: '/#/settings',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 00.34 1.88l.06.06a2 2 0 11-2.83 2.83l-.06-.06A1.7 1.7 0 0015 19.4a1.7 1.7 0 00-1 1.55V21a2 2 0 11-4 0v-.09A1.7 1.7 0 009 19.4a1.7 1.7 0 00-1.88.34l-.06.06a2 2 0 11-2.83-2.83l.06-.06A1.7 1.7 0 004.6 15a1.7 1.7 0 00-1.55-1H3a2 2 0 110-4h.09A1.7 1.7 0 004.6 9a1.7 1.7 0 00-.34-1.88l-.06-.06a2 2 0 112.83-2.83l.06.06A1.7 1.7 0 009 4.6a1.7 1.7 0 001-1.55V3a2 2 0 114 0v.09a1.7 1.7 0 001 1.55 1.7 1.7 0 001.88-.34l.06-.06a2 2 0 112.83 2.83l-.06.06A1.7 1.7 0 0019.4 9a1.7 1.7 0 001.55 1H21a2 2 0 110 4h-.09a1.7 1.7 0 00-1.51 1z"/></svg>',
    },
  ];

  var SIDEBAR_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg>';

  var CLOSE_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  function readCollapsedPref() {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
    } catch (e) {
      return false;
    }
  }

  function writeCollapsedPref(collapsed) {
    try {
      if (collapsed) {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, '1');
      } else {
        localStorage.removeItem(SIDEBAR_COLLAPSED_KEY);
      }
    } catch (e) {
      // Ignore storage quota or restricted context errors.
    }
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function fmtDateTime(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    var hh = String(d.getHours()).padStart(2, '0');
    var mm = String(d.getMinutes()).padStart(2, '0');
    return fmtDate(iso) + ' ' + hh + ':' + mm;
  }

  function timeAgo(iso) {
    if (!iso) return '从未';
    var t = new Date(iso).getTime();
    if (!Number.isFinite(t) || t <= 0) return '从未';
    var diff = Date.now() - t;
    if (diff < 0) return fmtDateTime(iso);
    var min = Math.floor(diff / 60000);
    if (min < 1) return '刚刚';
    if (min < 60) return min + ' 分钟前';
    var h = Math.floor(min / 60);
    if (h < 24) return h + ' 小时前';
    var days = Math.floor(h / 24);
    if (days >= 7) return fmtDate(iso);
    return days + ' 天前';
  }

  function readCachedSummary() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      return {
        loaded: true,
        siteCount: Number(parsed.siteCount) || 0,
        errorSites: Number(parsed.errorSites) || 0,
        latestSyncAt: parsed.latestSyncAt ? String(parsed.latestSyncAt) : null,
      };
    } catch (e) {
      return null;
    }
  }

  function writeCachedSummary(summary) {
    if (!summary || !summary.loaded) return;
    try {
      localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({
          siteCount: Number(summary.siteCount) || 0,
          errorSites: Number(summary.errorSites) || 0,
          latestSyncAt: summary.latestSyncAt || null,
          cachedAt: Date.now(),
        })
      );
    } catch (e) {
      // Ignore storage quota or restricted context errors.
    }
  }

  function deriveSiteSummary(sites, opts) {
    var list = Array.isArray(sites) ? sites : [];
    var options = opts || {};
    var errorSites = 0;
    var latestSyncAt = null;
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!s) continue;
      if (s.status === 'error') errorSites++;
      if (s.last_sync_at && (!latestSyncAt || s.last_sync_at > latestSyncAt)) {
        latestSyncAt = s.last_sync_at;
      }
    }
    return {
      loaded: true,
      siteCount:
        typeof options.totalCount === 'number'
          ? options.totalCount
          : list.length,
      errorSites: errorSites,
      latestSyncAt: latestSyncAt,
      syncing: Boolean(options.syncing),
      loginTasks: Number(options.loginTasks) || 0,
      otherTasks: Number(options.otherTasks) || 0,
    };
  }

  function rubberband(offset, dimension, constant) {
    var c = constant == null ? 0.55 : constant;
    return (offset * dimension * c) / (dimension + c * Math.abs(offset));
  }

  function prefersReducedMotion() {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function getFocusableElements(container) {
    if (!container) return [];
    var nodes = container.querySelectorAll(
      'a[href], button:not([disabled]), input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    var out = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.offsetParent !== null || el === document.activeElement) {
        out.push(el);
      }
    }
    return out;
  }

  function mount(options) {
    var opts = options || {};
    var host = opts.host;
    if (!host) {
      throw new Error('RelayHubShell.mount requires a host element');
    }

    var mainEl = opts.main || null;
    var mainContentEl = opts.mainContent || null;
    var burgerBtn = opts.burgerButton || null;
    var activeRoute = opts.activeRoute || 'dashboard';
    var activeSubRoute = opts.activeSubRoute || '';
    var subNavSignature = {};
    var destroyed = false;
    var desktopCollapsed = readCollapsedPref();
    var drawerState = 'closed'; // 'closed' | 'entering' | 'open' | 'closing'
    var closeTimer = 0;
    var restoreFocusEl = null;
    var backdropPointerDown = false;
    var gesture = null;
    var pollTimer = 0;
    var fetchInFlight = false;

    var navHtml = NAV_ITEMS.map(function (item) {
      var isActive = item.id === activeRoute;
      return (
        '<a class="rh-nav-item' +
        (isActive ? ' active' : '') +
        '" href="' +
        item.href +
        '" data-route="' +
        item.id +
        '"' +
        (isActive ? ' aria-current="page"' : '') +
        '>' +
        item.icon +
        '<span>' +
        item.label +
        '</span>' +
        (item.hasCount
          ? '<span class="rh-nav-count" data-nav-count="' +
            item.id +
            '"></span>'
          : '') +
        '</a>' +
        '<div class="rh-subnav" data-subnav-for="' +
        item.id +
        '" hidden></div>'
      );
    }).join('');

    var skipTargetId =
      (mainContentEl && mainContentEl.id) || (mainEl && mainEl.id) || '';

    host.innerHTML =
      (skipTargetId
        ? '<a class="rh-skip-link" href="#' +
          skipTargetId +
          '">跳到主要内容</a>'
        : '') +
      '<div class="rh-drawer-backdrop" data-drawer-state="closed" aria-hidden="true"></div>' +
      '<aside class="rh-sidebar" id="rhSidebar" data-drawer-state="closed" aria-label="侧边栏导航">' +
      '<div class="rh-brand">' +
      '<a class="rh-brand-link" href="/#/dashboard" data-route="dashboard" data-brand-link="true">' +
      '<div class="rh-brand-mark" aria-hidden="true">' +
      '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">' +
      '<g class="rh-brand-rotor">' +
      '<g transform="rotate(-15 32 32)"><path class="ls-fill-accent" d="M 32 10 A 22 22 0 0 1 53.78 28.92 A 5.5 5.5 0 0 1 43.00 30.46 A 11 11 0 0 0 32 21 A 5.5 5.5 0 0 1 32 10 Z"/></g>' +
      '<g transform="rotate(105 32 32)"><path class="ls-fill-primary" d="M 32 10 A 22 22 0 0 1 53.78 28.92 A 5.5 5.5 0 0 1 43.00 30.46 A 11 11 0 0 0 32 21 A 5.5 5.5 0 0 1 32 10 Z"/></g>' +
      '<g transform="rotate(225 32 32)"><path class="ls-fill-muted" d="M 32 10 A 22 22 0 0 1 53.78 28.92 A 5.5 5.5 0 0 1 43.00 30.46 A 11 11 0 0 0 32 21 A 5.5 5.5 0 0 1 32 10 Z"/></g>' +
      '</g>' +
      '<circle class="ls-fill-primary" cx="32" cy="32" r="4"/>' +
      '</svg>' +
      '</div>' +
      '<div class="rh-brand-name">联枢<span>LIANSHU</span></div>' +
      '</a>' +
      '<button type="button" class="rh-drawer-close" aria-label="关闭导航菜单">' +
      CLOSE_ICON +
      '</button>' +
      '</div>' +
      '<nav class="rh-nav" id="rhNav" aria-label="主导航">' +
      navHtml +
      '</nav>' +
      '<div class="rh-sidebar-foot">' +
      '<div class="rh-sync-card">' +
      '<div class="rh-sync-head">' +
      '<span class="rh-sync-dot" id="rhSyncDot" aria-hidden="true"></span>' +
      '<span class="rh-sync-label" id="rhSyncLabel">等待同步</span>' +
      '</div>' +
      '<div class="rh-sync-time" id="rhSyncTime">每 5 分钟自动刷新</div>' +
      '</div>' +
      '</div>' +
      '</aside>';

    var skipLink = host.querySelector('.rh-skip-link');
    var backdrop = host.querySelector('.rh-drawer-backdrop');
    var aside = host.querySelector('.rh-sidebar');
    var brandLink = host.querySelector('[data-brand-link="true"]');
    var closeBtn = host.querySelector('.rh-drawer-close');
    var navEl = host.querySelector('#rhNav');
    var siteCountEl = host.querySelector('[data-nav-count="sites"]');
    var syncDotEl = host.querySelector('#rhSyncDot');
    var syncLabelEl = host.querySelector('#rhSyncLabel');
    var syncTimeEl = host.querySelector('#rhSyncTime');

    if (burgerBtn) {
      if (!burgerBtn.querySelector('svg')) {
        burgerBtn.innerHTML = SIDEBAR_ICON;
      }
      burgerBtn.setAttribute('aria-controls', 'rhSidebar');
      burgerBtn.setAttribute('aria-expanded', 'false');
      burgerBtn.setAttribute('aria-label', '切换侧边栏');
    }

    var desktopMql =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia(DESKTOP_MQ)
        : null;

    function isDesktop() {
      return desktopMql ? desktopMql.matches : window.innerWidth > 980;
    }

    function clearInlineTransitionAndTransform() {
      aside.style.transform = '';
      aside.style.transition = '';
      backdrop.style.opacity = '';
      backdrop.style.transition = '';
      delete aside.dataset.dragging;
      delete backdrop.dataset.dragging;
    }

    function setDrawerDataState(state) {
      aside.setAttribute('data-drawer-state', state);
      backdrop.setAttribute('data-drawer-state', state);
    }

    function syncAriaAndInert() {
      var desktop = isDesktop();
      if (desktop) {
        aside.removeAttribute('role');
        aside.removeAttribute('aria-modal');
        aside.removeAttribute('tabindex');
        if (desktopCollapsed) {
          aside.setAttribute('aria-hidden', 'true');
          aside.inert = true;
        } else {
          aside.removeAttribute('aria-hidden');
          aside.inert = false;
        }
        aside.setAttribute('aria-label', '侧边栏导航');
        if (mainEl) {
          mainEl.removeAttribute('aria-hidden');
          mainEl.inert = false;
        }
        document.documentElement.classList.remove('rh-drawer-open');
        document.documentElement.classList.toggle(
          'rh-sidebar-collapsed',
          desktopCollapsed
        );
        if (burgerBtn) {
          burgerBtn.setAttribute(
            'aria-expanded',
            desktopCollapsed ? 'false' : 'true'
          );
          var desktopLabel = desktopCollapsed ? '展开侧边栏' : '收起侧边栏';
          burgerBtn.setAttribute('aria-label', desktopLabel);
          burgerBtn.setAttribute('title', desktopLabel);
        }
        return;
      }

      document.documentElement.classList.remove('rh-sidebar-collapsed');

      if (drawerState === 'open') {
        aside.setAttribute('role', 'dialog');
        aside.setAttribute('aria-modal', 'true');
        aside.setAttribute('aria-label', '主导航菜单');
        aside.setAttribute('tabindex', '-1');
        aside.removeAttribute('aria-hidden');
        aside.inert = false;
        if (mainEl) {
          mainEl.setAttribute('aria-hidden', 'true');
          mainEl.inert = true;
        }
        document.documentElement.classList.add('rh-drawer-open');
        if (burgerBtn) {
          burgerBtn.setAttribute('aria-expanded', 'true');
          burgerBtn.setAttribute('aria-label', '关闭导航菜单');
          burgerBtn.setAttribute('title', '关闭导航菜单');
        }
      } else {
        aside.removeAttribute('role');
        aside.removeAttribute('aria-modal');
        aside.removeAttribute('tabindex');
        aside.setAttribute('aria-hidden', 'true');
        aside.inert = true;
        if (mainEl) {
          mainEl.removeAttribute('aria-hidden');
          mainEl.inert = false;
        }
        document.documentElement.classList.remove('rh-drawer-open');
        if (burgerBtn) {
          burgerBtn.setAttribute('aria-expanded', 'false');
          burgerBtn.setAttribute('aria-label', '打开导航菜单');
          burgerBtn.setAttribute('title', '打开导航菜单');
        }
      }
    }

    function openDrawer() {
      if (destroyed || isDesktop() || drawerState === 'open') return;
      window.clearTimeout(closeTimer);
      closeTimer = 0;
      gesture = null;
      clearInlineTransitionAndTransform();
      restoreFocusEl =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : burgerBtn;

      if (drawerState === 'closing') {
        drawerState = 'open';
        setDrawerDataState('open');
      } else {
        setDrawerDataState('entering');
        void aside.offsetWidth;
        drawerState = 'open';
        setDrawerDataState('open');
      }

      syncAriaAndInert();

      window.requestAnimationFrame(function () {
        if (destroyed || drawerState !== 'open' || isDesktop()) return;
        if (aside && typeof aside.focus === 'function') {
          aside.focus({ preventScroll: true });
        }
      });
    }

    function finalizeClose() {
      window.clearTimeout(closeTimer);
      closeTimer = 0;
      if (destroyed || drawerState !== 'closing') return;
      drawerState = 'closed';
      setDrawerDataState('closed');
      clearInlineTransitionAndTransform();
      syncAriaAndInert();
    }

    function closeDrawer(closeOpts) {
      if (destroyed) return;
      var cfg =
        typeof closeOpts === 'boolean'
          ? { restoreFocus: closeOpts }
          : closeOpts || {};
      var shouldRestoreFocus = cfg.restoreFocus !== false;
      var immediate = Boolean(cfg.immediate);
      var focusTarget = cfg.focusTarget || null;

      if (drawerState === 'closed') {
        syncAriaAndInert();
        return;
      }

      window.clearTimeout(closeTimer);
      closeTimer = 0;
      gesture = null;

      if (immediate || isDesktop()) {
        drawerState = 'closed';
        setDrawerDataState('closed');
        clearInlineTransitionAndTransform();
        syncAriaAndInert();
      } else {
        clearInlineTransitionAndTransform();
        drawerState = 'closing';
        setDrawerDataState('closing');
        syncAriaAndInert();
        closeTimer = window.setTimeout(
          finalizeClose,
          prefersReducedMotion() ? 200 : 250
        );
      }

      if (focusTarget && focusTarget.isConnected) {
        focusTarget.focus({ preventScroll: true });
      } else if (shouldRestoreFocus) {
        var target =
          burgerBtn && burgerBtn.isConnected && !isDesktop()
            ? burgerBtn
            : restoreFocusEl;
        if (
          target &&
          target.isConnected &&
          typeof target.focus === 'function'
        ) {
          target.focus({ preventScroll: true });
        }
      }
      restoreFocusEl = null;
    }

    function handleTransitionEnd(e) {
      if (e.target !== aside) return;
      if (e.propertyName !== 'transform' && e.propertyName !== 'opacity') {
        return;
      }
      if (drawerState === 'closing') {
        finalizeClose();
      }
    }

    function toggleDesktopSidebar() {
      if (destroyed || !isDesktop()) return;
      desktopCollapsed = !desktopCollapsed;
      writeCollapsedPref(desktopCollapsed);
      syncAriaAndInert();
    }

    function handleBurgerClick() {
      if (isDesktop()) {
        toggleDesktopSidebar();
        return;
      }
      if (drawerState === 'open') {
        closeDrawer({ restoreFocus: true });
      } else {
        openDrawer();
      }
    }

    function handleCloseClick() {
      closeDrawer({ restoreFocus: true });
    }

    function handleBackdropPointerDown(e) {
      backdropPointerDown = e.target === backdrop;
    }

    function handleBackdropClick(e) {
      if (e.target === backdrop && backdropPointerDown) {
        closeDrawer({ restoreFocus: true });
      }
      backdropPointerDown = false;
    }

    function handleSkipLinkClick(e) {
      if (!mainContentEl) return;
      e.preventDefault();
      mainContentEl.focus({ preventScroll: false });
    }

    function handleNavLinkClick(e) {
      var link = e.target.closest('a[data-route]');
      if (!link) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
        return;
      }
      var route = link.getAttribute('data-route');
      var subroute = link.getAttribute('data-subroute') || '';
      var item = null;
      for (var i = 0; i < NAV_ITEMS.length; i++) {
        if (NAV_ITEMS[i].id === route) {
          item = NAV_ITEMS[i];
          break;
        }
      }
      if (!item) return;

      var prevRoute = activeRoute;
      var prevSubRoute = activeSubRoute;
      if (typeof opts.onNavigate === 'function') {
        var result = opts.onNavigate(item, e, { subroute: subroute, link: link });
        if (result === true && !e.defaultPrevented) {
          e.preventDefault();
        }
      }

      if (drawerState === 'open' && !isDesktop()) {
        if (e.defaultPrevented) {
          var switchedRoute =
            item.id !== prevRoute ||
            (Boolean(subroute) && subroute !== prevSubRoute);
          closeDrawer({
            restoreFocus: !switchedRoute,
            focusTarget:
              switchedRoute && mainContentEl ? mainContentEl : null,
          });
        } else {
          // Leaving the current HTML document; reset drawer synchronously so bfcache stays clean.
          closeDrawer({ restoreFocus: false, immediate: true });
        }
      }
    }

    function handleDocumentKeyDown(e) {
      if (destroyed) return;
      if (e.key === 'Escape') {
        if (drawerState !== 'open' || isDesktop()) return;
        if (
          typeof opts.hasBlockingLayerOpen === 'function' &&
          opts.hasBlockingLayerOpen()
        ) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        closeDrawer({ restoreFocus: true });
        return;
      }

      if (e.key === 'Tab' && drawerState === 'open' && !isDesktop()) {
        var list = getFocusableElements(aside);
        if (!list.length) {
          e.preventDefault();
          aside.focus({ preventScroll: true });
          return;
        }
        var first = list[0];
        var last = list[list.length - 1];
        if (e.shiftKey) {
          if (
            document.activeElement === first ||
            !aside.contains(document.activeElement)
          ) {
            e.preventDefault();
            last.focus();
          }
        } else if (
          document.activeElement === last ||
          !aside.contains(document.activeElement)
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    function handlePointerDown(e) {
      if (isDesktop() || drawerState !== 'open') return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (prefersReducedMotion()) return;
      if (gesture) return;
      gesture = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: performance.now(),
        dragging: false,
        lastDx: 0,
        width: aside.offsetWidth || 276,
      };
    }

    function handlePointerMove(e) {
      if (!gesture || gesture.pointerId !== e.pointerId) return;
      var dx = e.clientX - gesture.startX;
      var dy = e.clientY - gesture.startY;

      if (!gesture.dragging) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dy) > Math.abs(dx) * 1.1) {
          gesture = null;
          return;
        }
        gesture.dragging = true;
        gesture.startTime = performance.now();
        aside.dataset.dragging = 'true';
        backdrop.dataset.dragging = 'true';
        try {
          aside.setPointerCapture(e.pointerId);
        } catch (err) {
          // Ignore if synthetic pointer capture is unsupported.
        }
      }

      var tx =
        dx <= 0 ? dx : rubberband(dx, gesture.width) * 0.25;
      gesture.lastDx = dx;
      aside.style.transform = 'translateX(' + tx + 'px)';
      var progress =
        dx <= 0 ? Math.max(0, Math.min(1, 1 + dx / gesture.width)) : 1;
      backdrop.style.opacity = String(progress);
    }

    function finishGesture(e) {
      if (!gesture || gesture.pointerId !== e.pointerId) return;
      var g = gesture;
      gesture = null;

      if (aside.hasPointerCapture && aside.hasPointerCapture(e.pointerId)) {
        try {
          aside.releasePointerCapture(e.pointerId);
        } catch (err) {
          // Ignore release failure.
        }
      }

      if (!g.dragging) return;

      var elapsed = Math.max(1, performance.now() - g.startTime);
      var velocity = Math.abs(g.lastDx) / elapsed;
      var shouldDismiss =
        g.lastDx <= -SWIPE_THRESHOLD_PX ||
        g.lastDx <= -(g.width * 0.42) ||
        (g.lastDx < -18 && velocity > SWIPE_VELOCITY_THRESHOLD);

      if (shouldDismiss) {
        closeDrawer({ restoreFocus: true });
      } else {
        clearInlineTransitionAndTransform();
      }
    }

    function handleMediaChange() {
      if (isDesktop()) {
        closeDrawer({ restoreFocus: false, immediate: true });
      } else {
        syncAriaAndInert();
      }
    }

    function handlePageShow(e) {
      if (e.persisted) {
        closeDrawer({ restoreFocus: false, immediate: true });
      }
    }

    function setActiveRoute(route) {
      activeRoute = route;
      var links = navEl.querySelectorAll('.rh-nav-item');
      for (var i = 0; i < links.length; i++) {
        var el = links[i];
        var on = el.getAttribute('data-route') === route;
        el.classList.toggle('active', on);
        if (on) {
          el.setAttribute('aria-current', 'page');
        } else {
          el.removeAttribute('aria-current');
        }
      }
    }

    function setSubNav(parentRoute, items, activeSubId) {
      if (destroyed || !navEl) return;
      var box = navEl.querySelector(
        '.rh-subnav[data-subnav-for="' + parentRoute + '"]'
      );
      if (!box) return;
      var list = Array.isArray(items) ? items : [];
      activeSubRoute = activeSubId || '';
      if (!list.length) {
        box.innerHTML = '';
        box.hidden = true;
        delete subNavSignature[parentRoute];
        return;
      }
      var sig = list
        .map(function (it) {
          return String(it.id || '') + '|' + String(it.label || '') + '|' + String(it.href || '');
        })
        .join(';;');
      if (subNavSignature[parentRoute] !== sig) {
        subNavSignature[parentRoute] = sig;
        box.innerHTML = list
          .map(function (it) {
            return (
              '<a class="rh-subnav-item" href="' +
              String(it.href || '#') +
              '" data-route="' +
              parentRoute +
              '" data-subroute="' +
              String(it.id || '') +
              '">' +
              (it.icon || '') +
              '<span>' +
              String(it.label || '') +
              '</span></a>'
            );
          })
          .join('');
      }
      box.hidden = false;
      var subLinks = box.querySelectorAll('.rh-subnav-item');
      for (var i = 0; i < subLinks.length; i++) {
        var el = subLinks[i];
        var on = Boolean(activeSubRoute) && el.getAttribute('data-subroute') === activeSubRoute;
        el.classList.toggle('active', on);
        if (on) {
          el.setAttribute('aria-current', 'page');
        } else {
          el.removeAttribute('aria-current');
        }
      }
    }

    function setSyncSummary(summary) {
      if (destroyed || !summary) return;
      var count = Number(summary.siteCount) || 0;
      if (siteCountEl) {
        siteCountEl.textContent = count > 0 ? String(count) : '';
      }

      if (summary.loaded) {
        writeCachedSummary(summary);
      }

      var syncing = Boolean(summary.syncing);
      var loginTasks = Number(summary.loginTasks) || 0;
      var otherTasks = Number(summary.otherTasks) || 0;

      if (syncing || loginTasks > 0 || otherTasks > 0) {
        if (syncDotEl) syncDotEl.className = 'rh-sync-dot busy';
        if (syncLabelEl) {
          if (syncing) syncLabelEl.textContent = '正在同步…';
          else if (loginTasks > 0) {
            syncLabelEl.textContent = '正在登录 ' + loginTasks + ' 个站点…';
          } else {
            syncLabelEl.textContent = '正在处理 ' + otherTasks + ' 个站点…';
          }
        }
        if (syncTimeEl) {
          syncTimeEl.textContent =
            loginTasks > 0 || otherTasks > 0
              ? '后台异步执行中，可继续操作'
              : '请稍候…';
        }
        return;
      }

      if (!summary.loaded) {
        if (syncDotEl) syncDotEl.className = 'rh-sync-dot';
        if (syncLabelEl) syncLabelEl.textContent = '等待同步';
        if (syncTimeEl) syncTimeEl.textContent = '每 5 分钟自动刷新';
        return;
      }

      var errorSites = Number(summary.errorSites) || 0;
      if (syncDotEl) {
        syncDotEl.className = 'rh-sync-dot' + (errorSites > 0 ? ' err' : '');
      }
      if (syncLabelEl) {
        syncLabelEl.textContent =
          errorSites > 0 ? errorSites + ' 个站点异常' : '同步正常';
      }
      if (syncTimeEl) {
        syncTimeEl.textContent = summary.latestSyncAt
          ? '最近同步 ' + timeAgo(summary.latestSyncAt)
          : '每 5 分钟自动刷新';
      }
    }

    function refreshSiteSummary() {
      if (destroyed || fetchInFlight || typeof fetch !== 'function') {
        return Promise.resolve();
      }
      fetchInFlight = true;
      return fetch('/api/sites', { headers: { Accept: 'application/json' } })
        .then(function (res) {
          if (!res.ok) return null;
          return res.json();
        })
        .then(function (payload) {
          if (destroyed || !payload || !payload.ok) return;
          var list = Array.isArray(payload.data) ? payload.data : [];
          setSyncSummary(deriveSiteSummary(list));
        })
        .catch(function () {
          // Keep cached/previous status if offline or transient fetch error occurs.
        })
        .finally(function () {
          fetchInFlight = false;
        });
    }

    // Bind events
    if (burgerBtn) {
      burgerBtn.addEventListener('click', handleBurgerClick);
    }
    if (closeBtn) {
      closeBtn.addEventListener('click', handleCloseClick);
    }
    if (skipLink) {
      skipLink.addEventListener('click', handleSkipLinkClick);
    }
    backdrop.addEventListener('pointerdown', handleBackdropPointerDown);
    backdrop.addEventListener('click', handleBackdropClick);
    aside.addEventListener('transitionend', handleTransitionEnd);
    aside.addEventListener('pointerdown', handlePointerDown);
    aside.addEventListener('pointermove', handlePointerMove);
    aside.addEventListener('pointerup', finishGesture);
    aside.addEventListener('pointercancel', finishGesture);
    navEl.addEventListener('click', handleNavLinkClick);
    if (brandLink) {
      brandLink.addEventListener('click', handleNavLinkClick);
    }
    document.addEventListener('keydown', handleDocumentKeyDown, true);
    window.addEventListener('pageshow', handlePageShow);

    if (desktopMql) {
      if (typeof desktopMql.addEventListener === 'function') {
        desktopMql.addEventListener('change', handleMediaChange);
      } else if (typeof desktopMql.addListener === 'function') {
        desktopMql.addListener(handleMediaChange);
      }
    }

    // Initialize state
    syncAriaAndInert();
    var cached = readCachedSummary();
    if (cached) {
      setSyncSummary(cached);
    }
    if (opts.autoFetchSites) {
      void refreshSiteSummary();
      pollTimer = window.setInterval(function () {
        if (!document.hidden) void refreshSiteSummary();
      }, 120000);
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      window.clearTimeout(closeTimer);
      window.clearInterval(pollTimer);
      document.documentElement.classList.remove('rh-drawer-open');
      if (mainEl) {
        mainEl.removeAttribute('aria-hidden');
        mainEl.inert = false;
      }
      if (burgerBtn) {
        burgerBtn.removeEventListener('click', handleBurgerClick);
        burgerBtn.setAttribute('aria-expanded', 'false');
        burgerBtn.setAttribute('aria-label', '打开导航菜单');
      }
      if (closeBtn) {
        closeBtn.removeEventListener('click', handleCloseClick);
      }
      if (skipLink) {
        skipLink.removeEventListener('click', handleSkipLinkClick);
      }
      backdrop.removeEventListener('pointerdown', handleBackdropPointerDown);
      backdrop.removeEventListener('click', handleBackdropClick);
      aside.removeEventListener('transitionend', handleTransitionEnd);
      aside.removeEventListener('pointerdown', handlePointerDown);
      aside.removeEventListener('pointermove', handlePointerMove);
      aside.removeEventListener('pointerup', finishGesture);
      aside.removeEventListener('pointercancel', finishGesture);
      navEl.removeEventListener('click', handleNavLinkClick);
      if (brandLink) {
        brandLink.removeEventListener('click', handleNavLinkClick);
      }
      document.removeEventListener('keydown', handleDocumentKeyDown, true);
      window.removeEventListener('pageshow', handlePageShow);
      if (desktopMql) {
        if (typeof desktopMql.removeEventListener === 'function') {
          desktopMql.removeEventListener('change', handleMediaChange);
        } else if (typeof desktopMql.removeListener === 'function') {
          desktopMql.removeListener(handleMediaChange);
        }
      }
      host.innerHTML = '';
    }

    return {
      setActiveRoute: setActiveRoute,
      setSubNav: setSubNav,
      setSyncSummary: setSyncSummary,
      refreshSiteSummary: refreshSiteSummary,
      openDrawer: openDrawer,
      closeDrawer: closeDrawer,
      toggleSidebar: function () {
        if (isDesktop()) {
          toggleDesktopSidebar();
        } else if (drawerState === 'open') {
          closeDrawer({ restoreFocus: true });
        } else {
          openDrawer();
        }
      },
      isDrawerOpen: function () {
        return drawerState === 'open';
      },
      destroy: destroy,
    };
  }

  global.RelayHubShell = {
    NAV_ITEMS: NAV_ITEMS,
    timeAgo: timeAgo,
    deriveSiteSummary: deriveSiteSummary,
    mount: mount,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
