import { Window } from "happy-dom";

export function setupDom() {
  const window = new Window();

  function Option(
    text = "",
    value = "",
    defaultSelected = false,
    selected = false,
  ) {
    const option = document.createElement("option");
    option.text = text;
    option.value = value;

    if (defaultSelected || selected) {
      option.defaultSelected = true;
      option.selected = true;
    }

    return option;
  }

  Object.assign(globalThis, {
    window,
    document: window.document,
    Node: window.Node,
    Event: window.Event,
    Option,
  });
}
