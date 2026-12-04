/**
 * ホームヒーローアニメーション
 * - マント: 12コマ / 160ms（1.92s ループ）
 * - 雲・草木: CSS アニメーション（is-active 時のみ）
 * - prefers-reduced-motion / 読み込み失敗時は cape_01 静止画
 */
(function initHeroAnimation() {
  const root = document.querySelector("[data-hero-anim]");
  if (!root) {
    return;
  }

  const stage = root.querySelector(".hero-anim__stage");
  const capeFrames = Array.from(root.querySelectorAll(".hero-anim__cape-frame"));
  const layerImages = Array.from(
    root.querySelectorAll(
      ".hero-anim__sky, .hero-anim__character, .hero-anim__plant, .hero-anim__clouds-track img, .hero-anim__cape-frame"
    )
  );

  if (!stage || capeFrames.length === 0) {
    return;
  }

  const FRAME_MS = 160;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let frameIndex = 0;
  let rafId = 0;
  let lastFrameAt = 0;
  let running = false;
  let inView = true;
  let pageVisible = document.visibilityState !== "hidden";

  function showFallbackOnly() {
    root.classList.remove("is-ready", "is-active");
    stage.hidden = true;
    stopCape();
  }

  function setActive(active) {
    root.classList.toggle("is-active", active);
    if (active) {
      startCape();
    } else {
      stopCape();
    }
  }

  function updatePlayback() {
    if (reduceMotion.matches) {
      showFallbackOnly();
      return;
    }
    if (!root.classList.contains("is-ready")) {
      return;
    }
    setActive(inView && pageVisible);
  }

  function paintCape(index) {
    const next = ((index % capeFrames.length) + capeFrames.length) % capeFrames.length;
    capeFrames.forEach((frame, i) => {
      frame.classList.toggle("is-active", i === next);
    });
    frameIndex = next;
  }

  function tick(now) {
    if (!running) {
      return;
    }
    if (!lastFrameAt) {
      lastFrameAt = now;
    }
    const elapsed = now - lastFrameAt;
    if (elapsed >= FRAME_MS) {
      const steps = Math.floor(elapsed / FRAME_MS);
      paintCape(frameIndex + steps);
      lastFrameAt += steps * FRAME_MS;
    }
    rafId = window.requestAnimationFrame(tick);
  }

  function startCape() {
    if (running || reduceMotion.matches) {
      return;
    }
    running = true;
    lastFrameAt = 0;
    rafId = window.requestAnimationFrame(tick);
  }

  function stopCape() {
    running = false;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastFrameAt = 0;
  }

  function preload(img) {
    if (img.complete && img.naturalWidth > 0) {
      return Promise.resolve(img);
    }
    return new Promise((resolve, reject) => {
      const onLoad = () => {
        cleanup();
        resolve(img);
      };
      const onError = () => {
        cleanup();
        reject(new Error("hero image failed: " + (img.currentSrc || img.src)));
      };
      const cleanup = () => {
        img.removeEventListener("load", onLoad);
        img.removeEventListener("error", onError);
      };
      img.addEventListener("load", onLoad);
      img.addEventListener("error", onError);
    }).then((loaded) => {
      if (typeof loaded.decode === "function") {
        return loaded.decode().then(() => loaded).catch(() => loaded);
      }
      return loaded;
    });
  }

  Promise.all(layerImages.map(preload))
    .then(() => {
      if (reduceMotion.matches) {
        showFallbackOnly();
        return;
      }
      stage.hidden = false;
      root.classList.add("is-ready");
      paintCape(0);
      updatePlayback();
    })
    .catch(() => {
      showFallbackOnly();
    });

  document.addEventListener("visibilitychange", () => {
    pageVisible = document.visibilityState !== "hidden";
    updatePlayback();
  });

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.target === root) {
            inView = entry.isIntersecting && entry.intersectionRatio > 0;
            updatePlayback();
          }
        });
      },
      { threshold: 0.01 }
    );
    observer.observe(root);
  }

  if (typeof reduceMotion.addEventListener === "function") {
    reduceMotion.addEventListener("change", updatePlayback);
  } else if (typeof reduceMotion.addListener === "function") {
    reduceMotion.addListener(updatePlayback);
  }
})();
