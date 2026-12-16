"use client";

/** Detect if the app is running inside an installed Home Screen PWA window. */
export function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    nav.standalone === true
  );
}

/** Detect Safari or Chrome on iPhone/iPad for Add-to-Home-Screen guidance. */
export function isIosSafariOrChrome(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

function collectLoadedNextStaticUrls(): string[] {
  if (typeof window === "undefined" || typeof performance === "undefined") {
    return [];
  }
  const urls = new Set<string>();
  const origin = window.location.origin;

  for (const entry of performance.getEntriesByType("resource")) {
    try {
      const parsed = new URL(entry.name, origin);
      if (parsed.origin === origin && parsed.pathname.startsWith("/_next/static/")) {
        urls.add(parsed.pathname + parsed.search);
      }
    } catch {
      // ignore malformed URL
    }
  }

  for (const el of document.querySelectorAll<HTMLElement>(
    'script[src*="/_next/static/"], link[href*="/_next/static/"]',
  )) {
    const raw =
      el instanceof HTMLScriptElement
        ? el.src
        : el instanceof HTMLLinkElement
          ? el.href
          : "";
    if (!raw) continue;
    try {
      const parsed = new URL(raw, origin);
      if (parsed.origin === origin && parsed.pathname.startsWith("/_next/static/")) {
        urls.add(parsed.pathname + parsed.search);
      }
    } catch {
      // ignore malformed URL
    }
  }

  return Array.from(urls);
}

function warmWorkerAssets(reg: ServiceWorkerRegistration): void {
  const worker = reg.active ?? reg.waiting ?? reg.installing ?? navigator.serviceWorker.controller;
  if (!worker) return;
  const urls = collectLoadedNextStaticUrls();
  if (urls.length === 0) return;
  worker.postMessage({ type: "WARM_URLS", urls });
}

/**
 * Register the DeskMath offline service worker in production (or when ?sw=1 is set)
 * and warm all loaded Next.js static chunks into the worker cache.
 */
export function registerOfflineServiceWorker(
  onReadyChange: (ready: boolean) => void,
): () => void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    onReadyChange(false);
    return () => undefined;
  }

  const forceInDev = new URLSearchParams(window.location.search).has("sw");
  if (process.env.NODE_ENV !== "production" && !forceInDev) {
    onReadyChange(false);
    return () => undefined;
  }

  let cancelled = false;

  const updateReadyState = (reg?: ServiceWorkerRegistration) => {
    if (cancelled) return;
    const ready = Boolean(
      navigator.serviceWorker.controller || reg?.active,
    );
    onReadyChange(ready);
    if (reg) {
      warmWorkerAssets(reg);
    }
  };

  const onControllerChange = () => {
    void navigator.serviceWorker.getRegistration("/").then((reg) => {
      updateReadyState(reg ?? undefined);
    });
  };
  navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

  (async () => {
    try {
      const reg = await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
        updateViaCache: "none",
      });
      if (cancelled) return;

      if (reg.waiting) {
        reg.waiting.postMessage({ type: "SKIP_WAITING" });
      }

      const trackInstalling = (worker: ServiceWorker | null) => {
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (worker.state === "installed" && reg.waiting) {
            reg.waiting.postMessage({ type: "SKIP_WAITING" });
          }
          if (worker.state === "activated") {
            updateReadyState(reg);
          }
        });
      };

      reg.addEventListener("updatefound", () => {
        trackInstalling(reg.installing);
      });
      trackInstalling(reg.installing);

      updateReadyState(reg);
      await navigator.serviceWorker.ready;
      updateReadyState(reg);
    } catch {
      if (!cancelled) onReadyChange(false);
    }
  })();

  return () => {
    cancelled = true;
    navigator.serviceWorker.removeEventListener(
      "controllerchange",
      onControllerChange,
    );
  };
}
