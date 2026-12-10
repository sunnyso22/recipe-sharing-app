import { GlobalWindow } from "happy-dom";

const happyDomGlobalKeys = [
  "window",
  "document",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLTextAreaElement",
  "HTMLFormElement",
  "HTMLButtonElement",
  "Node",
  "Element",
  "Event",
  "InputEvent",
  "KeyboardEvent",
  "MouseEvent",
  "FocusEvent",
  "PointerEvent",
  "MutationObserver",
  "DocumentFragment",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
] as const;

const installHappyDom = (url = "http://localhost/") => {
  const dom = new GlobalWindow({ url });
  const domRecord = dom as unknown as Record<string, unknown>;
  const globalRecord = globalThis as Record<string, unknown>;

  for (const key of happyDomGlobalKeys) {
    if (globalRecord[key] === undefined) {
      globalRecord[key] = key === "window" ? dom : domRecord[key];
    }
  }

  globalRecord.IS_REACT_ACT_ENVIRONMENT = true;

  return dom;
};

export { installHappyDom };
