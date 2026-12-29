// Usage: node build.mjs filings.json   -> writes filings.corrected.json and CHANGES.md beside this script
import { readFileSync, writeFileSync } from "node:fs";
import { clean } from "./clean.js";

const result = clean(JSON.parse(readFileSync(process.argv[2], "utf8")));
const out = (name, text) => writeFileSync(new URL(name, import.meta.url), text);

const all = result.filings.flatMap((r) => r.changes.map((c) => ({ id: r.id, year: r.financial_year ?? "", ...c })));
const of = (kind) => all.filter((c) => c.kind === kind);
const table = (rows) => ["| Filing | Year | Field | As filed | Now |", "|---|---|---|---|---|",
  ...rows.map((c) => `| ${c.id} | ${c.year} | ${c.field} | ${c.from} | **${c.to}** |`)].join("\n");
const list = (items) => items.map((i) => `- ${i}`).join("\n") || "- None";
const { years, missing_accounts, missing_annual_returns } = result.completeness;

out("filings.corrected.json", JSON.stringify(result, null, 2) + "\n");
out("CHANGES.md", `# What changed: ${result.company}

The original file is untouched. New values are in **bold**.

## Found, but shown as filed

${list(result.filings.flatMap((r) => r.flags.map((f) => `**${r.id}${r.financial_year ? `, ${r.financial_year}` : ""}: ${f.problem}.** ${f.detail}`)))}

## Completeness check

| Year | Accounts | Annual return |
|---|---|---|
${years.map((y) => `| ${y.financial_year} | ${y.accounts ?? "**Missing**"} | ${y.annual_return ?? "**Missing**"} |`).join("\n")}

- Accounts missing: ${missing_accounts.join(", ") || "none"}
- Annual returns missing: ${missing_annual_returns.join(", ") || "none"}
- "Missing" means not in this data. It does not prove the form was never filed.

## Units standardised to lakhs

${table(of("unit"))}

## Duplicates and replaced filings

${list([...result.removed.map((r) => `**${r.id}:** ${r.why}`), ...of("replaced").map((c) => `**${c.id}:** ${c.to}. ${c.why}`)])}

## Dates and order

- ${of("format").length} filing dates rewritten as DD/MM/YYYY
- ${of("added").length} blank financial years filled in from the filing date
- Filings sorted by date
`);
