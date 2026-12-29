// Turns cleaned filings into what the page says: a headline, one entry per year, and the problems found.
// Every sentence is worked out from the data, so another company's file gives another story.
import { YEARLY_FORMS, isNumber, yearLabel, parseDate, financialYear } from "./clean.js";

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const word = (n) => WORDS[n] ?? String(n);
const count = (n, thing) => `${word(n)} ${thing}${n === 1 ? "" : thing.endsWith("s") ? "es" : "s"}`;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (items) => items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

export const number = (n) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 }).replace("-", "−");
export const money = (n) => `₹${number(n)} lakh`;

const hasFigures = (r) => r.unit === "lakhs" && isNumber(r.revenue) && isNumber(r.profit);

function describeEvent(r) {
  const amount = (n, text) => (isNumber(n) ? text(money(n)) : "");
  switch (r.form) {
    case "Incorporation": {
      const people = Array.isArray(r.directors) ? list(r.directors.map(String)) : "";
      return `${people ? `${people} start the company` : "The company starts"}${amount(r.capital_lakhs, (m) => ` with ${m}`)}.`;
    }
    case "Share allotment":
      return `The company${amount(r.raised_lakhs, (m) => ` raises ${m} by`) || " is"} issuing ${isNumber(r.shares) ? number(r.shares) : "new"} shares.`;
    case "Loan registered": return `A loan${amount(r.amount_lakhs, (m) => ` of ${m}`)} from ${r.lender ?? "a lender"} is registered.`;
    case "Loan repaid": return `The loan${amount(r.amount_lakhs, (m) => ` of ${m}`)} from ${r.lender ?? "a lender"} is marked as repaid.`;
    case "Director left": return `${r.name ?? "A director"} leaves as director.`;
    case "Director joined": return `${r.name ?? "A director"} joins as director.`;
    default: return `${r.form ?? "An unnamed form"} is filed.`;
  }
}

// `earlier` holds the previous years whose figures are not in doubt.
function describeAccounts(year, a, earlier) {
  if (a.likely) {
    return [`The accounts show revenue of ${money(a.revenue)}, which is probably ₹${number(a.revenue)} crore (${money(a.likely.revenue)}).`];
  }
  const text = [];
  const last = earlier.at(-1);
  if (last?.accounts.revenue > 0) {
    const ratio = a.revenue / last.accounts.revenue;
    const percent = Math.round(Math.abs(ratio - 1) * 100);
    const adjacent = Number(year.slice(0, 4)) - Number(last.year.slice(0, 4)) === 1;
    const than = adjacent ? "the year before" : last.year;
    if (ratio >= 1.95) text.push(`Revenue is ${ratio < 2.05 ? "about double" : `${number(Math.round(ratio * 10) / 10)} times`} that of ${than}.`);
    else if (percent === 0) text.push(`Revenue is about the same as in ${than}.`);
    else text.push(`Revenue is ${percent}% ${ratio > 1 ? "higher" : "lower"} than in ${than}.`);
  }
  const profits = earlier.map((y) => y.accounts.profit);
  if (a.profit < 0) text.push(profits.length === 0 ? "The first accounts show a loss." : a.profit < Math.min(...profits) ? "This is the largest loss so far." : "The year ends in a loss.");
  else if (a.profit > 0 && !profits.some((p) => p > 0)) text.push(profits.length ? "This is the first profit." : "The first accounts show a profit.");
  else if (a.profit > 0 && profits.at(-1) < 0) text.push("The company is back in profit.");
  if (a.profit > 0 && profits.length > 1 && a.profit > Math.max(...profits) && a.revenue > Math.max(...earlier.map((y) => y.accounts.revenue))) {
    text.push("Both revenue and profit are the highest so far.");
  }
  return text;
}

function buildYears(filings) {
  const byYear = new Map();
  for (const r of filings) {
    const iso = parseDate(r.filed);
    const year = r.financial_year ?? (iso && r.date_in_doubt ? financialYear(iso) : null);
    if (year) byYear.set(year, [...(byYear.get(year) ?? []), r]);
  }
  const present = [...byYear.keys()].sort();
  if (!present.length) return [];
  const [from, to] = [present[0], present.at(-1)].map((y) => Number(y.slice(0, 4)));
  // A mistyped year such as 9018 would otherwise create thousands of empty columns.
  const labels = to - from > 150 ? present : Array.from({ length: to - from + 1 }, (_, i) => yearLabel(from + i));

  const sure = [];
  let holders = null;
  return labels.map((year) => {
    const records = byYear.get(year) ?? [];
    const filed = records.find((r) => r.form === YEARLY_FORMS.accounts && !r.replaced_by);
    const accounts = filed && hasFigures(filed) ? filed : null;
    const text = accounts ? describeAccounts(year, accounts, sure) : ["There are no usable accounts for this year in the data."];
    if (accounts && !accounts.likely) sure.push({ year, accounts });

    const events = records.filter((r) => !Object.values(YEARLY_FORMS).includes(r.form)).map((r) => ({ date: r.filed, text: describeEvent(r) + (r.date_in_doubt ? " This date is in doubt." : "") }));
    const now = records.find((r) => r.form === YEARLY_FORMS.annual_return)?.shareholders;
    if (isNumber(now)) {
      if (holders && holders.n !== now) text.push(`There are now ${count(now, "shareholder")}, ${now > holders.n ? "up" : "down"} from ${word(holders.n)} in ${holders.year}.`);
      holders = { n: now, year };
    }
    return { year, accounts, text, events };
  });
}

