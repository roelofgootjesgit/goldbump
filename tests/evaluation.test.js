"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { parseCsv } = require("../js/parser.js");
const { signalAt } = require("../js/analysis.js");
const {
  evaluateBytes,
  evaluateRows,
  sha256Hex,
  splitIndexFor,
} = require("../js/evaluation.js");

const ROOT = path.resolve(__dirname, "..");
const DEMO = path.join(ROOT, "data", "demo-fictief.csv");
const REVERSED = path.join(ROOT, "data", "geldig-upload.csv");
const EIGHT = path.join(ROOT, "data", "acht-rijen.csv");
const NINE = path.join(ROOT, "data", "negen-rijen.csv");
const ZERO = path.join(ROOT, "data", "nul-beoordeelbaar.csv");
const CLI = path.join(ROOT, "scripts", "evaluate.js");

function readBytes(filePath) {
  return fs.readFileSync(filePath);
}

function evaluateFile(filePath) {
  return evaluateBytes(readBytes(filePath));
}

function runCli(args) {
  return spawnSync(process.execPath, [CLI].concat(args), {
    encoding: "utf8",
    cwd: ROOT,
  });
}

function assertNoLeak(report, filePath) {
  const json = JSON.stringify(report);
  assert.equal(json.includes(filePath), false);
  assert.equal(json.includes("demo-fictief.csv"), false);
  assert.equal(json.includes("geldig-upload.csv"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(report, "rows"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(report, "path"), false);
  assert.equal(json.includes('"close"'), false);
}

describe("historische evaluatie", () => {
  it("berekent splitIndex als floor(0.70 * aantal rijen)", () => {
    assert.equal(splitIndexFor(10), 7);
    assert.equal(splitIndexFor(9), 6);
    assert.equal(splitIndexFor(8), 5);
  });

  it("levert de vaste fictieve demo-uitkomst", () => {
    const bytes = readBytes(DEMO);
    const result = evaluateFile(DEMO);
    assert.equal(result.ok, true, result.error && result.error.message);
    const report = result.report;

    assert.equal(report.schemaVersion, "goudkompas-evaluation-1");
    assert.equal(report.inputSha256, sha256Hex(bytes));
    assert.equal(
      report.inputSha256,
      crypto.createHash("sha256").update(bytes).digest("hex")
    );
    assert.equal(report.rule.window, 5);
    assert.equal(report.rule.trained, false);
    assert.equal(report.split.splitIndex, 7);
    assert.equal(report.split.rowCount, 10);
    assert.equal(report.split.holdoutStartDate, "2026-11-11");
    assert.equal(report.split.assignment, "targetIndex");
    assert.equal(report.split.randomized, false);

    assert.equal(report.parts.first.comparisonCount, 2);
    assert.equal(report.parts.first.excludedEqualCount, 0);
    assert.equal(report.parts.first.evaluatedCount, 2);
    assert.equal(report.parts.first.goudkompasHits, 1);
    assert.equal(report.parts.first.alwaysHigherHits, 1);
    assert.equal(report.parts.first.goudkompasScore, 0.5);
    assert.equal(report.parts.first.alwaysHigherScore, 0.5);
    assert.equal(report.parts.first.differencePp, 0);
    assert.equal(report.parts.first.dateRange.firstSignalDate, "2026-11-06");
    assert.equal(report.parts.first.dateRange.lastTargetDate, "2026-11-10");
    assert.equal(report.parts.first.smallSampleWarning, true);

    assert.equal(report.parts.holdout.comparisonCount, 3);
    assert.equal(report.parts.holdout.excludedEqualCount, 1);
    assert.equal(report.parts.holdout.evaluatedCount, 2);
    assert.equal(report.parts.holdout.goudkompasHits, 0);
    assert.equal(report.parts.holdout.alwaysHigherHits, 1);
    assert.equal(report.parts.holdout.goudkompasScore, 0);
    assert.equal(report.parts.holdout.alwaysHigherScore, 0.5);
    assert.equal(report.parts.holdout.differencePp, -50);
    assert.equal(report.parts.holdout.dateRange.firstTargetDate, "2026-11-11");
    assert.equal(report.parts.holdout.dateRange.lastTargetDate, "2026-11-13");
    assert.match(report.parts.holdout.warning, /30 beoordeelde dagen/);

    assertNoLeak(report, DEMO);
  });

  it("geeft bij omgekeerde volgorde dezelfde scores en datums", () => {
    const demoParsed = parseCsv(fs.readFileSync(DEMO, "utf8"));
    const reversedParsed = parseCsv(fs.readFileSync(REVERSED, "utf8"));
    assert.equal(demoParsed.ok, true, demoParsed.error && demoParsed.error.message);
    assert.equal(
      reversedParsed.ok,
      true,
      reversedParsed.error && reversedParsed.error.message
    );
    const demoRows = demoParsed.rows.map((row) => [row.date, row.close]);
    const reversedFileOrder = fs
      .readFileSync(REVERSED, "utf8")
      .trim()
      .split(/\r\n|\n|\r/)
      .slice(1)
      .map((line) => {
        const [date, close] = line.split(",");
        return [date, Number(close)];
      });
    assert.deepEqual(
      reversedFileOrder,
      demoRows.slice().reverse(),
      "data/geldig-upload.csv moet de omgekeerde rijen van data/demo-fictief.csv bevatten"
    );
    assert.deepEqual(
      reversedParsed.rows.map((row) => [row.date, row.close]),
      demoRows
    );

    const original = evaluateFile(DEMO);
    const reversed = evaluateFile(REVERSED);
    assert.equal(reversed.ok, true);
    assert.equal(reversed.report.split.splitIndex, original.report.split.splitIndex);
    assert.equal(
      reversed.report.split.holdoutStartDate,
      original.report.split.holdoutStartDate
    );
    assert.deepEqual(reversed.report.parts, original.report.parts);
    assert.notEqual(reversed.report.inputSha256, original.report.inputSha256);
  });

  it("weigert dubbele datums in evaluateRows", () => {
    const parsed = parseCsv(fs.readFileSync(DEMO, "utf8"));
    const duplicated = parsed.rows.map((row) => ({ ...row }));
    duplicated[3] = { ...duplicated[3], date: duplicated[2].date };
    const result = evaluateRows(duplicated, "dup");
    assert.equal(result.ok, false);
    assert.match(result.error.message, /[Dd]ubbele datum/);
  });

  it("houdt eerdere signalen en het eerste deel gelijk als latere rijen wijzigen", () => {
    const parsed = parseCsv(fs.readFileSync(DEMO, "utf8"));
    const earlier = signalAt(parsed.rows, 5);
    const mutated = parsed.rows.map((row, index) =>
      index >= 7 ? { ...row, close: row.close + 20 } : { ...row }
    );
    const later = signalAt(mutated, 5);
    assert.equal(later.direction, earlier.direction);
    assert.equal(later.average, earlier.average);

    const before = evaluateRows(parsed.rows, "before");
    const after = evaluateRows(mutated, "after");
    assert.equal(before.ok, true);
    assert.equal(after.ok, true);
    assert.deepEqual(after.report.parts.first, before.report.parts.first);
    assert.notDeepEqual(after.report.parts.holdout, before.report.parts.holdout);
  });

  it("wijst vergelijkingen toe op de doeldatum, ook als het signaalvenster over de grens loopt", () => {
    const parsed = parseCsv(fs.readFileSync(DEMO, "utf8"));
    const result = evaluateRows(parsed.rows, "x");
    // Signaal op 2026-11-10 (index 6) gebruikt eerdere rijen; doel 2026-11-11 is holdout.
    assert.equal(parsed.rows[6].date, "2026-11-10");
    assert.equal(parsed.rows[7].date, "2026-11-11");
    assert.equal(result.report.parts.holdout.dateRange.firstSignalDate, "2026-11-10");
    assert.equal(result.report.parts.first.dateRange.lastSignalDate, "2026-11-09");
  });

  it("accepteert negen rijen als grens van de vaste tweedeling", () => {
    const result = evaluateFile(NINE);
    assert.equal(result.ok, true, result.error && result.error.message);
    assert.equal(result.report.split.rowCount, 9);
    assert.equal(result.report.split.splitIndex, 6);
    assert.equal(result.report.split.holdoutStartDate, "2026-11-10");
    assert.ok(result.report.parts.first.comparisonCount >= 1);
    assert.ok(result.report.parts.holdout.comparisonCount >= 1);
  });

  it("weigert acht rijen als onvoldoende voor de vaste tweedeling", () => {
    const result = evaluateFile(EIGHT);
    assert.equal(result.ok, false);
    assert.match(result.error.message, /[Oo]nvoldoende rijen/);
  });

  it("geeft null-scores bij nul beoordeelbare dagen", () => {
    const result = evaluateFile(ZERO);
    assert.equal(result.ok, true, result.error && result.error.message);
    assert.equal(result.report.parts.first.evaluatedCount, 0);
    assert.equal(result.report.parts.holdout.evaluatedCount, 0);
    assert.equal(result.report.parts.first.goudkompasScore, null);
    assert.equal(result.report.parts.first.alwaysHigherScore, null);
    assert.equal(result.report.parts.first.differencePp, null);
    assert.equal(result.report.parts.holdout.goudkompasScore, null);
    assert.equal(result.report.parts.holdout.alwaysHigherScore, null);
    assert.equal(result.report.parts.holdout.differencePp, null);
    assert.ok(result.report.parts.first.excludedEqualCount > 0);
    assert.ok(result.report.parts.holdout.excludedEqualCount > 0);
  });

  it("is deterministisch voor dezelfde bestandsbytes", () => {
    const first = evaluateFile(DEMO);
    const second = evaluateFile(DEMO);
    assert.deepEqual(second.report, first.report);
  });
});

describe("evaluatie-CLI", () => {
  it("schrijft JSON naar stdout voor de fictieve demo", () => {
    const run = runCli(["data/demo-fictief.csv"]);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(run.stderr, "");
    const report = JSON.parse(run.stdout);
    assert.equal(report.split.splitIndex, 7);
    assert.equal(report.parts.holdout.differencePp, -50);
    assert.equal(run.stdout.includes("demo-fictief.csv"), false);
    assert.equal(run.stdout.includes(ROOT), false);
  });

  it("is deterministisch bij herhaalde CLI-aanroep", () => {
    const first = runCli(["data/demo-fictief.csv"]);
    const second = runCli(["data/demo-fictief.csv"]);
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
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "goudkompas-header-"));
    const filePath = path.join(dir, "kop.csv");
    fs.writeFileSync(filePath, "datum,slot\n2026-11-02,100\n");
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

  it("meldt onvoldoende rijen voor acht waarnemingen", () => {
    const run = runCli(["data/acht-rijen.csv"]);
    assert.notEqual(run.status, 0);
    assert.equal(run.stdout, "");
    assert.match(run.stderr, /[Oo]nvoldoende rijen/);
  });

  it("leest een tijdelijk lokaal bestand zonder het pad in het rapport te zetten", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "goudkompas-eval-"));
    const filePath = path.join(dir, "lokaal.csv");
    fs.copyFileSync(DEMO, filePath);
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
});
