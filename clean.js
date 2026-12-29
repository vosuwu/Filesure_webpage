// Cleans a company's raw filings. Never edits its input: returns a new object
// in which every record lists its own `changes` (what we altered) and `flags` (what we found but left as filed).

const TO_LAKHS = { rupees: 1 / 100000, lakhs: 1, crores: 100 };
const RUPEE_FIELDS = { capital_inr: "capital_lakhs", raised_inr: "raised_lakhs", amount_inr: "amount_lakhs" };
// Profit is deliberately absent: a loss is a valid negative.
const NEVER_NEGATIVE = ["revenue", "shareholders", "shares", ...Object.values(RUPEE_FIELDS)];
export const YEARLY_FORMS = { accounts: "Accounts", annual_return: "Annual return" };

const round = (n) => Math.round(n * 100) / 100;
export const isNumber = (n) => typeof n === "number" && Number.isFinite(n);

// Accepts 2019-10-29 or 29/10/2019. Returns ISO (which sorts correctly), or null if not a real date.
export function parseDate(text) {
  const s = String(text ?? "").trim();
  const indian = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const iso = indian ? `${indian[3]}-${indian[2]}-${indian[1]}` : s;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T00:00:00Z`);
  return !isNaN(d) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

export const toIndianDate = (iso) => iso.split("-").reverse().join("/");

export const yearLabel = (start) => `${start}-${String((start + 1) % 100).padStart(2, "0")}`;

const isYear = (text) => typeof text === "string" && yearLabel(Number(text.slice(0, 4))) === text;
const isYearly = (r) => Object.values(YEARLY_FORMS).includes(r.form);

// Indian financial year: April to March.
export function financialYear(iso) {
  const [year, month] = iso.split("-").map(Number);
  return yearLabel(month >= 4 ? year : year - 1);
}

function normalise(raw) {
  const r = { ...raw, changes: [], flags: [] };
  const flag = (problem, detail) => r.flags.push({ problem, detail });
  const change = (kind, field, from, to, why) => r.changes.push({ kind, field, from, to, why });

  const iso = parseDate(raw.filed);
  if (!iso) flag("Filing date is not valid", `The date reads "${raw.filed ?? ""}".`);
  else if (toIndianDate(iso) !== raw.filed) {
    r.filed = toIndianDate(iso);
    change("format", "filed", raw.filed, r.filed, "Dates standardised to DD/MM/YYYY");
  }

  if (isYearly(raw) && !isYear(raw.financial_year)) {
    flag("Financial year is not valid", `The year reads "${raw.financial_year ?? ""}", so this ${raw.form.toLowerCase()} filing cannot be placed.`);
    r.financial_year = null;
  }

  for (const [from, to] of Object.entries(RUPEE_FIELDS)) {
    if (!isNumber(raw[from])) continue;
    delete r[from];
    r[to] = round(raw[from] * TO_LAKHS.rupees);
    change("unit", to, `${raw[from]} rupees`, `${r[to]} lakhs`, "Amounts standardised to lakhs");
  }

  if (raw.form === YEARLY_FORMS.accounts) {
    const factor = Object.hasOwn(TO_LAKHS, raw.unit) ? TO_LAKHS[raw.unit] : null;
    if (!factor) flag("Unit is not known", `The unit reads "${raw.unit ?? ""}", so these amounts are left out of the charts.`);
    for (const field of ["revenue", "profit"]) {
      if (!isNumber(raw[field])) flag(`${field === "revenue" ? "Revenue" : "Profit"} is missing`, "The value is blank or not a number.");
      else if (factor && raw.unit !== "lakhs") {
        r[field] = round(raw[field] * factor);
        change("unit", field, `${raw[field]} ${raw.unit}`, `${r[field]} lakhs`, "Amounts standardised to lakhs");
      }
    }
    if (factor) r.unit = "lakhs";
  }

  for (const field of NEVER_NEGATIVE) if (r[field] < 0) flag("Amount cannot be negative", `${field.replace("_", " ")} is ${r[field]}.`);
  return { r, iso };
}

function removeDuplicates(items) {
  const seen = new Map();
  const removed = [];
  const content = ({ r }) => JSON.stringify({ ...r, changes: 0 }, Object.keys({ ...r }).sort());
  const kept = items.filter((item) => {
    const first = item.r.id == null ? undefined : seen.get(item.r.id);
    if (!first) {
      seen.set(item.r.id, item);
      return true;
    }
    if (content(first) === content(item)) {
      removed.push({ id: item.r.id, why: "Same filing listed twice, with the date written two ways or repeated. Counted once" });
      return false;
    }
    item.r.flags.push({ problem: "Filing number used twice", detail: `${item.r.id} also belongs to a filing with different details. Both are kept.` });
    return true;
  });
  return { kept, removed };
}

// Later accounts for the same year replace earlier ones; the earlier record stays, marked as replaced.
function applyRevisions(records) {
  const latest = new Map();
  for (const r of records) {
    if (r.form !== YEARLY_FORMS.accounts || !r.financial_year) continue;
    const earlier = latest.get(r.financial_year);
    if (earlier) {
      earlier.replaced_by = r.id;
      earlier.changes.push({ kind: "replaced", field: "record", from: "in use", to: `replaced by ${r.id}`,
        why: `A later filing${r.note ? ` marked "${r.note}"` : ""} covers the same year` });
    }
    latest.set(r.financial_year, r);
  }
  return [...latest.values()].sort((a, b) => a.financial_year.localeCompare(b.financial_year));
}

// "lakhs" typed for crores: under a tenth of both neighbouring years, yet between them once multiplied by 100.
// The filed figure stays; the probable one is kept beside it in `likely`.
// shortcut: needs a year on each side, so a wrong unit in the first or last year is not caught.
function flagMislabelledCrores(accounts) {
  for (let i = 1; i < accounts.length - 1; i++) {
    const r = accounts[i];
    const [low, high] = [accounts[i - 1].revenue, accounts[i + 1].revenue].sort((a, b) => a - b);
    if (r.unit !== "lakhs" || ![r.revenue, r.profit, low, high].every(isNumber)) continue;
    if (r.revenue >= low / 10 || r.revenue * 100 < low || r.revenue * 100 > high) continue;
    r.likely = { revenue: round(r.revenue * 100), profit: round(r.profit * 100) };
    r.flags.push({ problem: "Figures look 100 times too small",
      detail: `Revenue is filed as ₹${r.revenue} lakh, between years of ₹${low.toLocaleString("en-IN")} lakh and ₹${high.toLocaleString("en-IN")} lakh. It is probably ₹${r.revenue} crore (₹${r.likely.revenue.toLocaleString("en-IN")} lakh), but this is not confirmed.` });
  }
}

// Rule: days between taking a loan and repaying it must not be negative.
function checkLoans(items) {
  for (const { r, iso } of items.filter(({ r }) => r.form === "Loan repaid")) {
    const loan = items.find(({ r: l }) => l.form === "Loan registered" && l.lender === r.lender && l.amount_lakhs === r.amount_lakhs);
    if (!loan) { r.flags.push({ problem: "Loan repaid but never registered", detail: "No matching loan is in this data." }); continue; }
    if (!iso || !loan.iso) continue;
    const days = Math.round((Date.parse(iso) - Date.parse(loan.iso)) / 86400000);
    if (days >= 0) continue;
    r.date_in_doubt = true;
    r.flags.push({ problem: "Loan repaid before it was taken",
      detail: `Marked repaid on ${r.filed}, ${-days} days before it was registered on ${loan.r.filed}. One date must be wrong, and the data cannot show which.` });
  }
}

// Every year from the first to the last in the data should have accounts and an annual return.
function checkCompleteness(records) {
  const yearly = records.filter((r) => isYearly(r) && r.financial_year);
  const starts = yearly.map((r) => Number(r.financial_year.slice(0, 4)));
  const years = [];
  if (starts.length) {
    const last = Math.max(...starts);
    for (let y = Math.min(...starts); y <= last; y++) {
      const find = (form) => yearly.find((r) => r.form === form && r.financial_year === yearLabel(y) && !r.replaced_by)?.id ?? null;
      years.push({ financial_year: yearLabel(y), accounts: find(YEARLY_FORMS.accounts), annual_return: find(YEARLY_FORMS.annual_return) });
    }
  }
  const missing = (key) => years.filter((y) => !y[key]).map((y) => y.financial_year);
  return { years, missing_accounts: missing("accounts"), missing_annual_returns: missing("annual_return") };
}

export function clean(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.filings)) throw new Error("This file does not contain a list of filings");
  const usable = raw.filings.filter((f) => f && typeof f === "object" && !Array.isArray(f));
  const { kept, removed } = removeDuplicates(usable.map(normalise));
  const order = kept.map((item) => item.iso ?? "9999");
  kept.sort((a, b) => (a.iso ?? "9999").localeCompare(b.iso ?? "9999"));
  checkLoans(kept);
  for (const { r, iso } of kept) {
    // Accounts are filed after their year ends, so their year cannot be read off the filing date.
    if (r.financial_year || !iso || r.date_in_doubt || isYearly(r)) continue;
    r.changes.push({ kind: "added", field: "financial_year", from: null, to: financialYear(iso), why: "Worked out from the filing date (April to March)" });
    r.financial_year = financialYear(iso);
  }
  const records = kept.map(({ r }) => r);
  flagMislabelledCrores(applyRevisions(records));
  return {
    note: raw.note,
    company: raw.company,
    standards: { money: "lakhs of rupees", dates: "DD/MM/YYYY", financial_year: "April to March" },
    completeness: checkCompleteness(records),
    removed,
    was_out_of_order: order.some((date, i) => i > 0 && date < order[i - 1]),
    skipped_entries: raw.filings.length - usable.length,
    filings: records,
  };
}
