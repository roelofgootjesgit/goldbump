"use strict";

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatValue(value) {
  if (value == null) {
    return "niet beschikbaar";
  }
  if (typeof value === "number") {
    return String(value);
  }
  if (typeof value === "boolean") {
    return value ? "ja" : "nee";
  }
  return String(value);
}

function formatScore(score) {
  if (score == null) {
    return "niet beschikbaar";
  }
  return (score * 100).toFixed(2) + "%";
}

function row(label, value) {
  return (
    "<tr><th>" +
    escapeHtml(label) +
    "</th><td>" +
    escapeHtml(formatValue(value)) +
    "</td></tr>"
  );
}

function listItems(values) {
  if (!values || !values.length) {
    return "<p>Geen.</p>";
  }
  return (
    "<ul>" +
    values
      .map(function (value) {
        return "<li>" + escapeHtml(value) + "</li>";
      })
      .join("") +
    "</ul>"
  );
}

function renderHtmlReport(report) {
  const lastQuoteRows = (report.lastQuoteTimes || [])
    .map(function (item) {
      return (
        "<tr><td>" +
        escapeHtml(item.date) +
        "</td><td>" +
        escapeHtml(item.lastQuoteTime) +
        "</td><td>" +
        escapeHtml(String(item.quoteCount)) +
        "</td></tr>"
      );
    })
    .join("");

  const duplicateText = (report.duplicateTimestamps || []).map(function (item) {
    return item.timestamp + " (regels " + item.firstLine + " en " + item.duplicateLine + ")";
  });

  return (
    "<!DOCTYPE html>\n" +
    '<html lang="nl">\n' +
    "<head>\n" +
    '<meta charset="utf-8" />\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1" />\n' +
    "<title>Goudkompas — lokaal Dukascopy-rapport</title>\n" +
    "<style>\n" +
    "body{font-family:Segoe UI,Helvetica Neue,Arial,sans-serif;margin:0;background:#f4efe4;color:#1d2430;line-height:1.5;}\n" +
    "main{max-width:52rem;margin:0 auto;padding:1.5rem;}\n" +
    "h1,h2{color:#5c4518;}\n" +
    ".panel{background:#fffdf8;border:1px solid #d9cbb3;border-radius:12px;padding:1rem 1.25rem;margin:1rem 0;}\n" +
    "table{border-collapse:collapse;width:100%;}\n" +
    "th,td{border-bottom:1px solid #d9cbb3;text-align:left;padding:0.35rem 0.4rem;vertical-align:top;}\n" +
    ".disclaimer{background:#fff4d6;padding:0.75rem 1rem;border-radius:8px;}\n" +
    "</style>\n" +
    "</head>\n" +
    "<body>\n" +
    "<main>\n" +
    "<h1>Goudkompas — lokaal Dukascopy-rapport</h1>\n" +
    '<p class="disclaimer">' +
    escapeHtml(report.disclaimer) +
    "</p>\n" +
    '<section class="panel">\n' +
    "<h2>Bron en dekking</h2>\n" +
    "<table>\n" +
    row("Bronlabel", report.sourceLabel) +
    row("SHA-256 invoer", report.inputSha256) +
    row("Venster", report.protocol.windowStart + " t/m " + report.protocol.windowEnd) +
    row("Daggrens", report.protocol.dayBoundary) +
    row("Dagslot", report.protocol.dailyClose) +
    row("Unieke quotes", report.uniqueQuoteCount) +
    row("UTC-dagen in venster", report.windowDayCount) +
    row("Dagen buiten venster", report.excludedOutsideWindowCount) +
    row("Echte brontoets", report.realSourceTest.status + ": " + report.realSourceTest.reason) +
    "</table>\n" +
    "<p>" +
    escapeHtml(report.protocol.comparisonNote) +
    "</p>\n" +
    "<h3>Ontbrekende dagen</h3>\n" +
    listItems(report.missingDates) +
    "<h3>Dubbele tijdstempels</h3>\n" +
    listItems(duplicateText) +
    "<h3>Laatste quotetijd per dag</h3>\n" +
    "<table><thead><tr><th>Datum</th><th>Laatste quote</th><th>Aantal</th></tr></thead><tbody>" +
    lastQuoteRows +
    "</tbody></table>\n" +
    "</section>\n" +
    '<section class="panel">\n' +
    "<h2>Vaste omkeerregel</h2>\n" +
    "<table>\n" +
    row("Waarnemingen", report.windowDayCount) +
    row("Signalen", report.signalCount) +
    row("Geen vorige prijs", report.excludedNoPreviousCount) +
    row("Gelijke vorige prijs", report.excludedEqualPreviousCount) +
    row("Laatste signaal zonder doel", report.lastSignalWithoutTargetCount) +
    row("Vergelijkingen", report.comparisonCount) +
    row("Gelijk volgend niveau", report.excludedEqualNextCount) +
    row("Beoordeelde dagen", report.evaluatedCount) +
    row("Omkeer treffers", report.reversalHits) +
    row("Altijd hoger treffers", report.alwaysHigherHits) +
    row("Omkeer score", formatScore(report.reversalScore)) +
    row("Altijd hoger score", formatScore(report.alwaysHigherScore)) +
    row("Verschil procentpunt", report.differencePp) +
    row("Waarschuwing", report.warning) +
    "</table>\n" +
    "</section>\n" +
    '<section class="panel">\n' +
    "<h2>Kostenscenario</h2>\n" +
    "<p>" +
    escapeHtml(report.costs.note) +
    "</p>\n" +
    "<table>\n" +
    row("Instap", report.costs.assumptions.entry) +
    row("Uitstap", report.costs.assumptions.exit) +
    row("Commissie per ounce per zijde", report.costs.assumptions.commissionUsdPerOuncePerSide) +
    row("Slippage per ounce per zijde", report.costs.assumptions.slippageUsdPerOuncePerSide) +
    row("Afgeronde simulaties", report.costs.completedTradeCount) +
    row("Ontbrekende uitvoerquotes", report.costs.missingExecutionQuoteCount) +
    row("Resultaat vóór kosten", report.costs.pnlBeforeCosts) +
    row("Resultaat na kosten", report.costs.pnlAfterCosts) +
    row("Kostenregel", report.costs.assumptions.afterCosts) +
    "</table>\n" +
    "</section>\n" +
    '<section class="panel">\n' +
    "<h2>Vooruit vastgelegd venster</h2>\n" +
    "<table>\n" +
    row("Start", report.futureWindow.start) +
    row("Einde", report.futureWindow.end) +
    row("Status", report.futureWindow.status) +
    row("Toelichting", report.futureWindow.note) +
    "</table>\n" +
    "</section>\n" +
    '<section class="panel">\n' +
    "<h2>Beperkingen</h2>\n" +
    "<ul>\n" +
    "<li>Alleen lokale CSV-invoer. Geen live data, orders of externe scripts.</li>\n" +
    "<li>Ontbrekende dagen worden niet aangevuld.</li>\n" +
    "<li>De vergelijking meet richting, geen bewezen uitvoerbaarheid.</li>\n" +
    "<li>Zonder geverifieerd bronbestand blijft de echte Dukascopy-toets open.</li>\n" +
    "</ul>\n" +
    "</section>\n" +
    "</main>\n" +
    "</body>\n" +
    "</html>\n"
  );
}

module.exports = {
  escapeHtml: escapeHtml,
  renderHtmlReport: renderHtmlReport,
};
