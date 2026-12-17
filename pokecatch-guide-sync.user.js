// ==UserScript==
// @name         Poke'Catch 攻略百科自动同步存档
// @namespace    https://github.com/leibnizxu-ship-it/Pokecatch-guide
// @version      1.2.0
// @description  自动将 pokecatch-online.app 的最新游戏存档（仅 gachamon-save-v1，不含登录凭证）同步到更新版 Pokecatch-guide 攻略页（默认 23Byz GitHub Pages，可在油猴菜单切换地址）
// @match        https://pokecatch-online.app/*
// @match        https://23byz.github.io/Pokecatch-guide/*
// @match        https://leibnizxu-ship-it.github.io/Pokecatch-guide/*
// @match        http://localhost:3000/*
// @match        http://localhost:8090/*
// @match        http://127.0.0.1:3000/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==

(function () {
  "use strict";

  const STORAGE_KEY = "pokecatch_guide_synced_save_v1";
  const TIME_KEY = "pokecatch_guide_synced_at_v1";
  const GUIDE_URL_KEY = "pokecatch_guide_target_url_v1";
  // 默认打开你更新后的版本；可在油猴菜单「设置攻略页地址」里改成 localhost:3000 或上游原版
  const DEFAULT_GUIDE_URL = "https://23byz.github.io/Pokecatch-guide/";
  const GUIDE_PRESETS = [
    ["更新版 · 23Byz GitHub Pages", "https://23byz.github.io/Pokecatch-guide/"],
    ["本地更新版 · http://localhost:3000/", "http://localhost:3000/"],
    ["上游原版 · leibnizxu-ship-it", "https://leibnizxu-ship-it.github.io/Pokecatch-guide/"]
  ];
  const host = location.hostname;

  function getGuideUrl() {
    try {
      return (GM_getValue(GUIDE_URL_KEY, DEFAULT_GUIDE_URL) || DEFAULT_GUIDE_URL).trim() || DEFAULT_GUIDE_URL;
    } catch (_) {
      return DEFAULT_GUIDE_URL;
    }
  }

  function setGuideUrl(url) {
    try {
      GM_setValue(GUIDE_URL_KEY, url || DEFAULT_GUIDE_URL);
    } catch (_) {}
  }

  function registerGuideUrlMenu() {
    if (typeof GM_registerMenuCommand !== "function") return;
    try {
      GM_registerMenuCommand("设置攻略页地址（当前：" + getGuideUrl() + "）", () => {
        const input = prompt(
          "输入攻略页地址（留空恢复默认更新版）：\n" + GUIDE_PRESETS.map((p) => p[0] + "：\n" + p[1]).join("\n"),
          getGuideUrl()
        );
        if (input === null) return;
        setGuideUrl(input.trim());
        alert("已保存，攻略页地址：" + getGuideUrl());
      });
      GUIDE_PRESETS.forEach(([label, url]) => {
        GM_registerMenuCommand("使用 " + label, () => {
          setGuideUrl(url);
          alert("已切换，攻略页地址：" + getGuideUrl());
        });
      });
    } catch (_) {}
  }

  if (host === "pokecatch-online.app") {
    let lastHash = "";

    function syncFromGame() {
      try {
        const raw = localStorage.getItem("gachamon-save-v1");
        if (!raw) return;
        const quickSig = `${raw.length}:${raw.slice(0, 80)}:${raw.slice(-80)}`;
        if (quickSig === lastHash) return;
        lastHash = quickSig;
        GM_setValue(STORAGE_KEY, raw);
        GM_setValue(TIME_KEY, new Date().toISOString());
      } catch (_) {}
    }

    syncFromGame();
    setInterval(syncFromGame, 5000);
    window.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") syncFromGame();
    });

    registerGuideUrlMenu();

    // Add a discreet floating button to jump to the guide
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "📊 同步到攻略页";
    Object.assign(btn.style, {
      position: "fixed",
      right: "14px",
      bottom: "14px",
      zIndex: "99999",
      padding: "7px 12px",
      borderRadius: "999px",
      border: "1px solid rgba(255,255,255,0.28)",
      background: "#18202c",
      color: "#ffffff",
      fontSize: "12px",
      fontWeight: "600",
      cursor: "pointer",
      boxShadow: "0 4px 14px rgba(0,0,0,0.25)",
      opacity: "0.86"
    });
    btn.addEventListener("mouseenter", () => (btn.style.opacity = "1"));
    btn.addEventListener("mouseleave", () => (btn.style.opacity = "0.86"));
    btn.addEventListener("click", () => {
      syncFromGame();
      window.open(getGuideUrl(), "pokecatch_guide");
    });
    document.body.appendChild(btn);
  } else {
    registerGuideUrlMenu();

    // Guide page side: inject latest save whenever loaded, focused, or updated
    function pushToGuide() {
      const saveJson = GM_getValue(STORAGE_KEY, "");
      if (!saveJson) return;
      const syncedAt = GM_getValue(TIME_KEY, "");
      window.postMessage(
        {
          type: "pokecatch-save-sync",
          saveJson,
          syncedAt,
          source: "userscript"
        },
        "*"
      );
    }

    setTimeout(pushToGuide, 250);
    window.addEventListener("focus", pushToGuide);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") pushToGuide();
    });
    if (typeof GM_addValueChangeListener === "function") {
      GM_addValueChangeListener(STORAGE_KEY, () => pushToGuide());
    }
  }
})();
