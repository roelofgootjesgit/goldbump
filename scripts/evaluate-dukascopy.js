#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { evaluateBytes } = require("../js/dukascopy.js");
const { renderHtmlReport } = require("../js/dukascopy-report.js");

function usage() {
  return "Gebruik: node scripts/evaluate-dukascopy.js <csv-bestand> [--html <uitvoer.html>] [--source-label <tekst>] [--commission <usd>] [--slippage <usd>]";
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
    filePath: null,
    htmlPath: null,
    sourceLabel: null,
    commission: 0,
    slippage: 0,
  };
  for (let i = 2; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--html") {
      args.htmlPath = argv[i + 1] || null;
      i += 1;
      continue;
    }
    if (token === "--source-label") {
      args.sourceLabel = argv[i + 1] || null;
      i += 1;
      continue;
    }
    if (token === "--commission" || token === "--slippage") {
      const value = argv[i + 1];
      if (!value || !/^\d+(?:\.\d+)?$/.test(value) || !Number.isFinite(Number(value))) return null;
      args[token.slice(2)] = Number(value);
      i += 1;
      continue;
    }
    if (!args.filePath && token.charAt(0) !== "-") {
      args.filePath = token;
      continue;
    }
    return null;
  }
  return args;
}

function main(argv) {
  const args = parseArgs(argv);
  if (!args || !args.filePath) {
    writeError(usage());
    process.exitCode = 1;
    return;
  }

  const resolved = path.resolve(args.filePath);
  let bytes;
  try {
    bytes = fs.readFileSync(resolved);
  } catch (error) {
    writeError("Kan het lokale CSV-bestand niet lezen.");
    process.exitCode = 1;
    return;
  }

  const result = evaluateBytes(bytes, {
    sourceLabel: args.sourceLabel || undefined,
    costs: { commissionUsdPerOuncePerSide: args.commission, slippageUsdPerOuncePerSide: args.slippage },
  });
  if (!result.ok) {
    writeError(formatError(result.error));
    process.exitCode = 1;
    return;
  }

  if (args.htmlPath) {
    const htmlResolved = path.resolve(args.htmlPath);
    try {
      fs.mkdirSync(path.dirname(htmlResolved), { recursive: true });
      fs.writeFileSync(htmlResolved, renderHtmlReport(result.report), "utf8");
    } catch (error) {
      writeError("Kan het lokale HTML-rapport niet schrijven.");
      process.exitCode = 1;
      return;
    }
  }

  process.stdout.write(JSON.stringify(result.report, null, 2) + "\n");
}

main(process.argv);
