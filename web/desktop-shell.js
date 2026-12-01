(function () {
  "use strict";

  const DEFAULT_APP_VERSION = "0.2.0";
  const DEFAULT_REPO_SLUG = "huangqianyi0615/landedsku";
  const REPO_URL_PREFIX = "https://github.com/huangqianyi0615/landedsku";
  const DEFAULT_RELEASES_URL = "https://github.com/huangqianyi0615/landedsku/releases";
  const RELEASES_API_URL = "https://api.github.com/repos/huangqianyi0615/landedsku/releases?per_page=10";
  const LATEST_RELEASE_API_URL = "https://api.github.com/repos/huangqianyi0615/landedsku/releases/latest";

  const VIEWS = ["single", "risk", "sim", "batch"];

  const BUILTIN_CHANGELOG = [
    {
      version: "0.2.0",
      date: "2026-12-01",
      highlights: {
        zh: [
          "升级 DBX 级「更新中心」弹窗：顶栏云下载图标 + 新版翠绿角标、实时下载进度条、可折叠历史版本清单与中英双语更新日志",
          "支持零年费 PWA「添加到主屏幕」与 GitHub Pages 静态发布，适配移动端刘海/底部安全区与明暗状态栏主题色同步",
          "新增 CSV / 公式版 .xlsx 原生「另存为」系统弹窗与桌面端公网分享链接自动适配",
          "桌面壳新增 get_desktop_meta、白名单安全外链 open_external_url 与 Windows 被动静默升级模式"
        ],
        en: [
          "Upgraded DBX-grade Update Center modal: topbar cloud-download icon with emerald update badge, live download progress bar, collapsible version history, and bilingual changelog",
          "Added zero-fee PWA installability and GitHub Pages static deployment with mobile safe-area inset support and light/dark status-bar theme-color sync",
          "Added native Save As file picker for CSV and formula .xlsx exports (with automatic fallback) and public-URL share links in desktop shell",
          "Enhanced Tauri 2 desktop shell with get_desktop_meta, allowlisted open_external_url, and Windows passive update install mode"
        ]
      }
    },
    {
      version: "0.1.0",
      date: "2026-12-01",
      highlights: {
        zh: [
          "发布无边框一体化跨境选品财务终端：单品 5 平台止损矩阵、301 关税 × 退货率 5×5 热力图与 4 大头程物流横评",
          "内置 10 大热门类目成本拆解库、1688 最高拿货价反推、MOQ 备货资金测算、大促防线 / CPC 与 Amazon FBA 尺寸分段诊断",
          "支持 50-SKU 批量赛马表（TSV/CSV 拖放导入与零宏公式版 .xlsx 导出）、中英双语切换与浅色/深色双态主题"
        ],
        en: [
          "Initial frameless cross-border financial terminal: single-SKU 5-platform matrix, 5x5 Section 301 tariff vs return heatmap, and 4-lane freight comparison",
          "Built-in 10 niche cost teardowns, 1688 max factory cost solver, MOQ working-capital calculator, promo/CPC defense, and Amazon US FBA size-tier estimator",
          "50-SKU batch screener with drag-and-drop CSV/TSV import, macro-free formula .xlsx export, bilingual UI, and light/dark themes"
        ]
      }
    }
  ];

  const UC_I18N = {
    zh: {
      modalTitle: "更新中心",
      closeLabel: "关闭更新中心",
      tabApp: "LandedSKU",
      tabChangelog: "更新日志",
      checking: "正在检查 LandedSKU 最新版本…",
      availTitle: function (v, cur) { return "发现新版本 v" + v + "（当前版本 v" + cur + "）"; },
      availDesktopSub: "支持签名增量热更新，点击下方按钮即可自动下载并原地重启升级。",
      availWebSub: "已检测到最新 GitHub Release，点击右下角前往下载桌面客户端或查看发行说明。",
      downloading: function (v) { return "正在下载签名更新包 v" + v + "…"; },
      installing: "下载完成，正在安装并重启…",
      latestDesktop: function (cur) { return "LandedSKU 已是最新版本（v" + cur + "）。"; },
      webEdition: function (cur) { return "当前为纯离线网页版（v" + cur + "），零云端上传；可点击下方检查最新 Release 或下载原生桌面端。"; },
      errorPrefix: "检查或下载更新失败：",
      errorFallback: "网络异常，可直接打开下载页手动更新。",
      historyTitle: "历史版本",
      historyLoading: "正在拉取 GitHub Releases 历史版本…",
      badgeCurrentShort: "当前",
      badgeCurrentLong: "当前版本",
      btnRecheckDesktop: "重新检查",
      btnRecheckWeb: "检查最新 Release",
      btnInstall: function (v) { return "立即更新到 v" + v; },
      btnDownloadPage: "打开下载页",
      topBtnTitle: "打开更新中心",
      topBtnUpdateTitle: function (v) { return "发现新版本 v" + v + "，点击打开更新中心"; },
      themeTitle: "切换浅色 / 深色主题",
      sidebarTitle: "折叠 / 展开左侧栏",
      winMinTitle: "最小化",
      winMaxTitle: "最大化 / 还原",
      winCloseTitle: "关闭"
    },
    en: {
      modalTitle: "Update Center",
      closeLabel: "Close Update Center",
      tabApp: "LandedSKU",
      tabChangelog: "Changelog",
      checking: "Checking for LandedSKU updates…",
      availTitle: function (v, cur) { return "New version v" + v + " available (current v" + cur + ")"; },
      availDesktopSub: "Signed incremental update is ready. Click below to download, install, and restart automatically.",
      availWebSub: "A newer GitHub Release is available. Open the download page below for desktop installers or release notes.",
      downloading: function (v) { return "Downloading signed update v" + v + "…"; },
      installing: "Download complete. Installing and restarting…",
      latestDesktop: function (cur) { return "LandedSKU is up to date (v" + cur + ")."; },
      webEdition: function (cur) { return "Running offline Web / PWA edition (v" + cur + ") with zero data upload. Check latest GitHub release or download desktop installers below."; },
      errorPrefix: "Update check or download failed: ",
      errorFallback: "Network unavailable. Open the download page to update manually.",
      historyTitle: "Version History",
      historyLoading: "Fetching GitHub Releases history…",
      badgeCurrentShort: "Current",
      badgeCurrentLong: "Current",
      btnRecheckDesktop: "Check Again",
      btnRecheckWeb: "Check Latest Release",
      btnInstall: function (v) { return "Update to v" + v; },
      btnDownloadPage: "Open Downloads",
      topBtnTitle: "Open Update Center",
      topBtnUpdateTitle: function (v) { return "New version v" + v + " available — open Update Center"; },
      themeTitle: "Toggle light / dark theme",
      sidebarTitle: "Toggle sidebar",
      winMinTitle: "Minimize",
      winMaxTitle: "Maximize / Restore",
      winCloseTitle: "Close"
    }
  };

  const SVG_ICONS = {
    cloud: '<svg class="ico ico-cloud" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 13v8l-4-4"/><path d="m12 21 4-4"/><path d="M4.393 15.269A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.436 8.284"/></svg>',
    close: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    refresh: '<svg class="ico ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>',
    refreshSpin: '<svg class="ico ico-sm ls-uc-spin" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>',
    checkCircle: '<svg class="ico ls-uc-status-ok" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>',
    sparkles: '<svg class="ico ls-uc-status-ok" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/></svg>',
    alertCircle: '<svg class="ico ls-uc-status-err" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
    chevronDown: '<svg class="ico ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    chevronUp: '<svg class="ico ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>',
    download: '<svg class="ico ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    external: '<svg class="ico ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>'
  };

  let currentVersion = DEFAULT_APP_VERSION;
  let repoSlug = DEFAULT_REPO_SLUG;
  let releasesUrl = DEFAULT_RELEASES_URL;
  let updateState = "idle";
  let availableVersion = "";
  let availableNotes = "";
  let downloadPercent = 0;
  let downloadFinished = false;
  let errorMsg = "";
  let activeTab = "app";
  let historyOpen = false;
  let historyLoaded = false;
  let historyLoading = false;
  let historyItems = [];
  let modalEl = null;
  let unlistenProgress = null;

  function safeGet(k) { try { return window.localStorage.getItem(k); } catch (_e) { return null; } }
  function safeSet(k, v) { try { window.localStorage.setItem(k, v); } catch (_e) {} }

  function getTauriApi() {
    const t = typeof window !== "undefined" ? window.__TAURI__ : null;
    const isTauri = Boolean(t && t.core && typeof t.core.invoke === "function");
    return {
      isTauri: isTauri,
      invoke: isTauri ? t.core.invoke : null,
      listen: isTauri && t.event && typeof t.event.listen === "function" ? t.event.listen : null
    };
  }

  function getLang() {
    if (document.documentElement && document.documentElement.lang === "en") return "en";
    return safeGet("landedsku_lang_v1") === "en" ? "en" : "zh";
  }

  function dict() {
    return UC_I18N[getLang()] || UC_I18N.zh;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeVersion(v) {
    return String(v || "").trim().replace(/^v/i, "").split("-")[0];
  }

  function isNewerVersion(remoteVer, curVer) {
    const a = normalizeVersion(remoteVer).split(".").map(function (n) { return parseInt(n, 10) || 0; });
    const b = normalizeVersion(curVer).split(".").map(function (n) { return parseInt(n, 10) || 0; });
    const len = Math.max(a.length, b.length, 3);
    for (let i = 0; i < len; i++) {
      const av = a[i] || 0;
      const bv = b[i] || 0;
      if (av !== bv) return av > bv;
    }
    return false;
  }

  function sanitizeReleaseUrl(candidate) {
    const raw = String(candidate || "").trim();
    if (raw === REPO_URL_PREFIX || raw.indexOf(REPO_URL_PREFIX + "/") === 0) {
      return raw;
    }
    return releasesUrl;
  }

  function openExternalUrl(url) {
    const safeUrl = sanitizeReleaseUrl(url);
    const api = getTauriApi();
    if (api.isTauri && api.invoke) {
      api.invoke("open_external_url", { url: safeUrl }).catch(function () {
        window.open(safeUrl, "_blank", "noopener,noreferrer");
      });
      return;
    }
    window.open(safeUrl, "_blank", "noopener,noreferrer");
  }

  function setView(viewName) {
    const v = VIEWS.indexOf(viewName) >= 0 ? viewName : "single";
    const shell = document.getElementById("appShell");
    if (shell) shell.setAttribute("data-view", v);
    document.querySelectorAll("[data-nav-view]").forEach(function (btn) {
      const active = btn.getAttribute("data-nav-view") === v;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-current", active ? "page" : "false");
    });
    safeSet("landedsku_active_view", v);
    const mp = document.getElementById("mainPane");
    if (mp) mp.scrollTop = 0;
  }

  function syncThemeMeta(dark) {
    const themeColor = dark ? "#181B21" : "#FFFFFF";
    const statusStyle = dark ? "black-translucent" : "default";
    let metaTheme = document.querySelector('meta[name="theme-color"]');
    if (!metaTheme && document.head) {
      metaTheme = document.createElement("meta");
      metaTheme.setAttribute("name", "theme-color");
      document.head.appendChild(metaTheme);
    }
    if (metaTheme) metaTheme.setAttribute("content", themeColor);

    let metaStatus = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (!metaStatus && document.head) {
      metaStatus = document.createElement("meta");
      metaStatus.setAttribute("name", "apple-mobile-web-app-status-bar-style");
      document.head.appendChild(metaStatus);
    }
    if (metaStatus) metaStatus.setAttribute("content", statusStyle);
  }

  function applyTheme(dark) {
    document.body.classList.toggle("dark", dark);
    safeSet("landedsku_theme", dark ? "dark" : "light");
    syncThemeMeta(dark);
    const btnTheme = document.getElementById("btnThemeToggle");
    if (btnTheme) btnTheme.setAttribute("aria-pressed", dark ? "true" : "false");
    const ico = document.getElementById("icoTheme");
    if (ico) {
      ico.innerHTML = dark
        ? '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>'
        : '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>';
    }
  }

  function syncTopbarChrome() {
    const d = dict();
    const pill = document.getElementById("lsDesktopUpdateBtn");
    const label = document.getElementById("lsDesktopUpdateLabel");
    const dot = document.getElementById("lsDesktopUpdateDot");
    const hasUpdate = updateState === "available" && Boolean(availableVersion);

    if (label) {
      label.textContent = "v" + currentVersion;
    }
    if (pill) {
      pill.classList.toggle("has-update", hasUpdate);
      const tip = hasUpdate ? d.topBtnUpdateTitle(availableVersion) : d.topBtnTitle;
      pill.title = tip;
      pill.setAttribute("aria-label", tip);
    }
    if (dot) {
      dot.hidden = !hasUpdate;
    }

    const tipMap = [
      ["btnThemeToggle", d.themeTitle],
      ["btnToggleSidebar", d.sidebarTitle],
      ["lsWinMin", d.winMinTitle],
      ["lsWinMax", d.winMaxTitle],
      ["lsWinClose", d.winCloseTitle]
    ];
    tipMap.forEach(function (pair) {
      const el = document.getElementById(pair[0]);
      if (el) {
        el.title = pair[1];
        el.setAttribute("aria-label", pair[1]);
      }
    });
  }

  function isModalOpen() {
    return Boolean(modalEl && !modalEl.hidden);
  }

  function closeModal() {
    if (modalEl) modalEl.hidden = true;
  }

  function ensureModal() {
    if (modalEl) return modalEl;
    modalEl = document.createElement("div");
    modalEl.id = "lsUpdateCenterModal";
    modalEl.className = "ls-uc-backdrop no-print";
    modalEl.hidden = true;
    modalEl.addEventListener("click", function (e) {
      if (e.target === modalEl) closeModal();
    });
    document.body.appendChild(modalEl);
    return modalEl;
  }

  async function loadHistory(force) {
    if (historyLoading) return;
    if (historyLoaded && !force) return;
    historyLoading = true;
    renderModal();
    try {
      const resp = await fetch(RELEASES_API_URL, {
        headers: { Accept: "application/vnd.github+json" }
      });
      if (resp.ok) {
        const items = await resp.json();
        if (Array.isArray(items)) {
          historyItems = items
            .filter(function (it) { return Boolean(it && typeof it === "object"); })
            .map(function (it) {
              return {
                tag: String(it.tag_name || ""),
                name: String(it.name || it.tag_name || ""),
                date: String(it.published_at || "").slice(0, 10),
                url: sanitizeReleaseUrl(it.html_url || releasesUrl),
                notes: String(it.body || "").trim()
              };
            })
            .filter(function (x) { return Boolean(x.tag); });
        }
      }
    } catch (_err) {
      // Offline or rate-limited: fallback to BUILTIN_CHANGELOG cleanly
    } finally {
      historyLoading = false;
      historyLoaded = true;
      renderModal();
    }
  }

  function renderStatusHtml() {
    const d = dict();
    const api = getTauriApi();

    if (updateState === "checking") {
      return (
        '<div class="ls-uc-status-row">' +
          SVG_ICONS.refreshSpin +
          '<span>' + escapeHtml(d.checking) + '</span>' +
        '</div>'
      );
    }

    if (updateState === "available") {
      const notesHtml = availableNotes
        ? '<div class="ls-uc-notes">' + escapeHtml(availableNotes) + '</div>'
        : "";
      return (
        '<div>' +
          '<div class="ls-uc-status-row ls-uc-status-avail">' +
            SVG_ICONS.sparkles +
            '<span>' + escapeHtml(d.availTitle(availableVersion, currentVersion)) + '</span>' +
          '</div>' +
          '<p class="ls-uc-sub">' + escapeHtml(api.isTauri ? d.availDesktopSub : d.availWebSub) + '</p>' +
          notesHtml +
        '</div>'
      );
    }

    if (updateState === "downloading") {
      const pct = Math.min(100, Math.max(0, Math.round(downloadPercent)));
      const widthPct = Math.max(6, pct);
      const labelText = downloadFinished ? d.installing : d.downloading(availableVersion);
      return (
        '<div class="ls-uc-progress-box" id="lsUpdProgressBox">' +
          '<div class="ls-uc-progress-head">' +
            '<span>' + escapeHtml(labelText) + '</span>' +
            '<span class="ls-uc-progress-pct" id="lsUpdProgressPct">' + pct + '%</span>' +
          '</div>' +
          '<div class="ls-uc-progress-track">' +
            '<div class="ls-uc-progress-fill" id="lsUpdProgressBar" style="width:' + widthPct + '%"></div>' +
          '</div>' +
        '</div>'
      );
    }

    if (updateState === "error") {
      return (
        '<div class="ls-uc-status-row ls-uc-status-err">' +
          SVG_ICONS.alertCircle +
          '<span>' + escapeHtml(d.errorPrefix + (errorMsg || d.errorFallback)) + '</span>' +
        '</div>'
      );
    }

    const calmText = api.isTauri ? d.latestDesktop(currentVersion) : d.webEdition(currentVersion);
    return (
      '<div class="ls-uc-status-row">' +
        SVG_ICONS.checkCircle +
        '<span>' + escapeHtml(calmText) + '</span>' +
      '</div>'
    );
  }

  function renderHistoryHtml() {
    const d = dict();
    const lang = getLang();
    const count = historyItems.length > 0 ? historyItems.length : (historyLoaded ? BUILTIN_CHANGELOG.length : 0);
    const countSuffix = count > 0 ? (lang === "en" ? " (" + count + ")" : "（" + count + "）") : "";
    let listHtml = "";

    if (historyOpen) {
      if (historyLoading && historyItems.length === 0) {
        listHtml = '<div class="ls-uc-history-list"><div class="ls-uc-history-loading">' + escapeHtml(d.historyLoading) + '</div></div>';
      } else if (historyItems.length > 0) {
        listHtml = '<div class="ls-uc-history-list">' + historyItems.map(function (item) {
          const isCur = normalizeVersion(item.tag) === normalizeVersion(currentVersion);
          return (
            '<a class="ls-uc-history-row" href="' + escapeHtml(item.url) + '" data-external-url="' + escapeHtml(item.url) + '" target="_blank" rel="noopener noreferrer">' +
              '<span class="ls-uc-history-left">' +
                '<span class="ls-uc-tag">' + escapeHtml(item.tag) + '</span>' +
                (isCur ? '<span class="ls-uc-badge-cur">' + escapeHtml(d.badgeCurrentShort) + '</span>' : '') +
              '</span>' +
              '<span class="ls-uc-history-right">' +
                '<span class="ls-uc-date">' + escapeHtml(item.date) + '</span>' +
                SVG_ICONS.external +
              '</span>' +
            '</a>'
          );
        }).join("") + '</div>';
      } else {
        listHtml = '<div class="ls-uc-history-list">' + BUILTIN_CHANGELOG.map(function (c) {
          const isCur = normalizeVersion(c.version) === normalizeVersion(currentVersion);
          return (
            '<div class="ls-uc-history-row">' +
              '<span class="ls-uc-history-left">' +
                '<span class="ls-uc-tag">v' + escapeHtml(c.version) + '</span>' +
                (isCur ? '<span class="ls-uc-badge-cur">' + escapeHtml(d.badgeCurrentShort) + '</span>' : '') +
              '</span>' +
              '<span class="ls-uc-history-right">' +
                '<span class="ls-uc-date">' + escapeHtml(c.date) + '</span>' +
              '</span>' +
            '</div>'
          );
        }).join("") + '</div>';
      }
    }

    return (
      '<div class="ls-uc-accordion">' +
        '<button type="button" class="ls-uc-acc-trigger" id="lsUpdHistoryToggle" aria-expanded="' + (historyOpen ? "true" : "false") + '">' +
          '<span>' + escapeHtml(d.historyTitle + countSuffix) + '</span>' +
          (historyOpen ? SVG_ICONS.chevronUp : SVG_ICONS.chevronDown) +
        '</button>' +
        listHtml +
      '</div>'
    );
  }

  function renderChangelogHtml() {
    const d = dict();
    const lang = getLang();
    return (
      '<div class="ls-uc-changelog" id="lsUpdChangelogList">' +
        BUILTIN_CHANGELOG.map(function (entry) {
          const isCur = normalizeVersion(entry.version) === normalizeVersion(currentVersion);
          const bullets = (entry.highlights && (entry.highlights[lang] || entry.highlights.zh)) || [];
          return (
            '<div class="ls-uc-cl-entry">' +
              '<div class="ls-uc-cl-head">' +
                '<div class="ls-uc-history-left">' +
                  '<span class="ls-uc-cl-ver">v' + escapeHtml(entry.version) + '</span>' +
                  (isCur ? '<span class="ls-uc-badge-cur">' + escapeHtml(d.badgeCurrentLong) + '</span>' : '') +
                '</div>' +
                '<span class="ls-uc-date">' + escapeHtml(entry.date) + '</span>' +
              '</div>' +
              '<ul class="ls-uc-cl-list">' +
                bullets.map(function (line) { return '<li>' + escapeHtml(line) + '</li>'; }).join("") +
              '</ul>' +
            '</div>'
          );
        }).join("") +
      '</div>'
    );
  }

  function renderModal() {
    if (!modalEl) return;
    const d = dict();
    const api = getTauriApi();
    const busy = updateState === "checking" || updateState === "downloading";
    const bodyHtml = activeTab === "app"
      ? ('<div class="ls-uc-stack">' + renderStatusHtml() + renderHistoryHtml() + '</div>')
      : renderChangelogHtml();

    const recheckText = api.isTauri ? d.btnRecheckDesktop : d.btnRecheckWeb;
    const rightBtnHtml = (updateState === "available" && api.isTauri)
      ? (
        '<button type="button" class="ls-uc-btn ls-uc-btn-emerald" id="lsUpdInstallBtn">' +
          SVG_ICONS.download +
          '<span>' + escapeHtml(d.btnInstall(availableVersion)) + '</span>' +
        '</button>'
      )
      : (
        '<a class="ls-uc-btn ls-uc-btn-primary" id="lsUpdDownloadBtn" href="' + escapeHtml(releasesUrl) + '" data-external-url="' + escapeHtml(releasesUrl) + '" target="_blank" rel="noopener noreferrer">' +
          '<span>' + escapeHtml(d.btnDownloadPage) + '</span>' +
          SVG_ICONS.external +
        '</a>'
      );

    modalEl.innerHTML =
      '<div class="ls-uc-dialog" role="dialog" aria-modal="true" aria-labelledby="lsUcTitle">' +
        '<div class="ls-uc-header">' +
          '<div class="ls-uc-title-wrap">' +
            SVG_ICONS.cloud +
            '<h2 class="ls-uc-title" id="lsUcTitle">' + escapeHtml(d.modalTitle) + '</h2>' +
          '</div>' +
          '<button type="button" class="ls-uc-close" id="lsUcCloseBtn" aria-label="' + escapeHtml(d.closeLabel) + '">' +
            SVG_ICONS.close +
          '</button>' +
        '</div>' +
        '<div class="ls-uc-tabs" role="tablist">' +
          '<button type="button" role="tab" class="ls-uc-tab' + (activeTab === "app" ? " is-active" : "") + '" data-uc-tab="app" aria-selected="' + (activeTab === "app" ? "true" : "false") + '">' + escapeHtml(d.tabApp) + '</button>' +
          '<button type="button" role="tab" class="ls-uc-tab' + (activeTab === "changelog" ? " is-active" : "") + '" data-uc-tab="changelog" aria-selected="' + (activeTab === "changelog" ? "true" : "false") + '">' + escapeHtml(d.tabChangelog) + '</button>' +
        '</div>' +
        '<div class="ls-uc-body">' + bodyHtml + '</div>' +
        '<div class="ls-uc-footer">' +
          '<button type="button" class="ls-uc-btn ls-uc-btn-ghost" id="lsUpdCheckBtn"' + (busy ? ' disabled' : '') + '>' +
            (updateState === "checking" ? SVG_ICONS.refreshSpin : SVG_ICONS.refresh) +
            '<span>' + escapeHtml(recheckText) + '</span>' +
          '</button>' +
          rightBtnHtml +
        '</div>' +
      '</div>';

    const closeBtn = modalEl.querySelector("#lsUcCloseBtn");
    if (closeBtn) closeBtn.addEventListener("click", closeModal);

    modalEl.querySelectorAll("[data-uc-tab]").forEach(function (tabBtn) {
      tabBtn.addEventListener("click", function () {
        activeTab = tabBtn.getAttribute("data-uc-tab") === "changelog" ? "changelog" : "app";
        renderModal();
      });
    });

    const histBtn = modalEl.querySelector("#lsUpdHistoryToggle");
    if (histBtn) {
      histBtn.addEventListener("click", function () {
        historyOpen = !historyOpen;
        renderModal();
        if (historyOpen && !historyLoaded) {
          loadHistory(false);
        }
      });
    }

    const checkBtn = modalEl.querySelector("#lsUpdCheckBtn");
    if (checkBtn) {
      checkBtn.addEventListener("click", function () {
        runCheck(false);
        if (historyOpen) loadHistory(true);
      });
    }

    const installBtn = modalEl.querySelector("#lsUpdInstallBtn");
    if (installBtn) {
      installBtn.addEventListener("click", startInstall);
    }

    modalEl.querySelectorAll("[data-external-url]").forEach(function (link) {
      link.addEventListener("click", function (e) {
        const apiNow = getTauriApi();
        if (apiNow.isTauri && apiNow.invoke) {
          e.preventDefault();
          openExternalUrl(link.getAttribute("data-external-url") || releasesUrl);
        }
      });
    });
  }

  function openModal() {
    ensureModal();
    modalEl.hidden = false;
    renderModal();
    const api = getTauriApi();
    if (api.isTauri && (updateState === "idle" || updateState === "error")) {
      runCheck(false);
    }
  }

  async function startInstall() {
    const api = getTauriApi();
    if (!api.isTauri || !api.invoke) return;
    if (updateState === "downloading") return;

    updateState = "downloading";
    downloadPercent = 6;
    downloadFinished = false;
    errorMsg = "";
    renderModal();

    if (api.listen && !unlistenProgress) {
      try {
        unlistenProgress = await api.listen("updater://progress", function (evt) {
          const p = evt && evt.payload ? evt.payload : {};
          if (p.finished) {
            downloadPercent = 100;
            downloadFinished = true;
            renderModal();
            return;
          }
          if (p.total && p.total > 0) {
            downloadPercent = Math.min(99, Math.max(6, Math.round((p.downloaded / p.total) * 100)));
            renderModal();
          } else if (p.downloaded) {
            downloadPercent = Math.min(95, Math.max(downloadPercent, 15));
            renderModal();
          }
        });
      } catch (_err) {}
    }

    try {
      await api.invoke("install_app_update");
    } catch (err) {
      updateState = "error";
      errorMsg = String(err || dict().errorFallback);
      syncTopbarChrome();
      renderModal();
    }
  }

  async function runCheck(silent) {
    if (updateState === "checking" || updateState === "downloading") return;
    const api = getTauriApi();

    if (!api.isTauri || !api.invoke) {
      if (silent) return;
      updateState = "checking";
      errorMsg = "";
      renderModal();
      try {
        const resp = await fetch(LATEST_RELEASE_API_URL, {
          headers: { Accept: "application/vnd.github+json" }
        });
        if (resp.status === 404) {
          updateState = "latest";
          availableVersion = "";
          availableNotes = "";
        } else if (!resp.ok) {
          throw new Error("HTTP " + resp.status);
        } else {
          const data = await resp.json();
          const remoteVer = normalizeVersion(data && data.tag_name);
          if (remoteVer && isNewerVersion(remoteVer, currentVersion)) {
            updateState = "available";
            availableVersion = remoteVer;
            availableNotes = String((data && data.body) || "").trim();
          } else {
            updateState = "latest";
            availableVersion = "";
            availableNotes = "";
          }
        }
      } catch (err) {
        updateState = "error";
        errorMsg = String((err && err.message) || dict().errorFallback);
      }
      syncTopbarChrome();
      renderModal();
      return;
    }

    if (!silent) {
      updateState = "checking";
      errorMsg = "";
      renderModal();
    }

    try {
      const info = await api.invoke("check_app_update");
      if (info && info.current_version) {
        currentVersion = normalizeVersion(info.current_version) || currentVersion;
      }
      if (info && info.available && info.version) {
        updateState = "available";
        availableVersion = normalizeVersion(info.version);
        availableNotes = String(info.body || "").trim();
      } else {
        updateState = "latest";
        availableVersion = "";
        availableNotes = "";
      }
    } catch (err) {
      if (silent) {
        updateState = "idle";
      } else {
        updateState = "error";
        errorMsg = String((err && err.message) || err || dict().errorFallback);
      }
    }
    syncTopbarChrome();
    if (isModalOpen()) renderModal();
  }

  async function boot() {
    applyTheme(safeGet("landedsku_theme") === "dark");
    setView(safeGet("landedsku_active_view") || "single");
    syncTopbarChrome();

    document.querySelectorAll("[data-nav-view]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        setView(btn.getAttribute("data-nav-view"));
      });
    });

    document.querySelectorAll("[data-click-proxy]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const target = document.getElementById(btn.getAttribute("data-click-proxy"));
        if (target) target.click();
      });
    });

    const searchEl = document.getElementById("sbSearchInput");
    if (searchEl) {
      searchEl.addEventListener("input", function () {
        const q = (searchEl.value || "").trim().toLowerCase();
        document.querySelectorAll(".sidebar .nav-item").forEach(function (item) {
          const hay = ((item.getAttribute("data-search") || "") + " " + (item.textContent || "")).toLowerCase();
          item.classList.toggle("is-hidden-by-search", Boolean(q) && hay.indexOf(q) === -1);
        });
      });
    }

    const btnSb = document.getElementById("btnToggleSidebar");
    if (btnSb) {
      btnSb.addEventListener("click", function () {
        const shell = document.getElementById("appShell");
        if (shell) shell.classList.toggle("sb-collapsed");
      });
    }

    const btnTheme = document.getElementById("btnThemeToggle");
    if (btnTheme) {
      btnTheme.addEventListener("click", function () {
        applyTheme(!document.body.classList.contains("dark"));
      });
    }

    // Capture-phase Escape closes Update Center cleanly without conflicting with #teardownDrawer
    window.addEventListener("keydown", function (e) {
      if ((e.key === "Escape" || e.key === "Esc") && isModalOpen()) {
        closeModal();
        e.stopImmediatePropagation();
        return;
      }
      if (isModalOpen()) return;
      const drawer = document.getElementById("teardownDrawer");
      if (drawer && drawer.classList.contains("td-open")) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < VIEWS.length) setView(VIEWS[idx]);
    }, true);

    window.addEventListener("landedsku:langchange", function () {
      syncTopbarChrome();
      if (isModalOpen()) renderModal();
    });

    ["btnTrapPreset", "btnHealthyPreset"].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.addEventListener("click", function () { setView("single"); });
    });
    const toBatch = document.getElementById("btnTeardownToBatch");
    if (toBatch) toBatch.addEventListener("click", function () { setView("batch"); });

    const updBtn = document.getElementById("lsDesktopUpdateBtn");
    if (updBtn) updBtn.addEventListener("click", openModal);

    const api = getTauriApi();
    if (api.isTauri && api.invoke) {
      const wc = document.getElementById("lsWinControls");
      if (wc) wc.hidden = false;
      const minBtn = document.getElementById("lsWinMin");
      const maxBtn = document.getElementById("lsWinMax");
      const closeBtn = document.getElementById("lsWinClose");
      const dragSpacer = document.getElementById("tbDragSpacer");
      if (minBtn) minBtn.addEventListener("click", function () { api.invoke("window_minimize").catch(function () {}); });
      if (maxBtn) maxBtn.addEventListener("click", function () { api.invoke("window_toggle_maximize").catch(function () {}); });
      if (closeBtn) closeBtn.addEventListener("click", function () { api.invoke("window_close").catch(function () {}); });
      if (dragSpacer) dragSpacer.addEventListener("dblclick", function () { api.invoke("window_toggle_maximize").catch(function () {}); });

      try {
        const meta = await api.invoke("get_desktop_meta");
        if (meta && typeof meta === "object") {
          if (meta.version) currentVersion = normalizeVersion(meta.version) || currentVersion;
          if (meta.repo_slug) repoSlug = String(meta.repo_slug);
          if (meta.releases_url) releasesUrl = sanitizeReleaseUrl(meta.releases_url);
          if (meta.pages_url && typeof meta.pages_url === "string") {
            window.__LANDEDSKU_PUBLIC_URL__ = meta.pages_url;
          }
        }
      } catch (_metaErr) {
        try {
          const v = await api.invoke("get_app_version");
          if (v) currentVersion = normalizeVersion(v) || currentVersion;
        } catch (_verErr) {}
      }
      syncTopbarChrome();
      setTimeout(function () { runCheck(true); }, 3000);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
