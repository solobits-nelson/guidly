import { zipSync, strToU8 } from "fflate";
import type {
  BackgroundToContentMessage,
  BackgroundToPopupMessage,
  ContentToBackgroundMessage,
  RecordingSession,
  RecordedStep
} from "../shared/types";

const STORAGE_KEY = "guidly_session";
const STORAGE_RECORDING_KEY = "guidly_recording";
const DB_NAME = "guidly";
const DB_STORE = "screenshots";
const CAPTURE_THROTTLE_MS = 300;

let recording = false;
let session: RecordingSession | null = null;
let lastCaptureAt = 0;
let captureQueue: Promise<string | null> = Promise.resolve(null);

function generateSessionId() {
  return `session-${Date.now()}`;
}

function generateStepId(index: number) {
  return `step-${String(index).padStart(4, "0")}`;
}

function generateScreenshotFilename(index: number) {
  return `screenshots/step-${String(index).padStart(4, "0")}.png`;
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DB_STORE)) {
        db.createObjectStore(DB_STORE);
      }
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function putScreenshot(key: string, dataUrl: string) {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DB_STORE, "readwrite");
    tx.objectStore(DB_STORE).put(dataUrl, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getScreenshot(key: string): Promise<string | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, "readonly");
    const request = tx.objectStore(DB_STORE).get(key);
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error);
  });
}

async function clearScreenshots() {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DB_STORE, "readwrite");
    tx.objectStore(DB_STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function loadFromStorage() {
  const data = await chrome.storage.local.get([STORAGE_KEY, STORAGE_RECORDING_KEY]);
  session = data[STORAGE_KEY] ?? null;
  recording = data[STORAGE_RECORDING_KEY] ?? false;
}

async function saveToStorage() {
  await chrome.storage.local.set({
    [STORAGE_KEY]: session,
    [STORAGE_RECORDING_KEY]: recording
  });
}

async function notifyStatus() {
  const message: BackgroundToPopupMessage = {
    type: "STATUS",
    recording,
    stepCount: session?.steps.length ?? 0
  };
  try {
    chrome.runtime.sendMessage(message, () => {
      if (chrome.runtime.lastError) {
        // Ignore when no popup is listening.
      }
    });
  } catch {
    // Ignore when no popup is listening.
  }
}

async function ensureContentScript(tabId: number) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["assets/content_script.js"]
    });
  } catch {
    // Ignore injection errors.
  }
}

async function setContentRecordingState(tabId: number, value: boolean) {
  const message: BackgroundToContentMessage = {
    type: "SET_RECORDING_STATE",
    recording: value
  };
  try {
    await chrome.tabs.sendMessage(tabId, message);
  } catch {
    // Ignore if tab isn't ready yet.
  }
}

async function maskSensitiveFields(tabId: number) {
  const message: BackgroundToContentMessage = { type: "MASK_SENSITIVE_FIELDS" };
  try {
    await chrome.tabs.sendMessage(tabId, message);
  } catch {
    // Ignore
  }
}

async function unmaskSensitiveFields(tabId: number) {
  const message: BackgroundToContentMessage = { type: "UNMASK_SENSITIVE_FIELDS" };
  try {
    await chrome.tabs.sendMessage(tabId, message);
  } catch {
    // Ignore
  }
}

async function captureVisibleTab(tabId: number): Promise<string | null> {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!tab.windowId) {
      return null;
    }

    await maskSensitiveFields(tabId);
    await delay(50);

    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
      format: "png"
    });

    await unmaskSensitiveFields(tabId);
    return dataUrl;
  } catch {
    await unmaskSensitiveFields(tabId);
    return null;
  }
}

async function captureThrottled(tabId: number): Promise<string | null> {
  captureQueue = captureQueue.then(async () => {
    const now = Date.now();
    const wait = Math.max(0, CAPTURE_THROTTLE_MS - (now - lastCaptureAt));
    if (wait > 0) {
      await delay(wait);
    }
    lastCaptureAt = Date.now();
    return captureVisibleTab(tabId);
  });

  return captureQueue;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(",")[1] ?? "";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function uint8ToBase64(data: Uint8Array): string {
  let result = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < data.length; i += chunkSize) {
    const chunk = data.subarray(i, i + chunkSize);
    result += String.fromCharCode(...chunk);
  }
  return btoa(result);
}

function formatTimestampForFilename(timestamp: number) {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

async function exportZip() {
  if (!session) {
    return;
  }

  const entries: Record<string, Uint8Array> = {};
  const json = JSON.stringify(
    {
      id: session.id,
      startedAt: session.startedAt,
      steps: session.steps
    },
    null,
    2
  );
  entries["recording.json"] = strToU8(json);

  for (const step of session.steps) {
    const dataUrl = await getScreenshot(step.id);
    if (!dataUrl) {
      continue;
    }
    entries[step.screenshotFilename] = dataUrlToUint8Array(dataUrl);
  }

  const zipData = zipSync(entries, { level: 6 });
  const zipBytes = new Uint8Array(zipData);
  const zipBase64 = uint8ToBase64(zipBytes);
  const url = `data:application/zip;base64,${zipBase64}`;
  const filename = `guidly-recording-${formatTimestampForFilename(Date.now())}.zip`;

  await chrome.downloads.download({
    url,
    filename,
    saveAs: true
  });
}

async function handleStartRecording() {
  recording = true;
  session = {
    id: generateSessionId(),
    startedAt: Date.now(),
    steps: []
  };
  await clearScreenshots();
  await saveToStorage();

  const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (activeTab?.id) {
    await ensureContentScript(activeTab.id);
    await setContentRecordingState(activeTab.id, true);
  }

  await notifyStatus();
}

async function handleStopRecording() {
  recording = false;
  await saveToStorage();

  const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (activeTab?.id) {
    await setContentRecordingState(activeTab.id, false);
  }

  await notifyStatus();
}

async function handleRecordedEvent(message: ContentToBackgroundMessage, sender: chrome.runtime.MessageSender) {
  if (!recording || !session) {
    return;
  }

  const tabId = sender.tab?.id;
  if (!tabId) {
    return;
  }

  const stepIndex = session.steps.length + 1;
  const stepId = generateStepId(stepIndex);
  const screenshotFilename = generateScreenshotFilename(stepIndex);

  const step: RecordedStep = {
    id: stepId,
    timestamp: message.payload.timestamp,
    url: message.payload.url,
    pageTitle: message.payload.pageTitle,
    action: message.payload.action,
    selector: message.payload.selector,
    element: message.payload.element,
    screenshotFilename
  };

  const screenshotDataUrl = await captureThrottled(tabId);
  if (screenshotDataUrl) {
    await putScreenshot(stepId, screenshotDataUrl);
  }

  session.steps.push(step);
  await saveToStorage();
  await notifyStatus();
}

chrome.runtime.onMessage.addListener((message: ContentToBackgroundMessage | { type: string }, sender) => {
  if (message.type === "START_RECORDING") {
    handleStartRecording();
  }

  if (message.type === "STOP_RECORDING") {
    handleStopRecording();
  }

  if (message.type === "GET_STATUS") {
    notifyStatus();
  }

  if (message.type === "EXPORT") {
    exportZip();
  }

  if (message.type === "RECORDED_EVENT") {
    handleRecordedEvent(message as ContentToBackgroundMessage, sender);
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (!recording || changeInfo.status !== "complete") {
    return;
  }
  ensureContentScript(tabId).then(() => setContentRecordingState(tabId, true));
});

loadFromStorage().then(() => notifyStatus());
