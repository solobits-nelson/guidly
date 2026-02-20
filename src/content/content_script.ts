import type { BackgroundToContentMessage, ContentToBackgroundMessage, ElementMetadata, RecordingAction } from "../shared/types";

let isRecording = false;

const debounceTimers = new WeakMap<Element, number>();
const DEBOUNCE_MS = 500;

function isSensitiveInput(element: Element | null): boolean {
  if (!(element instanceof HTMLInputElement)) {
    return false;
  }
  const type = element.type?.toLowerCase();
  return type === "password" || type === "email";
}

function getElementMetadata(element: Element): ElementMetadata {
  const tagName = element.tagName.toLowerCase();
  const id = (element as HTMLElement).id || undefined;
  const classes = Array.from(element.classList || []);
  const text = (element as HTMLElement).innerText?.trim().slice(0, 80) || "";
  const ariaLabel = (element as HTMLElement).getAttribute("aria-label") || undefined;
  const placeholder = (element as HTMLInputElement).placeholder || undefined;

  return {
    tagName,
    id,
    classes: classes.length ? classes : undefined,
    text: text || undefined,
    ariaLabel: ariaLabel || undefined,
    placeholder: placeholder || undefined
  };
}

function getSelector(element: Element): string {
  const parts: string[] = [];
  let el: Element | null = element;

  while (el && parts.length < 4) {
    const tag = el.tagName.toLowerCase();
    if ((el as HTMLElement).id) {
      parts.unshift(`${tag}#${(el as HTMLElement).id}`);
      break;
    }

    const classList = Array.from(el.classList).filter(Boolean);
    const classPart = classList.length ? `.${classList.slice(0, 2).join(".")}` : "";

    let nth = "";
    if (el.parentElement) {
      const siblings = Array.from(el.parentElement.children).filter((child) => child.tagName === el?.tagName);
      if (siblings.length > 1) {
        const index = siblings.indexOf(el) + 1;
        nth = `:nth-of-type(${index})`;
      }
    }

    parts.unshift(`${tag}${classPart}${nth}`);
    el = el.parentElement;
  }

  return parts.join(" > ");
}

function sendRecordedEvent(action: RecordingAction, target: Element) {
  if (!isRecording) {
    return;
  }

  if (isSensitiveInput(target)) {
    return;
  }

  const payload: ContentToBackgroundMessage = {
    type: "RECORDED_EVENT",
    payload: {
      timestamp: Date.now(),
      url: window.location.href,
      pageTitle: document.title,
      action,
      selector: getSelector(target),
      element: getElementMetadata(target)
    }
  };

  chrome.runtime.sendMessage(payload);
}

function handleClick(event: MouseEvent) {
  const target = event.target as Element | null;
  if (!target) {
    return;
  }
  sendRecordedEvent("click", target);
}

function handleInput(event: Event) {
  const target = event.target as Element | null;
  if (!target) {
    return;
  }

  if (isSensitiveInput(target)) {
    return;
  }

  const timerId = debounceTimers.get(target);
  if (timerId) {
    window.clearTimeout(timerId);
  }

  const newTimerId = window.setTimeout(() => {
    sendRecordedEvent("input", target);
    debounceTimers.delete(target);
  }, DEBOUNCE_MS);

  debounceTimers.set(target, newTimerId);
}

function handleBlur(event: FocusEvent) {
  const target = event.target as Element | null;
  if (!target) {
    return;
  }

  if (isSensitiveInput(target)) {
    return;
  }

  const timerId = debounceTimers.get(target);
  if (timerId) {
    window.clearTimeout(timerId);
    debounceTimers.delete(target);
  }

  sendRecordedEvent("input", target);
}

function startListeners() {
  document.addEventListener("click", handleClick, true);
  document.addEventListener("input", handleInput, true);
  document.addEventListener("blur", handleBlur, true);
}

function stopListeners() {
  document.removeEventListener("click", handleClick, true);
  document.removeEventListener("input", handleInput, true);
  document.removeEventListener("blur", handleBlur, true);
}

function maskSensitiveInputs() {
  const inputs = document.querySelectorAll<HTMLInputElement>("input[type='password'], input[type='email']");
  inputs.forEach((input) => {
    input.dataset.guidlyMasked = "true";
    input.style.filter = "blur(6px)";
  });
}

function unmaskSensitiveInputs() {
  const inputs = document.querySelectorAll<HTMLInputElement>("input[data-guidly-masked='true']");
  inputs.forEach((input) => {
    input.style.filter = "";
    delete input.dataset.guidlyMasked;
  });
}

chrome.runtime.onMessage.addListener((message: BackgroundToContentMessage) => {
  if (message.type === "SET_RECORDING_STATE") {
    isRecording = message.recording;
    if (isRecording) {
      startListeners();
    } else {
      stopListeners();
    }
  }

  if (message.type === "MASK_SENSITIVE_FIELDS") {
    maskSensitiveInputs();
  }

  if (message.type === "UNMASK_SENSITIVE_FIELDS") {
    unmaskSensitiveInputs();
  }
});
