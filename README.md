# Goudkompas v0.1

Zelfstandige, lokale browserdemo die uit een CSV met dagelijkse slotkoersen de richting van de **volgende waargenomen handelsdag** schat. De pagina vergelijkt die eenvoudige regel historisch met **altijd hoger** op dezelfde beoordeelbare dagen.

Dit is een experimentele rekenregel zonder bewezen voorspellende waarde. De meegeleverde demo is **fictief** en geen marktresultaat.

## Starten

Er is geen server, buildstap of installatie nodig.

1. Open `index.html` rechtstreeks in de browser (`file://`).
2. Klik op **Fictieve demo laden**, of kies zelf een lokaal CSV-bestand.

De pagina doet geen netwerkverzoeken.

## CSV-formaat

UTF-8 met kop:

```csv
date,close
2026-11-02,100
2026-11-03,101.50
```

- Datums: echte kalenderdatums als `JJJJ-MM-DD`.
- Koersen: eindig en strikt positief, met decimale punt.
- BOM, spaties rond velden en lege regels zijn toegestaan.
- Dubbele datums zijn ongeldig.
- Rijen worden oplopend op datum gezet. Datumgaten blijven staan.
- Ga uit van één consistente XAU/USD-reeks in USD per troy ounce. De twee kolommen bewijzen die identiteit niet.

Voorbeeldbestanden staan in `data/`.

## Rekenregel

Vanaf de vijfde waarneming is het vijfdaags gemiddelde het gemiddelde van het huidige slot en de vier voorgaande slotkoersen.

- Slot **strikt boven** het gemiddelde → **Hoger**
- Anders → **Lager**

Afronden gebeurt alleen in de weergave. Het laatste signaal krijgt geen historische score, omdat de volgende waarneming ontbreekt. Een gelijk volgend slot telt voor geen van beide methoden mee. Bij nul beoordeelde dagen toont de pagina geen percentage. Bij minder dan 30 beoordeelde dagen verschijnt **Kleine steekproef**. Er is geen kanspercentage voor het nieuwe signaal.

## Tests

Node.js 20 of hoger, zonder extra pakketten:

```bash
node --test tests/*.test.js
node tests/browser-check.js
```

De Node-tests dekken de parser, de vaste demo, omgekeerde rijvolgorde, randgevallen en een toekomstlektest. `browser-check.js` opent `index.html` via `file://` in headless Chrome, laadt de demo, een geldig CSV-bestand en daarna een ongeldig bestand.

Handmatige browsercontrole:

1. Open `index.html`.
2. Laad de fictieve demo en controleer slot 102, gemiddelde 101,60, richting Hoger, score 1/4 tegenover 2/4.
3. Kies `data/geldig-upload.csv` (omgekeerde demorijen) en controleer dezelfde uitkomst.
4. Kies daarna `data/ongeldig.csv`. Er moet een fout met regelnummer verschijnen en het vorige resultaat moet verdwijnen.

## Beperkingen

- Geen live koers, koersdoel, kans, broker of order.
- Twee kolommen herkennen geen verkeerd instrument, ontbrekende handelsdagen of datakwaliteitsfouten.
- Een korte steekproef zegt weinig over latere dagen.
- De vergelijking meet richting, geen rendement of uitvoerbaarheid.

## Project

Bouwopdracht: [issue #1](https://github.com/roelofgootjesgit/goldbump/issues/1). Sprintplan: [docs/SPRINT_PLAN.md](docs/SPRINT_PLAN.md).
