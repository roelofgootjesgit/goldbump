"use strict";

const crypto = require("node:crypto");
const {
  reversalDirection,
  actualDirection,
  SNAPSHOT_WINDOW_START,
  SNAPSHOT_WINDOW_END,
} = require("./reversal.js");

const SCHEMA_VERSION = "goudkompas-dukascopy-1";
const RULE_VERSION = "short-term-reversal-dukascopy-1";
const SMALL_SAMPLE_LIMIT = 30;
const HEADER = "timestamp,bid,ask";
const TIMESTAMP_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/;
const PRICE_RE = /^\d+(?:\.\d+)?$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const WINDOW_START = SNAPSHOT_WINDOW_START;
const WINDOW_END = SNAPSHOT_WINDOW_END;
const FUTURE_WINDOW_START = "2026-12-20";
const FUTURE_WINDOW_END = "2027-12-19";

const COST_ASSUMPTIONS = {
  notionalOunces: 1,
  maxExitWaitHours: 72,
  commissionUsdPerOuncePerSide: 0,
  slippageUsdPerOuncePerSide: 0,
  entry: "eerste geldige quote vanaf de UTC-daggrens na de signaaldag",
  exit: "eerste geldige quote vanaf de UTC-daggrens na de doeldag",
  longFill: "koop tegen ask + slippage, verkoop tegen bid − slippage",
  shortFill: "verkoop tegen bid − slippage, koop tegen ask + slippage",
  beforeCosts: "middenprijs uitstap minus middenprijs instap, in de voorspelde richting",
  afterCosts:
    "uitvoerprijzen op bid/ask plus commissie en slippage; spread zit in bid/ask en wordt niet nogmaals afgetrokken",
  note: "Simulatie is geen bewijs van uitvoerbaarheid.",
};

const RULE = {
  id: "short-term-reversal",
  version: RULE_VERSION,
  prediction:
    "Hoger als de huidige middenprijs strikt lager is dan de vorige waarneming; Lager als de huidige middenprijs strikt hoger is; bij gelijke vorige prijs geen signaal",
  price: "middenprijs (bid + ask) / 2 van het UTC-dagslot",
  target: "middenprijs van de eerstvolgende beschikbare geselecteerde UTC-dag",
  benchmark: "altijd-hoger",
  equalPreviousClose: "geen signaal",
  equalNextClose: "uitgesloten voor beide methoden",
  trained: false,
};

const PROTOCOL = {
  source: "lokale CSV timestamp,bid,ask; echte Dukascopy-export niet in deze repository",
  timestampFormat: "JJJJ-MM-DDTHH:mm:ss[.sss]Z",
  timezone: "UTC, verplicht aangeduid met Z",
  dayBoundary: "UTC-kalenderdag [00:00:00.000Z, volgende 00:00:00.000Z)",
  dailyClose: "laatste geldige quote van die UTC-dag, dus de laatste quote vóór de volgende daggrens",
  fillMissingDays: false,
  weekendFill: false,
  windowStart: WINDOW_START,
  windowEnd: WINDOW_END,
  futureWindowStart: FUTURE_WINDOW_START,
  futureWindowEnd: FUTURE_WINDOW_END,
  comparisonNote:
    "De Maelumatii-snapshot gebruikte indicatieve weekdagmetingen. Deze toets gebruikt UTC-daggrenzen op bid/ask-quotes. Verschillen in daggrens en bron kunnen scores wijzigen. Het venster 2025-12-20 t/m 2026-12-19 is al bekeken en is geen nieuwe tijdsholdout.",
};

function sha256Hex(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function fail(message, line) {
  return {
    ok: false,
    error: {
      message: message,
      line: line == null ? null : line,
    },
  };
}

function stripBom(text) {
  if (text.charCodeAt(0) === 0xfeff) {
    return text.slice(1);
  }
  return text;
}

function splitLines(text) {
  return text.split(/\r\n|\n|\r/);
}

function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year, month) {
  const lengths = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return lengths[month - 1];
}

function parseCalendarDate(value) {
  const match = DATE_RE.exec(value);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) {
    return null;
  }
  if (day < 1 || day > daysInMonth(year, month)) {
    return null;
  }
  return value;
}

function pad3(value) {
  if (value.length === 1) {
    return value + "00";
  }
  if (value.length === 2) {
    return value + "0";
  }
  return value;
}

