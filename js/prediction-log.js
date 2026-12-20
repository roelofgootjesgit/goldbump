"use strict";

const crypto = require("node:crypto");
const {
  RULE_VERSION,
  FUTURE_WINDOW_START,
  FUTURE_WINDOW_END,
  latestOpenSignal,
  parseUtcTimestamp,
  utcBoundaryAfter,
  nextUtcDate,
  evaluateBytes,
} = require("./dukascopy.js");
const { actualDirection } = require("./reversal.js");

const LOG_SCHEMA = "goudkompas-prediction-log-2";

function sha256Hex(text) {
  return crypto.createHash("sha256").update(text).digest("hex");
}

function fail(message) {
  return {
    ok: false,
    error: {
      message: message,
      line: null,
    },
  };
}

function canonicalRecord(record) {
  const copy = {};
  const keys = Object.keys(record).sort();
  for (let i = 0; i < keys.length; i += 1) {
    if (keys[i] === "recordHash") {
      continue;
    }
    copy[keys[i]] = record[keys[i]];
  }
  return JSON.stringify(copy);
}

function hashRecord(record) {
  return sha256Hex(canonicalRecord(record));
}

function parseLogText(text) {
  if (typeof text !== "string" || text.trim() === "") {
    return {
      ok: true,
      records: [],
    };
  }
  const lines = text.split(/\r\n|\n|\r/);
  const records = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (line === "") {
      continue;
    }
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch (error) {
      return fail("Voorspellingenlog bevat ongeldige JSON op regel " + (i + 1) + ".");
    }
    records.push(parsed);
  }
  return {
    ok: true,
    records: records,
  };
}

function verifyLog(records) {
  let previousHash = null;
  for (let i = 0; i < records.length; i += 1) {
    const record = records[i];
    if (!record || typeof record !== "object") {
      return fail("Ongeldig logrecord op positie " + (i + 1) + ".");
    }
    if (record.schemaVersion !== LOG_SCHEMA) {
      return fail("Onbekende logschemaversie op positie " + (i + 1) + ".");
    }
    if (record.prevHash !== previousHash) {
      return fail("Ketenhash klopt niet op positie " + (i + 1) + ".");
    }
    const expected = hashRecord(record);
    if (record.recordHash !== expected) {
      return fail("Recordhash klopt niet op positie " + (i + 1) + ".");
    }
    previousHash = record.recordHash;
  }
  return {
    ok: true,
    records: records,
    lastHash: previousHash,
  };
}

function appendRecord(records, fields) {
  const verified = verifyLog(records);
  if (!verified.ok) {
    return verified;
  }
  const record = Object.assign({}, fields, {
    schemaVersion: LOG_SCHEMA,
    prevHash: verified.lastHash,
  });
  record.recordHash = hashRecord(record);
  return {
    ok: true,
    record: record,
    records: records.concat([record]),
  };
}

function serializeLog(records) {
  return records.map(function (record) {
    return JSON.stringify(record);
  }).join("\n") + (records.length ? "\n" : "");
}

function findOpenPrediction(records, signalDate) {
  const scored = Object.create(null);
  for (let i = 0; i < records.length; i += 1) {
    if (records[i].type === "score") {
      scored[records[i].predictionId] = true;
    }
  }
  for (let i = records.length - 1; i >= 0; i -= 1) {
    const record = records[i];
    if (
      record.type === "prediction" &&
      record.signalDate === signalDate &&
      !scored[record.id]
    ) {
      return record;
    }
  }
  return null;
}

function inFutureWindow(date) {
  return date >= FUTURE_WINDOW_START && date <= FUTURE_WINDOW_END;
}

function recordPrediction(options) {
  const recordedAt = parseUtcTimestamp(options.recordedAt);
  if (!recordedAt) return fail("recordedAt moet een geldig UTC-tijdstempel met Z zijn.");
  const evaluated = evaluateBytes(options.csvBytes, { sourceLabel: options.sourceLabel });
  if (!evaluated.ok) return evaluated;
  // De dag van registratie mag nog niet in de invoer staan.
  if (evaluated.daily.some(function (day) { return day.date >= recordedAt.date; })) {
    return fail("De invoer bevat een onvoltooide of toekomstige UTC-dag.");
  }
  const days = evaluated.daily.filter(function (day) { return day.date <= FUTURE_WINDOW_END; });
  const signal = latestOpenSignal(days);
  if (!signal || !inFutureWindow(signal.date) || !inFutureWindow(nextUtcDate(signal.date))) {
    return fail("Geen open signaal in het toekomstige venster.");
  }
  const availableAt = utcBoundaryAfter(signal.date);
  if (recordedAt.epochMs < availableAt || recordedAt.epochMs >= availableAt + 86400000) {
    return fail("Registreer het signaal op de eerstvolgende UTC-dag.");
  }
  const parsedLog = parseLogText(options.logText || "");
  if (!parsedLog.ok) return parsedLog;
  const verified = verifyLog(parsedLog.records);
  if (!verified.ok) return verified;
  if (parsedLog.records.some(function (record) {
    return record.type === "prediction" && record.signalDate === signal.date;
  })) return fail("Voor deze signaaldatum bestaat al een voorspelling. Eerdere records blijven ongewijzigd.");
  const id = sha256Hex(
    [RULE_VERSION, signal.date, signal.direction, evaluated.report.inputSha256, recordedAt.iso].join("|")
  );
  return appendRecord(parsedLog.records, {
    type: "prediction",
    id: id,
    recordedAt: recordedAt.iso,
    ruleVersion: RULE_VERSION,
    previousDate: signal.previousDate,
    previousMid: signal.previousMid,
    signalDate: signal.date,
    signalMid: signal.mid,
    signalLastQuoteTime: signal.lastQuoteTime,
    direction: signal.direction,
    inputSha256: evaluated.report.inputSha256,
    futureWindowStart: FUTURE_WINDOW_START,
    futureWindowEnd: FUTURE_WINDOW_END,
    status: "open",
  });
}

