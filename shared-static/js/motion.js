// Shoe prints after the pointer, and the map fold between pages.
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const PRINT = '<svg viewBox="0 0 13 21" xmlns="http://www.w3.org/2000/svg"><path d="M6.5 0C10 0 12 3 11.6 7c-.3 3-1.600 5.200-5 5.200S1.700 10 1.400 7C1 3 3 0 6.500 0Zm0 14c2.600 0 3.600 1.300 3.600 3.300S8.700 21 6.500 21 2.900 19.300 2.900 17.300 3.900 14 6.500 14Z" fill="#141a06"/></svg>';

if (!still && matchMedia("(hover: hover) and (pointer: fine)").matches) {
  let last = null, left = false;
  addEventListener("pointermove", ({ clientX: x, clientY: y, target }) => {
    if (!last) { last = { x, y }; return; }
    const step = Math.hypot(x - last.x, y - last.y);
    if (step < 34 || target.closest?.("#agent-app, input")) return;
    const way = Math.atan2(y - last.y, x - last.x);
    left = !left;
    const side = left ? -7 : 7;
    const print = document.createElement("i");
    print.className = "print";
    print.innerHTML = PRINT;
    print.style.transform = `translate(${last.x - Math.sin(way) * side}px, ${last.y + Math.cos(way) * side}px) rotate(${way + Math.PI / 2}rad)`;
    print.addEventListener("animationend", () => print.remove());
    document.body.append(print);
    last = { x, y };
  }, { passive: true });
}

function fold(name, open) {
  const sheet = document.createElement("div");
  sheet.className = open ? "fold open" : "fold";
  sheet.setAttribute("aria-hidden", "true");
  sheet.append(...Array.from({ length: 6 }, () => document.createElement("i")));
  const label = document.createElement("b");
  label.textContent = name;
  sheet.append(label);
  document.body.append(sheet);
  return sheet;
}

try {
  const arrived = sessionStorage.getItem("fold");
  sessionStorage.removeItem("fold");
  if (arrived && !still) {
    const sheet = fold(arrived, true);
    setTimeout(() => sheet.remove(), 750);
  }
} catch {}

document.addEventListener("click", (event) => {
  const to = event.target.closest?.("a[href]");
  if (!to || still || to.target || to.origin !== location.origin || to.pathname === location.pathname || event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  fold(to.textContent.trim(), false);
  try { sessionStorage.setItem("fold", to.textContent.trim()); } catch {}
  setTimeout(() => { location.href = to.href; }, 640);
});
addEventListener("pageshow", (event) => { if (event.persisted) for (const sheet of document.querySelectorAll(".fold")) sheet.remove(); });