function parseUtcTimestamp(value) {
  if (typeof value !== "string") {
    return null;
  }
  const match = TIMESTAMP_RE.exec(value);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const fraction = match[7] ? pad3(match[7]) : "000";
  if (month < 1 || month > 12) {
    return null;
  }
  if (day < 1 || day > daysInMonth(year, month)) {
    return null;
  }
  if (hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  const millis = Number(fraction);
  const epochMs = Date.UTC(year, month - 1, day, hour, minute, second, millis);
  if (!Number.isFinite(epochMs)) {
    return null;
  }
  const iso =
    match[1] +
    "-" +
    match[2] +
    "-" +
    match[3] +
    "T" +
    match[4] +
    ":" +
    match[5] +
    ":" +
    match[6] +
    "." +
    fraction +
    "Z";
  return {
    iso: iso,
    epochMs: epochMs,
    date: match[1] + "-" + match[2] + "-" + match[3],
  };
}

function parsePrice(value) {
  if (!PRICE_RE.test(value)) {
    return null;
  }
  const price = Number(value);
  if (!Number.isFinite(price) || price <= 0) {
    return null;
  }
  return price;
}

function parseHeader(line, lineNumber) {
  const fields = line.split(",").map(function (field) {
    return field.trim();
  });
  if (
    fields.length !== 3 ||
    fields[0] !== "timestamp" ||
    fields[1] !== "bid" ||
    fields[2] !== "ask"
  ) {
    return fail(
      "Ongeldige kop. Verwacht exact timestamp,bid,ask, eventueel met spaties.",
      lineNumber
    );
  }
  return null;
}

function parseQuoteCsv(text) {
  if (typeof text !== "string") {
    return fail("De invoer is geen tekstbestand.");
  }

  const lines = splitLines(stripBom(text));
  let headerFound = false;
  const quotes = [];

  for (let i = 0; i < lines.length; i += 1) {
    const lineNumber = i + 1;
    const trimmed = lines[i].trim();
    if (trimmed === "") {
      continue;
    }

    if (!headerFound) {
      const headerError = parseHeader(trimmed, lineNumber);
      if (headerError) {
        return headerError;
      }
      headerFound = true;
      continue;
    }

    const fields = trimmed.split(",");
    if (fields.length !== 3) {
      return fail(
        "Regel " +
          lineNumber +
          ": verwacht precies drie kolommen (timestamp,bid,ask).",
        lineNumber
      );
    }

    const timestampText = fields[0].trim();
    const bidText = fields[1].trim();
    const askText = fields[2].trim();

    if (timestampText === "" || bidText === "" || askText === "") {
      return fail(
        "Regel " + lineNumber + ": tijdstempel, bid of ask ontbreekt.",
        lineNumber
      );
    }

    const timestamp = parseUtcTimestamp(timestampText);
    if (!timestamp) {
      return fail(
        "Regel " +
          lineNumber +
          ": '" +
          timestampText +
          "' is geen geldige, eenduidige UTC-tijd (JJJJ-MM-DDTHH:mm:ss[.sss]Z).",
        lineNumber
      );
    }

    const bid = parsePrice(bidText);
    if (bid == null) {
      return fail(
        "Regel " +
          lineNumber +
          ": bid '" +
          bidText +
          "' moet een eindig, strikt positief getal met decimale punt zijn.",
        lineNumber
      );
    }

    const ask = parsePrice(askText);
    if (ask == null) {
      return fail(
        "Regel " +
          lineNumber +
          ": ask '" +
          askText +
          "' moet een eindig, strikt positief getal met decimale punt zijn.",
        lineNumber
      );
    }

    if (bid > ask) {
      return fail(
        "Regel " +
          lineNumber +
          ": gekruiste quote, bid " +
          bidText +
          " is hoger dan ask " +
          askText +
          ".",
        lineNumber
      );
    }

    quotes.push({
      timestamp: timestamp.iso,
      epochMs: timestamp.epochMs,
      date: timestamp.date,
      bid: bid,
      ask: ask,
      mid: (bid + ask) / 2,
      line: lineNumber,
    });
  }

  if (!headerFound) {
    return fail("Het bestand is leeg of mist de kopregel timestamp,bid,ask.");
  }

  quotes.sort(function (a, b) {
    if (a.epochMs < b.epochMs) {
      return -1;
    }
    if (a.epochMs > b.epochMs) {
      return 1;
    }
    return a.line - b.line;
  });

  const duplicateTimestamps = [];
  const unique = [];
  for (let i = 0; i < quotes.length; i += 1) {
    const quote = quotes[i];
    const previous = unique.length ? unique[unique.length - 1] : null;
    if (previous && previous.epochMs === quote.epochMs) {
      if (previous.bid !== quote.bid || previous.ask !== quote.ask) {
        return fail(
          "Regel " +
            quote.line +
            ": conflicterende quotes op tijdstempel " +
            quote.timestamp +
            " (eerder op regel " +
            previous.line +
            ").",
          quote.line
        );
      }
      duplicateTimestamps.push({
        timestamp: quote.timestamp,
        firstLine: previous.line,
        duplicateLine: quote.line,
      });
      continue;
    }
    unique.push(quote);
  }

  return {
    ok: true,
    quotes: unique,
    duplicateTimestamps: duplicateTimestamps,
    inputQuoteCount: quotes.length,
  };
}

function nextUtcDate(date) {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  const yyyy = String(next.getUTCFullYear()).padStart(4, "0");
  const mm = String(next.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(next.getUTCDate()).padStart(2, "0");
  return yyyy + "-" + mm + "-" + dd;
}

function eachUtcDate(start, end) {
  const dates = [];
  if (!parseCalendarDate(start) || !parseCalendarDate(end) || start > end) {
    return dates;
  }
  let current = start;
  while (current <= end) {
    dates.push(current);
    current = nextUtcDate(current);
  }
  return dates;
}

function inComparisonWindow(date) {
  return typeof date === "string" && date >= WINDOW_START && date <= WINDOW_END;
}

function aggregateDaily(quotes) {
  const days = [];
  const byDate = Object.create(null);

  for (let i = 0; i < quotes.length; i += 1) {
    const quote = quotes[i];
    let day = byDate[quote.date];
    if (!day) {
      day = {
        date: quote.date,
        bid: quote.bid,
        ask: quote.ask,
        mid: quote.mid,
        lastQuoteTime: quote.timestamp,
        lastQuoteEpochMs: quote.epochMs,
        quoteCount: 0,
      };
      byDate[quote.date] = day;
      days.push(day);
    }
    day.quoteCount += 1;
    day.bid = quote.bid;
    day.ask = quote.ask;
    day.mid = quote.mid;
    day.lastQuoteTime = quote.timestamp;
    day.lastQuoteEpochMs = quote.epochMs;
  }

  days.sort(function (a, b) {
    if (a.date < b.date) {
      return -1;
    }
    if (a.date > b.date) {
      return 1;
    }
    return 0;
  });

  return days.map(function (day) {
    return {
      date: day.date,
      bid: day.bid,
      ask: day.ask,
      mid: day.mid,
      lastQuoteTime: day.lastQuoteTime,
      quoteCount: day.quoteCount,
    };
  });
}

function missingDatesBetween(days) {
  if (!days.length) {
    return [];
  }
  const present = Object.create(null);
  for (let i = 0; i < days.length; i += 1) {
    present[days[i].date] = true;
  }
  const span = eachUtcDate(days[0].date, days[days.length - 1].date);
  const missing = [];
  for (let i = 0; i < span.length; i += 1) {
    if (!present[span[i]]) {
      missing.push(span[i]);
    }
  }
  return missing;
}

function selectWindowDays(days) {
  const selected = [];
  let excludedOutsideWindowCount = 0;
  for (let i = 0; i < days.length; i += 1) {
    if (inComparisonWindow(days[i].date)) {
      selected.push(days[i]);
    } else {
      excludedOutsideWindowCount += 1;
    }
  }
  return {
    days: selected,
    excludedOutsideWindowCount: excludedOutsideWindowCount,
  };
}

function analyzeReversalDays(days) {
  const list = Array.isArray(days) ? days : [];
  const signals = [];
  const comparisons = [];
  let excludedEqualPreviousCount = 0;
  let excludedEqualNextCount = 0;
  let reversalHits = 0;
  let alwaysHigherHits = 0;
  let firstSignalDate = null;
  let lastSignalDate = null;
  let firstTargetDate = null;
  let lastTargetDate = null;

  for (let i = 1; i < list.length; i += 1) {
    const previous = list[i - 1];
    const current = list[i];
    const predicted = reversalDirection(previous.mid, current.mid);

    if (predicted == null) {
      excludedEqualPreviousCount += 1;
      continue;
    }

    const signal = {
      index: i,
      previousDate: previous.date,
      previousMid: previous.mid,
      date: current.date,
      mid: current.mid,
      lastQuoteTime: current.lastQuoteTime,
      direction: predicted,
    };
    signals.push(signal);

    if (firstSignalDate == null) {
      firstSignalDate = current.date;
    }
    lastSignalDate = current.date;

    if (i + 1 >= list.length) {
      continue;
    }

    const next = list[i + 1];
    const actual = actualDirection(current.mid, next.mid);
    const excluded = actual === "Gelijk";
    const comparison = {
      previousDate: previous.date,
      signalDate: current.date,
      signalMid: current.mid,
      signalTime: current.lastQuoteTime,
      predicted: predicted,
      nextDate: next.date,
      nextMid: next.mid,
      actual: actual,
      excluded: excluded,
      reversalHit: null,
      alwaysHigherHit: null,
    };

    if (firstTargetDate == null) {
      firstTargetDate = next.date;
    }
    lastTargetDate = next.date;
    comparisons.push(comparison);

    if (excluded) {
      excludedEqualNextCount += 1;
      continue;
    }

    comparison.reversalHit = predicted === actual;
    comparison.alwaysHigherHit = actual === "Hoger";
    if (comparison.reversalHit) {
      reversalHits += 1;
    }
    if (comparison.alwaysHigherHit) {
      alwaysHigherHits += 1;
    }
  }

  const evaluatedCount = comparisons.length - excludedEqualNextCount;
  const reversalScore = evaluatedCount === 0 ? null : reversalHits / evaluatedCount;
  const alwaysHigherScore =
    evaluatedCount === 0 ? null : alwaysHigherHits / evaluatedCount;
  const differencePp =
    evaluatedCount === 0 ? null : (reversalScore - alwaysHigherScore) * 100;
  const lastSignalWithoutTargetCount =
    signals.length > 0 && signals[signals.length - 1].index === list.length - 1
      ? 1
      : 0;

  return {
    rowCount: list.length,
    dateRange: {
      firstObservationDate: list.length ? list[0].date : null,
      lastObservationDate: list.length ? list[list.length - 1].date : null,
      firstSignalDate: firstSignalDate,
      lastSignalDate: lastSignalDate,
      firstTargetDate: firstTargetDate,
      lastTargetDate: lastTargetDate,
    },
    signalCount: signals.length,
    excludedNoPreviousCount: list.length ? 1 : 0,
    excludedEqualPreviousCount: excludedEqualPreviousCount,
    lastSignalWithoutTargetCount: lastSignalWithoutTargetCount,
    comparisonCount: comparisons.length,
    excludedEqualNextCount: excludedEqualNextCount,
    evaluatedCount: evaluatedCount,
    reversalHits: reversalHits,
    alwaysHigherHits: alwaysHigherHits,
    reversalScore: reversalScore,
    alwaysHigherScore: alwaysHigherScore,
    differencePp: differencePp,
    signals: signals,
    comparisons: comparisons,
  };
}

function utcBoundaryAfter(date) {
  return Date.parse(nextUtcDate(date) + "T00:00:00.000Z");
}

// Quotes zijn door de parser op tijd gesorteerd.
function firstQuoteAtOrAfter(quotes, epochMs) {
  let low = 0;
  let high = quotes.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (quotes[middle].epochMs < epochMs) low = middle + 1;
    else high = middle;
  }
  return low < quotes.length ? quotes[low] : null;
}

function simulateCosts(quotes, days, analysis, options) {
  const opts = options || {};
  const commissionRate = opts.commissionUsdPerOuncePerSide ?? 0;
  const slippage = opts.slippageUsdPerOuncePerSide ?? 0;
  if (![commissionRate, slippage].every(function (n) {
    return typeof n === "number" && Number.isFinite(n) && n >= 0;
  })) throw new RangeError("Commissie en slippage moeten eindige, niet-negatieve getallen zijn.");
  const assumptions = Object.assign({}, COST_ASSUMPTIONS, {
    commissionUsdPerOuncePerSide: commissionRate,
    slippageUsdPerOuncePerSide: slippage,
  });
  const commission = commissionRate * assumptions.notionalOunces;
  const trades = [];
  let missingExecutionQuoteCount = 0;
  let pnlBeforeCosts = 0;
  let pnlAfterCosts = 0;
  let completedTradeCount = 0;

  // Ook gelijke toekomstige slotprijzen tellen mee in de kostensimulatie.
  // Uitsluiten op basis van de doelprijs zou de selectie achteraf vertekenen.
  for (const comparison of analysis.comparisons) {
    const availableAt = utcBoundaryAfter(comparison.signalDate);
    const exitFrom = utcBoundaryAfter(comparison.nextDate);
    const entry = firstQuoteAtOrAfter(quotes, availableAt);
    const exit = firstQuoteAtOrAfter(quotes, exitFrom);
    const trade = {
      signalDate: comparison.signalDate,
      targetDate: comparison.nextDate,
      predicted: comparison.predicted,
      signalTime: comparison.signalTime,
      signalAvailableAt: new Date(availableAt).toISOString(),
      entryTime: null,
      exitTime: null,
      missingExecutionQuote: false,
      pnlBeforeCosts: null,
      pnlAfterCosts: null,
    };
    if (!entry || entry.date !== comparison.nextDate || !exit || exit.epochMs <= entry.epochMs ||
        exit.epochMs - exitFrom > assumptions.maxExitWaitHours * 3600000) {
      trade.missingExecutionQuote = true;
      if (entry && entry.date === comparison.nextDate) trade.entryTime = entry.timestamp;
      missingExecutionQuoteCount += 1;
      trades.push(trade);
      continue;
    }
    trade.entryTime = entry.timestamp;
    trade.exitTime = exit.timestamp;
    const isLong = comparison.predicted === "Hoger";
    const before = (isLong ? exit.mid - entry.mid : entry.mid - exit.mid) * assumptions.notionalOunces;
    const after = (isLong ? exit.bid - entry.ask : entry.bid - exit.ask)
      * assumptions.notionalOunces - 2 * (slippage * assumptions.notionalOunces + commission);
    trade.pnlBeforeCosts = before;
    trade.pnlAfterCosts = after;
    pnlBeforeCosts += before;
    pnlAfterCosts += after;
    completedTradeCount += 1;
    trades.push(trade);
  }
  return {
    assumptions: assumptions,
    evaluatedSignalCount: analysis.comparisons.length,
    completedTradeCount: completedTradeCount,
    missingExecutionQuoteCount: missingExecutionQuoteCount,
    pnlBeforeCosts: completedTradeCount === 0 ? null : pnlBeforeCosts,
    pnlAfterCosts: completedTradeCount === 0 ? null : pnlAfterCosts,
    trades: trades,
    note: assumptions.note,
  };
}

function latestOpenSignal(days) {
  const analysis = analyzeReversalDays(days);
  if (!analysis.signals.length) {
    return null;
  }
  const last = analysis.signals[analysis.signals.length - 1];
  if (last.index !== days.length - 1) {
    return null;
  }
  return last;
}

function buildReport(payload) {
  const analysis = payload.analysis;
  const smallSampleWarning = analysis.evaluatedCount < SMALL_SAMPLE_LIMIT;
  const costs = payload.costs;
  return {
    schemaVersion: SCHEMA_VERSION,
    inputSha256: payload.inputSha256,
    disclaimer:
      "Beschrijvende lokale vergelijking van een vaste omkeerhypothese op UTC-dagslots. Geen bewijs van een winstgevende strategie, geen live koers, geen uitvoerbaar handelsresultaat en geen handelsadvies.",
    rule: RULE,
    protocol: PROTOCOL,
    sourceLabel: payload.sourceLabel,
    realSourceTest: payload.realSourceTest,
    inputQuoteCount: payload.inputQuoteCount,
    uniqueQuoteCount: payload.uniqueQuoteCount,
    duplicateTimestamps: payload.duplicateTimestamps,
    dailyCloseCount: payload.dailyCloseCount,
    windowDayCount: analysis.rowCount,
    excludedOutsideWindowCount: payload.excludedOutsideWindowCount,
    missingDates: payload.missingDates,
    daysWithoutData: payload.missingDates,
    lastQuoteTimes: payload.lastQuoteTimes,
    dateRange: analysis.dateRange,
    signalCount: analysis.signalCount,
    excludedNoPreviousCount: analysis.excludedNoPreviousCount,
    excludedEqualPreviousCount: analysis.excludedEqualPreviousCount,
    lastSignalWithoutTargetCount: analysis.lastSignalWithoutTargetCount,
    comparisonCount: analysis.comparisonCount,
    excludedEqualNextCount: analysis.excludedEqualNextCount,
    evaluatedCount: analysis.evaluatedCount,
    reversalHits: analysis.reversalHits,
    alwaysHigherHits: analysis.alwaysHigherHits,
    reversalScore: analysis.reversalScore,
    alwaysHigherScore: analysis.alwaysHigherScore,
    differencePp: analysis.differencePp,
    smallSampleWarning: smallSampleWarning,
    warning: smallSampleWarning ? "Minder dan 30 beoordeelde dagen." : null,
    costs: {
      assumptions: costs.assumptions,
      evaluatedSignalCount: costs.evaluatedSignalCount,
      completedTradeCount: costs.completedTradeCount,
      missingExecutionQuoteCount: costs.missingExecutionQuoteCount,
      pnlBeforeCosts: costs.pnlBeforeCosts,
      pnlAfterCosts: costs.pnlAfterCosts,
      note: costs.note,
    },
    futureWindow: {
      start: FUTURE_WINDOW_START,
      end: FUTURE_WINDOW_END,
      status: "open",
      note: "Nog niet bekeken tijdvenster, vooraf vastgelegd. Evaluatie blijft open tot nieuwe lokale gegevens beschikbaar zijn.",
    },
  };
}

function defaultRealSourceTest() {
  return {
    status: "open",
    reason:
      "Geen geverifieerd lokaal Dukascopy-bronbestand in deze bouwstap. De officiële exportwidget gaf bij controle tijdelijk geen data. De AWS Requester Pays-route is niet gestart.",
  };
}

function evaluateParsed(parsed, inputSha256, options) {
  const opts = options || {};
  const daily = aggregateDaily(parsed.quotes);
  const windowed = selectWindowDays(daily);
  const analysis = analyzeReversalDays(windowed.days);
  const costs = simulateCosts(parsed.quotes, windowed.days, analysis, opts.costs);
  const missingDates = missingDatesBetween(windowed.days);
  const lastQuoteTimes = windowed.days.map(function (day) {
    return {
      date: day.date,
      lastQuoteTime: day.lastQuoteTime,
      quoteCount: day.quoteCount,
    };
  });

  const report = buildReport({
    inputSha256: inputSha256,
    sourceLabel: opts.sourceLabel || "lokale CSV, bron niet als Dukascopy geverifieerd",
    realSourceTest: opts.realSourceTest || defaultRealSourceTest(),
    inputQuoteCount: parsed.inputQuoteCount,
    uniqueQuoteCount: parsed.quotes.length,
    duplicateTimestamps: parsed.duplicateTimestamps,
    dailyCloseCount: daily.length,
    excludedOutsideWindowCount: windowed.excludedOutsideWindowCount,
    missingDates: missingDates,
    lastQuoteTimes: lastQuoteTimes,
    analysis: analysis,
    costs: costs,
  });

  return {
    ok: true,
    report: report,
    analysis: analysis,
    days: windowed.days,
    quotes: parsed.quotes,
    costs: costs,
    daily: daily,
  };
}

function evaluateCsvText(text, inputSha256, options) {
  const parsed = parseQuoteCsv(text);
  if (!parsed.ok) {
    return parsed;
  }
  return evaluateParsed(parsed, inputSha256, options);
}

function evaluateBytes(bytes, options) {
  const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  return evaluateCsvText(buffer.toString("utf8"), sha256Hex(buffer), options);
}

module.exports = {
  SCHEMA_VERSION: SCHEMA_VERSION,
  RULE_VERSION: RULE_VERSION,
  SMALL_SAMPLE_LIMIT: SMALL_SAMPLE_LIMIT,
  HEADER: HEADER,
  WINDOW_START: WINDOW_START,
  WINDOW_END: WINDOW_END,
  FUTURE_WINDOW_START: FUTURE_WINDOW_START,
  FUTURE_WINDOW_END: FUTURE_WINDOW_END,
  COST_ASSUMPTIONS: COST_ASSUMPTIONS,
  RULE: RULE,
  PROTOCOL: PROTOCOL,
  sha256Hex: sha256Hex,
  parseUtcTimestamp: parseUtcTimestamp,
  parseQuoteCsv: parseQuoteCsv,
  aggregateDaily: aggregateDaily,
  missingDatesBetween: missingDatesBetween,
  inComparisonWindow: inComparisonWindow,
  selectWindowDays: selectWindowDays,
  analyzeReversalDays: analyzeReversalDays,
  simulateCosts: simulateCosts,
  nextUtcDate: nextUtcDate,
  utcBoundaryAfter: utcBoundaryAfter,
  latestOpenSignal: latestOpenSignal,
  evaluateCsvText: evaluateCsvText,
  evaluateBytes: evaluateBytes,
  defaultRealSourceTest: defaultRealSourceTest,
};
