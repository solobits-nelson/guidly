export type RecordingAction = "click" | "input";

export type ElementMetadata = {
  tagName: string;
  id?: string;
  classes?: string[];
  text?: string;
  ariaLabel?: string;
  placeholder?: string;
};

export type RecordedStep = {
  id: string;
  timestamp: number;
  url: string;
  pageTitle: string;
  action: RecordingAction;
  selector: string;
  element: ElementMetadata;
  screenshotFilename: string;
};

export type RecordingSession = {
  id: string;
  startedAt: number;
  steps: RecordedStep[];
};

export type PopupToBackgroundMessage =
  | { type: "START_RECORDING" }
  | { type: "STOP_RECORDING" }
  | { type: "GET_STATUS" }
  | { type: "EXPORT" };

export type BackgroundToPopupMessage =
  | { type: "STATUS"; recording: boolean; stepCount: number };

export type ContentToBackgroundMessage = {
  type: "RECORDED_EVENT";
  payload: {
    timestamp: number;
    url: string;
    pageTitle: string;
    action: RecordingAction;
    selector: string;
    element: ElementMetadata;
  };
};

export type BackgroundToContentMessage =
  | { type: "SET_RECORDING_STATE"; recording: boolean }
  | { type: "MASK_SENSITIVE_FIELDS" }
  | { type: "UNMASK_SENSITIVE_FIELDS" };
