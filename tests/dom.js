import { Window } from "happy-dom";

export function setupDom() {
  const window = new Window();
  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.Node = window.Node;
  globalThis.Event = window.Event;

  globalThis.Option = function (text, value, defaultSelected, selected) {
    const option = document.createElement("option");
    option.text = text;
    option.value = value;

    if (defaultSelected || selected) {
      option.defaultSelected = true;
      option.selected = true;
    }

    return option;
  };
}
