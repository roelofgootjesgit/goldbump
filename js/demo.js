(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.GoudkompasDemo = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DEMO_CSV = [
    "date,close",
    "2026-11-02,100",
    "2026-11-03,101",
    "2026-11-04,102",
    "2026-11-05,103",
    "2026-11-06,104",
    "2026-11-09,105",
    "2026-11-10,99",
    "2026-11-11,99",
    "2026-11-12,103",
    "2026-11-13,102",
    "",
  ].join("\n");

  return {
    LABEL: "Fictieve demo",
    CSV: DEMO_CSV,
    FILENAME: "goudkompas-fictieve-demo.csv",
  };
});
