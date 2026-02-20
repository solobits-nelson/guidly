import type { BackgroundToPopupMessage, PopupToBackgroundMessage } from "../shared/types";

const startBtn = document.getElementById("startBtn") as HTMLButtonElement | null;
const stopBtn = document.getElementById("stopBtn") as HTMLButtonElement | null;
const exportBtn = document.getElementById("exportBtn") as HTMLButtonElement | null;
const statusEl = document.getElementById("recordingStatus") as HTMLSpanElement | null;
const stepCountEl = document.getElementById("stepCount") as HTMLSpanElement | null;

function sendMessage(message: PopupToBackgroundMessage) {
  chrome.runtime.sendMessage(message);
}

function updateStatus(recording: boolean, stepCount: number) {
  if (!statusEl || !stepCountEl || !startBtn || !stopBtn || !exportBtn) {
    return;
  }

  statusEl.textContent = recording ? "ON" : "OFF";
  statusEl.classList.toggle("on", recording);
  stepCountEl.textContent = `${stepCount} step${stepCount === 1 ? "" : "s"}`;

  startBtn.disabled = recording;
  stopBtn.disabled = !recording;
  exportBtn.disabled = recording || stepCount === 0;
}

startBtn?.addEventListener("click", () => {
  sendMessage({ type: "START_RECORDING" });
  sendMessage({ type: "GET_STATUS" });
});

stopBtn?.addEventListener("click", () => {
  sendMessage({ type: "STOP_RECORDING" });
  sendMessage({ type: "GET_STATUS" });
});

exportBtn?.addEventListener("click", () => {
  sendMessage({ type: "EXPORT" });
});

chrome.runtime.onMessage.addListener((message: BackgroundToPopupMessage) => {
  if (message.type === "STATUS") {
    updateStatus(message.recording, message.stepCount);
  }
});

sendMessage({ type: "GET_STATUS" });
