import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clean } from "./clean.js";
import { tell } from "./story.js";

const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));

test("the real file gives the expected story", () => {
  const s = tell(clean(read("filings.json")));
  const year = (y) => s.years.find((x) => x.year === y);
  assert.equal(s.headline, "Two losses, one missing year, then its best year yet");
  assert.equal(s.years.length, 9);
  assert.equal(year("2020-21").accounts, null);
  assert.deepEqual(year("2020-21").events.map((e) => e.text), ["Arvind Rao leaves as director.", "Farah Khan joins as director."]);
  assert.match(year("2024-25").text[0], /76% higher than in 2022-23/, "must not compare with the doubtful 2023-24 figure");
  assert.ok(year("2019-20").notes.some((n) => n.title === "Loan repaid before it was taken"));
  assert.deepEqual(s.problems.map((p) => p.title).sort(), ["Accounts are missing", "Accounts filed more than once", "Amounts in different units",
    "Annual returns are missing", "Dates written in two ways", "Figures look 100 times too small", "Filing listed twice", "Filings out of order", "Loan repaid before it was taken"]);
});

test("odd input never crashes the story", () => {
  assert.equal(tell(clean(read("samples/long.json"))).years.length, 40);
  assert.equal(tell(clean({ filings: [{}] })).years.length, 0);
  assert.equal(tell(clean({ company: 5, filings: [{ form: "Accounts", filed: "x", unit: "lakhs" }, { form: "Incorporation", filed: "2020-01-01", directors: 3 }] })).company, "Unnamed company");
  assert.ok(tell(clean({ filings: [{ form: "New form", filed: "2020-01-01" }, { form: "New form", filed: "9020-01-01" }] })).years.length === 2);
});
