# A company's story

A web page that turns one company's yearly filings into a story a business owner can understand in a minute. The sample company, Tarangini Packaging Private Limited, and all its figures are made up.

## What the page shows

- A chart of revenue and profit. Choose a year to see what happened in it.
- The whole story, grouped into chapters.
- The problems found in the data, and what was done about each one.

## How the parts connect

```
filings.json  ->  clean.js  ->  story.js  ->  app.js  ->  the page
(as received)     (rules)       (sentences)   (drawing)
```

| File | What it does |
|---|---|
| `filings.json` | The original data. Never edited. |
| `clean.js` | The cleaning rules: units, dates, duplicates, revisions, missing years, impossible dates. |
| `story.js` | Turns the clean data into a headline, a story for each year, chapters and a list of problems. |
| `app.js` | Draws the page and handles files that are empty, broken or fail to load. |
| `index.html`, `style.css` | The page and its look. |
| `clean.test.mjs`, `story.test.mjs` | Automatic checks. |
| `build.mjs` | Writes `filings.corrected.json` and `CHANGES.md`, so the cleaning can be checked without the page. |
| `samples/` | An empty, a broken and a very long file, linked from the bottom of the page. |
| `docs/design-options.pdf` | The three designs considered before building. |

Nothing on the page is typed in by hand. Replace `filings.json` with another company's filings in the same format, and the story changes with it.

## How problems are handled

| Treatment | When | In this data |
|---|---|---|
| Fixed | We are certain | Mixed units, two date formats, a filing listed twice, two sets of 2021-22 accounts, filings out of order |
| Shown as filed, with a warning | Something is wrong, but we can't prove the right value | 2023-24 figures that look 100 times too small, a loan repaid before it was taken |
| Not in the data | Something is missing | 2020-21 accounts, six annual returns |

For 2023-24 the chart shows the filed ₹8.91 lakh, with a dashed outline at the likely ₹891 lakh. Growth in 2024-25 is compared with 2022-23, the last year whose figures are not in doubt.

## Decisions

- **Lakh everywhere**, so years can be compared at a glance.
- **Dates as DD/MM/YYYY**, the format used in India.
- **A loan can't have a negative length.** Losses are allowed to be negative.
- **No framework and no build step.** The page is plain HTML, CSS and JavaScript.

## Known limits

- A wrong unit in the first or last year is not caught, because the check compares a year with the ones on both sides.
- The check for missing years covers only the years between the first and last filings in the file.

## Run it

You need Node.js 18 or newer for the tests. There is nothing to install.

```
npm test                       # run the checks
npm run build                  # rewrite filings.corrected.json and CHANGES.md
python3 -m http.server 8000    # then open http://localhost:8000
```

Opening `index.html` by double-clicking won't work, because browsers block pages from loading data files that way.
