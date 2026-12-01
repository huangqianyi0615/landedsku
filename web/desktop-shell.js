(function () {
  "use strict";

  const VIEWS = ["single", "risk", "sim", "batch"];
  const isTauri = typeof window !== "undefined" && Boolean(window.__TAURI__ && window.__TAURI__.core);
  const invoke = isTauri ? window.__TAURI__.core.invoke : null;
  const listen = isTauri && window.__TAURI__.event ? window.__TAURI__.event.listen : null;

  let currentVersion = "0.1.0";
  let modalEl = null;
  let unlistenProgress = null;

  function safeGet(k) { try { return window.localStorage.getItem(k); } catch (_e) { return null; } }
  function safeSet(k, v) { try { window.localStorage.setItem(k, v); } catch (_e) {} }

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

  function applyTheme(dark) {
    document.body.classList.toggle("dark", dark);
    safeSet("landedsku_theme", dark ? "dark" : "light");
    const ico = document.getElementById("icoTheme");
    if (ico) {
      ico.innerHTML = dark
        ? '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>'
        : '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>';
    }
  }

  function ensureUpdaterModalStyles() {
    if (document.getElementById("lsDesktopUpdaterStyle")) return;
    const style = document.createElement("style");
    style.id = "lsDesktopUpdaterStyle";
    style.textContent = [
      ".ls-upd-backdrop{position:fixed;inset:0;background:rgba(17,24,39,0.52);display:flex;align-items:center;justify-content:center;padding:16px;z-index:9999;backdrop-filter:blur(3px)}",
      ".ls-upd-backdrop[hidden]{display:none}",
      ".ls-upd-card{width:min(440px,100%);background:var(--surface);color:var(--ink);border:1px solid var(--border);border-radius:12px;padding:18px 20px;box-shadow:var(--shadow)}",
      ".ls-upd-title{margin:0 0 6px;font-size:16px;font-weight:700}",
      ".ls-upd-meta{font-size:12.5px;color:var(--muted);margin-bottom:10px}",
      ".ls-upd-notes{max-height:160px;overflow:auto;background:var(--sb-bg);border:1px solid var(--border);border-radius:8px;padding:10px 12px;font-size:13px;line-height:1.55;white-space:pre-wrap;margin-bottom:12px}",
      ".ls-upd-bar-wrap{height:7px;background:var(--surface-soft);border-radius:999px;overflow:hidden;margin-bottom:10px}",
      ".ls-upd-bar{height:100%;width:0%;background:var(--jade);transition:width 0.15s ease}",
      ".ls-upd-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}"
    ].join("");
    document.head.appendChild(style);
  }

  function ensureModal() {
    if (modalEl) return modalEl;
    ensureUpdaterModalStyles();
    modalEl = document.createElement("div");
    modalEl.className = "ls-upd-backdrop";
    modalEl.hidden = true;
    modalEl.setAttribute("role", "dialog");
    modalEl.setAttribute("aria-modal", "true");
    modalEl.innerHTML =
      '<div class="ls-upd-card">' +
        '<h3 class="ls-upd-title" id="lsUpdTitle">发现新版本</h3>' +
        '<div class="ls-upd-meta" id="lsUpdMeta"></div>' +
        '<div class="ls-upd-notes" id="lsUpdNotes"></div>' +
        '<div class="ls-upd-bar-wrap" id="lsUpdBarWrap" hidden><div class="ls-upd-bar" id="lsUpdBar"></div></div>' +
        '<div class="ls-upd-meta" id="lsUpdStatus" hidden></div>' +
        '<div class="ls-upd-actions">' +
          '<button type="button" class="btn" id="lsUpdLater">稍后再说</button>' +
          '<button type="button" class="btn btn-primary" id="lsUpdInstall">立即更新并重启</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(modalEl);
    modalEl.addEventListener("click", function (e) { if (e.target === modalEl) modalEl.hidden = true; });
    modalEl.querySelector("#lsUpdLater").addEventListener("click", function () { modalEl.hidden = true; });
    modalEl.querySelector("#lsUpdInstall").addEventListener("click", startInstall);
    return modalEl;
  }

  async function startInstall() {
    if (!invoke) return;
    const m = ensureModal();
    const installBtn = m.querySelector("#lsUpdInstall");
    const laterBtn = m.querySelector("#lsUpdLater");
    const barWrap = m.querySelector("#lsUpdBarWrap");
    const bar = m.querySelector("#lsUpdBar");
    const status = m.querySelector("#lsUpdStatus");
    installBtn.disabled = true;
    laterBtn.disabled = true;
    barWrap.hidden = false;
    status.hidden = false;
    status.textContent = "正在下载并校验更新签名…";
    bar.style.width = "10%";

    if (listen && !unlistenProgress) {
      try {
        unlistenProgress = await listen("updater://progress", function (evt) {
          const p = evt && evt.payload ? evt.payload : {};
          if (p.finished) {
            bar.style.width = "100%";
            status.textContent = "下载完成，正在安装并重启…";
            return;
          }
          if (p.total && p.total > 0) {
            const pct = Math.min(98, Math.max(5, Math.round((p.downloaded / p.total) * 100)));
            bar.style.width = pct + "%";
            status.textContent = "正在下载更新：" + pct + "%";
          } else if (p.downloaded) {
            status.textContent = "正在下载更新：" + Math.round(p.downloaded / 1024) + " KB";
          }
        });
      } catch (_err) {}
    }

    try {
      await invoke("install_app_update");
    } catch (err) {
      status.textContent = "更新失败：" + String(err || "未知错误");
      installBtn.disabled = false;
      laterBtn.disabled = false;
    }
  }

  function showUpdateModal(info) {
    const m = ensureModal();
    m.querySelector("#lsUpdTitle").textContent = "发现新版本 v" + (info.version || "");
    m.querySelector("#lsUpdMeta").textContent = "当前版本 v" + (info.current_version || currentVersion) + " → 新版本 v" + (info.version || "");
    m.querySelector("#lsUpdNotes").textContent = (info.body && String(info.body).trim()) || "包含最新跨境费率模型与财务终端体验优化，点击即可自动升级。";
    m.querySelector("#lsUpdBarWrap").hidden = true;
    m.querySelector("#lsUpdStatus").hidden = true;
    m.querySelector("#lsUpdInstall").disabled = false;
    m.querySelector("#lsUpdLater").disabled = false;
    m.hidden = false;
  }

  async function runCheck(silent) {
    const pill = document.getElementById("lsDesktopUpdateBtn");
    const label = document.getElementById("lsDesktopUpdateLabel");
    if (!invoke) {
      if (!silent && label) label.textContent = "v" + currentVersion + " · Web";
      return;
    }
    if (pill) pill.disabled = true;
    if (!silent && label) label.textContent = "检查中…";
    try {
      const info = await invoke("check_app_update");
      if (info && info.current_version) currentVersion = info.current_version;
      if (info && info.available) {
        if (pill) pill.classList.add("has-update");
        if (label) label.textContent = "新版本 v" + info.version;
        showUpdateModal(info);
      } else {
        if (pill) pill.classList.remove("has-update");
        if (label) label.textContent = silent ? ("v" + currentVersion) : ("v" + currentVersion + " 最新");
      }
    } catch (_err) {
      if (label) label.textContent = silent ? ("v" + currentVersion) : ("v" + currentVersion + " 离线");
    } finally {
      if (pill) pill.disabled = false;
    }
  }

  async function boot() {
    applyTheme(safeGet("landedsku_theme") === "dark");
    setView(safeGet("landedsku_active_view") || "single");

    document.querySelectorAll("[data-nav-view]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        setView(btn.getAttribute("data-nav-view"));
      });
    });

    // Quick proxy buttons in sidebar trigger real existing controls
    document.querySelectorAll("[data-click-proxy]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const target = document.getElementById(btn.getAttribute("data-click-proxy"));
        if (target) target.click();
      });
    });

    // Search filter for sidebar items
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

    // Keyboard shortcuts 1-4 (when not typing in inputs)
    window.addEventListener("keydown", function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < VIEWS.length) setView(VIEWS[idx]);
    });

    // When clicking preset demo buttons, switch back to Single SKU view so user immediately sees KPI impact
    ["btnTrapPreset", "btnHealthyPreset"].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.addEventListener("click", function () { setView("single"); });
    });
    const toBatch = document.getElementById("btnTeardownToBatch");
    if (toBatch) toBatch.addEventListener("click", function () { setView("batch"); });

    const updBtn = document.getElementById("lsDesktopUpdateBtn");
    if (updBtn) updBtn.addEventListener("click", function () { runCheck(false); });

    if (isTauri && invoke) {
      const wc = document.getElementById("lsWinControls");
      if (wc) wc.hidden = false;
      const minBtn = document.getElementById("lsWinMin");
      const maxBtn = document.getElementById("lsWinMax");
      const closeBtn = document.getElementById("lsWinClose");
      const dragSpacer = document.getElementById("tbDragSpacer");
      if (minBtn) minBtn.addEventListener("click", function () { invoke("window_minimize").catch(function () {}); });
      if (maxBtn) maxBtn.addEventListener("click", function () { invoke("window_toggle_maximize").catch(function () {}); });
      if (closeBtn) closeBtn.addEventListener("click", function () { invoke("window_close").catch(function () {}); });
      if (dragSpacer) dragSpacer.addEventListener("dblclick", function () { invoke("window_toggle_maximize").catch(function () {}); });

      try {
        const v = await invoke("get_app_version");
        if (v) currentVersion = String(v);
      } catch (_err) {}
      const label = document.getElementById("lsDesktopUpdateLabel");
      if (label) label.textContent = "v" + currentVersion;
      setTimeout(function () { runCheck(true); }, 3000);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
