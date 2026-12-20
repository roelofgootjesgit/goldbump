(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.GoudkompasParser = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var HEADER = "date,close";
  var DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  var PRICE_RE = /^\d+(?:\.\d+)?$/;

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
    var lengths = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return lengths[month - 1];
  }

  function parseCalendarDate(value) {
    var match = DATE_RE.exec(value);
    if (!match) {
      return null;
    }
    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);
    if (month < 1 || month > 12) {
      return null;
    }
    if (day < 1 || day > daysInMonth(year, month)) {
      return null;
    }
    return value;
  }

  function parseClose(value) {
    if (!PRICE_RE.test(value)) {
      return null;
    }
    var close = Number(value);
    if (!Number.isFinite(close) || close <= 0) {
      return null;
    }
    return close;
  }

  function parseHeader(line, lineNumber) {
    var fields = line.split(",").map(function (field) {
      return field.trim();
    });
    if (fields.length !== 2 || fields[0] !== "date" || fields[1] !== "close") {
      return fail(
        "Ongeldige kop. Verwacht exact date,close, eventueel met spaties.",
        lineNumber
      );
    }
    return null;
  }

  function parseCsv(text) {
    if (typeof text !== "string") {
      return fail("De invoer is geen tekstbestand.");
    }

    var lines = splitLines(stripBom(text));
    var headerFound = false;
    var headerLine = null;
    var rows = [];
    var seenDates = Object.create(null);

    for (var i = 0; i < lines.length; i += 1) {
      var lineNumber = i + 1;
      var raw = lines[i];
      var trimmed = raw.trim();

      if (trimmed === "") {
        continue;
      }

      if (!headerFound) {
        var headerError = parseHeader(trimmed, lineNumber);
        if (headerError) {
          return headerError;
        }
        headerFound = true;
        headerLine = lineNumber;
        continue;
      }

      var fields = trimmed.split(",");
      if (fields.length !== 2) {
        return fail(
          "Regel " +
            lineNumber +
            ": verwacht precies twee kolommen (date,close).",
          lineNumber
        );
      }

      var dateText = fields[0].trim();
      var closeText = fields[1].trim();

      if (dateText === "" || closeText === "") {
        return fail(
          "Regel " + lineNumber + ": datum of koers ontbreekt.",
          lineNumber
        );
      }

      var date = parseCalendarDate(dateText);
      if (!date) {
        return fail(
          "Regel " +
            lineNumber +
            ": '" +
            dateText +
            "' is geen geldige kalenderdatum (JJJJ-MM-DD).",
          lineNumber
        );
      }

      var close = parseClose(closeText);
      if (close == null) {
        return fail(
          "Regel " +
            lineNumber +
            ": koers '" +
            closeText +
            "' moet een eindig, strikt positief getal met decimale punt zijn.",
          lineNumber
        );
      }

      if (Object.prototype.hasOwnProperty.call(seenDates, date)) {
        return fail(
          "Regel " +
            lineNumber +
            ": dubbele datum " +
            date +
            " (eerder op regel " +
            seenDates[date] +
            ").",
          lineNumber
        );
      }

      seenDates[date] = lineNumber;
      rows.push({
        date: date,
        close: close,
        line: lineNumber,
      });
    }

    if (!headerFound) {
      return fail(
        "Het bestand is leeg of mist de kopregel date,close.",
        headerLine
      );
    }

    rows.sort(function (a, b) {
      if (a.date < b.date) {
        return -1;
      }
      if (a.date > b.date) {
        return 1;
      }
      return 0;
    });

    return {
      ok: true,
      rows: rows,
    };
  }

  return {
    HEADER: HEADER,
    parseCsv: parseCsv,
    parseCalendarDate: parseCalendarDate,
    parseClose: parseClose,
  };
});
