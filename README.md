# Goudkompas v0.2

Zelfstandige, lokale browserdemo die uit een CSV met dagelijkse slotkoersen de richting van de **volgende waargenomen handelsdag** schat. Daarnaast kan dezelfde vaste regel lokaal worden geëvalueerd met een CLI die een JSON-rapport schrijft.

De pagina en de CLI vergelijken de regel historisch met **altijd hoger** op dezelfde beoordeelbare dagen. Dit is een experimentele rekenregel zonder bewezen voorspellende waarde. De meegeleverde demo is **fictief** en geen marktresultaat.

## Browserdemo starten

Er is geen server, buildstap of installatie nodig.

1. Open `index.html` rechtstreeks in de browser (`file://`).
2. Klik op **Fictieve demo laden**, of kies zelf een lokaal CSV-bestand.

De pagina doet geen netwerkverzoeken.

## Historische evaluatie

Node.js 20 of hoger, zonder extra pakketten:

```bash
node scripts/evaluate.js data/demo-fictief.csv
```

De CLI leest uitsluitend het opgegeven lokale bestand en schrijft JSON naar stdout. Ongeldige invoer gaat naar stderr met een niet-nul exitcode. Bij minder dan negen geldige rijen meldt de CLI dat er onvoldoende rijen zijn voor de vaste tweedeling.

Hetzelfde bestand levert dezelfde JSON. De SHA-256 is die van de oorspronkelijke bestandsbytes. Omgekeerde rijvolgorde geeft dezelfde scores en datums; de hash kan verschillen.

Zie [docs/EVALUATION_PROTOCOL.md](docs/EVALUATION_PROTOCOL.md) voor de vooraf vastgelegde regel en split.

## Omkeerhypothese

Na de verkennende toets van de vijfwaarnemingenregel toetst een aparte CLI één vaste kortetermijnomkeer: na een daling **Hoger**, na een stijging **Lager**. Bij een gelijke vorige prijs is er geen signaal. v0.2 blijft ongewijzigd.

```bash
node scripts/evaluate-reversal.js data/omkeer-fictief.csv
```

De CLI hergebruikt dezelfde parser, leest uitsluitend het lokale `date,close`-bestand en schrijft JSON naar stdout. Ongeldige invoer gaat naar stderr met een niet-nul exitcode. De meegeleverde omkeerreeks is **fictief**.

Het vooraf vastgelegde snapshotvenster is 2025-12-20 tot en met 2026-12-19, alleen maandag tot en met vrijdag. De lokale omzetting gebruikt `day` en `usdGram`, vermenigvuldigt met 31.1034768 en vult ontbrekende dagen niet aan. De CLI filtert dat venster niet opnieuw. Bron, omzetting en beperkingen staan in [docs/REVERSAL_PROTOCOL.md](docs/REVERSAL_PROTOCOL.md).

