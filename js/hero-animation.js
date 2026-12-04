/**
 * ホームヒーローアニメーション（hero-animation-v2）
 * - マント: cape-01〜12 / 160ms（1.92s ループ）。初期コマは fallback に合わせ cape-06
 * - 雲・草: CSS アニメーション（is-active 時のみ）。雲は -25% 位相で静止画と一致
 * - 草: 根元支点の rotate 振り子（左右同期 ±2deg / 7s）
 * - prefers-reduced-motion / 読み込み失敗時は fallback.png 静止画
 * - is-prepared → is-ready（静止切替）→ is-active（動き開始）の順でチラつきを防ぐ
 */
(function initHeroAnimation() {
  const root = document.querySelector("[data-hero-anim]");
  if (!root) {
    return;
  }

  const stage = root.querySelector(".hero-anim__stage");
  const fallback = root.querySelector(".hero-anim__fallback");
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
  /* fallback.png のマント位置に相当する初期コマ（cape-06 = index 5） */
  const INITIAL_CAPE_INDEX = 5;
  /* 雲ループ 120s の中点。fallback の -25% 位相と一致させる */
  const CLOUD_PHASE_DELAY = "-60s";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const cloudsTrack = root.querySelector(".hero-anim__clouds-track");

  let frameIndex = INITIAL_CAPE_INDEX;
  let rafId = 0;
  let lastFrameAt = 0;
  let running = false;
  let inView = true;
  let pageVisible = document.visibilityState !== "hidden";
  let revealToken = 0;

  function showFallbackOnly() {
    revealToken += 1;
    root.classList.remove("is-prepared", "is-ready", "is-active");
    stage.hidden = true;
    stopCape();
    resetCloudPhase(false);
  }

  function resetCloudPhase(active) {
    if (!cloudsTrack) {
      return;
    }
    if (!active) {
      cloudsTrack.style.removeProperty("animation");
      cloudsTrack.style.removeProperty("animation-delay");
      return;
    }
    /* いったん切ってから遅延付きで付け直し、開始位相を中点に固定する */
    cloudsTrack.style.animation = "none";
    void cloudsTrack.offsetWidth;
    cloudsTrack.style.removeProperty("animation");
    cloudsTrack.style.animationDelay = CLOUD_PHASE_DELAY;
  }

  function setActive(active) {
    const wasActive = root.classList.contains("is-active");
    root.classList.toggle("is-active", active);
    if (active && !wasActive) {
      resetCloudPhase(true);
      startCape();
    } else if (!active && wasActive) {
      resetCloudPhase(false);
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

  function waitAnimationFrames(count) {
    return new Promise((resolve) => {
      let left = count;
      function step() {
        left -= 1;
        if (left <= 0) {
          resolve();
          return;
        }
        window.requestAnimationFrame(step);
      }
      window.requestAnimationFrame(step);
    });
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

  /**
   * Safari 等で decode 後も GPU アップロードが遅れる場合があるため、
   * createImageBitmap で一度展開してウォームアップする。
   */
  function warmDecodedImage(img) {
    if (typeof createImageBitmap !== "function") {
      return Promise.resolve(img);
    }
    return createImageBitmap(img)
      .then((bitmap) => {
        bitmap.close();
        return img;
      })
      .catch(() => img);
  }

  function layersAreReady() {
    return layerImages.every((img) => img.complete && img.naturalWidth > 0);
  }

  /**
   * 1) fallback の下でステージを実描画（is-prepared）
   * 2) 静止画のまま表に出す（is-ready）
   * 3) 次フレームで動きを開始（is-active）
   */
  function revealStageWhenPainted() {
    if (reduceMotion.matches) {
      showFallbackOnly();
      return;
    }

    const token = revealToken + 1;
    revealToken = token;

    paintCape(INITIAL_CAPE_INDEX);
    stage.hidden = false;
    root.classList.add("is-prepared");

    waitAnimationFrames(2)
      .then(() => {
        if (token !== revealToken || reduceMotion.matches) {
          return null;
        }
        const initialCape = capeFrames[INITIAL_CAPE_INDEX];
        if (
          !(
            initialCape &&
            initialCape.classList.contains("is-active") &&
            initialCape.naturalWidth > 0 &&
            layersAreReady()
          )
        ) {
          showFallbackOnly();
          return null;
        }
        /* 静止状態でフォールバックと入れ替え（この時点では is-active にしない） */
        root.classList.add("is-ready");
        return waitAnimationFrames(2);
      })
      .then((ok) => {
        if (ok === null || token !== revealToken || reduceMotion.matches) {
          return;
        }
        if (!root.classList.contains("is-ready")) {
          return;
        }
        updatePlayback();
      });
  }

  const preloadTargets = fallback ? [fallback, ...layerImages] : layerImages;

  Promise.all(preloadTargets.map(preload))
    .then((images) => Promise.all(images.map(warmDecodedImage)))
    .then(() => {
      revealStageWhenPainted();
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
