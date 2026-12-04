let sharedAnnouncer: HTMLDivElement | null = null;
let announceTimer: number | undefined;
let announcedField: HTMLElement | null = null;

function getAnnouncer(): HTMLDivElement | null {
  if (typeof document === "undefined" || !document.body) return null;
  if (!sharedAnnouncer || !document.body.contains(sharedAnnouncer)) {
    const el = document.createElement("div");
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.className = "visually-hidden";
    document.body.append(el);
    sharedAnnouncer = el;
  }
  return sharedAnnouncer;
}

function spokenText(node: Element): string {
  const copy = node.cloneNode(true) as Element;
  copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
  copy.querySelectorAll('[role="img"][aria-label]').forEach((n) => {
    const label = n.getAttribute("aria-label") ?? "";
    n.replaceWith(`${label}: `);
  });
  return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
}

function announceError(
  el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
): void {
  const errorId = el.dataset.error;
  if (!errorId) return;
  const errorEl = document.getElementById(errorId);
  const announcer = getAnnouncer();
  if (!errorEl || !announcer) return;

  const labelEl = el.labels?.[0];
  const labelPrefix = labelEl ? `${spokenText(labelEl)}: ` : "";
  window.clearTimeout(announceTimer);
  announcer.textContent = "";
  announcedField = el;
  announceTimer = window.setTimeout(() => {
    announcer.textContent = labelPrefix + spokenText(errorEl);
  }, 500);
}

export function attachValidationSync(form: HTMLFormElement): () => void {
  const dirtyState = new WeakMap<
    HTMLElement,
    { hasInteracted: boolean; hasBlurred: boolean }
  >();
  const announced = new WeakSet<HTMLElement>();
  const supportsUserInvalid =
    typeof CSS !== "undefined" && CSS.supports("selector(:user-invalid)");

  const linkError = (el: HTMLElement, shown: boolean) => {
    const errorId = el.dataset.error;
    if (!errorId) return;
    const ids = (el.getAttribute("aria-describedby") ?? "")
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length > 0) {
      el.setAttribute("aria-describedby", ids.join(" "));
    } else {
      el.removeAttribute("aria-describedby");
    }
  };

  const syncField = (el: EventTarget | null, shouldAnnounce = false) => {
    if (
      !(
        el instanceof HTMLInputElement ||
        el instanceof HTMLSelectElement ||
        el instanceof HTMLTextAreaElement
      )
    ) {
      return;
    }

    let isUserInvalid = false;
    if (supportsUserInvalid) {
      isUserInvalid = el.matches(":user-invalid");
    } else {
      const st = dirtyState.get(el);
      if (st?.hasInteracted && st?.hasBlurred) {
        isUserInvalid = !el.validity.valid;
        el.classList.toggle("user-invalid-fallback", isUserInvalid);
      }
    }

    el.setAttribute("aria-invalid", isUserInvalid ? "true" : "false");
    linkError(el, isUserInvalid);

    if (isUserInvalid) {
      if (shouldAnnounce && !announced.has(el)) {
        announceError(el);
        announced.add(el);
      }
    } else {
      announced.delete(el);
      if (announcedField === el) {
        window.clearTimeout(announceTimer);
        if (sharedAnnouncer) sharedAnnouncer.textContent = "";
      }
    }
  };

  form
    .querySelectorAll<HTMLElement>("input, select, textarea")
    .forEach((el) => {
      if (!el.hasAttribute("aria-invalid")) {
        el.setAttribute("aria-invalid", "false");
      }
    });

  const onInput = (e: Event) => {
    const t = e.target;
    if (t instanceof HTMLElement) {
      const cur = dirtyState.get(t) ?? { hasInteracted: false, hasBlurred: false };
      cur.hasInteracted = true;
      dirtyState.set(t, cur);
    }
    syncField(t, false);
  };

  const onChange = (e: Event) => {
    const t = e.target;
    if (t instanceof HTMLElement) {
      const cur = dirtyState.get(t) ?? { hasInteracted: false, hasBlurred: false };
      cur.hasInteracted = true;
      dirtyState.set(t, cur);
    }
    syncField(t, true);
  };

  const onBlur = (e: Event) => {
    const t = e.target;
    if (t instanceof HTMLElement) {
      const cur = dirtyState.get(t) ?? { hasInteracted: false, hasBlurred: false };
      cur.hasBlurred = true;
      dirtyState.set(t, cur);
    }
    syncField(t, true);
  };

  const onInvalid = (e: Event) => {
    const t = e.target;
    if (t instanceof HTMLElement) {
      dirtyState.set(t, { hasInteracted: true, hasBlurred: true });
      announced.add(t);
      t.classList.toggle("user-invalid-fallback", true);
      t.setAttribute("aria-invalid", "true");
      linkError(t, true);
    }
  };

  form.addEventListener("input", onInput);
  form.addEventListener("change", onChange);
  form.addEventListener("blur", onBlur, true);
  form.addEventListener("invalid", onInvalid, true);

  return () => {
    form.removeEventListener("input", onInput);
    form.removeEventListener("change", onChange);
    form.removeEventListener("blur", onBlur, true);
    form.removeEventListener("invalid", onInvalid, true);
    window.clearTimeout(announceTimer);
  };
}
