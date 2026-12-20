# Omkeerprotocol — vaste kortetermijnomkeer

Dit protocol is vooraf vastgelegd voor [issue #6](https://github.com/roelofgootjesgit/goldbump/issues/6). Parameters worden niet aangepast na het zien van uitkomsten. De hypothese is niet getraind. De uitkomst is een beschrijvende vergelijking van richting, geen bewezen economisch voordeel.

De vijfwaarnemingenregel van v0.2 blijft ongewijzigd. Die regel verloor in de verkennende toets van [issue #5](https://github.com/roelofgootjesgit/goldbump/issues/5). Deze opdracht toetst één nieuwe, eenvoudige hypothese: een daling sinds de vorige waarneming wordt gevolgd door een stijging, en omgekeerd.

## Hypothese

Op datum `i`, met vorige geselecteerde waarneming `i-1`:

- prijs[`i`] **strikt lager** dan prijs[`i-1`] → voorspelling **Hoger**
- prijs[`i`] **strikt hoger** dan prijs[`i-1`] → voorspelling **Lager**
- gelijke vorige prijs → **geen signaal**

Het doel is de eerstvolgende beschikbare geselecteerde datum `i+1`. Bij een gelijk volgend niveau tellen beide methoden niet mee. Altijd hoger voorspelt op dezelfde beoordeelbare dagen altijd Hoger.

Er is geen 70/30-split in deze toets. De eerdere reeks 2005–2024 dient niet als nieuwe onafhankelijke toets.

## Bron

- Pagina: [Gold price history dataset (JSON)](https://www.maelumatii.com/en/gold-history-data/)
- Bestand: [gold-history.json](https://www.maelumatii.com/assets/gold-history.json)
- Aanbieder: Maelumatii
- Licentie volgens de aanbieder: CC BY 4.0. Vermeld de bron, een link en dat de reeks is omgezet.
- Onderliggende exchange-api: CC0, volgens de aanbieder.
- Voorgestelde bronregel: `Data: Maelumatii (maelumatii.com), CC BY 4.0. Omgezet van usdGram naar USD per troy ounce; venster en weekdagen geselecteerd.`

Dit zijn indicatieve dagelijkse snapshots van ruw goud in USD per gram, geen verhandelbare XAU/USD-slotkoersen. De reeks is geen settlementkoers, geen uitvoerbare marktprijs en geen bewijs voor uitvoering.

Ruwe brondata horen niet in deze repository. GitHub bevat alleen fictieve fixtures.

## Vast venster en selectie

- Snapshotdatums `2025-12-20` tot en met `2026-12-19`.
- Uitsluitend maandag tot en met vrijdag, op de snapshotdatum `day`.
- Geen aanvulling van ontbrekende dagen. Datumgaten blijven staan. De volgende rij is de eerstvolgende beschikbare geselecteerde datum.
- Gebruik velden `day` en `usdGram`.
- Zet om naar USD per troy ounce met `close = usdGram * 31.1034768`.
- Schrijf lokaal UTF-8 `date,close`. Bewaar het omgezette bestand niet in Git.

De CLI filtert het venster en de weekdagen niet opnieuw. De lokale omzetting moet die selectie al hebben toegepast.

## Omzetting, lokaal en na codecontrole

De echte snapshottoets gebeurt lokaal na de codecontrole, zonder heroptimalisatie. Deze bouwstap voert die toets niet uit en downloadt de bron niet.

1. Haal het JSON-bestand lokaal op. Zet het niet in de repository.
2. Lees `rows`, of de rijenlijst in het bestand. Gebruik per rij `day` en `usdGram`.
3. Houd rijen waarvan `day` in het venster valt en een weekdag is.
4. Weiger ontbrekende, niet-eindige of niet-positieve `usdGram`, en dubbele datums.
5. Bereken `close = usdGram * 31.1034768` zonder extra afronding in de selectie.
6. Schrijf `date,close` met `date = day`, oplopend, punt als decimaalteken.
7. Bereken SHA-256 van de bronbytes en van de CSV-bytes.
8. Voer één keer uit: `node scripts/evaluate-reversal.js <lokaal-csv-bestand>`.
9. Rapporteer aantallen, uitsluitingen, treffers, scores, verschil in procentpunten en hashes. Publiceer geen ruwe koersrijen.

## Invoer van de CLI

- UTF-8 CSV met kop `date,close`, dezelfde parser als de browserdemo (`js/parser.js`).
- Geldige rijen worden oplopend op datum gesorteerd.
- De SHA-256 in het rapport is die van de oorspronkelijke bestandsbytes.
- Het rapport bevat geen bestandspad en geen ruwe koersrijen.
- De CLI roept geen externe diensten aan.

## Evaluatie

- De eerste waarneming heeft geen vorige prijs en krijgt geen signaal.
- Gelijke vorige prijs: geen signaal. Die dag telt voor geen van beide methoden.
- Het laatste signaal heeft geen doel en telt niet mee in de score.
- Een gelijk volgend niveau telt voor geen van beide methoden mee.
- Vergelijk omkeer en altijd hoger op identieke dagen.
- Score is treffers gedeeld door beoordeelde dagen. Bij nul beoordeelbare dagen zijn scores en verschil `null`.
- Rapporteer aantallen, uitsluitingen, treffers, scores en verschil in procentpunten.
- Waarschuw bij minder dan 30 beoordeelde dagen.

## Uitvoer

`node scripts/evaluate-reversal.js <csv-bestand>` leest uitsluitend lokaal en schrijft JSON naar stdout. Ongeldige invoer gaat naar stderr met een niet-nul exitcode. Fouten van de parser noemen het regelnummer waar mogelijk.

Hetzelfde bestand levert dezelfde JSON.

## Beperkingen

- Eén verkennende toets. Een positief resultaat vereist een nieuwe onafhankelijke bevestiging.
- Geen rendement, handelsorders, broker, kosten- of winstclaims.
- Indicatieve snapshots zijn geen verhandelbare XAU/USD-slotkoersen en geen bewijs voor uitvoering.
- Snapshotdatum, tijdstip en methode zijn die van de aanbieder, niet een vastgestelde exchange-close.
- Twee kolommen bewijzen niet dat een bestand de bedoelde reeks is.
- Ontbrekende dagen worden niet aangevuld; gaten veranderen welke waarneming “vorige” of “volgende” is.
- De vergelijking meet richting, geen uitvoerbaarheid.
- v0.2, QuantMetrics en Agentensemble blijven ongewijzigd.
- Geen externe dienst in de CLI, geen sleutels, geen merge of deploy vanuit deze opdracht.