// Consecutive years in the same state form a chapter.
function buildChapters(years) {
  const chapters = [];
  const seen = new Set();
  for (const y of years) {
    const profit = y.accounts?.likely?.profit ?? y.accounts?.profit;
    const state = !y.accounts ? "none" : profit < 0 ? "loss" : "profit";
    const open = chapters.at(-1);
    if (open?.state === state) { open.years.push(y); continue; }
    const title = { none: "A gap in the accounts", loss: seen.has("profit") ? "Back to a loss" : "Starting at a loss",
      profit: seen.has("profit") ? "Back in profit" : seen.has("loss") ? "The first profits" : "In profit from the start" }[state];
    chapters.push({ state, title, years: [y] });
    seen.add(state);
  }
  return chapters;
}

// status: "fixed" (we are certain), "shown" (left as filed, with a warning) or "missing".
function buildProblems(data) {
  const problems = [];
  const add = (status, title, items) => items.length && problems.push({ status, title, items });
  const { filings, removed, completeness } = data;
  const changes = (kind) => filings.flatMap((r) => r.changes.filter((c) => c.kind === kind).map((c) => ({ ...c, r })));

  const flagged = new Map();
  for (const r of filings) for (const f of r.flags) {
    const iso = parseDate(r.filed);
    const year = r.financial_year ?? (iso && r.date_in_doubt ? financialYear(iso) : null);
    flagged.set(f.problem, [...(flagged.get(f.problem) ?? []), { year, text: f.detail }]);
  }
  for (const [title, items] of flagged) add("shown", title, items);

  add("missing", "Accounts are missing", completeness.missing_accounts.map((year) => ({ year, text: "No accounts in this data. That does not prove they were never filed." })));
  add("missing", "Annual returns are missing", completeness.missing_annual_returns.map((year) => ({ year, text: "No annual return in this data." })));

  add("fixed", "Amounts in different units", changes("unit").filter((c) => c.field === "revenue").map((c) => ({ year: c.r.financial_year, text: `Filed in ${c.from.split(" ")[1]}, shown here in lakh.` })));
  add("fixed", "Accounts filed more than once", changes("replaced").map((c) => {
    const text = hasFigures(c.r) ? ` The earlier ones showed revenue of ${money(c.r.revenue)} and ${c.r.profit < 0 ? "a loss" : "a profit"} of ${money(Math.abs(c.r.profit))}.` : "";
    return { year: c.r.financial_year, text: `We use the later accounts.${text}` };
  }));
  add("fixed", "Filing listed twice", removed.map((x) => ({ year: filings.find((r) => r.id === x.id)?.financial_year, text: `Filing ${x.id} appears more than once with the same details. We count it once.` })));
  const rewritten = changes("format").length;
  if (rewritten && filings.some((r) => parseDate(r.filed) && !r.changes.some((c) => c.kind === "format"))) {
    add("fixed", "Dates written in two ways", [{ text: "All dates are now day/month/year." }]);
  }
  if (data.was_out_of_order) add("fixed", "Filings out of order", [{ text: "We sorted them by date." }]);
  if (data.skipped_entries) add("shown", "Entries that are not filings", [{ text: `We skipped ${count(data.skipped_entries, "entry").replace("entrys", "entries")} that could not be read.` }]);
  return problems;
}

function buildHeadline(years) {
  const known = years.filter((y) => y.accounts);
  if (!known.length) return { headline: "No usable accounts in this data", summary: "There are filings here, but none with revenue and profit we can show." };
  const sure = known.filter((y) => !y.accounts.likely);
  const [first, last] = [sure[0] ?? known[0], sure.at(-1) ?? known.at(-1)];
  if (known.length === 1) return { headline: `One year of accounts: ${first.year}`, summary: `Revenue is ${money(first.accounts.revenue)}.` };

  const losses = sure.filter((y) => y.accounts.profit < 0).length;
  const gaps = years.length - known.length;
  const before = [losses && count(losses, "loss"), gaps && count(gaps, "missing year")].filter(Boolean);
  const best = sure.length > 1 && sure.every((y) => y === last || (y.accounts.revenue < last.accounts.revenue && y.accounts.profit < last.accounts.profit));
  const summary = `Revenue went from ${money(first.accounts.revenue)} in ${first.year} to ${money(last.accounts.revenue)} in ${last.year}.`;
  if (best && last === known.at(-1)) return { headline: before.length ? `${capital(before.join(", "))}, then its best year yet` : "Its latest year is its best yet", summary };
  return { headline: `${capital(word(known.length))} years of accounts${before.length ? `, with ${list(before)}` : ""}`, summary };
}

export function tell(data) {
  const years = buildYears(data.filings);
  const problems = buildProblems(data);
  for (const y of years) y.notes = problems.flatMap((p) => p.items.filter((i) => i.year === y.year).map((i) => ({ status: p.status, title: p.title, text: i.text })));
  return {
    company: typeof data.company === "string" && data.company.trim() ? data.company : "Unnamed company",
    note: typeof data.note === "string" ? data.note : "",
    ...buildHeadline(years), years, chapters: buildChapters(years), problems,
  };
}
