// Draws the page. Text always goes in as text, never as HTML, so a filing cannot inject markup.
import { clean } from "./clean.js";
import { tell, number, money } from "./story.js";

const SOURCES = { empty: "samples/empty.json", broken: "samples/broken.json", long: "samples/long.json" };
const STATUS = { fixed: "Fixed", shown: "Shown as filed", missing: "Not in the data" };

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key === "style") for (const [name, v] of Object.entries(value)) el.style.setProperty(name, v);
    else if (value !== false && value != null) el.setAttribute(key, value);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const tag = (status) => h("span", { class: `tag ${status}` }, STATUS[status]);

function figures(y) {
  const a = y.accounts;
  if (!a) return null;
  const item = (name, filed, likely) => h("div", {}, h("dt", {}, name), h("dd", {}, money(filed),
    likely !== undefined && h("span", { class: "likely" }, `Likely ${money(likely)}`)));
  return h("dl", { class: "figures" }, item("Revenue", a.revenue, a.likely?.revenue),
    item(a.profit < 0 ? "Loss" : "Profit", Math.abs(a.profit), a.likely && Math.abs(a.likely.profit)));
}

const events = (y) => y.events.length > 0 && h("ul", { class: "events" },
  y.events.map((e) => h("li", {}, h("span", { class: "date" }, e.date || "No date"), h("span", {}, e.text))));

function chart(years, select) {
  const values = (field) => years.filter((y) => y.accounts).flatMap((y) => [y.accounts[field], y.accounts.likely?.[field] ?? 0]);
  const topRevenue = Math.max(1, ...values("revenue"));
  const [high, low] = [Math.max(0, ...values("profit")), Math.max(0, ...values("profit").map((n) => -n))];
  const span = high + low || 1;
  const part = (n, whole) => `${Math.max(0, n) / whole * 100}%`;
  const short = (n) => number(Math.abs(n) >= 10 ? Math.round(n) : Math.round(n * 10) / 10);

  // The dashed outline is the likely value; the solid bar inside it is the filed one.
  const bar = (kind, filed, likely, whole) => {
    const solid = h("span", { class: `bar ${kind}`, style: { height: likely === undefined ? part(Math.abs(filed), whole) : "auto" } });
    if (likely === undefined) return [h("span", { class: "value" }, short(filed)), solid];
    solid.style.height = part(Math.abs(filed), Math.abs(likely));
    return [h("span", { class: "value" }, `${short(likely)}?`), h("span", { class: "outline", style: { height: part(Math.abs(likely), whole) } }, h("span", { class: "value" }, short(filed)), solid)];
  };

  const buttons = years.map((y, i) => {
    const a = y.accounts;
    const label = !a ? `${y.year}, no accounts` : `${y.year}, revenue ${money(a.revenue)}, ${a.profit < 0 ? "loss" : "profit"} ${money(Math.abs(a.profit))}${a.likely ? `, likely revenue ${money(a.likely.revenue)}` : ""}`;
    return h("button", { type: "button", class: "column", "aria-label": label, onclick: () => select(i) },
      h("span", { class: "plot revenue-plot" }, a ? bar("revenue", a.revenue, a.likely?.revenue, topRevenue) : h("span", { class: "value" }, "None")),
      h("span", { class: "plot up", style: { "flex-grow": high / span } }, a && a.profit >= 0 && bar("profit", a.profit, a.likely?.profit, high || 1)),
      h("span", { class: "zero" }),
      h("span", { class: "plot down", style: { "flex-grow": low / span } }, a && a.profit < 0 && bar("loss", a.profit, a.likely?.profit, low || 1).reverse()),
      h("span", { class: "year" }, y.year.slice(2)));
  });
  const key = (kind, text) => h("li", {}, h("span", { class: `key ${kind}`, "aria-hidden": "true" }), text);
  const any = (test) => years.some((y) => y.accounts && test(y.accounts));
  const el = h("div", {},
    h("ul", { class: "legend" }, key("revenue", "Revenue"), key("profit", "Profit"), any((a) => a.profit < 0) && key("loss", "Loss"),
      any((a) => a.likely) && key("outline-key", "Likely, not confirmed"), h("li", {}, "₹ lakh. Revenue and profit have separate scales.")),
    h("div", { class: "scroller" }, h("div", { class: "columns", style: { "--years": years.length } }, buttons)));
  return { el, buttons };
}

