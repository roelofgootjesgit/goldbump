"use strict";

const crypto = require("node:crypto");
const { parseCsv } = require("./parser.js");

const SCHEMA_VERSION = "goudkompas-reversal-1";
const SMALL_SAMPLE_LIMIT = 30;
const TROY_OUNCE_GRAMS = 31.1034768;
const SNAPSHOT_WINDOW_START = "2025-12-20";
const SNAPSHOT_WINDOW_END = "2026-12-19";

const RULE = {
  id: "short-term-reversal",
  prediction:
    "Hoger als de huidige prijs strikt lager is dan de vorige waarneming; Lager als de huidige prijs strikt hoger is; bij gelijke vorige prijs geen signaal",
  target: "prijs van de eerstvolgende beschikbare geselecteerde datum",
  benchmark: "altijd-hoger",
  equalPreviousClose: "geen signaal",
  equalNextClose: "uitgesloten voor beide methoden",
  trained: false,
};

const PROTOCOL = {
  snapshotWindowStart: SNAPSHOT_WINDOW_START,
  snapshotWindowEnd: SNAPSHOT_WINDOW_END,
  weekdaysOnly: true,
  weekdayBasis: "snapshotdatum",
  fillMissingDays: false,
  sourceFields: ["day", "usdGram"],
  ounceFactor: TROY_OUNCE_GRAMS,
  conversion: "close = usdGram * 31.1034768",
  csvEvaluatedAsProvided: true,
  note:
    "De CLI evalueert het aangeleverde date,close-bestand. Venster, weekdagen en gramomzetting horen bij de lokale snapshotomzetting en worden niet in de CLI herberekend.",
};

function sha256Hex(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function fail(message, line) {
  return {
    ok: false,
    error: {
      message: message,
      line: line == null ? null : line,
    },
  };
}

function closeFromUsdGram(usdGram) {
  if (typeof usdGram !== "number" || !Number.isFinite(usdGram) || usdGram <= 0) {
    return null;
  }
  return usdGram * TROY_OUNCE_GRAMS;
}

function weekdayUtc(date) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return null;
  }
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function isWeekday(date) {
  const weekday = weekdayUtc(date);
  return weekday != null && weekday >= 1 && weekday <= 5;
}

function inSnapshotWindow(date) {
  return (
    typeof date === "string" &&
    date >= SNAPSHOT_WINDOW_START &&
    date <= SNAPSHOT_WINDOW_END
  );
}

function reversalDirection(previousClose, close) {
  if (close < previousClose) {
    return "Hoger";
  }
  if (close > previousClose) {
    return "Lager";
  }
  return null;
}

function actualDirection(currentClose, nextClose) {
  if (nextClose > currentClose) {
    return "Hoger";
  }
  if (nextClose < currentClose) {
    return "Lager";
  }
  return "Gelijk";
}

function normalizeRows(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const copy = [];
  const seen = Object.create(null);

  for (let i = 0; i < list.length; i += 1) {
    const row = list[i];
    if (!row || typeof row.date !== "string" || row.date === "") {
      return fail("Elke waarneming moet een datum hebben.");
    }
    if (typeof row.close !== "number" || !Number.isFinite(row.close) || row.close <= 0) {
      return fail("Elke waarneming moet een eindige, strikt positieve koers hebben.");
    }
    if (Object.prototype.hasOwnProperty.call(seen, row.date)) {
      return fail(
        "Dubbele datum " +
          row.date +
          " in de omkeerreeks. De parser sluit dubbele datums al uit; evaluateRows vereist unieke datums."
      );
    }
    seen[row.date] = true;
    copy.push({
      date: row.date,
      close: row.close,
    });
  }

  copy.sort(function (a, b) {
    if (a.date < b.date) {
      return -1;
    }
    if (a.date > b.date) {
      return 1;
    }
    return 0;
  });

  return {
    ok: true,
    rows: copy,
  };
}

function emptyDateRange() {
  return {
    firstObservationDate: null,
    lastObservationDate: null,
    firstSignalDate: null,
    lastSignalDate: null,
    firstTargetDate: null,
    lastTargetDate: null,
  };
}

