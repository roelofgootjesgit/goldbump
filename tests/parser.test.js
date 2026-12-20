"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { parseCsv } = require("../js/parser.js");
const { CSV } = require("../js/demo.js");

function datesOf(result) {
  return result.rows.map((row) => row.date);
}

describe("CSV-parser", () => {
  it("leest de vaste fictieve demo", () => {
    const result = parseCsv(CSV);
    assert.equal(result.ok, true);
    assert.equal(result.rows.length, 10);
    assert.deepEqual(datesOf(result), [
      "2026-11-02",
      "2026-11-03",
      "2026-11-04",
      "2026-11-05",
      "2026-11-06",
      "2026-11-09",
      "2026-11-10",
      "2026-11-11",
      "2026-11-12",
      "2026-11-13",
    ]);
    assert.equal(result.rows[0].close, 100);
    assert.equal(result.rows[9].close, 102);
  });

  it("geeft dezelfde rijen bij omgekeerde volgorde", () => {
    const reversed = [
      "date,close",
      "2026-11-13,102",
      "2026-11-12,103",
      "2026-11-11,99",
      "2026-11-10,99",
      "2026-11-09,105",
      "2026-11-06,104",
      "2026-11-05,103",
      "2026-11-04,102",
      "2026-11-03,101",
      "2026-11-02,100",
    ].join("\n");
    const original = parseCsv(CSV);
    const flipped = parseCsv(reversed);
    assert.equal(flipped.ok, true);
    assert.deepEqual(
      flipped.rows.map((row) => [row.date, row.close]),
      original.rows.map((row) => [row.date, row.close])
    );
  });

  it("accepteert BOM, witruimte, lege regels en CRLF", () => {
    const text =
      "\uFEFF date , close \r\n" +
      "\r\n" +
      " 2026-11-02 , 100 \r\n" +
      "\r\n" +
      "2026-11-03,101.50\r\n";
    const result = parseCsv(text);
    assert.equal(result.ok, true);
    assert.equal(result.rows.length, 2);
    assert.equal(result.rows[1].close, 101.5);
  });

  it("behoudt datumgaten", () => {
    const result = parseCsv(CSV);
    assert.equal(result.rows[4].date, "2026-11-06");
    assert.equal(result.rows[5].date, "2026-11-09");
  });

  it("weigert een ongeldige kop met regelnummer", () => {
    const result = parseCsv("datum,slot\n2026-11-02,100\n");
    assert.equal(result.ok, false);
    assert.equal(result.error.line, 1);
    assert.match(result.error.message, /kop/i);
  });

  it("weigert een onmogelijke datum met regelnummer", () => {
    const result = parseCsv("date,close\n2026-02-30,100\n");
    assert.equal(result.ok, false);
    assert.equal(result.error.line, 2);
    assert.match(result.error.message, /kalenderdatum/);
  });

  it("weigert een dubbele datum met regelnummer", () => {
    const result = parseCsv(
      "date,close\n2026-11-02,100\n2026-11-03,101\n2026-11-02,102\n"
    );
    assert.equal(result.ok, false);
    assert.equal(result.error.line, 4);
    assert.match(result.error.message, /dubbele datum/);
  });

  it("weigert een ontbrekende koers", () => {
    const result = parseCsv("date,close\n2026-11-02,\n");
    assert.equal(result.ok, false);
    assert.equal(result.error.line, 2);
    assert.match(result.error.message, /ontbreekt/);
  });

  it("weigert nul, negatieve en niet-eindige koersen", () => {
    const zero = parseCsv("date,close\n2026-11-02,0\n");
    const negative = parseCsv("date,close\n2026-11-02,-1\n");
    const infinite = parseCsv("date,close\n2026-11-02,Infinity\n");
    const nan = parseCsv("date,close\n2026-11-02,NaN\n");
    const comma = parseCsv("date,close\n2026-11-02,100,5\n");

    for (const result of [zero, negative, infinite, nan, comma]) {
      assert.equal(result.ok, false);
      assert.equal(result.error.line, 2);
    }
  });

  it("weigert een bestand zonder kop", () => {
    const result = parseCsv("\n\n");
    assert.equal(result.ok, false);
    assert.match(result.error.message, /kopregel/);
  });
});
