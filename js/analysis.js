(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.GoudkompasAnalysis = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var WINDOW = 5;

  function averageOfWindow(closes, index) {
    var sum = 0;
    for (var i = index - WINDOW + 1; i <= index; i += 1) {
      sum += closes[i];
    }
    return sum / WINDOW;
  }

  function directionFor(close, average, windowSum) {
    // Vergelijk zonder afronding: close > average  <=>  close * 5 > som.
    if (close * WINDOW > windowSum) {
      return "Hoger";
    }
    return "Lager";
  }

  function windowSum(closes, index) {
    var sum = 0;
    for (var i = index - WINDOW + 1; i <= index; i += 1) {
      sum += closes[i];
    }
    return sum;
  }

  function actualDirection(currentClose, nextClose) {
    if (nextClose > currentClose) {
      return "Hoger";
    }
    if (nextClose < currentClose) {
      return "Lager";
    }
    return "Gelijk";
  }

  function buildSignal(rows, closes, index) {
    var sum = windowSum(closes, index);
    var average = sum / WINDOW;
    var close = closes[index];
    var direction = directionFor(close, average, sum);
    return {
      index: index,
      date: rows[index].date,
      close: close,
      average: average,
      windowSum: sum,
      direction: direction,
      equalToAverage: close * WINDOW === sum,
    };
  }

  function analyze(rows) {
    var list = Array.isArray(rows) ? rows : [];
    var closes = list.map(function (row) {
      return row.close;
    });
    var signals = [];
    var i;

    for (i = WINDOW - 1; i < list.length; i += 1) {
      signals.push(buildSignal(list, closes, i));
    }

    var last = list.length
      ? {
          date: list[list.length - 1].date,
          close: list[list.length - 1].close,
        }
      : null;

    var latestSignal = signals.length ? signals[signals.length - 1] : null;

    var comparisons = [];
    var evaluated = [];
    var excludedEqual = 0;
    var goudkompasHits = 0;
    var alwaysHigherHits = 0;

    // Het laatste signaal telt niet mee: er is geen volgende waargenomen dag.
    for (i = 0; i < signals.length - 1; i += 1) {
      var signal = signals[i];
      var next = list[signal.index + 1];
      var actual = actualDirection(signal.close, next.close);
      var comparison = {
        signalDate: signal.date,
        signalClose: signal.close,
        predicted: signal.direction,
        nextDate: next.date,
        nextClose: next.close,
        actual: actual,
        excluded: actual === "Gelijk",
        goudkompasHit: null,
        alwaysHigherHit: null,
      };

      comparisons.push(comparison);

      if (actual === "Gelijk") {
        excludedEqual += 1;
        continue;
      }

      comparison.goudkompasHit = signal.direction === actual;
      comparison.alwaysHigherHit = actual === "Hoger";
      if (comparison.goudkompasHit) {
        goudkompasHits += 1;
      }
      if (comparison.alwaysHigherHit) {
        alwaysHigherHits += 1;
      }
      evaluated.push(comparison);
    }

    var evaluatedCount = evaluated.length;
    var goudkompasRate = evaluatedCount === 0 ? null : goudkompasHits / evaluatedCount;
    var alwaysHigherRate =
      evaluatedCount === 0 ? null : alwaysHigherHits / evaluatedCount;
    var differencePp =
      evaluatedCount === 0
        ? null
        : (goudkompasRate - alwaysHigherRate) * 100;

    var testPeriodStart = comparisons.length ? comparisons[0].signalDate : null;
    var testPeriodEnd = comparisons.length
      ? comparisons[comparisons.length - 1].nextDate
      : null;

    return {
      rowCount: list.length,
      last: last,
      signal: latestSignal
        ? {
            available: true,
            date: latestSignal.date,
            close: latestSignal.close,
            average: latestSignal.average,
            direction: latestSignal.direction,
            equalToAverage: latestSignal.equalToAverage,
          }
        : {
            available: false,
            date: last ? last.date : null,
            close: last ? last.close : null,
            average: null,
            direction: null,
          },
      history: {
        signalCount: signals.length,
        comparisonCount: comparisons.length,
        excludedEqualCount: excludedEqual,
        evaluatedCount: evaluatedCount,
        goudkompasHits: goudkompasHits,
        alwaysHigherHits: alwaysHigherHits,
        goudkompasRate: goudkompasRate,
        alwaysHigherRate: alwaysHigherRate,
        differencePp: differencePp,
        testPeriodStart: testPeriodStart,
        testPeriodEnd: testPeriodEnd,
        smallSample: evaluatedCount < 30,
      },
      signals: signals,
      comparisons: comparisons,
    };
  }

  function signalAt(rows, index) {
    if (!Array.isArray(rows) || index < WINDOW - 1 || index >= rows.length) {
      return null;
    }
    var closes = rows.map(function (row) {
      return row.close;
    });
    return buildSignal(rows, closes, index);
  }

  return {
    WINDOW: WINDOW,
    analyze: analyze,
    signalAt: signalAt,
    averageOfWindow: averageOfWindow,
  };
});
