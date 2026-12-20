"use strict";

const crypto = require("node:crypto");
const {
  RULE_VERSION,
  FUTURE_WINDOW_START,
  FUTURE_WINDOW_END,
  latestOpenSignal,
  evaluateBytes,
} = require("./dukascopy.js");
const { actualDirection } = require("./reversal.js");

const LOG_SCHEMA = "goudkompas-prediction-log-1";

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

function recordPrediction(options) {
  const recordedAt = options.recordedAt;
  if (!recordedAt || typeof recordedAt !== "string") {
    return fail("recordedAt is verplicht en moet een UTC-tijdstempel zijn.");
  }
  const evaluated = evaluateBytes(options.csvBytes, {
    sourceLabel: options.sourceLabel,
  });
  if (!evaluated.ok) {
    return evaluated;
  }
  const signal = latestOpenSignal(evaluated.days);
  if (!signal) {
    return fail("Geen open signaal op de laatste geselecteerde dag.");
  }

  const parsedLog = parseLogText(options.logText || "");
  if (!parsedLog.ok) {
    return parsedLog;
  }

  const existing = findOpenPrediction(parsedLog.records, signal.date);
  if (existing) {
    return fail(
      "Er staat al een onbeoordeelde voorspelling voor signaaldatum " +
        signal.date +
        ". Eerdere records blijven ongewijzigd."
    );
  }

  const id = sha256Hex(
    [RULE_VERSION, signal.date, signal.direction, evaluated.report.inputSha256, recordedAt].join("|")
  );

  return appendRecord(parsedLog.records, {
    type: "prediction",
    id: id,
    recordedAt: recordedAt,
    ruleVersion: RULE_VERSION,
    previousDate: signal.previousDate,
    signalDate: signal.date,
    direction: signal.direction,
    inputSha256: evaluated.report.inputSha256,
    futureWindowStart: FUTURE_WINDOW_START,
    futureWindowEnd: FUTURE_WINDOW_END,
    status: "open",
  });
}

function scorePrediction(options) {
  const scoredAt = options.scoredAt;
  if (!scoredAt || typeof scoredAt !== "string") {
    return fail("scoredAt is verplicht en moet een UTC-tijdstempel zijn.");
  }
  const parsedLog = parseLogText(options.logText || "");
  if (!parsedLog.ok) {
    return parsedLog;
  }
  const verified = verifyLog(parsedLog.records);
  if (!verified.ok) {
    return verified;
  }

  const evaluated = evaluateBytes(options.csvBytes, {
    sourceLabel: options.sourceLabel,
  });
  if (!evaluated.ok) {
    return evaluated;
  }

  let prediction = null;
  if (options.predictionId) {
    prediction = parsedLog.records.find(function (record) {
      return record.type === "prediction" && record.id === options.predictionId;
    });
  } else {
    for (let i = parsedLog.records.length - 1; i >= 0; i -= 1) {
      if (parsedLog.records[i].type === "prediction") {
        const open = findOpenPrediction(parsedLog.records, parsedLog.records[i].signalDate);
        if (open) {
          prediction = open;
          break;
        }
      }
    }
  }

  if (!prediction) {
    return fail("Geen open voorspelling om te beoordelen.");
  }
  if (prediction.ruleVersion !== RULE_VERSION) {
    return fail("De voorspelling gebruikt een andere regelversie.");
  }

  const already = parsedLog.records.some(function (record) {
    return record.type === "score" && record.predictionId === prediction.id;
  });
  if (already) {
    return fail("Deze voorspelling is al beoordeeld. Eerdere records blijven ongewijzigd.");
  }

  const days = evaluated.days;
  const signalIndex = days.findIndex(function (day) {
    return day.date === prediction.signalDate;
  });
  if (signalIndex < 0) {
    return fail("De signaaldatum ontbreekt in de nieuwe lokale reeks.");
  }
  if (signalIndex + 1 >= days.length) {
    return {
      ok: true,
      pending: true,
      report: {
        status: "open",
        predictionId: prediction.id,
        signalDate: prediction.signalDate,
        note: "De volgende waarneming is nog niet bekend. De toekomstige evaluatie blijft open.",
      },
    };
  }

  const current = days[signalIndex];
  const next = days[signalIndex + 1];
  const actual = actualDirection(current.mid, next.mid);
  const excluded = actual === "Gelijk";

  return appendRecord(parsedLog.records, {
    type: "score",
    predictionId: prediction.id,
    scoredAt: scoredAt,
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
