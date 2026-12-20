"use strict";

const crypto = require("node:crypto");
const { parseCsv } = require("./parser.js");
const { analyze, WINDOW } = require("./analysis.js");

const SCHEMA_VERSION = "goudkompas-evaluation-1";
const MIN_ROWS = 9;
const SPLIT_SHARE = 0.7;
const SMALL_SAMPLE_LIMIT = 30;

const RULE = {
  id: "five-close-average-direction",
  window: WINDOW,
  prediction:
    "Hoger als het huidige slot strikt boven het gemiddelde van de huidige en vier voorgaande slotkoersen ligt; anders Lager",
  target: "slot van de volgende waargenomen rij",
  benchmark: "altijd-hoger",
  equalNextClose: "uitgesloten voor beide methoden",
  trained: false,
};

function sha256Hex(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function splitIndexFor(rowCount) {
  return Math.floor(SPLIT_SHARE * rowCount);
}

function emptyDateRange() {
  return {
    firstSignalDate: null,
    lastSignalDate: null,
    firstTargetDate: null,
    lastTargetDate: null,
  };
}

function emptyPart(label) {
  return {
    label: label,
    dateRange: emptyDateRange(),
    comparisonCount: 0,
    excludedEqualCount: 0,
    evaluatedCount: 0,
    goudkompasHits: 0,
    alwaysHigherHits: 0,
    goudkompasScore: null,
    alwaysHigherScore: null,
    differencePp: null,
  };
}

function finalizePart(part) {
  if (part.evaluatedCount === 0) {
    part.goudkompasScore = null;
    part.alwaysHigherScore = null;
    part.differencePp = null;
  } else {
    part.goudkompasScore = part.goudkompasHits / part.evaluatedCount;
    part.alwaysHigherScore = part.alwaysHigherHits / part.evaluatedCount;
    part.differencePp = (part.goudkompasScore - part.alwaysHigherScore) * 100;
  }

  part.smallSampleWarning = part.evaluatedCount < SMALL_SAMPLE_LIMIT;
  part.warning = part.smallSampleWarning
    ? "Minder dan 30 beoordeelde dagen in dit deel."
    : null;
  return part;
}

function addComparison(part, comparison) {
  if (part.comparisonCount === 0) {
    part.dateRange.firstSignalDate = comparison.signalDate;
    part.dateRange.firstTargetDate = comparison.nextDate;
  }
  part.dateRange.lastSignalDate = comparison.signalDate;
  part.dateRange.lastTargetDate = comparison.nextDate;
  part.comparisonCount += 1;

  if (comparison.excluded) {
    part.excludedEqualCount += 1;
    return;
  }

  part.evaluatedCount += 1;
  if (comparison.goudkompasHit) {
    part.goudkompasHits += 1;
  }
  if (comparison.alwaysHigherHit) {
    part.alwaysHigherHits += 1;
  }
}

function indexByDate(rows) {
  const map = Object.create(null);
  for (let i = 0; i < rows.length; i += 1) {
    const date = rows[i] && rows[i].date;
    if (typeof date !== "string" || date === "") {
      return fail("Elke waarneming moet een datum hebben.");
    }
    if (Object.prototype.hasOwnProperty.call(map, date)) {
      return fail(
        "Dubbele datum " +
          date +
          " in de evaluatiereeks. De parser sluit dubbele datums al uit; evaluateRows vereist unieke datums."
      );
    }
    map[date] = i;
  }
  return {
    ok: true,
    map: map,
  };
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

function evaluateRows(rows, inputSha256) {
  const list = Array.isArray(rows) ? rows : [];
  if (list.length < MIN_ROWS) {
    return fail(
      "Onvoldoende rijen voor deze vaste tweedeling. Minimaal negen geldige waarnemingen zijn nodig."
    );
  }

  const analysis = analyze(list);
  const splitIndex = splitIndexFor(list.length);
  const indexed = indexByDate(list);
  if (!indexed.ok) {
    return indexed;
  }
  const dates = indexed.map;
  const first = emptyPart("eerste deel");
  const holdout = emptyPart("holdout");

  for (let i = 0; i < analysis.comparisons.length; i += 1) {
    const comparison = analysis.comparisons[i];
    const signalIndex = dates[comparison.signalDate];
    if (typeof signalIndex !== "number") {
      return fail(
        "Signaaldatum " + comparison.signalDate + " ontbreekt in de evaluatiereeks."
      );
    }
    const targetIndex = signalIndex + 1;
    const part = targetIndex < splitIndex ? first : holdout;
    addComparison(part, comparison);
  }

  return {
    ok: true,
    report: {
      schemaVersion: SCHEMA_VERSION,
      inputSha256: inputSha256 == null ? null : inputSha256,
      disclaimer:
        "Beschrijvende vergelijking van een vaste richtingsregel. Geen bewijs van een winstgevende strategie, geen live koers en geen handelsadvies.",
      rule: RULE,
      split: {
        method: "fixed-chronological",
        firstShare: SPLIT_SHARE,
        formula: "splitIndex = floor(0.70 * rowCount)",
        splitIndex: splitIndex,
        assignment: "targetIndex",
        rowCount: list.length,
        firstObservationDate: list[0].date,
        lastObservationDate: list[list.length - 1].date,
        holdoutStartDate: list[splitIndex].date,
        randomized: false,
      },
      parts: {
        first: finalizePart(first),
        holdout: finalizePart(holdout),
      },
    },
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
  MIN_ROWS: MIN_ROWS,
  SPLIT_SHARE: SPLIT_SHARE,
  RULE: RULE,
  sha256Hex: sha256Hex,
  splitIndexFor: splitIndexFor,
  evaluateRows: evaluateRows,
  evaluateCsvText: evaluateCsvText,
  evaluateBytes: evaluateBytes,
};