function scorePrediction(options) {
  const scoredAt = parseUtcTimestamp(options.scoredAt);
  if (!scoredAt) return fail("scoredAt moet een geldig UTC-tijdstempel met Z zijn.");
  const parsedLog = parseLogText(options.logText || "");
  if (!parsedLog.ok) return parsedLog;
  const verified = verifyLog(parsedLog.records);
  if (!verified.ok) return verified;

  const scoredIds = new Set(parsedLog.records.filter(function (record) {
    return record.type === "score";
  }).map(function (record) { return record.predictionId; }));
  const predictions = parsedLog.records.filter(function (record) { return record.type === "prediction"; });
  const prediction = options.predictionId
    ? predictions.find(function (record) { return record.id === options.predictionId; })
    : predictions.slice().reverse().find(function (record) { return !scoredIds.has(record.id); });
  if (!prediction) return fail("Geen open voorspelling om te beoordelen.");
  if (scoredIds.has(prediction.id)) return fail("Deze voorspelling is al beoordeeld. Eerdere records blijven ongewijzigd.");
  if (prediction.ruleVersion !== RULE_VERSION || !inFutureWindow(prediction.signalDate)) {
    return fail("De voorspelling valt buiten de regelversie of het toekomstige venster.");
  }
  const recordedAt = parseUtcTimestamp(prediction.recordedAt);
  if (!recordedAt || scoredAt.epochMs < recordedAt.epochMs) {
    return fail("De beoordeling kan niet vóór de registratie liggen.");
  }
  const evaluated = evaluateBytes(options.csvBytes, { sourceLabel: options.sourceLabel });
  if (!evaluated.ok) return evaluated;
  if (evaluated.quotes.some(function (quote) { return quote.epochMs > scoredAt.epochMs; })) {
    return fail("De invoer bevat quotes na het beoordelingstijdstip.");
  }
  const days = evaluated.daily.filter(function (day) { return day.date <= FUTURE_WINDOW_END; });
  const signalIndex = days.findIndex(function (day) { return day.date === prediction.signalDate; });
  if (signalIndex < 1) return fail("Signaal of vorige dag ontbreekt in de nieuwe lokale reeks.");
  const previous = days[signalIndex - 1];
  const current = days[signalIndex];
  if (previous.date !== prediction.previousDate || previous.mid !== prediction.previousMid ||
      current.mid !== prediction.signalMid || current.lastQuoteTime !== prediction.signalLastQuoteTime) {
    return fail("De eerder vastgelegde signaalgegevens zijn gewijzigd.");
  }
  const next = days[signalIndex + 1];
  if (!next || scoredAt.epochMs < utcBoundaryAfter(next.date)) {
    return {
      ok: true, pending: true,
      report: { status: "open", predictionId: prediction.id, signalDate: prediction.signalDate,
        note: "De volgende volledige UTC-dag is nog niet beschikbaar." },
    };
  }
  if (recordedAt.epochMs >= utcBoundaryAfter(next.date)) {
    return fail("De voorspelling is na het doelvenster geregistreerd.");
  }
  const actual = actualDirection(current.mid, next.mid);
  const excluded = actual === "Gelijk";
  return appendRecord(parsedLog.records, {
    type: "score",
    predictionId: prediction.id,
    scoredAt: scoredAt.iso,
    ruleVersion: RULE_VERSION,
    signalDate: prediction.signalDate,
    targetDate: next.date,
    predicted: prediction.direction,
    actual: actual,
    excludedEqualNext: excluded,
    hit: excluded ? null : prediction.direction === actual,
    inputSha256: evaluated.report.inputSha256,
    status: excluded ? "uitgesloten-gelijk" : "beoordeeld",
  });
}

module.exports = {
  LOG_SCHEMA: LOG_SCHEMA,
  parseLogText: parseLogText,
  verifyLog: verifyLog,
  serializeLog: serializeLog,
  recordPrediction: recordPrediction,
  scorePrediction: scorePrediction,
  hashRecord: hashRecord,
};
