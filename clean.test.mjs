// Run: node --test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clean, parseDate, financialYear } from "./clean.js";

const raw = JSON.parse(readFileSync(new URL("filings.json", import.meta.url), "utf8"));
const accounts = (rows) => rows.map(([year, revenue, profit, unit = "lakhs"], i) =>
  ({ id: `A${i}`, form: "Accounts", filed: `${2018 + i}-10-30`, financial_year: year, unit, revenue, profit }));

test("the real file gives the expected figures, in lakhs", () => {
  const before = JSON.stringify(raw);
  const result = clean(raw);
  assert.equal(JSON.stringify(raw), before, "input must not be modified");
  assert.deepEqual(
    result.filings.filter((r) => r.form === "Accounts" && !r.replaced_by).map((r) => [r.financial_year, r.revenue, r.profit]),
    [["2016-17", 18.4, -3.1], ["2017-18", 96.4, 4.1], ["2018-19", 214.7, 18.2], ["2019-20", 198.3, -22.6],
     ["2021-22", 412.9, 29.8], ["2022-23", 638, 54], ["2023-24", 8.91, 0.77], ["2024-25", 1124.6, 102.3]]);
  assert.deepEqual(result.completeness.missing_accounts, ["2020-21"]);
  assert.deepEqual(result.completeness.missing_annual_returns, ["2018-19", "2019-20", "2020-21", "2021-22", "2023-24", "2024-25"]);
  assert.deepEqual(result.removed.map((r) => r.id), ["S1081"]);
  assert.deepEqual(result.filings.filter((r) => r.flags.length).map((r) => r.id), ["S1190", "S1239"]);
  assert.deepEqual(result.filings.find((r) => r.id === "S1239").likely, { revenue: 891, profit: 77 });
  assert.ok(result.filings.every((r) => /^\d{2}\/\d{2}\/\d{4}$/.test(r.filed)));
});

test("dates and financial years", () => {
  assert.equal(parseDate("29/10/2019"), "2019-10-29");
  for (const bad of ["31/02/2020", "2020-13-01", "soon", "", null]) assert.equal(parseDate(bad), null);
  assert.equal(financialYear("2020-03-31"), "2019-20");
  assert.equal(financialYear("2020-04-01"), "2020-21");
});

test("a real collapse in revenue is not mistaken for a wrong unit", () => {
  const { filings } = clean({ filings: accounts([["2017-18", 600, 50], ["2018-19", 40, -20], ["2019-20", 900, 70]]) });
  assert.equal(filings[1].likely, undefined);
});

test("losses are allowed, negative revenue and unknown units are flagged", () => {
  const { filings } = clean({ filings: accounts([["2017-18", -5, -9], ["2018-19", 7, 1, "millions"]]) });
  assert.deepEqual(filings[0].flags.map((f) => f.problem), ["Amount cannot be negative"]);
  assert.deepEqual(filings[1].flags.map((f) => f.problem), ["Unit is not known"]);
});

test("same filing number with different details is kept and flagged", () => {
  const [a] = accounts([["2017-18", 10, 1]]);
  const { filings, removed } = clean({ filings: [a, { ...a, revenue: 99 }] });
  assert.equal(filings.length, 2);
  assert.equal(removed.length, 0);
});

test("accounts with a bad financial year are flagged, not guessed", () => {
  for (const year of [null, 2018, "2018", "2018-20"]) {
    const { filings } = clean({ filings: accounts([[year, 10, 1]]) });
    assert.equal(filings[0].financial_year, null);
    assert.deepEqual(filings[0].flags.map((f) => f.problem), ["Financial year is not valid"]);
  }
});

test("empty and wrong input", () => {
  assert.deepEqual(clean({ filings: [] }).completeness.years, []);
  assert.equal(clean({ filings: [null, "x", {}] }).skipped_entries, 2);
  for (const bad of [null, [], "text", {}]) assert.throws(() => clean(bad), /list of filings/);
});