function explorer(years) {
  const panel = h("div", { class: "panel", "aria-live": "polite" });
  const previous = h("button", { type: "button", class: "step", onclick: () => select(current - 1) }, "Previous year");
  const next = h("button", { type: "button", class: "step", onclick: () => select(current + 1) }, "Next year");
  let current = years.findLastIndex((y) => y.accounts);
  if (current < 0) current = years.length - 1;
  const { el, buttons } = chart(years, (i) => select(i));

  function select(i) {
    current = i;
    const y = years[i];
    buttons.forEach((b, n) => b.setAttribute("aria-pressed", n === i));
    previous.disabled = i === 0;
    next.disabled = i === years.length - 1;
    panel.replaceChildren(
      h("div", {}, h("h2", {}, y.year), figures(y) ?? h("p", { class: "none" }, "No accounts")),
      h("div", { class: "detail" }, h("p", { class: "lead" }, y.text.join(" ")), events(y) || "",
        y.notes.length > 0 && h("ul", { class: "notes" }, y.notes.map((n) => h("li", {}, tag(n.status), h("strong", {}, `${n.title}. `), n.text)))));
    const box = el.querySelector(".scroller");
    box.scrollLeft = buttons[i].offsetLeft - box.clientWidth / 2;
  }
  const section = h("section", { class: "explorer band", "aria-label": "Explore year by year" }, h("div", { class: "wrap" }, el, panel, h("div", { class: "steps" }, previous, next)));
  return { section, start: () => select(current) };
}

const story = (chapters) => h("section", { class: "band" }, h("div", { class: "wrap" }, h("h2", {}, "The whole story"),
  chapters.map((c) => h("section", { class: "chapter" },
    h("div", {}, h("h3", {}, c.title), h("p", { class: "range" }, c.years.length > 1 ? `${c.years[0].year} to ${c.years.at(-1).year}` : c.years[0].year)),
    h("div", { class: "chapter-years" }, c.years.map((y) => h("div", {}, h("h4", {}, y.year),
      h("p", {}, y.accounts && !y.accounts.likely ? `Revenue ${money(y.accounts.revenue)}, ${y.accounts.profit < 0 ? "loss" : "profit"} ${money(Math.abs(y.accounts.profit))}. ` : "", y.text.join(" ")), events(y) || "")))))));

const problemList = (problems) => h("section", { class: "band problems", id: "problems" }, h("div", { class: "wrap" },
  h("h2", {}, problems.length ? "Problems we found in the data" : "No problems found in the data"),
  problems.length > 0 && h("p", {}, "Open one to see what was wrong and what we did. We fixed only what we were certain of. The original filings are unchanged."),
  problems.map((p) => h("details", {}, h("summary", {}, h("span", {}, p.title), tag(p.status)),
    h("ul", {}, p.items.map((i) => h("li", {}, i.year && h("strong", {}, `${i.year}: `), i.text)))))));

const message = (title, text) => h("section", { class: "band" }, h("div", { class: "wrap message" }, h("h1", {}, title), h("p", {}, text),
  h("a", { class: "home", href: "./" }, "Show the sample company")));

async function load(main) {
  const name = new URLSearchParams(location.search).get("data");
  let text;
  try {
    const response = await fetch(Object.hasOwn(SOURCES, name ?? "") ? SOURCES[name] : "filings.json");
    if (!response.ok) throw new Error(response.status);
    text = await response.text();
  } catch {
    return main.replaceChildren(message("The filings didn’t load", "Check your internet connection, then reload this page."));
  }
  if (!text.trim()) return main.replaceChildren(message("This file is empty", "It has no filings to show. Choose a file with at least one filing."));
  let data;
  try {
    data = clean(JSON.parse(text));
  } catch {
    return main.replaceChildren(message("We can’t read this file", "It isn’t a valid list of company filings. It may be cut short or in another format."));
  }
  if (!data.filings.length) return main.replaceChildren(message("No filings yet", "This company has no filings in the file, so there is no story to tell."));

  const s = tell(data);
  document.title = `${s.company}: year by year`;
  const intro = h("header", { class: "band intro" }, h("div", { class: "wrap" },
    h("p", { class: "company" }, h("strong", {}, s.company), s.note && h("span", {}, s.note)),
    h("h1", {}, s.headline), h("p", { class: "summary" }, s.summary, s.years.length ? " Choose a year to see what happened." : ""),
    s.problems.length > 0 && h("a", { href: "#problems" }, `See the ${s.problems.length} ${s.problems.length === 1 ? "problem" : "kinds of problem"} we found in the data`)));
  if (!s.years.length) return main.replaceChildren(intro, problemList(s.problems));
  const { section, start } = explorer(s.years);
  main.replaceChildren(intro, section, story(s.chapters), problemList(s.problems));
  start();
}

load(document.querySelector("main"));
