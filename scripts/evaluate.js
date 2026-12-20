#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { evaluateBytes } = require("../js/evaluation.js");

function usage() {
  return "Gebruik: node scripts/evaluate.js <csv-bestand>";
}

function writeError(message) {
  process.stderr.write(message + "\n");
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
    const line = result.error.line;
    const prefix = line == null ? "" : "Regel " + line + ": ";
    const message = result.error.message;
    if (line != null && message.indexOf("Regel " + line) === 0) {
      writeError(message);
    } else {
      writeError(prefix + message);
    }
    process.exitCode = 1;
    return;
  }

  process.stdout.write(JSON.stringify(result.report, null, 2) + "\n");
}

main(process.argv);
