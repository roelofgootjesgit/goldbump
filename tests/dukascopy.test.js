"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  parseQuoteCsv,
  parseUtcTimestamp,
  aggregateDaily,
  evaluateBytes,
  sha256Hex,
  COST_ASSUMPTIONS,
} = require("../js/dukascopy.js");
const { renderHtmlReport } = require("../js/dukascopy-report.js");
const {
  recordPrediction,
  scorePrediction,
  parseLogText,
  verifyLog,
  serializeLog,
} = require("../js/prediction-log.js");

const ROOT = path.resolve(__dirname, "..");
const FIXTURE = path.join(ROOT, "data", "dukascopy-fictief.csv");
const FORWARD_FIXTURE = path.join(ROOT, "data", "dukascopy-vooruit-fictief.csv");
const FORWARD_FOLLOW_UP = path.join(ROOT, "data", "dukascopy-vooruit-fictief-vervolg.csv");
const CLI = path.join(ROOT, "scripts", "evaluate-dukascopy.js");
const LOG_CLI = path.join(ROOT, "scripts", "prediction-log.js");
const V02_CLI = path.join(ROOT, "scripts", "evaluate.js");
const REVERSAL_CLI = path.join(ROOT, "scripts", "evaluate-reversal.js");

function readBytes(filePath) {
  return fs.readFileSync(filePath);
}

function runCli(args, script) {
  return spawnSync(process.execPath, [script || CLI].concat(args), {
    encoding: "utf8",
    cwd: ROOT,
  });
}

function csvFrom(rows) {
  return ["timestamp,bid,ask"].concat(rows).join("\n") + "\n";
}

