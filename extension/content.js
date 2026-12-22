(() => {
  "use strict";

  // Only run in top-level HTML documents
  if (window.top !== window || !document.documentElement) return;
  if (window.__safariTabTintInitialized) return;
  window.__safariTabTintInitialized = true;

  const SENTINEL_ID = "__safari-tab-tint-bar";
  const META_ATTR = "data-safari-tab-tint";
  const HOST = location.hostname || "__local__";
  const extApi = typeof browser !== "undefined" ? browser : (typeof chrome !== "undefined" ? chrome : null);

  const DEFAULT_CONFIG = {
    enabled: true,
    updateOnScroll: true,
    stripHeightPx: 12, // 12px is tall enough for Safari to pick up reliably
    sites: {},        // { [hostname]: { mode: "auto" | "brand" | "custom" | "off", customColor?: "#00684a" } }
  };

  let config = structuredClone(DEFAULT_CONFIG);
  let lastAppliedHex = null;
  let lastDetectedHex = null;
  let lastSource = "none";
  let rafId = null;
  let debounceTimer = null;

  // Color helpers

  function parseColor(str) {
    if (!str || typeof str !== "string") return null;
    str = str.trim();
    if (str === "transparent" || str === "none") return { r: 0, g: 0, b: 0, a: 0 };

    // RGB / RGBA
    const rgbMatch = str.match(
      /^rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)(?:[\s,/]+([\d.]+%?))?\s*\)$/i
    );
    if (rgbMatch) {
      const ch = (v) => (v.endsWith("%") ? Math.round((parseFloat(v) / 100) * 255) : Math.round(parseFloat(v)));
      let a = 1;
      if (rgbMatch[4] !== undefined) {
        a = rgbMatch[4].endsWith("%") ? parseFloat(rgbMatch[4]) / 100 : parseFloat(rgbMatch[4]);
      }
      return {
        r: clampByte(ch(rgbMatch[1])),
        g: clampByte(ch(rgbMatch[2])),
        b: clampByte(ch(rgbMatch[3])),
        a: Math.max(0, Math.min(1, isNaN(a) ? 1 : a)),
      };
    }

    // Hex #rgb, #rgba, #rrggbb, #rrggbbaa
    const hexMatch = str.match(/^#([0-9a-f]{3,8})$/i);
    if (hexMatch) {
      const h = hexMatch[1];
      if (h.length === 3 || h.length === 4) {
        return {
          r: parseInt(h[0] + h[0], 16),
          g: parseInt(h[1] + h[1], 16),
          b: parseInt(h[2] + h[2], 16),
          a: h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1,
        };
      }
      if (h.length === 6 || h.length === 8) {
        return {
          r: parseInt(h.slice(0, 2), 16),
          g: parseInt(h.slice(2, 4), 16),
          b: parseInt(h.slice(4, 6), 16),
          a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
        };
      }
    }

    // Fallback via temporary canvas/element parsing for oklch(), display-p3, hsl(), named colors
    try {
      const ctx = parseColor._ctx || (parseColor._ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true }));
      if (ctx) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = "rgba(0,0,0,0)";
        ctx.fillStyle = str;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
      }
    } catch {
      // Ignore
    }
    return null;
  }

  function clampByte(n) {
    return Math.max(0, Math.min(255, Math.round(n || 0)));
  }

  function rgbToHex({ r, g, b }) {
    return (
      "#" +
      [r, g, b]
        .map((v) => clampByte(v).toString(16).padStart(2, "0"))
        .join("")
    );
  }

  function blendOver(fg, bg) {
    const a = fg.a;
    if (a >= 0.995) return { r: fg.r, g: fg.g, b: fg.b, a: 1 };
    const outA = a + bg.a * (1 - a);
    if (outA <= 0) return { r: 0, g: 0, b: 0, a: 0 };
    return {
      r: Math.round((fg.r * a + bg.r * bg.a * (1 - a)) / outA),
      g: Math.round((fg.g * a + bg.g * bg.a * (1 - a)) / outA),
      b: Math.round((fg.b * a + bg.b * bg.a * (1 - a)) / outA),
      a: outA,
    };
  }

  function colorDistSq(a, b) {
    const dr = a.r - b.r;
    const dg = a.g - b.g;
    const db = a.b - b.b;
    return dr * dr + dg * dg + db * db;
  }

  function getLuma({ r, g, b }) {
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }

  function getSaturation({ r, g, b }) {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    return max === 0 ? 0 : (max - min) / max;
  }

  function extractGradientColor(bgImage) {
    if (!bgImage || bgImage === "none" || !bgImage.includes("gradient")) return null;
    // Match first rgb()/rgba()/hsl()/hsla()/#hex color stop in gradient
    const match = bgImage.match(/rgba?\([^)]+\)|hsla?\([^)]+\)|#[0-9a-f]{3,8}\b/i);
    if (!match) return null;
    const c = parseColor(match[0]);
    return c && c.a >= 0.25 ? c : null;
  }

  // Top-edge color detection

  function getSiteSettings() {
    return config.sites?.[HOST] || { mode: "auto" };
  }

  function getMetaThemeColor() {
    const metas = document.querySelectorAll(`meta[name="theme-color"]:not([${META_ATTR}])`);
    for (const meta of metas) {
      const media = meta.getAttribute("media");
      if (media && !window.matchMedia(media).matches) continue;
      const content = meta.getAttribute("content");
      const parsed = parseColor(content);
      if (parsed && parsed.a >= 0.5) return parsed;
    }
    return null;
  }

  function sampleColorAtPoint(x, y) {
    const elements = document.elementsFromPoint(x, y);
    const layers = [];

    for (const el of elements) {
      if (!el || el.id === SENTINEL_ID) continue;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const opacity = parseFloat(style.opacity);
      if (isNaN(opacity) || opacity < 0.1) continue;

      let bg = parseColor(style.backgroundColor);
      if (!bg || bg.a < 0.05) {
        bg = extractGradientColor(style.backgroundImage);
      }
      if (!bg || bg.a < 0.05) continue;

      const effective = { r: bg.r, g: bg.g, b: bg.b, a: bg.a * opacity };
      layers.push(effective);
      if (effective.a >= 0.98) break;
    }

    if (!layers.length) return null;

    // Composite front-to-back over white/dark fallback
    let acc = layers[layers.length - 1];
    for (let i = layers.length - 2; i >= 0; i--) {
      acc = blendOver(layers[i], acc);
    }
    return acc.a >= 0.25 ? { r: acc.r, g: acc.g, b: acc.b, a: 1 } : null;
  }

  function sampleTopEdgeVisual() {
    const w = window.innerWidth;
    if (w < 60) return null;

    // Sample 5 points horizontally at y = 2px (and y = 10px fallback if top 2px is a hairline border)
    const xs = [0.08, 0.28, 0.5, 0.72, 0.92].map((f) => Math.max(1, Math.min(w - 2, Math.round(w * f))));
    for (const y of [2, 10]) {
      const samples = [];
      for (const x of xs) {
        const c = sampleColorAtPoint(x, y);
        if (c) samples.push(c);
      }
      if (samples.length < 3) continue;

      // Cluster similar colors (threshold ~18 RGB distance)
      const clusters = [];
      for (const c of samples) {
        let matched = null;
        for (const cl of clusters) {
          if (colorDistSq(cl.rep, c) <= 324) {
            matched = cl;
            break;
          }
        }
        if (matched) {
          matched.items.push(c);
        } else {
          clusters.push({ rep: c, items: [c] });
        }
      }
      clusters.sort((a, b) => b.items.length - a.items.length);
      const top = clusters[0];
      if (top && top.items.length >= 3) {
        const avg = top.items.reduce(
          (acc, c) => ({ r: acc.r + c.r, g: acc.g + c.g, b: acc.b + c.b }),
          { r: 0, g: 0, b: 0 }
        );
        return {
          r: Math.round(avg.r / top.items.length),
          g: Math.round(avg.g / top.items.length),
          b: Math.round(avg.b / top.items.length),
          a: 1,
        };
      }
    }
    return null;
  }

  function findHeaderFallbackColor() {
    const selectors = [
      "[role='banner']",
      "header",
      "nav",
      ".navbar",
      ".topbar",
      ".announcement",
      "[class*='Banner']",
      "[class*='banner']",
    ];
    const minWidth = window.innerWidth * 0.7;
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el || el.id === SENTINEL_ID) continue;
      const rect = el.getBoundingClientRect();
      if (rect.height < 16 || rect.width < minWidth || rect.top > 80 || rect.bottom <= 0) continue;
      const style = getComputedStyle(el);
      const bg = parseColor(style.backgroundColor) || extractGradientColor(style.backgroundImage);
      if (bg && bg.a >= 0.5) return { r: bg.r, g: bg.g, b: bg.b, a: 1 };
    }
    return null;
  }

  function getRootFallbackColor() {
    for (const el of [document.body, document.documentElement]) {
      if (!el) continue;
      const bg = parseColor(getComputedStyle(el).backgroundColor);
      if (bg && bg.a >= 0.5) return { r: bg.r, g: bg.g, b: bg.b, a: 1 };
    }
    return null;
  }

  function detectColor() {
    const site = getSiteSettings();
    if (!config.enabled || site.mode === "off") {
      return { hex: null, source: "disabled" };
    }

    if (site.mode === "custom" && site.customColor) {
      const parsed = parseColor(site.customColor);
      if (parsed) return { hex: rgbToHex(parsed), source: "custom" };
    }

    if (site.mode === "brand") {
      const meta = getMetaThemeColor();
      if (meta) return { hex: rgbToHex(meta), source: "meta-theme-color" };
    }

    // Auto mode: sample the actual rendered pixels/elements at the top edge
    const visual = sampleTopEdgeVisual();
    if (visual) {
      // If mode is "brand" and visual is plain white/gray, still try meta theme-color
      if (site.mode === "brand" && getSaturation(visual) < 0.08 && getLuma(visual) > 220) {
        const meta = getMetaThemeColor();
        if (meta && getSaturation(meta) >= 0.15) {
          return { hex: rgbToHex(meta), source: "meta-theme-color" };
        }
      }
      return { hex: rgbToHex(visual), source: "top-edge" };
    }

    const header = findHeaderFallbackColor();
    if (header) return { hex: rgbToHex(header), source: "header" };

    const meta = getMetaThemeColor();
    if (meta) return { hex: rgbToHex(meta), source: "meta-theme-color" };

    const root = getRootFallbackColor();
    if (root) return { hex: rgbToHex(root), source: "root" };

    return { hex: null, source: "none" };
  }

  // Inject fixed top strip + theme-color meta fallback

  function ensureSentinel() {
    let el = document.getElementById(SENTINEL_ID);
    if (!el) {
      el = document.createElement("div");
      el.id = SENTINEL_ID;
      el.setAttribute("aria-hidden", "true");
      document.documentElement.appendChild(el);
    }
    return el;
  }

  function applyTint(hex, source) {
    lastDetectedHex = hex;
    lastSource = source;

    const inFullscreen = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    const el = document.getElementById(SENTINEL_ID);

    if (!hex || inFullscreen) {
      // Use display:none instead of opacity:0 so Safari actually clears the tint
      if (el) el.style.setProperty("display", "none", "important");
      removeInjectedMeta();
      lastAppliedHex = null;
      return;
    }

    const heightPx = Math.max(7, Math.min(20, Number(config.stripHeightPx) || 12));
    const existing = document.getElementById(SENTINEL_ID);
    const needsUpdate = !existing || lastAppliedHex !== hex || existing.style.display === "none" || existing.dataset.heightPx !== String(heightPx);

    if (needsUpdate) {
      // Replace the node when the color changes so Safari doesn't stick on the old one
      if (existing) existing.remove();
      const sentinel = document.createElement("div");
      sentinel.id = SENTINEL_ID;
      sentinel.setAttribute("aria-hidden", "true");
      sentinel.dataset.heightPx = String(heightPx);
      sentinel.style.cssText = [
        "position: fixed !important",
        "top: 0 !important",
        "left: 0 !important",
        "right: 0 !important",
        "width: 100% !important",
        `height: ${heightPx}px !important`,
        "margin: 0 !important",
        "padding: 0 !important",
        "border: 0 !important",
        "outline: 0 !important",
        "box-shadow: none !important",
        `background-color: ${hex} !important`,
        "background-image: none !important",
        "backdrop-filter: none !important",
        "-webkit-backdrop-filter: none !important",
        "opacity: 1 !important",
        "visibility: visible !important",
        "display: block !important",
        "pointer-events: none !important",
        "z-index: 2147483647 !important",
        "transition: none !important",
        "animation: none !important",
      ].join("; ");
      (document.body || document.documentElement).appendChild(sentinel);

      updateInjectedMeta(hex);
      lastAppliedHex = hex;
    }
  }

  function updateInjectedMeta(hex) {
    if (!document.head) return;
    let meta = document.head.querySelector(`meta[name="theme-color"][${META_ATTR}="1"]`);
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      meta.setAttribute(META_ATTR, "1");
      document.head.appendChild(meta);
    }
    if (meta.content !== hex) meta.content = hex;
  }

  function removeInjectedMeta() {
    const meta = document.head?.querySelector(`meta[name="theme-color"][${META_ATTR}="1"]`);
    if (meta) meta.remove();
  }

  function refresh() {
    const { hex, source } = detectColor();
    applyTint(hex, source);
  }

  function scheduleRefresh(delayMs = 120) {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(refresh);
    }, delayMs);
  }

  // Storage and popup messages

  async function loadConfig() {
    if (extApi?.storage?.local) {
      try {
        const stored = await extApi.storage.local.get("safariTabTintConfig");
        if (stored?.safariTabTintConfig) {
          config = { ...DEFAULT_CONFIG, ...stored.safariTabTintConfig };
        }
      } catch {
        // Fallback to defaults
      }
    }
  }

  if (extApi?.storage?.onChanged) {
    extApi.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.safariTabTintConfig?.newValue) {
        config = { ...DEFAULT_CONFIG, ...changes.safariTabTintConfig.newValue };
        lastAppliedHex = null;
        refresh();
      }
    });
  }

  if (extApi?.runtime?.onMessage) {
    extApi.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg?.type === "GET_STATUS") {
        sendResponse({
          host: HOST,
          detectedHex: lastDetectedHex,
          appliedHex: lastAppliedHex,
          source: lastSource,
          config,
        });
        return true;
      }
      if (msg?.type === "RESAMPLE") {
        lastAppliedHex = null;
        refresh();
        sendResponse({
          host: HOST,
          detectedHex: lastDetectedHex,
          appliedHex: lastAppliedHex,
          source: lastSource,
        });
        return true;
      }
    });
  }

  // Scroll, navigation, and DOM listeners

  window.addEventListener(
    "scroll",
    () => {
      if (config.updateOnScroll) scheduleRefresh(100);
    },
    { passive: true }
  );

  window.addEventListener("resize", () => scheduleRefresh(200), { passive: true });
  document.addEventListener("fullscreenchange", () => scheduleRefresh(50));
  document.addEventListener("webkitfullscreenchange", () => scheduleRefresh(50));

  const colorSchemeMql = window.matchMedia("(prefers-color-scheme: dark)");
  colorSchemeMql.addEventListener?.("change", () => scheduleRefresh(100));

  // SPA navigation detection
  for (const fnName of ["pushState", "replaceState"]) {
    const orig = history[fnName];
    if (typeof orig === "function") {
      history[fnName] = function (...args) {
        const res = orig.apply(this, args);
        scheduleRefresh(250);
        return res;
      };
    }
  }
  window.addEventListener("popstate", () => scheduleRefresh(250));
  window.addEventListener("hashchange", () => scheduleRefresh(150));

  // Watch root/body class/style/theme attribute changes & sentinel removal
  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === "attributes") {
        scheduleRefresh(200);
        return;
      }
      if (m.type === "childList") {
        if (!document.getElementById(SENTINEL_ID) && lastAppliedHex) {
          lastAppliedHex = null;
          scheduleRefresh(150);
          return;
        }
      }
    }
  });

  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class", "style", "data-theme", "data-color-mode"],
    childList: true,
  });

  if (document.body) {
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme", "data-color-mode"],
    });
  }

  // Initial run + delayed passes for headers that render after hydration
  loadConfig().then(() => {
    refresh();
    setTimeout(refresh, 400);
    setTimeout(refresh, 1500);
  });
})();
