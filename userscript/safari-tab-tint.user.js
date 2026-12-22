// ==UserScript==
// @name         Safari Tab Tint
// @namespace    https://darlingmota.com/safari-tab-tint
// @version      1.0.0
// @description  Makes Safari's tab bar match each website's top color.
// @author       Darling Mota
// @match        *://*/*
// @run-at       document-end
// @noframes
// @grant        none
// ==/UserScript==

(() => {
  "use strict";

  if (window.top !== window || !document.documentElement) return;
  if (window.__safariTabTintUserScript) return;
  window.__safariTabTintUserScript = true;

  // Settings
  const SETTINGS = {
    enabled: true,
    updateOnScroll: true,
    stripHeightPx: 12, // 12px is tall enough for Safari to pick up reliably
    // Optional per-site overrides:
    //   "www.mongodb.com": "#00684a"   -> force exact hex color
    //   "example.com": false           -> disable on this site
    overrides: {},
  };

  const SENTINEL_ID = "__safari-tab-tint-bar";
  const META_ATTR = "data-safari-tab-tint";
  const HOST = location.hostname || "__local__";
  let runtimeEnabled = SETTINGS.enabled;
  let lastAppliedHex = null;
  let rafId = null;
  let debounceTimer = null;

  function clampByte(n) {
    return Math.max(0, Math.min(255, Math.round(n || 0)));
  }

  function parseColor(str) {
    if (!str || typeof str !== "string") return null;
    str = str.trim();
    if (str === "transparent" || str === "none") return { r: 0, g: 0, b: 0, a: 0 };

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

  function rgbToHex({ r, g, b }) {
    return "#" + [r, g, b].map((v) => clampByte(v).toString(16).padStart(2, "0")).join("");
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

  function extractGradientColor(bgImage) {
    if (!bgImage || bgImage === "none" || !bgImage.includes("gradient")) return null;
    const match = bgImage.match(/rgba?\([^)]+\)|hsla?\([^)]+\)|#[0-9a-f]{3,8}\b/i);
    if (!match) return null;
    const c = parseColor(match[0]);
    return c && c.a >= 0.25 ? c : null;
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
      if (!bg || bg.a < 0.05) bg = extractGradientColor(style.backgroundImage);
      if (!bg || bg.a < 0.05) continue;

      const effective = { r: bg.r, g: bg.g, b: bg.b, a: bg.a * opacity };
      layers.push(effective);
      if (effective.a >= 0.98) break;
    }
    if (!layers.length) return null;
    let acc = layers[layers.length - 1];
    for (let i = layers.length - 2; i >= 0; i--) acc = blendOver(layers[i], acc);
    return acc.a >= 0.25 ? { r: acc.r, g: acc.g, b: acc.b, a: 1 } : null;
  }

  function sampleTopEdgeVisual() {
    const w = window.innerWidth;
    if (w < 60) return null;
    const xs = [0.08, 0.28, 0.5, 0.72, 0.92].map((f) => Math.max(1, Math.min(w - 2, Math.round(w * f))));
    for (const y of [2, 10]) {
      const samples = [];
      for (const x of xs) {
        const c = sampleColorAtPoint(x, y);
        if (c) samples.push(c);
      }
      if (samples.length < 3) continue;
      const clusters = [];
      for (const c of samples) {
        let matched = clusters.find((cl) => colorDistSq(cl.rep, c) <= 324);
        if (matched) matched.items.push(c);
        else clusters.push({ rep: c, items: [c] });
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

  function getMetaThemeColor() {
    const metas = document.querySelectorAll(`meta[name="theme-color"]:not([${META_ATTR}])`);
    for (const meta of metas) {
      const media = meta.getAttribute("media");
      if (media && !window.matchMedia(media).matches) continue;
      const parsed = parseColor(meta.getAttribute("content"));
      if (parsed && parsed.a >= 0.5) return parsed;
    }
    return null;
  }

  function detectHex() {
    if (!runtimeEnabled) return null;
    const override = SETTINGS.overrides[HOST];
    if (override === false) return null;
    if (typeof override === "string") {
      const parsed = parseColor(override);
      if (parsed) return rgbToHex(parsed);
    }

    const visual = sampleTopEdgeVisual();
    if (visual) return rgbToHex(visual);

    const meta = getMetaThemeColor();
    if (meta) return rgbToHex(meta);

    for (const el of [document.body, document.documentElement]) {
      if (!el) continue;
      const bg = parseColor(getComputedStyle(el).backgroundColor);
      if (bg && bg.a >= 0.5) return rgbToHex(bg);
    }
    return null;
  }

  function applyTint(hex) {
    const inFullscreen = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    let el = document.getElementById(SENTINEL_ID);

    if (!hex || inFullscreen) {
      if (el) el.style.setProperty("display", "none", "important");
      const meta = document.head?.querySelector(`meta[name="theme-color"][${META_ATTR}="1"]`);
      if (meta) meta.remove();
      lastAppliedHex = null;
      return;
    }

    if (!el) {
      el = document.createElement("div");
      el.id = SENTINEL_ID;
      el.setAttribute("aria-hidden", "true");
      document.documentElement.appendChild(el);
    }

    if (lastAppliedHex !== hex || el.style.display === "none") {
      el.style.cssText = [
        "position: fixed !important",
        "top: 0 !important",
        "left: 0 !important",
        "right: 0 !important; width: 100% !important",
        `height: ${Math.max(3, SETTINGS.stripHeightPx)}px !important`,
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

      if (document.head) {
        let meta = document.head.querySelector(`meta[name="theme-color"][${META_ATTR}="1"]`);
        if (!meta) {
          meta = document.createElement("meta");
          meta.name = "theme-color";
          meta.setAttribute(META_ATTR, "1");
          document.head.appendChild(meta);
        }
        meta.content = hex;
      }

      lastAppliedHex = hex;
    }
  }

  function refresh() {
    applyTint(detectHex());
  }

  function scheduleRefresh(delayMs = 120) {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(refresh);
    }, delayMs);
  }

  // Keyboard shortcut: Ctrl+Option+T to toggle tinting on/off
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.altKey && e.code === "KeyT") {
      runtimeEnabled = !runtimeEnabled;
      lastAppliedHex = null;
      refresh();
    }
  });

  window.addEventListener("scroll", () => { if (SETTINGS.updateOnScroll) scheduleRefresh(100); }, { passive: true });
  window.addEventListener("resize", () => scheduleRefresh(200), { passive: true });
  document.addEventListener("fullscreenchange", () => scheduleRefresh(50));
  document.addEventListener("webkitfullscreenchange", () => scheduleRefresh(50));
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => scheduleRefresh(100));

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

  const observer = new MutationObserver(() => scheduleRefresh(200));
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
  if (document.body) {
    observer.observe(document.body, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
  }

  refresh();
  setTimeout(refresh, 400);
  setTimeout(refresh, 1500);
})();
