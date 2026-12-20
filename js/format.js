(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.GoudkompasFormat = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var UNAVAILABLE = "Niet beschikbaar";

  function formatClose(value) {
    if (value == null || !Number.isFinite(value)) {
      return UNAVAILABLE;
    }
    return value.toLocaleString("nl-NL", {
      maximumFractionDigits: 4,
    });
  }

  function formatAverage(value) {
    if (value == null || !Number.isFinite(value)) {
      return UNAVAILABLE;
    }
    return value.toLocaleString("nl-NL", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function formatPercent(rate) {
    if (rate == null || !Number.isFinite(rate)) {
      return UNAVAILABLE;
    }
    return (rate * 100).toLocaleString("nl-NL", {
      maximumFractionDigits: 2,
    }) + "%";
  }

  function formatPercentagePoints(value) {
    if (value == null || !Number.isFinite(value)) {
      return UNAVAILABLE;
    }
    var rounded = Math.round(value * 100) / 100;
    var formatted = Math.abs(rounded).toLocaleString("nl-NL", {
      maximumFractionDigits: 2,
    });
    if (rounded > 0) {
      return "+" + formatted + " procentpunt";
    }
    if (rounded < 0) {
      return "\u2212" + formatted + " procentpunt";
    }
    return "0 procentpunt";
  }

  function formatScore(hits, evaluated, rate) {
    if (evaluated === 0) {
      return UNAVAILABLE;
    }
    return hits + "/" + evaluated + " (" + formatPercent(rate) + ")";
  }

  function reasonFor(signal) {
    if (!signal || !signal.available) {
      return "Er zijn minder dan vijf slotkoersen; er is nog geen richtingssignaal.";
    }
    var closeText = formatClose(signal.close);
    var averageText = formatAverage(signal.average);
    if (signal.direction === "Hoger") {
      return (
        "Het slot " +
        closeText +
        " ligt strikt boven het vijfdaags gemiddelde " +
        averageText +
        "."
      );
    }
    if (signal.equalToAverage) {
      return (
        "Het slot " +
        closeText +
        " is gelijk aan het vijfdaags gemiddelde " +
        averageText +
        "; de regel geeft dan Lager."
      );
    }
    return (
      "Het slot " +
      closeText +
      " ligt niet strikt boven het vijfdaags gemiddelde " +
      averageText +
      "."
    );
  }

  return {
    UNAVAILABLE: UNAVAILABLE,
    formatClose: formatClose,
    formatAverage: formatAverage,
    formatPercent: formatPercent,
    formatPercentagePoints: formatPercentagePoints,
    formatScore: formatScore,
    reasonFor: reasonFor,
  };
});
