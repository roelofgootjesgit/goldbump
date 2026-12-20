#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const {
  parseLogText,
  verifyLog,
  recordPrediction,
  scorePrediction,
} = require("../js/prediction-log.js");

function usage() {
  return [
    "Gebruik:",
    "  node scripts/prediction-log.js record --csv <bestand> --log <log.jsonl> [--recorded-at <UTC>]",
    "  node scripts/prediction-log.js score --csv <bestand> --log <log.jsonl> [--scored-at <UTC>] [--prediction-id <id>]",
    "  node scripts/prediction-log.js verify --log <log.jsonl>",
  ].join("\n");
}

function writeError(message) {
  process.stderr.write(message + "\n");
}

function formatError(error) {
  const message =
    error && typeof error.message === "string" && error.message
      ? error.message
      : "Ongeldige invoer.";
  if (error && error.line != null && !/^Regel \d+:/.test(message)) {
    return "Regel " + error.line + ": " + message;
  }
  return message;
}

function parseArgs(argv) {
  const args = {
    command: argv[2] || null,
    csv: null,
    log: null,
    recordedAt: null,
    scoredAt: null,
    predictionId: null,
  };
  for (let i = 3; i < argv.length; i += 1) {
    const token = argv[i];
    const next = argv[i + 1];
    if (token === "--csv") {
      args.csv = next || null;
      i += 1;
    } else if (token === "--log") {
      args.log = next || null;
      i += 1;
    } else if (token === "--recorded-at") {
      args.recordedAt = next || null;
      i += 1;
    } else if (token === "--scored-at") {
      args.scoredAt = next || null;
      i += 1;
    } else if (token === "--prediction-id") {
      args.predictionId = next || null;
      i += 1;
    } else {
      return null;
    }
  }
  return args;
}

function readOptional(filePath) {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return "";
    throw error;
  }
}

// Een exclusief slot voorkomt twee gelijktijdige schrijvers. Een achtergebleven
// slot na een crash moet de gebruiker na controle zelf verwijderen.
function updateLog(logPath, action) {
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  const lockPath = logPath + ".lock";
  const lock = fs.openSync(lockPath, "wx");
  try {
    const oldText = readOptional(logPath);
    const result = action(oldText);
    if (!result.ok || result.pending) return result;
    const prefix = oldText && !/[\r\n]$/.test(oldText) ? "\n" : "";
    const fd = fs.openSync(logPath, "a");
    try {
      fs.writeSync(fd, prefix + JSON.stringify(result.record) + "\n");
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    return result;
  } finally {
    fs.closeSync(lock);
    fs.unlinkSync(lockPath);
  }
}

function main(argv) {
  const args = parseArgs(argv);
  if (!args || !args.command || !args.log) {
    writeError(usage());
    process.exitCode = 1;
    return;
  }

  const logPath = path.resolve(args.log);

  if (args.command === "verify") {
    let text;
    try {
      text = fs.readFileSync(logPath, "utf8");
    } catch (error) {
      writeError("Kan het lokale voorspellingenlog niet lezen.");
      process.exitCode = 1;
      return;
    }
    const parsed = parseLogText(text);
    if (!parsed.ok) {
      writeError(formatError(parsed.error));
      process.exitCode = 1;
      return;
    }
    const verified = verifyLog(parsed.records);
    if (!verified.ok) {
      writeError(formatError(verified.error));
      process.exitCode = 1;
      return;
    }
    process.stdout.write(
      JSON.stringify(
        {
          ok: true,
          recordCount: verified.records.length,
          lastHash: verified.lastHash,
        },
        null,
        2
      ) + "\n"
    );
    return;
  }

  if (!args.csv || (args.command !== "record" && args.command !== "score")) {
    writeError(usage());
    process.exitCode = 1;
    return;
  }

  let csvBytes;
  try {
    csvBytes = fs.readFileSync(path.resolve(args.csv));
  } catch (error) {
    writeError("Kan het lokale CSV-bestand niet lezen.");
    process.exitCode = 1;
    return;
  }

  let result;
  try {
    result = updateLog(logPath, function (logText) {
      if (args.command === "record") {
        return recordPrediction({
          csvBytes: csvBytes, logText: logText,
          recordedAt: args.recordedAt || new Date().toISOString(),
        });
      }
      return scorePrediction({
        csvBytes: csvBytes, logText: logText,
        scoredAt: args.scoredAt || new Date().toISOString(),
        predictionId: args.predictionId,
      });
    });
  } catch (error) {
    writeError(error.code === "EEXIST"
      ? "Het log is in gebruik of heeft een achtergebleven slot. Controleer het slot voordat je opnieuw probeert."
      : "Kan het lokale voorspellingenlog niet lezen of schrijven.");
    process.exitCode = 1;
    return;
  }

  if (!result.ok) {
    writeError(formatError(result.error));
    process.exitCode = 1;
    return;
  }

  if (result.pending) {
    process.stdout.write(JSON.stringify(result.report, null, 2) + "\n");
    return;
  }

  process.stdout.write(JSON.stringify(result.record, null, 2) + "\n");
}

main(process.argv);
