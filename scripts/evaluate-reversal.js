#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { evaluateBytes } = require("../js/reversal.js");

function usage() {
  return "Gebruik: node scripts/evaluate-reversal.js <csv-bestand>";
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

function main(argv) {
  const filePath = argv[2];
  if (!filePath) {
    writeError(usage());
    process.exitCode = 1;
    return;
  }

  const resolved = path.resolve(filePath);
  let bytes;
  try {
    bytes = fs.readFileSync(resolved);
  } catch (error) {
    writeError("Kan het lokale CSV-bestand niet lezen.");
    process.exitCode = 1;
    return;
  }

  const result = evaluateBytes(bytes);
  if (!result.ok) {
    writeError(formatError(result.error));
    process.exitCode = 1;
    return;
  }

  process.stdout.write(JSON.stringify(result.report, null, 2) + "\n");
}

main(process.argv);