function assertNoLeak(report, filePath) {
  const json = JSON.stringify(report);
  assert.equal(json.includes(filePath), false);
  assert.equal(json.includes("dukascopy-fictief.csv"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(report, "quotes"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(report, "path"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(report, "comparisons"), false);
  assert.equal(json.includes('"bid":'), false);
}

describe("dukascopy CSV en UTC", () => {
  it("aanvaardt alleen expliciete UTC-tijden met Z", () => {
    assert.equal(parseUtcTimestamp("2026-03-02T21:00:00Z").iso, "2026-03-02T21:00:00.000Z");
    assert.equal(parseUtcTimestamp("2026-03-02T21:00:00.000Z").date, "2026-03-02");
    assert.equal(parseUtcTimestamp("2026-03-02T23:59:59.000Z").date, "2026-03-02");
    assert.equal(parseUtcTimestamp("2026-03-03T00:00:00.000Z").date, "2026-03-03");
    assert.equal(parseUtcTimestamp("2026-03-02T21:00:00"), null);
    assert.equal(parseUtcTimestamp("2026-03-02 21:00:00Z"), null);
    assert.equal(parseUtcTimestamp("2026-03-02T21:00:00+00:00"), null);
    assert.equal(parseUtcTimestamp("2026-03-02T21:00:00+01:00"), null);
    assert.equal(parseUtcTimestamp("2026-02-30T21:00:00.000Z"), null);
    assert.equal(parseUtcTimestamp("2026-03-02T24:00:00.000Z"), null);
  });

  it("wijst ongeldige prijzen en gekruiste quotes af", () => {
    const zero = parseQuoteCsv(csvFrom(["2026-03-02T21:00:00.000Z,0,2000.40"]));
    const negative = parseQuoteCsv(csvFrom(["2026-03-02T21:00:00.000Z,-1,2000.40"]));
    const crossed = parseQuoteCsv(csvFrom(["2026-03-02T21:00:00.000Z,2001.00,2000.40"]));
    const comma = parseQuoteCsv(csvFrom(["2026-03-02T21:00:00.000Z,2001,40,2001.80"]));
    assert.equal(zero.ok, false);
    assert.equal(negative.ok, false);
    assert.equal(crossed.ok, false);
    assert.match(crossed.error.message, /gekruiste quote/);
    assert.equal(comma.ok, false);
    assert.equal(crossed.error.line, 2);
  });

  it("wijst dubbelzinnige tijden af met regelnummer", () => {
    const local = parseQuoteCsv(csvFrom(["2026-03-02 21:00:00,2001.00,2001.40"]));
    const offset = parseQuoteCsv(csvFrom(["2026-03-02T21:00:00+01:00,2001.00,2001.40"]));
    assert.equal(local.ok, false);
    assert.equal(local.error.line, 2);
    assert.match(local.error.message, /UTC-tijd/);
    assert.equal(offset.ok, false);
  });

  it("sorteert deterministisch en rapporteert identieke dubbele tijden", () => {
    const parsed = parseQuoteCsv(
      csvFrom([
        "2026-03-03T21:00:00.000Z,1990.00,1990.40",
        "2026-03-02T21:00:00.000Z,2001.00,2001.40",
        "2026-03-02T21:00:00.000Z,2001.00,2001.40",
      ])
    );
    assert.equal(parsed.ok, true, parsed.error && parsed.error.message);
    assert.deepEqual(
      parsed.quotes.map((quote) => quote.timestamp),
      ["2026-03-02T21:00:00.000Z", "2026-03-03T21:00:00.000Z"]
    );
    assert.equal(parsed.duplicateTimestamps.length, 1);
    assert.equal(parsed.duplicateTimestamps[0].timestamp, "2026-03-02T21:00:00.000Z");
  });

  it("wijst conflicterende dubbele tijden af", () => {
    const parsed = parseQuoteCsv(
      csvFrom([
        "2026-03-02T21:00:00.000Z,2001.00,2001.40",
        "2026-03-02T21:00:00.000Z,2002.00,2002.40",
      ])
    );
    assert.equal(parsed.ok, false);
    assert.match(parsed.error.message, /conflicterende quotes/);
  });

  it("neemt de laatste quote vóór de UTC-daggrens als slot", () => {
    const parsed = parseQuoteCsv(fs.readFileSync(FIXTURE, "utf8"));
    assert.equal(parsed.ok, true, parsed.error && parsed.error.message);
    const days = aggregateDaily(parsed.quotes);
    const march3 = days.find((day) => day.date === "2026-03-03");
    const march4 = days.find((day) => day.date === "2026-03-04");
    assert.equal(march3.lastQuoteTime, "2026-03-03T23:59:59.000Z");
    assert.equal(march3.bid, 1989);
    assert.equal(march3.ask, 1989.4);
    assert.equal(march3.mid, 1989.2);
    assert.equal(march4.lastQuoteTime, "2026-03-04T21:00:00.000Z");
    assert.equal(march4.mid, 1995.2);
  });
});

describe("dukascopy omkeer en kosten", () => {
  it("levert de vaste fictieve vensteruitkomst", () => {
    const bytes = readBytes(FIXTURE);
    const result = evaluateBytes(bytes);
    assert.equal(result.ok, true, result.error && result.error.message);
    const report = result.report;
    assert.equal(report.schemaVersion, "goudkompas-dukascopy-1");
    assert.equal(report.inputSha256, sha256Hex(bytes));
    assert.equal(
      report.inputSha256,
      crypto.createHash("sha256").update(bytes).digest("hex")
    );
    assert.equal(report.windowDayCount, 7);
    assert.equal(report.excludedOutsideWindowCount, 2);
    assert.deepEqual(report.missingDates, ["2026-03-07", "2026-03-08"]);
    assert.equal(report.signalCount, 5);
    assert.equal(report.excludedEqualPreviousCount, 1);
    assert.equal(report.excludedEqualNextCount, 1);
    assert.equal(report.evaluatedCount, 3);
    assert.equal(report.reversalHits, 2);
    assert.equal(report.alwaysHigherHits, 1);
    assert.equal(report.reversalScore, 2 / 3);
    assert.equal(report.alwaysHigherScore, 1 / 3);
    assert.equal(report.differencePp, (2 / 3 - 1 / 3) * 100);
    assert.equal(report.realSourceTest.status, "open");
    assert.equal(report.futureWindow.start, "2026-12-20");
    assert.equal(report.futureWindow.status, "open");
    assertNoLeak(report, FIXTURE);
  });

  it("gebruikt voor altijd hoger exact dezelfde beoordeelbare dagen", () => {
    const result = evaluateBytes(readBytes(FIXTURE));
    const evaluated = result.analysis.comparisons.filter((item) => !item.excluded);
    assert.equal(evaluated.length, result.analysis.evaluatedCount);
    assert.deepEqual(
      evaluated.map((item) => item.signalDate),
      ["2026-03-03", "2026-03-06", "2026-03-09"]
    );
    for (const item of evaluated) {
      assert.equal(typeof item.reversalHit, "boolean");
      assert.equal(typeof item.alwaysHigherHit, "boolean");
    }
  });

  it("houdt een eerder dagslot en signaal gelijk als alleen latere quotes wijzigen", () => {
    const original = evaluateBytes(readBytes(FIXTURE));
    const mutatedText =
      fs.readFileSync(FIXTURE, "utf8") + "2026-03-10T22:00:00.000Z,1980.00,1980.40\n";
    const mutated = evaluateBytes(Buffer.from(mutatedText));
    assert.equal(original.ok, true);
    assert.equal(mutated.ok, true);
    const originalDay = original.days.find((day) => day.date === "2026-03-03");
    const mutatedDay = mutated.days.find((day) => day.date === "2026-03-03");
    assert.equal(mutatedDay.mid, originalDay.mid);
    assert.equal(mutated.analysis.signals[0].direction, original.analysis.signals[0].direction);
    assert.equal(mutated.analysis.comparisons[0].predicted, original.analysis.comparisons[0].predicted);
    assert.notEqual(
      mutated.days.find((day) => day.date === "2026-03-10").mid,
      original.days.find((day) => day.date === "2026-03-10").mid
    );
  });

  it("vult ontbrekende dagen niet aan", () => {
    const result = evaluateBytes(readBytes(FIXTURE));
    const dates = result.days.map((day) => day.date);
    assert.equal(dates.includes("2026-03-07"), false);
    assert.equal(dates.includes("2026-03-08"), false);
    assert.deepEqual(dates, [
      "2026-03-02",
      "2026-03-03",
      "2026-03-04",
      "2026-03-05",
      "2026-03-06",
      "2026-03-09",
      "2026-03-10",
    ]);
  });

  it("rekent uitvoer na UTC-daggrenzen met bid/ask zonder dubbele spread", () => {
    const text = csvFrom([
      "2026-03-02T21:00:00Z,2000,2000.4",
      "2026-03-03T21:00:00Z,1990,1990.4",
      "2026-03-04T00:00:00Z,1991,1991.4",
      "2026-03-04T21:00:00Z,1995,1995.4",
      "2026-03-05T00:00:00Z,1996,1996.4",
    ]);
    const result = evaluateBytes(Buffer.from(text), {
      costs: { commissionUsdPerOuncePerSide: 0.1, slippageUsdPerOuncePerSide: 0.2 }
    });
    const trade = result.costs.trades[0];
    assert.equal(trade.signalAvailableAt, "2026-03-04T00:00:00.000Z");
    assert.equal(trade.entryTime, "2026-03-04T00:00:00.000Z");
    assert.equal(trade.exitTime, "2026-03-05T00:00:00.000Z");
    assert.ok(Math.abs(trade.pnlBeforeCosts - 5) < 1e-9);
    assert.ok(Math.abs(trade.pnlAfterCosts - 4) < 1e-9);
    assert.throws(() => evaluateBytes(Buffer.from(text), { costs: { slippageUsdPerOuncePerSide: -1 } }), RangeError);
  });

  it("neemt ook gelijke toekomstige slotprijzen mee in het kostenscenario", () => {
    const text = csvFrom([
      "2026-03-02T21:00:00Z,2000,2000.4",
      "2026-03-03T21:00:00Z,1990,1990.4",
      "2026-03-04T00:00:00Z,1991,1991.4",
      "2026-03-04T21:00:00Z,1990,1990.4",
      "2026-03-05T00:00:00Z,1992,1992.4",
    ]);
    const result = evaluateBytes(Buffer.from(text));
    assert.equal(result.analysis.comparisons[0].excluded, true);
    assert.equal(result.costs.trades[0].signalDate, "2026-03-03");
    assert.equal(result.costs.trades[0].missingExecutionQuote, false);
  });

  it("gebruikt geen willekeurig late uitvoerquote na een datagat", () => {
    const text = csvFrom([
      "2026-03-02T21:00:00Z,2000,2000.4",
      "2026-03-03T21:00:00Z,1990,1990.4",
      "2026-03-04T21:00:00Z,1995,1995.4",
      "2026-03-10T00:00:00Z,1996,1996.4",
    ]);
    const result = evaluateBytes(Buffer.from(text));
    assert.equal(result.costs.trades[0].missingExecutionQuote, true);
  });

  it("rapporteert ontbrekende uitvoerquotes", () => {
    const text = csvFrom([
      "2026-03-02T21:00:00.000Z,2001.00,2001.40",
      "2026-03-03T21:00:00.000Z,1990.00,1990.40",
      "2026-03-04T21:00:00.000Z,1995.00,1995.40",
    ]);
    const result = evaluateBytes(Buffer.from(text));
    assert.equal(result.ok, true, result.error && result.error.message);
    assert.equal(result.report.evaluatedCount, 1);
    assert.equal(result.costs.missingExecutionQuoteCount, 1);
    assert.equal(result.costs.completedTradeCount, 0);
    assert.equal(result.costs.pnlAfterCosts, null);
  });

  it("is deterministisch en geeft bij omgekeerde volgorde dezelfde scores", () => {
    const original = evaluateBytes(readBytes(FIXTURE));
    const lines = fs.readFileSync(FIXTURE, "utf8").trim().split("\n");
    const reversed = [lines[0]].concat(lines.slice(1).reverse()).join("\n") + "\n";
    const flipped = evaluateBytes(Buffer.from(reversed));
    const again = evaluateBytes(readBytes(FIXTURE));
    assert.equal(flipped.ok, true);
    assert.equal(flipped.report.reversalHits, original.report.reversalHits);
    assert.equal(flipped.report.alwaysHigherHits, original.report.alwaysHigherHits);
    assert.equal(flipped.report.differencePp, original.report.differencePp);
    assert.deepEqual(flipped.report.missingDates, original.report.missingDates);
    assert.notEqual(flipped.report.inputSha256, original.report.inputSha256);
    assert.deepEqual(again.report, original.report);
  });
});

describe("dukascopy rapport en CLI", () => {
  it("schrijft JSON zonder externe scripts in het HTML-rapport", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "goudkompas-dukascopy-html-"));
    const htmlPath = path.join(dir, "rapport.html");
    try {
      const run = runCli(["data/dukascopy-fictief.csv", "--html", htmlPath]);
      assert.equal(run.status, 0, run.stderr);
      const report = JSON.parse(run.stdout);
      const html = fs.readFileSync(htmlPath, "utf8");
      assert.equal(report.evaluatedCount, 3);
      assert.match(html, /Omkeer treffers/);
      assert.match(html, /Kostenscenario/);
      assert.equal(/<script/i.test(html), false);
      assert.equal(/https?:/i.test(html), false);
      assert.equal(html.includes(htmlPath), false);
      const rendered = renderHtmlReport(report);
      assert.equal(rendered.includes("Altijd hoger"), true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("meldt ongeldige invoer met regelnummer", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "goudkompas-dukascopy-bad-"));
    const filePath = path.join(dir, "fout.csv");
    fs.writeFileSync(filePath, "timestamp,bid,ask\n2026-03-02T21:00:00,2001.00,2001.40\n");
    try {
      const run = runCli([filePath]);
      assert.notEqual(run.status, 0);
      assert.equal(run.stdout, "");
      assert.match(run.stderr, /Regel 2/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("laat bestaande evaluatie-CLI's ongewijzigd werken", () => {
    const v02 = runCli(["data/demo-fictief.csv"], V02_CLI);
    const reversal = runCli(["data/omkeer-fictief.csv"], REVERSAL_CLI);
    assert.equal(v02.status, 0, v02.stderr);
    assert.equal(reversal.status, 0, reversal.stderr);
    assert.equal(JSON.parse(v02.stdout).schemaVersion, "goudkompas-evaluation-1");
    assert.equal(JSON.parse(reversal.stdout).evaluatedCount, 3);
  });
});

describe("voorspellingenlog", () => {
  it("legt een voorspelling vast, laat eerdere records ongewijzigd en scoort later", () => {
    const recorded = recordPrediction({
      csvBytes: readBytes(FORWARD_FIXTURE),
      logText: "",
      recordedAt: "2026-12-21T00:01:00.000Z",
    });
    assert.equal(recorded.ok, true, recorded.error && recorded.error.message);
    assert.equal(recorded.record.type, "prediction");
    assert.equal(recorded.record.direction, "Hoger");
    assert.equal(recorded.record.signalDate, "2026-12-20");
    assert.equal(recorded.record.ruleVersion, "short-term-reversal-dukascopy-1");
    const firstLog = serializeLog(recorded.records);

    const pending = scorePrediction({
      csvBytes: readBytes(FORWARD_FIXTURE),
      logText: firstLog,
      scoredAt: "2026-12-21T01:00:00.000Z",
    });
    assert.equal(pending.ok, true, pending.error && pending.error.message);
    assert.equal(pending.pending, true);
    assert.equal(pending.report.status, "open");

    const scored = scorePrediction({
      csvBytes: readBytes(FORWARD_FOLLOW_UP),
      logText: firstLog,
      scoredAt: "2026-12-22T00:01:00.000Z",
    });
    assert.equal(scored.ok, true, scored.error && scored.error.message);
    assert.equal(scored.record.type, "score");
    assert.equal(scored.record.actual, "Hoger");
    assert.equal(scored.record.hit, true);
    const secondLog = serializeLog(scored.records);
    assert.equal(secondLog.startsWith(firstLog), true);

    const parsed = parseLogText(secondLog);
    const verified = verifyLog(parsed.records);
    assert.equal(verified.ok, true, verified.error && verified.error.message);

    const tampered = secondLog.replace('"direction":"Hoger"', '"direction":"Lager"');
    const broken = verifyLog(parseLogText(tampered).records);
    assert.equal(broken.ok, false);
  });

  it("weigert ongeldige, late en historische registraties", () => {
    const input = readBytes(FORWARD_FIXTURE);
    assert.equal(recordPrediction({ csvBytes: input, recordedAt: "ongeldig" }).ok, false);
    assert.equal(recordPrediction({ csvBytes: input, recordedAt: "2026-12-20T23:59:59Z" }).ok, false);
    assert.equal(recordPrediction({ csvBytes: input, recordedAt: "2026-12-22T00:00:00Z" }).ok, false);
    assert.equal(recordPrediction({ csvBytes: readBytes(FORWARD_FOLLOW_UP), recordedAt: "2026-12-21T00:01:00Z" }).ok, false);
    assert.equal(recordPrediction({ csvBytes: readBytes(FIXTURE), recordedAt: "2026-03-11T00:01:00Z" }).ok, false);
  });

  it("wacht op het volledige doelslot en weigert gewijzigde signaaldata", () => {
    const recorded = recordPrediction({ csvBytes: readBytes(FORWARD_FIXTURE), recordedAt: "2026-12-21T00:01:00Z" });
    const logText = serializeLog(recorded.records);
    const pending = scorePrediction({ csvBytes: readBytes(FORWARD_FOLLOW_UP), logText, scoredAt: "2026-12-21T22:00:00Z" });
    assert.equal(pending.pending, true);
    assert.equal(scorePrediction({ csvBytes: readBytes(FORWARD_FOLLOW_UP), logText, scoredAt: "2026-12-21T20:00:00Z" }).ok, false);
    assert.equal(scorePrediction({ csvBytes: readBytes(FORWARD_FOLLOW_UP), logText, scoredAt: "ongeldig" }).ok, false);
    const changed = Buffer.from(fs.readFileSync(FORWARD_FOLLOW_UP, "utf8").replace("1990.00,1990.40", "1989.00,1989.40"));
    const scored = scorePrediction({ csvBytes: changed, logText, scoredAt: "2026-12-22T00:01:00Z" });
    assert.equal(scored.ok, false);
    assert.match(scored.error.message, /gewijzigd/);
  });

  it("weigert een tweede open voorspelling voor dezelfde signaaldatum", () => {
    const first = recordPrediction({
      csvBytes: readBytes(FORWARD_FIXTURE),
      logText: "",
      recordedAt: "2026-12-21T00:01:00.000Z",
    });
    const second = recordPrediction({
      csvBytes: readBytes(FORWARD_FIXTURE),
      logText: serializeLog(first.records),
      recordedAt: "2026-12-21T00:05:00.000Z",
    });
    assert.equal(second.ok, false);
    assert.match(second.error.message, /al een voorspelling/);
  });

  it("schrijft en verifieert het log via de CLI", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "goudkompas-predlog-"));
    const logPath = path.join(dir, "predictions.jsonl");
    try {
      const recorded = runCli(
        [
          "record",
          "--csv",
          "data/dukascopy-vooruit-fictief.csv",
          "--log",
          logPath,
          "--recorded-at",
          "2026-12-21T00:01:00.000Z",
        ],
        LOG_CLI
      );
      assert.equal(recorded.status, 0, recorded.stderr);
      const pending = runCli(
        [
          "score",
          "--csv",
          "data/dukascopy-vooruit-fictief.csv",
          "--log",
          logPath,
          "--scored-at",
          "2026-12-21T01:00:00.000Z",
        ],
        LOG_CLI
      );
      assert.equal(pending.status, 0, pending.stderr);
      assert.equal(JSON.parse(pending.stdout).status, "open");
      const scored = runCli(
        [
          "score",
          "--csv",
          "data/dukascopy-vooruit-fictief-vervolg.csv",
          "--log",
          logPath,
          "--scored-at",
          "2026-12-22T00:01:00.000Z",
        ],
        LOG_CLI
      );
      assert.equal(scored.status, 0, scored.stderr);
      const verified = runCli(["verify", "--log", logPath], LOG_CLI);
      assert.equal(verified.status, 0, verified.stderr);
      assert.equal(JSON.parse(verified.stdout).recordCount, 2);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
