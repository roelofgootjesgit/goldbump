"use strict";

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const PAGE = "file://" + path.join(ROOT, "index.html");
const VALID_CSV = path.join(ROOT, "data", "geldig-upload.csv");
const INVALID_CSV = path.join(ROOT, "data", "ongeldig.csv");
const PORT = 9223;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let data = "";
        res.on("data", (chunk) => {
          data += chunk;
        });
        res.on("end", () => {
          try {
            resolve(JSON.parse(data));
          } catch (error) {
            reject(error);
          }
        });
      })
      .on("error", reject);
  });
}

async function waitForDebugger() {
  for (let i = 0; i < 50; i += 1) {
    try {
      const version = await getJson("http://127.0.0.1:" + PORT + "/json/version");
      if (version.webSocketDebuggerUrl) {
        return version;
      }
    } catch (error) {
      await sleep(100);
    }
  }
  throw new Error("Chrome DevTools kwam niet beschikbaar.");
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    ws.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const pending = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) {
          pending.reject(new Error(JSON.stringify(message.error)));
        } else {
          pending.resolve(message.result);
        }
      } else if (message.method) {
        this.events.push(message);
      }
    });
  }

  send(method, params) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id: id, method: method, params: params || {} }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: resolve, reject: reject });
    });
  }
}

async function evaluate(cdp, expression) {
  const result = await cdp.send("Runtime.evaluate", {
    expression: expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || "Evaluatie mislukt");
  }
  return result.result.value;
}

async function waitFor(cdp, expression, timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const value = await evaluate(cdp, expression);
    if (value) {
      return value;
    }
    await sleep(50);
  }
  throw new Error("Timeout bij wachten op: " + expression);
}

