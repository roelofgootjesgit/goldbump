"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { parseCsv } = require("../js/parser.js");
const { analyze, signalAt } = require("../js/analysis.js");
const { CSV } = require("../js/demo.js");
const format = require("../js/format.js");

function rowsFrom(csv) {
  const parsed = parseCsv(csv);
  assert.equal(parsed.ok, true, parsed.error && parsed.error.message);
  return parsed.rows;
}

function series(pairs) {
  return pairs.map(([date, close], index) => ({
    date,
    close,
    line: index + 2,
  }));
}

describe("richting en historische vergelijking", () => {
  it("levert de vaste demo-uitkomst", () => {
    const result = analyze(rowsFrom(CSV));
    assert.equal(result.last.date, "2026-11-13");
    assert.equal(result.last.close, 102);
    assert.equal(result.signal.available, true);
    assert.equal(result.signal.average, 101.6);
    assert.equal(result.signal.direction, "Hoger");
    assert.equal(result.history.comparisonCount, 5);
    assert.equal(result.history.excludedEqualCount, 1);
    assert.equal(result.history.evaluatedCount, 4);
    assert.equal(result.history.goudkompasHits, 1);
    assert.equal(result.history.alwaysHigherHits, 2);
    assert.equal(result.history.goudkompasRate, 0.25);
    assert.equal(result.history.alwaysHigherRate, 0.5);
    assert.equal(result.history.differencePp, -25);
    assert.equal(result.history.testPeriodStart, "2026-11-06");
    assert.equal(result.history.testPeriodEnd, "2026-11-13");
    assert.equal(result.history.smallSample, true);
    assert.equal(format.formatAverage(result.signal.average), "101,60");
    assert.equal(
      format.formatScore(1, 4, 0.25),
      "1/4 (25%)"
    );
    assert.equal(format.formatPercentagePoints(-25), "\u221225 procentpunt");
  });

  it("geeft dezelfde uitkomst bij omgekeerde rijvolgorde", () => {
    const reversed = [
      "date,close",
      "2026-11-13,102",
      "2026-11-12,103",
      "2026-11-11,99",
      "2026-11-10,99",
      "2026-11-09,105",
      "2026-11-06,104",
      "2026-11-05,103",
      "2026-11-04,102",
      "2026-11-03,101",
      "2026-11-02,100",
    ].join("\n");
    const a = analyze(rowsFrom(CSV));
    const b = analyze(rowsFrom(reversed));
    assert.deepEqual(b.history, a.history);
    assert.equal(b.signal.direction, a.signal.direction);
    assert.equal(b.signal.average, a.signal.average);
    assert.equal(b.last.close, a.last.close);
  });

  it("geeft geen signaal bij vier rijen", () => {
    const result = analyze(
      series([
        ["2026-11-02", 100],
        ["2026-11-03", 101],
        ["2026-11-04", 102],
        ["2026-11-05", 103],
      ])
    );
    assert.equal(result.signal.available, false);
    assert.equal(result.history.comparisonCount, 0);
    assert.equal(result.history.evaluatedCount, 0);
    assert.equal(result.history.goudkompasRate, null);
  });

  it("geeft bij vijf rijen een signaal zonder historische score", () => {
    const result = analyze(
      series([
        ["2026-11-02", 100],
        ["2026-11-03", 101],
        ["2026-11-04", 102],
        ["2026-11-05", 103],
        ["2026-11-06", 104],
      ])
    );
    assert.equal(result.signal.available, true);
    assert.equal(result.signal.direction, "Hoger");
    assert.equal(result.history.comparisonCount, 0);
    assert.equal(result.history.evaluatedCount, 0);
    assert.equal(result.history.goudkompasRate, null);
    assert.equal(result.history.alwaysHigherRate, null);
    assert.equal(result.history.differencePp, null);
    assert.equal(format.formatScore(0, 0, null), "Niet beschikbaar");
  });

  it("geeft Lager als het slot gelijk is aan het gemiddelde", () => {
    const result = analyze(
      series([
        ["2026-11-02", 10],
        ["2026-11-03", 10],
        ["2026-11-04", 10],
        ["2026-11-05", 10],
        ["2026-11-06", 10],
      ])
    );
    assert.equal(result.signal.average, 10);
    assert.equal(result.signal.equalToAverage, true);
    assert.equal(result.signal.direction, "Lager");
  });

  it("sluit een gelijk volgend slot voor beide methoden uit", () => {
    const result = analyze(
      series([
        ["2026-11-02", 100],
        ["2026-11-03", 101],
        ["2026-11-04", 102],
        ["2026-11-05", 103],
        ["2026-11-06", 104],
        ["2026-11-09", 104],
      ])
    );
    assert.equal(result.history.comparisonCount, 1);
    assert.equal(result.history.excludedEqualCount, 1);
    assert.equal(result.history.evaluatedCount, 0);
    assert.equal(result.history.goudkompasRate, null);
    assert.equal(result.history.alwaysHigherRate, null);
    assert.equal(result.comparisons[0].excluded, true);
    assert.equal(result.comparisons[0].goudkompasHit, null);
    assert.equal(result.comparisons[0].alwaysHigherHit, null);
  });

  it("houdt een eerder signaal gelijk als alleen latere rijen wijzigen", () => {
    const base = rowsFrom(CSV);
    const earlier = signalAt(base, 5);
    const mutated = base.map((row, index) =>
      index >= 7 ? { ...row, close: row.close + 20 } : { ...row }
    );
    const later = signalAt(mutated, 5);
    assert.equal(later.direction, earlier.direction);
    assert.equal(later.average, earlier.average);
    assert.equal(later.close, earlier.close);

    const before = analyze(base);
    const after = analyze(mutated);
    assert.notEqual(after.history.goudkompasHits, before.history.goudkompasHits);
  });

  it("gebruikt voor altijd hoger exact dezelfde beoordeelbare dagen", () => {
    const result = analyze(rowsFrom(CSV));
    const evaluated = result.comparisons.filter((item) => !item.excluded);
    assert.equal(evaluated.length, result.history.evaluatedCount);
    for (const item of evaluated) {
      assert.equal(typeof item.goudkompasHit, "boolean");
      assert.equal(typeof item.alwaysHigherHit, "boolean");
    }
    const excluded = result.comparisons.filter((item) => item.excluded);
    assert.equal(excluded.length, 1);
    assert.equal(excluded[0].signalDate, "2026-11-10");
    assert.equal(excluded[0].nextDate, "2026-11-11");
  });

  it("telt het laatste signaal niet mee in de historische score", () => {
    const result = analyze(rowsFrom(CSV));
    assert.equal(result.signals.length, 6);
    assert.equal(result.history.comparisonCount, 5);
    assert.equal(result.comparisons.at(-1).signalDate, "2026-11-12");
    assert.equal(result.signal.date, "2026-11-13");
  });
});