function analyzeReversal(rows) {
  const normalized = normalizeRows(rows);
  if (!normalized.ok) {
    return normalized;
  }

  const list = normalized.rows;
  const signals = [];
  const comparisons = [];
  let excludedEqualPreviousCount = 0;
  let excludedEqualNextCount = 0;
  let reversalHits = 0;
  let alwaysHigherHits = 0;
  let firstSignalDate = null;
  let lastSignalDate = null;
  let firstTargetDate = null;
  let lastTargetDate = null;

  for (let i = 1; i < list.length; i += 1) {
    const previous = list[i - 1];
    const current = list[i];
    const predicted = reversalDirection(previous.close, current.close);

    if (predicted == null) {
      excludedEqualPreviousCount += 1;
      continue;
    }

    const signal = {
      index: i,
      previousDate: previous.date,
      previousClose: previous.close,
      date: current.date,
      close: current.close,
      direction: predicted,
    };
    signals.push(signal);

    if (firstSignalDate == null) {
      firstSignalDate = current.date;
    }
    lastSignalDate = current.date;

    if (i + 1 >= list.length) {
      continue;
    }

    const next = list[i + 1];
    const actual = actualDirection(current.close, next.close);
    const excluded = actual === "Gelijk";
    const comparison = {
      previousDate: previous.date,
      signalDate: current.date,
      signalClose: current.close,
      predicted: predicted,
      nextDate: next.date,
      nextClose: next.close,
      actual: actual,
      excluded: excluded,
      reversalHit: null,
      alwaysHigherHit: null,
    };

    if (firstTargetDate == null) {
      firstTargetDate = next.date;
    }
    lastTargetDate = next.date;
    comparisons.push(comparison);

    if (excluded) {
      excludedEqualNextCount += 1;
      continue;
    }

    comparison.reversalHit = predicted === actual;
    comparison.alwaysHigherHit = actual === "Hoger";
    if (comparison.reversalHit) {
      reversalHits += 1;
    }
    if (comparison.alwaysHigherHit) {
      alwaysHigherHits += 1;
    }
  }

  const evaluatedCount = comparisons.length - excludedEqualNextCount;
  const reversalScore = evaluatedCount === 0 ? null : reversalHits / evaluatedCount;
  const alwaysHigherScore =
    evaluatedCount === 0 ? null : alwaysHigherHits / evaluatedCount;
  const differencePp =
    evaluatedCount === 0 ? null : (reversalScore - alwaysHigherScore) * 100;
  const lastSignalWithoutTargetCount =
    signals.length > 0 && signals[signals.length - 1].index === list.length - 1
      ? 1
      : 0;

  return {
    ok: true,
    analysis: {
      rowCount: list.length,
      dateRange: {
        firstObservationDate: list.length ? list[0].date : null,
        lastObservationDate: list.length ? list[list.length - 1].date : null,
        firstSignalDate: firstSignalDate,
        lastSignalDate: lastSignalDate,
        firstTargetDate: firstTargetDate,
        lastTargetDate: lastTargetDate,
      },
      signalCount: signals.length,
      excludedNoPreviousCount: list.length ? 1 : 0,
      excludedEqualPreviousCount: excludedEqualPreviousCount,
      lastSignalWithoutTargetCount: lastSignalWithoutTargetCount,
      comparisonCount: comparisons.length,
      excludedEqualNextCount: excludedEqualNextCount,
      evaluatedCount: evaluatedCount,
      reversalHits: reversalHits,
      alwaysHigherHits: alwaysHigherHits,
      reversalScore: reversalScore,
      alwaysHigherScore: alwaysHigherScore,
      differencePp: differencePp,
      signals: signals,
      comparisons: comparisons,
    },
  };
}

function buildReport(analysis, inputSha256) {
  const smallSampleWarning = analysis.evaluatedCount < SMALL_SAMPLE_LIMIT;
  return {
    schemaVersion: SCHEMA_VERSION,
    inputSha256: inputSha256 == null ? null : inputSha256,
    disclaimer:
      "Beschrijvende vergelijking van een vaste omkeerhypothese. Geen bewijs van een winstgevende strategie, geen live koers, geen uitvoerbaar handelsresultaat en geen handelsadvies.",
    rule: RULE,
    protocol: PROTOCOL,
    rowCount: analysis.rowCount,
    dateRange: analysis.dateRange,
    signalCount: analysis.signalCount,
    excludedNoPreviousCount: analysis.excludedNoPreviousCount,
    excludedEqualPreviousCount: analysis.excludedEqualPreviousCount,
    lastSignalWithoutTargetCount: analysis.lastSignalWithoutTargetCount,
    comparisonCount: analysis.comparisonCount,
    excludedEqualNextCount: analysis.excludedEqualNextCount,
    evaluatedCount: analysis.evaluatedCount,
    reversalHits: analysis.reversalHits,
    alwaysHigherHits: analysis.alwaysHigherHits,
    reversalScore: analysis.reversalScore,
    alwaysHigherScore: analysis.alwaysHigherScore,
    differencePp: analysis.differencePp,
    smallSampleWarning: smallSampleWarning,
    warning: smallSampleWarning
      ? "Minder dan 30 beoordeelde dagen."
      : null,
  };
}

function evaluateRows(rows, inputSha256) {
  const analyzed = analyzeReversal(rows);
  if (!analyzed.ok) {
    return analyzed;
  }
  return {
    ok: true,
    report: buildReport(analyzed.analysis, inputSha256),
    analysis: analyzed.analysis,
  };
}

function evaluateCsvText(text, inputSha256) {
  const parsed = parseCsv(text);
  if (!parsed.ok) {
    return parsed;
  }
  return evaluateRows(parsed.rows, inputSha256);
}

function evaluateBytes(bytes) {
  const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  return evaluateCsvText(buffer.toString("utf8"), sha256Hex(buffer));
}

module.exports = {
  SCHEMA_VERSION: SCHEMA_VERSION,
  SMALL_SAMPLE_LIMIT: SMALL_SAMPLE_LIMIT,
  TROY_OUNCE_GRAMS: TROY_OUNCE_GRAMS,
  SNAPSHOT_WINDOW_START: SNAPSHOT_WINDOW_START,
  SNAPSHOT_WINDOW_END: SNAPSHOT_WINDOW_END,
  RULE: RULE,
  PROTOCOL: PROTOCOL,
  sha256Hex: sha256Hex,
  closeFromUsdGram: closeFromUsdGram,
  isWeekday: isWeekday,
  inSnapshotWindow: inSnapshotWindow,
  reversalDirection: reversalDirection,
  actualDirection: actualDirection,
  analyzeReversal: analyzeReversal,
  evaluateRows: evaluateRows,
  evaluateCsvText: evaluateCsvText,
  evaluateBytes: evaluateBytes,
};