async function snapshot(cdp) {
  return evaluate(
    cdp,
    `({
      disclaimer: document.getElementById("disclaimer").textContent.trim(),
      resultsHidden: document.getElementById("results-panel").hidden,
      errorHidden: document.getElementById("error-panel").hidden,
      error: document.getElementById("error-message").textContent,
      source: document.getElementById("source-label").textContent,
      demoHidden: document.getElementById("demo-flag").hidden,
      demoDisplay: getComputedStyle(document.getElementById("demo-flag")).display,
      sampleHidden: document.getElementById("sample-flag").hidden,
      sampleDisplay: getComputedStyle(document.getElementById("sample-flag")).display,
      resultsDisplay: getComputedStyle(document.getElementById("results-panel")).display,
      errorDisplay: getComputedStyle(document.getElementById("error-panel")).display,
      sample: document.getElementById("sample-flag").textContent.trim(),
      lastDate: document.getElementById("last-date").textContent,
      lastClose: document.getElementById("last-close").textContent,
      average: document.getElementById("last-average").textContent,
      direction: document.getElementById("direction").textContent,
      reason: document.getElementById("reason").textContent,
      comparisons: document.getElementById("comparison-count").textContent,
      excluded: document.getElementById("excluded-equal").textContent,
      evaluated: document.getElementById("evaluated-count").textContent,
      gk: document.getElementById("gk-score").textContent,
      ah: document.getElementById("ah-score").textContent,
      diff: document.getElementById("score-diff").textContent,
      period: document.getElementById("test-period").textContent
    })`
  );
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function assertDemoLike(state, label) {
  assert(!state.resultsHidden, label + ": resultaat moet zichtbaar zijn");
  assert(state.resultsDisplay !== "none", label + ": resultaat moet zichtbaar gerenderd zijn");
  assert(state.errorHidden, label + ": foutpaneel moet verborgen zijn");
  assert(state.errorDisplay === "none", label + ": foutpaneel mag niet zichtbaar gerenderd zijn");
  assert(state.lastDate === "2026-11-13", label + ": laatste datum");
  assert(state.lastClose === "102", label + ": slot 102, kreeg " + state.lastClose);
  assert(state.average === "101,60", label + ": gemiddelde 101,60, kreeg " + state.average);
  assert(state.direction === "Hoger", label + ": richting Hoger");
  assert(state.comparisons === "5", label + ": vijf vergelijkingen");
  assert(state.excluded === "1", label + ": één gelijk slot uitgesloten");
  assert(state.evaluated === "4", label + ": vier beoordeelde dagen");
  assert(state.gk === "1/4 (25%)", label + ": Goudkompas 1/4, kreeg " + state.gk);
  assert(state.ah === "2/4 (50%)", label + ": altijd hoger 2/4, kreeg " + state.ah);
  assert(
    state.diff === "\u221225 procentpunt",
    label + ": verschil −25 procentpunt, kreeg " + state.diff
  );
  assert(!state.sampleHidden, label + ": Kleine steekproef zichtbaar");
  assert(state.sampleDisplay !== "none", label + ": Kleine steekproef moet zichtbaar gerenderd zijn");
  assert(state.sample === "Kleine steekproef", label + ": tekst Kleine steekproef");
}

async function setFile(cdp, filePath) {
  await cdp.send("DOM.enable");
  const documentNode = await cdp.send("DOM.getDocument", { depth: 1 });
  const input = await cdp.send("DOM.querySelector", {
    nodeId: documentNode.root.nodeId,
    selector: "#csv-input",
  });
  await cdp.send("DOM.setFileInputFiles", {
    nodeId: input.nodeId,
    files: [filePath],
  });
}

async function main() {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "goudkompas-chrome-"));
  const chrome = spawn(
    "google-chrome",
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--remote-debugging-port=" + PORT,
      "--user-data-dir=" + userData,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] }
  );

  let failed = false;
  try {
    await waitForDebugger();
    const targets = await getJson("http://127.0.0.1:" + PORT + "/json/list");
    const pageTarget = targets.find((target) => target.type === "page") || targets[0];
    const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve);
      ws.addEventListener("error", reject);
    });

    const cdp = new Cdp(ws);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Network.enable");
    await cdp.send("Page.navigate", { url: PAGE });
    await waitFor(cdp, "document.readyState === 'complete'", 5000);

    const initial = await snapshot(cdp);
    assert(
      initial.disclaimer ===
        "Experimentele richtingsschatting op basis van dit bestand. Geen live koers, koersdoel of handelsadvies.",
      "Disclaimertekst ontbreekt of wijkt af"
    );
    assert(initial.resultsHidden, "Resultaat moet eerst verborgen zijn");

    await evaluate(cdp, "document.getElementById('demo-button').click()");
    const demoState = await snapshot(cdp);
    assertDemoLike(demoState, "Demo");
    assert(!demoState.demoHidden, "Demolabel moet zichtbaar zijn");
    assert(demoState.demoDisplay !== "none", "Demolabel moet zichtbaar gerenderd zijn");

    await setFile(cdp, VALID_CSV);
    await waitFor(
      cdp,
      "document.getElementById('source-label').textContent.indexOf('geldig-upload.csv') !== -1",
      5000
    );
    const validState = await snapshot(cdp);
    assertDemoLike(validState, "Geldige upload");
    assert(validState.demoHidden, "Demolabel moet weg zijn na eigen bestand");
    assert(validState.demoDisplay === "none", "Demolabel mag niet zichtbaar blijven na eigen bestand");

    await setFile(cdp, INVALID_CSV);
    await waitFor(
      cdp,
      "document.getElementById('error-panel').hidden === false",
      5000
    );
    const invalidState = await snapshot(cdp);
    assert(!invalidState.errorHidden, "Fout moet zichtbaar zijn");
    assert(invalidState.resultsHidden, "Oud resultaat moet verborgen zijn na fout");
    assert(invalidState.resultsDisplay === "none", "Oud resultaat mag niet zichtbaar blijven na fout");
    assert(invalidState.errorDisplay !== "none", "Foutpaneel moet zichtbaar gerenderd zijn");
    assert(
      /Regel 3/.test(invalidState.error),
      "Fout moet regelnummer 3 noemen, kreeg: " + invalidState.error
    );
    assert(
      invalidState.lastClose === "Niet beschikbaar",
      "Oude slotkoers mag niet blijven staan"
    );

    const external = cdp.events.filter((event) => {
      if (event.method !== "Network.requestWillBeSent") {
        return false;
      }
      const url = event.params.request.url;
      return /^https?:/i.test(url);
    });
    assert(external.length === 0, "Pagina deed externe HTTP-verzoeken");

    const report = {
      ok: true,
      page: PAGE,
      demo: demoState,
      validUpload: validState,
      invalidUpload: invalidState,
      externalRequests: external.length,
    };
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
    ws.close();
  } catch (error) {
    failed = true;
    console.error(error && error.stack ? error.stack : error);
  } finally {
    chrome.kill("SIGTERM");
    await sleep(200);
    fs.rmSync(userData, { recursive: true, force: true });
  }

  process.exit(failed ? 1 : 0);
}

main();