Bron: [Maelumatii gold history](https://www.maelumatii.com/en/gold-history-data/), [JSON](https://www.maelumatii.com/assets/gold-history.json), CC BY 4.0 volgens de aanbieder; onderliggende exchange-api CC0. Het zijn indicatieve snapshots, geen verhandelbare XAU/USD-slotkoersen. Ruwe brondata horen niet in deze repository. De echte snapshottoets gebeurt lokaal na de codecontrole.

| Veld | Betekenis |
| --- | --- |
| `rowCount` / `signalCount` | Waarnemingen en signalen |
| `excludedNoPreviousCount` | Eerste rij zonder vorige prijs |
| `excludedEqualPreviousCount` | Gelijke vorige prijs, geen signaal |
| `comparisonCount` | Signalen met een volgende datum |
| `excludedEqualNextCount` | Gelijk volgend niveau, beide methoden uitgesloten |
| `evaluatedCount` | Beoordeelde dagen |
| `reversalHits` / `alwaysHigherHits` | Treffers op dezelfde dagen |
| `reversalScore` / `alwaysHigherScore` | Trefferfractie, of `null` |
| `differencePp` | Verschil in procentpunten, of `null` |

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

Afronden gebeurt alleen in de weergave. Het laatste signaal krijgt geen historische score, omdat de volgende waarneming ontbreekt. Een gelijk volgend slot telt voor geen van beide methoden mee. Bij nul beoordeelde dagen zijn scores `null` en toont de pagina geen percentage. Bij minder dan 30 beoordeelde dagen verschijnt **Kleine steekproef** in de browser; het JSON-rapport zet per deel `smallSampleWarning` en `warning`. Er is geen kanspercentage voor het nieuwe signaal.

De evaluatie splitst met `splitIndex = floor(0.70 * aantalRijen)` en wijst elke vergelijking toe op de doeldatum. Parameters worden niet op de holdout afgestemd.

## JSON-velden

| Veld | Betekenis |
| --- | --- |
| `schemaVersion` | Versie van het rapportschema |
| `inputSha256` | SHA-256 van de oorspronkelijke bestandsbytes |
| `disclaimer` | Beperking: beschrijvende vergelijking, geen winstbewijs |
| `rule` | Vaste vijfwaarnemingenregel, venster, doel en benchmark |
| `split` | Vaste 70/30-split, `splitIndex`, rij-aantal, datums en holdout-start |
| `parts.first` / `parts.holdout` | Uitkomst per deel |
| `dateRange` | Eerste en laatste signaal- en doeldatum van dat deel |
| `comparisonCount` | Vergelijkingen met een volgende rij |
| `excludedEqualCount` | Uitgesloten gelijke volgende slotkoersen |
| `evaluatedCount` | Beoordeelde dagen |
| `goudkompasHits` / `alwaysHigherHits` | Treffers op dezelfde dagen |
| `goudkompasScore` / `alwaysHigherScore` | Trefferfractie, of `null` |
| `differencePp` | Verschil in procentpunten, of `null` |
| `smallSampleWarning` / `warning` | Waarschuwing bij minder dan 30 beoordeelde dagen |

Het rapport bevat geen bestandspad en geen ruwe koersrijen.

## Tests

```bash
node --test tests/*.test.js
node tests/browser-check.js
node scripts/evaluate.js data/demo-fictief.csv
node scripts/evaluate-reversal.js data/omkeer-fictief.csv
```

De Node-tests dekken de parser, de browserberekening, de vaste evaluatie-uitkomst, de omkeerhypothese, omgekeerde rijvolgorde, gewijzigde latere rijen, acht en negen rijen, gelijke vorige en volgende prijzen, nul beoordeelbare dagen, fouten met regelnummer en determinisme. `browser-check.js` opent `index.html` via `file://` in headless Chrome, laadt de demo, een geldig CSV-bestand en daarna een ongeldig bestand.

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
- De holdout is een beschrijvende latere periode, geen onafhankelijk winstbewijs.
- Deze versie gebruikt fictieve fixtures. Een echte markttest vraagt een vooraf gekozen historische reeks met bron, tijdzone, dagdefinitie en gebruiksrechten.
- De omkeerhypothese is één verkennende richtingstoets. Indicatieve snapshots zijn geen uitvoerbewijs. Een positief resultaat vraagt een nieuwe onafhankelijke bevestiging.

## Project

Sprint 1: [issue #1](https://github.com/roelofgootjesgit/goldbump/issues/1), [docs/SPRINT_PLAN.md](docs/SPRINT_PLAN.md).  
Sprint 2: [issue #3](https://github.com/roelofgootjesgit/goldbump/issues/3), [docs/SPRINT_2.md](docs/SPRINT_2.md), [docs/EVALUATION_PROTOCOL.md](docs/EVALUATION_PROTOCOL.md).  
Omkeerhypothese: [issue #6](https://github.com/roelofgootjesgit/goldbump/issues/6), [docs/REVERSAL_PROTOCOL.md](docs/REVERSAL_PROTOCOL.md).
