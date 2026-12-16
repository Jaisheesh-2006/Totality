// Makes one HTML element. Text is always added as text, never as HTML, because names and
// references come from emails that anyone can send.
//   make('button', { class: 'link', onclick: open }, 'Open')
export function make(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (name === 'style') {
      // Forge blocks styles written in HTML, but allows setting them from code.
      for (const [property, setting] of Object.entries(value)) element.style.setProperty(property, setting);
    } else if (name.startsWith('on')) {
      element[name] = value;
    } else {
      element.setAttribute(name, value);
    }
  }
  element.append(...children.flat(Infinity).filter((child) => child !== undefined && child !== null && child !== false));
  return element;
}

// `key` finds the same button again after a redraw, to keep the keyboard focus on it.
export const button = (key, content, onclick, props = {}) =>
  make('button', { type: 'button', 'data-key': key, onclick, ...props }, content);
