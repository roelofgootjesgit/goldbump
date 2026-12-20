"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { parseCsv } = require("../js/parser.js");
const {
  analyzeReversal,
  closeFromUsdGram,
  evaluateBytes,
  evaluateRows,
  inSnapshotWindow,
  isWeekday,
  reversalDirection,
  sha256Hex,
  TROY_OUNCE_GRAMS,
} = require("../js/reversal.js");

const ROOT = path.resolve(__dirname, "..");
const FIXTURE = path.join(ROOT, "data", "omkeer-fictief.csv");
const CLI = path.join(ROOT, "scripts", "evaluate-reversal.js");
const V02_CLI = path.join(ROOT, "scripts", "evaluate.js");

function readBytes(filePath) {
  return fs.readFileSync(filePath);
}

function evaluateFile(filePath) {
  return evaluateBytes(readBytes(filePath));
}

function runCli(args, script) {
  return spawnSync(process.execPath, [script || CLI].concat(args), {
    encoding: "utf8",
    cwd: ROOT,
  });
}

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

function csvFrom(pairs) {
  return ["date,close"]
    .concat(pairs.map(([date, close]) => date + "," + close))
    .join("\n");
}

function assertNoLeak(report, filePath) {
  const json = JSON.stringify(report);
  assert.equal(json.includes(filePath), false);
  assert.equal(json.includes("omkeer-fictief.csv"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(report, "rows"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(report, "path"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(report, "comparisons"), false);
  assert.equal(json.includes('"close"'), false);
}

describe("omkeerhypothese", () => {
  it("voorspelt Hoger na een daling en Lager na een stijging", () => {
    assert.equal(reversalDirection(100, 90), "Hoger");
    assert.equal(reversalDirection(90, 95), "Lager");
    assert.equal(reversalDirection(95, 95), null);

    const downThenUp = analyzeReversal(
      series([
        ["2026-03-02", 100],
        ["2026-03-03", 90],
        ["2026-03-04", 95],
      ])
    );
    assert.equal(downThenUp.ok, true);
    assert.equal(downThenUp.analysis.comparisons[0].predicted, "Hoger");
    assert.equal(downThenUp.analysis.comparisons[0].actual, "Hoger");
    assert.equal(downThenUp.analysis.comparisons[0].reversalHit, true);
    assert.equal(downThenUp.analysis.evaluatedCount, 1);
    assert.equal(downThenUp.analysis.reversalHits, 1);

    const upThenDown = analyzeReversal(
      series([
        ["2026-03-02", 100],
        ["2026-03-03", 110],
        ["2026-03-04", 100],
      ])
    );
    assert.equal(upThenDown.ok, true);
    assert.equal(upThenDown.analysis.comparisons[0].predicted, "Lager");
    assert.equal(upThenDown.analysis.comparisons[0].actual, "Lager");
    assert.equal(upThenDown.analysis.comparisons[0].reversalHit, true);
    assert.equal(upThenDown.analysis.alwaysHigherHits, 0);
  });

  it("geeft geen signaal bij een gelijke vorige prijs", () => {
    const result = analyzeReversal(
      series([
        ["2026-03-02", 100],
        ["2026-03-03", 100],
        ["2026-03-04", 110],
      ])
    );
    assert.equal(result.ok, true);
    assert.equal(result.analysis.signalCount, 1);
    assert.equal(result.analysis.excludedEqualPreviousCount, 1);
    assert.equal(result.analysis.comparisonCount, 0);
    assert.equal(result.analysis.evaluatedCount, 0);
    assert.equal(result.analysis.reversalScore, null);
    assert.equal(result.analysis.signals[0].date, "2026-03-04");
    assert.equal(result.analysis.signals[0].direction, "Lager");
  });

  it("sluit een gelijk volgend niveau voor beide methoden uit", () => {
    const result = analyzeReversal(
      series([
        ["2026-03-02", 100],
        ["2026-03-03", 90],
        ["2026-03-04", 90],
      ])
    );
    assert.equal(result.ok, true);
    assert.equal(result.analysis.comparisonCount, 1);
    assert.equal(result.analysis.excludedEqualNextCount, 1);
    assert.equal(result.analysis.evaluatedCount, 0);
    assert.equal(result.analysis.reversalScore, null);
    assert.equal(result.analysis.alwaysHigherScore, null);
    assert.equal(result.analysis.differencePp, null);
    assert.equal(result.analysis.comparisons[0].excluded, true);
    assert.equal(result.analysis.comparisons[0].reversalHit, null);
    assert.equal(result.analysis.comparisons[0].alwaysHigherHit, null);
  });

  it("levert de vaste fictieve reeksuitkomst", () => {
    const bytes = readBytes(FIXTURE);
    const result = evaluateFile(FIXTURE);
    assert.equal(result.ok, true, result.error && result.error.message);
    const report = result.report;

    assert.equal(report.schemaVersion, "goudkompas-reversal-1");
    assert.equal(report.inputSha256, sha256Hex(bytes));
    assert.equal(
      report.inputSha256,
      crypto.createHash("sha256").update(bytes).digest("hex")
    );
    assert.equal(report.rule.id, "short-term-reversal");
    assert.equal(report.rule.trained, false);
    assert.equal(report.rowCount, 7);
    assert.equal(report.signalCount, 5);
    assert.equal(report.excludedNoPreviousCount, 1);
    assert.equal(report.excludedEqualPreviousCount, 1);
    assert.equal(report.lastSignalWithoutTargetCount, 1);
    assert.equal(report.comparisonCount, 4);
    assert.equal(report.excludedEqualNextCount, 1);
    assert.equal(report.evaluatedCount, 3);
    assert.equal(report.reversalHits, 2);
    assert.equal(report.alwaysHigherHits, 1);
    assert.equal(report.reversalScore, 2 / 3);
    assert.equal(report.alwaysHigherScore, 1 / 3);
    assert.equal(report.differencePp, (2 / 3 - 1 / 3) * 100);
    assert.equal(report.dateRange.firstSignalDate, "2026-03-03");
    assert.equal(report.dateRange.lastSignalDate, "2026-03-10");
    assert.equal(report.dateRange.firstTargetDate, "2026-03-04");
    assert.equal(report.dateRange.lastTargetDate, "2026-03-10");
    assert.equal(report.smallSampleWarning, true);
    assertNoLeak(report, FIXTURE);
  });

  it("geeft bij omgekeerde volgorde dezelfde scores en datums", () => {
    const originalCsv = fs.readFileSync(FIXTURE, "utf8");
    const originalRows = rowsFrom(originalCsv);
    const reversedCsv = csvFrom(
      originalRows
        .slice()
        .reverse()
        .map((row) => [row.date, row.close])
    );
    const reversedRows = rowsFrom(reversedCsv);
    assert.deepEqual(
      reversedRows.map((row) => [row.date, row.close]),
      originalRows.map((row) => [row.date, row.close])
    );

    const original = evaluateBytes(Buffer.from(originalCsv));
    const reversed = evaluateBytes(Buffer.from(reversedCsv));
    assert.equal(original.ok, true);
    assert.equal(reversed.ok, true);
    assert.equal(reversed.report.evaluatedCount, original.report.evaluatedCount);
    assert.equal(reversed.report.reversalHits, original.report.reversalHits);
    assert.equal(reversed.report.alwaysHigherHits, original.report.alwaysHigherHits);
    assert.equal(reversed.report.differencePp, original.report.differencePp);
    assert.deepEqual(reversed.report.dateRange, original.report.dateRange);
    assert.notEqual(reversed.report.inputSha256, original.report.inputSha256);
  });

  it("houdt een eerder signaal gelijk als alleen latere rijen wijzigen", () => {
    const base = rowsFrom(fs.readFileSync(FIXTURE, "utf8"));
    const before = analyzeReversal(base);
    const mutated = base.map((row, index) =>
      index >= 5 ? { ...row, close: row.close + 20 } : { ...row }
    );
    const after = analyzeReversal(mutated);
    assert.equal(before.ok, true);
    assert.equal(after.ok, true);
    assert.equal(after.analysis.signals[0].direction, before.analysis.signals[0].direction);
    assert.equal(after.analysis.signals[0].date, "2026-03-03");
    assert.equal(after.analysis.comparisons[0].predicted, before.analysis.comparisons[0].predicted);
    assert.equal(after.analysis.comparisons[0].actual, before.analysis.comparisons[0].actual);
    assert.notDeepEqual(
      after.analysis.comparisons.slice(2),
      before.analysis.comparisons.slice(2)
    );
  });

  it("gebruikt voor altijd hoger exact dezelfde beoordeelbare dagen", () => {
    const result = analyzeReversal(rowsFrom(fs.readFileSync(FIXTURE, "utf8")));
    const evaluated = result.analysis.comparisons.filter((item) => !item.excluded);
    assert.equal(evaluated.length, result.analysis.evaluatedCount);
    for (const item of evaluated) {
      assert.equal(typeof item.reversalHit, "boolean");
      assert.equal(typeof item.alwaysHigherHit, "boolean");
    }
    const excluded = result.analysis.comparisons.filter((item) => item.excluded);
    assert.equal(excluded.length, 1);
    assert.equal(excluded[0].signalDate, "2026-03-04");
    assert.equal(excluded[0].nextDate, "2026-03-05");
    const scoredDates = evaluated.map((item) => item.signalDate);
    assert.deepEqual(scoredDates, ["2026-03-03", "2026-03-06", "2026-03-09"]);
  });

  it("weigert dubbele datums in evaluateRows", () => {
    const parsed = parseCsv(fs.readFileSync(FIXTURE, "utf8"));
    const duplicated = parsed.rows.map((row) => ({ ...row }));
    duplicated[3] = { ...duplicated[3], date: duplicated[2].date };
    const result = evaluateRows(duplicated, "dup");
    assert.equal(result.ok, false);
    assert.match(result.error.message, /[Dd]ubbele datum/);
  });

  it("geeft null-scores bij nul beoordeelbare dagen", () => {
    const result = evaluateCsvEqual();
    assert.equal(result.ok, true, result.error && result.error.message);
    assert.equal(result.report.evaluatedCount, 0);
    assert.equal(result.report.reversalScore, null);
    assert.equal(result.report.alwaysHigherScore, null);
    assert.equal(result.report.differencePp, null);
    assert.ok(result.report.excludedEqualPreviousCount > 0);
  });

  it("is deterministisch voor dezelfde bestandsbytes", () => {
    const first = evaluateFile(FIXTURE);
    const second = evaluateFile(FIXTURE);
    assert.deepEqual(second.report, first.report);
  });

  it("zet fictieve gramwaarden om met de vaste ouncefactor", () => {
    assert.equal(TROY_OUNCE_GRAMS, 31.1034768);
    assert.equal(closeFromUsdGram(2), 62.2069536);
    assert.equal(closeFromUsdGram(0), null);
    assert.equal(closeFromUsdGram(-1), null);
    assert.equal(isWeekday("2026-03-02"), true);
    assert.equal(isWeekday("2026-03-07"), false);
    assert.equal(isWeekday("2026-03-08"), false);
    assert.equal(inSnapshotWindow("2025-12-20"), true);
    assert.equal(inSnapshotWindow("2026-12-19"), true);
    assert.equal(inSnapshotWindow("2026-12-20"), false);
    assert.equal(inSnapshotWindow("2025-12-19"), false);
  });
});

function evaluateCsvEqual() {
  return evaluateBytes(
    Buffer.from(
      csvFrom([
        ["2026-03-02", 100],
        ["2026-03-03", 100],
        ["2026-03-04", 100],
        ["2026-03-05", 100],
      ])
    )
  );
}

describe("omkeer-CLI", () => {
  it("schrijft JSON naar stdout voor de fictieve reeks", () => {
    const run = runCli(["data/omkeer-fictief.csv"]);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stderr, "");
    const report = JSON.parse(run.stdout);
    assert.equal(report.evaluatedCount, 3);
    assert.equal(report.reversalHits, 2);
    assert.equal(report.alwaysHigherHits, 1);
    assert.equal(run.stdout.includes("omkeer-fictief.csv"), false);
    assert.equal(run.stdout.includes(ROOT), false);
  });

  it("is deterministisch bij herhaalde CLI-aanroep", () => {
    const first = runCli(["data/omkeer-fictief.csv"]);
    const second = runCli(["data/omkeer-fictief.csv"]);
    assert.equal(first.status, 0);
    assert.equal(second.status, 0);
    assert.equal(second.stdout, first.stdout);
  });

  it("meldt ongeldige invoer met regelnummer op stderr", () => {
    const run = runCli(["data/ongeldig.csv"]);
    assert.notEqual(run.status, 0);
    assert.equal(run.stdout, "");
    assert.match(run.stderr, /Regel 3/);
    assert.match(run.stderr, /kalenderdatum/);
    assert.equal(run.stderr.includes("Regel 3: Regel 3:"), false);
  });

  it("zet één Regel-prefix bij een kopfout zonder die prefix in het parserbericht", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "goudkompas-reversal-header-"));
    const filePath = path.join(dir, "kop.csv");
    fs.writeFileSync(filePath, "datum,slot\n2026-03-02,100\n");
    try {
      const run = runCli([filePath]);
      assert.notEqual(run.status, 0);
      assert.equal(run.stdout, "");
      assert.match(run.stderr, /^Regel 1: Ongeldige kop/);
      assert.equal(run.stderr.includes("Regel 1: Regel 1:"), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("meldt een ontbrekende of onleesbare invoer", () => {
    const missingArg = runCli([]);
    assert.notEqual(missingArg.status, 0);
    assert.match(missingArg.stderr, /Gebruik:/);

    const missingFile = runCli(["data/bestaat-niet.csv"]);
    assert.notEqual(missingFile.status, 0);
    assert.match(missingFile.stderr, /niet lezen/);
  });

  it("leest een tijdelijk lokaal bestand zonder het pad in het rapport te zetten", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "goudkompas-reversal-"));
    const filePath = path.join(dir, "lokaal.csv");
    fs.copyFileSync(FIXTURE, filePath);
    try {
      const run = runCli([filePath]);
      assert.equal(run.status, 0, run.stderr);
      const report = JSON.parse(run.stdout);
      assert.equal(JSON.stringify(report).includes(filePath), false);
      assert.equal(JSON.stringify(report).includes(dir), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("laat de bestaande v0.2-evaluatiecli ongewijzigd werken", () => {
    const run = runCli(["data/demo-fictief.csv"], V02_CLI);
    assert.equal(run.status, 0, run.stderr);
    const report = JSON.parse(run.stdout);
    assert.equal(report.schemaVersion, "goudkompas-evaluation-1");
    assert.equal(report.parts.holdout.differencePp, -50);
  });
});
