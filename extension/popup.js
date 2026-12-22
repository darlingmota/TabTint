(() => {
  const extApi = typeof browser !== "undefined" ? browser : chrome;
  const DEFAULT_CONFIG = {
    enabled: true,
    updateOnScroll: true,
    stripHeightPx: 12,
    sites: {},
  };

  const els = {
    swatch: document.getElementById("swatch"),
    host: document.getElementById("host"),
    globalEnabled: document.getElementById("globalEnabled"),
    hexPill: document.getElementById("hexPill"),
    sourceLabel: document.getElementById("sourceLabel"),
    siteMode: document.getElementById("siteMode"),
    customColorRow: document.getElementById("customColorRow"),
    customColor: document.getElementById("customColor"),
    customColorHex: document.getElementById("customColorHex"),
    updateOnScroll: document.getElementById("updateOnScroll"),
    stripHeight: document.getElementById("stripHeight"),
    resampleBtn: document.getElementById("resampleBtn"),
  };

  let currentHost = "__local__";
  let currentTabId = null;
  let config = structuredClone(DEFAULT_CONFIG);

  function renderStatus({ detectedHex, appliedHex, source }) {
    const hex = appliedHex || detectedHex;
    els.hexPill.textContent = hex ? hex.toUpperCase() : "None";
    els.swatch.style.background = hex || "#646465";
    els.sourceLabel.textContent = source || "none";
  }

  function renderForm() {
    els.globalEnabled.checked = Boolean(config.enabled);
    els.updateOnScroll.checked = Boolean(config.updateOnScroll);
    els.stripHeight.value = String(config.stripHeightPx || 12);

    const site = config.sites?.[currentHost] || { mode: "auto" };
    els.siteMode.value = site.mode || "auto";
    els.customColorRow.classList.toggle("hidden", site.mode !== "custom");
    if (site.customColor) {
      els.customColor.value = site.customColor;
      els.customColorHex.value = site.customColor;
    }
  }

  async function saveConfig() {
    await extApi.storage.local.set({ safariTabTintConfig: config });
    if (currentTabId !== null) {
      try {
        const res = await extApi.tabs.sendMessage(currentTabId, { type: "RESAMPLE" });
        if (res) renderStatus(res);
      } catch {
        // Tab may not allow content scripts (e.g., Start Page)
      }
    }
  }

  async function init() {
    const stored = await extApi.storage.local.get("safariTabTintConfig");
    if (stored?.safariTabTintConfig) {
      config = { ...DEFAULT_CONFIG, ...stored.safariTabTintConfig };
    }

    const tabs = await extApi.tabs.query({ active: true, currentWindow: true });
    const tab = tabs?.[0];
    if (tab?.id != null) {
      currentTabId = tab.id;
      try {
        const u = new URL(tab.url || "");
        currentHost = u.hostname || "__local__";
      } catch {
        currentHost = "__local__";
      }
      els.host.textContent = currentHost;

      try {
        const status = await extApi.tabs.sendMessage(currentTabId, { type: "GET_STATUS" });
        if (status) {
          currentHost = status.host || currentHost;
          els.host.textContent = currentHost;
          renderStatus(status);
        }
      } catch {
        els.sourceLabel.textContent = "Unavailable on this page";
      }
    }

    renderForm();
  }

  els.globalEnabled.addEventListener("change", () => {
    config.enabled = els.globalEnabled.checked;
    saveConfig();
  });

  els.updateOnScroll.addEventListener("change", () => {
    config.updateOnScroll = els.updateOnScroll.checked;
    saveConfig();
  });

  els.stripHeight.addEventListener("change", () => {
    config.stripHeightPx = Number(els.stripHeight.value) || 12;
    saveConfig();
  });

  els.siteMode.addEventListener("change", () => {
    config.sites = config.sites || {};
    const prev = config.sites[currentHost] || {};
    config.sites[currentHost] = {
      ...prev,
      mode: els.siteMode.value,
      customColor: prev.customColor || els.customColor.value || "#00684a",
    };
    renderForm();
    saveConfig();
  });

  els.customColor.addEventListener("input", () => {
    els.customColorHex.value = els.customColor.value;
    config.sites = config.sites || {};
    config.sites[currentHost] = {
      ...(config.sites[currentHost] || {}),
      mode: "custom",
      customColor: els.customColor.value,
    };
    saveConfig();
  });

  els.customColorHex.addEventListener("change", () => {
    const val = els.customColorHex.value.trim();
    if (/^#[0-9a-f]{6}$/i.test(val)) {
      els.customColor.value = val;
      config.sites = config.sites || {};
      config.sites[currentHost] = {
        ...(config.sites[currentHost] || {}),
        mode: "custom",
        customColor: val,
      };
      saveConfig();
    }
  });

  els.resampleBtn.addEventListener("click", async () => {
    if (currentTabId === null) return;
    try {
      const res = await extApi.tabs.sendMessage(currentTabId, { type: "RESAMPLE" });
      if (res) renderStatus(res);
    } catch {
      els.sourceLabel.textContent = "Reload tab first";
    }
  });

  init();
})();
