(function () {
  "use strict";

  var parser = window.GoudkompasParser;
  var analysis = window.GoudkompasAnalysis;
  var demo = window.GoudkompasDemo;
  var format = window.GoudkompasFormat;

  var demoButton = document.getElementById("demo-button");
  var csvInput = document.getElementById("csv-input");
  var sourceLabel = document.getElementById("source-label");
  var errorPanel = document.getElementById("error-panel");
  var errorMessage = document.getElementById("error-message");
  var resultsPanel = document.getElementById("results-panel");
  var demoFlag = document.getElementById("demo-flag");
  var sampleFlag = document.getElementById("sample-flag");

  function setText(id, value) {
    document.getElementById(id).textContent = value;
  }

  function hideResults() {
    resultsPanel.hidden = true;
    demoFlag.hidden = true;
    sampleFlag.hidden = true;
    setText("last-date", format.UNAVAILABLE);
    setText("last-close", format.UNAVAILABLE);
    setText("last-average", format.UNAVAILABLE);
    setText("direction", format.UNAVAILABLE);
    document.getElementById("direction").removeAttribute("data-direction");
    setText("reason", "");
    setText("row-count", format.UNAVAILABLE);
    setText("comparison-count", format.UNAVAILABLE);
    setText("excluded-equal", format.UNAVAILABLE);
    setText("evaluated-count", format.UNAVAILABLE);
    setText("gk-score", format.UNAVAILABLE);
    setText("ah-score", format.UNAVAILABLE);
    setText("score-diff", format.UNAVAILABLE);
    setText("test-period", format.UNAVAILABLE);
  }

  function showError(message) {
    hideResults();
    errorPanel.hidden = false;
    errorMessage.textContent = message;
  }

  function clearError() {
    errorPanel.hidden = true;
    errorMessage.textContent = "";
  }

  function formatPeriod(history) {
    if (!history.testPeriodStart || !history.testPeriodEnd) {
      return format.UNAVAILABLE;
    }
    return history.testPeriodStart + " t/m " + history.testPeriodEnd;
  }

  function renderResult(result, sourceText, isDemo) {
    clearError();
    resultsPanel.hidden = false;
    demoFlag.hidden = !isDemo;
    sampleFlag.hidden = !result.history.smallSample;
    sourceLabel.textContent = sourceText;

    setText("last-date", result.last ? result.last.date : format.UNAVAILABLE);
    setText(
      "last-close",
      result.last ? format.formatClose(result.last.close) : format.UNAVAILABLE
    );
    setText(
      "last-average",
      result.signal.available
        ? format.formatAverage(result.signal.average)
        : format.UNAVAILABLE
    );

    var directionNode = document.getElementById("direction");
    if (result.signal.available) {
      directionNode.textContent = result.signal.direction;
      directionNode.setAttribute("data-direction", result.signal.direction);
    } else {
      directionNode.textContent = format.UNAVAILABLE;
      directionNode.removeAttribute("data-direction");
    }

    setText("reason", format.reasonFor(result.signal));
    setText("row-count", String(result.rowCount));
    setText(
      "comparison-count",
      result.history.comparisonCount === 0 && result.rowCount < 6
        ? format.UNAVAILABLE
        : String(result.history.comparisonCount)
    );
    setText("excluded-equal", String(result.history.excludedEqualCount));
    setText("evaluated-count", String(result.history.evaluatedCount));
    setText(
      "gk-score",
      format.formatScore(
        result.history.goudkompasHits,
        result.history.evaluatedCount,
        result.history.goudkompasRate
      )
    );
    setText(
      "ah-score",
      format.formatScore(
        result.history.alwaysHigherHits,
        result.history.evaluatedCount,
        result.history.alwaysHigherRate
      )
    );
    setText(
      "score-diff",
      format.formatPercentagePoints(result.history.differencePp)
    );
    setText("test-period", formatPeriod(result.history));
  }

  function processText(text, sourceText, isDemo) {
    var parsed = parser.parseCsv(text);
    if (!parsed.ok) {
      var line = parsed.error.line;
      var message = parsed.error.message;
      if (line != null && message.indexOf("Regel ") !== 0) {
        message = "Regel " + line + ": " + message;
      }
      showError(message);
      sourceLabel.textContent = sourceText + " kon niet worden verwerkt.";
      return;
    }

    var result = analysis.analyze(parsed.rows);
    renderResult(result, sourceText, isDemo);
  }

  demoButton.addEventListener("click", function () {
    csvInput.value = "";
    processText(demo.CSV, "Bron: fictieve demo (geen marktresultaat).", true);
  });

  csvInput.addEventListener("change", function () {
    var file = csvInput.files && csvInput.files[0];
    if (!file) {
      return;
    }

    var reader = new FileReader();
    reader.onload = function () {
      processText(
        String(reader.result || ""),
        "Bron: lokaal bestand " + file.name,
        false
      );
    };
    reader.onerror = function () {
      showError("Het bestand kon niet lokaal worden gelezen.");
      sourceLabel.textContent = "Bron: lokaal bestand " + file.name;
    };
    reader.readAsText(file, "UTF-8");
  });
})();
