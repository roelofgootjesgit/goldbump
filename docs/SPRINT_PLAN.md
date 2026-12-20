# Sprintplan — Sprint 1 · Goudkompas v0.1

## Doel en resultaat

Een kleine, lokaal werkende demo waarmee een gebruiker een CSV met dagelijkse goudslotkoersen opent en kan zien wat de eenvoudige richtingsregel voor de volgende waargenomen dag aangeeft. De gebruiker ziet ook hoe die regel historisch scoorde tegenover altijd hoger. Dit is een demonstratie van een rekenregel zonder bewezen voorspellende waarde. De fictieve demo toont geen echte marktprestatie.

De sprint is klaar wanneer één PR een werkende pagina, tests, documentatie en dit sprintplan bevat. De eigenaar beslist over merge.

## Gebruikersverhaal

Als gebruiker wil ik de fictieve demo direct kunnen openen of zelf een CSV kiezen, zodat ik de richting, de reden en de historische vergelijking kan bekijken. Bij een onjuist bestand wil ik meteen weten wat ik moet herstellen en geen oude uitslag voor het nieuwe bestand aanzien.

## Afbakening

- Binnen de sprint: statische HTML, CSS en JavaScript, lokaal openen via `index.html`, een herbruikbare parser, deterministische berekening, historische vergelijking, fictieve demo en Nederlandstalige uitleg.
- Buiten de sprint: live koersen, externe API's, betaalde data, ML, koersdoelen, kanspercentages voor een nieuw signaal, trading, brokers, orders, accounts en deployment.
- Rekenlogica blijft los van de weergave. Geen netwerkverbinding, server, buildstap of externe runtime-afhankelijkheden. Geautomatiseerde tests gebruiken de ingebouwde Node-testrunner.
- De kolommen `date,close` zijn geen bewijs dat een bestand werkelijk XAU/USD bevat.

## Werkpakketten

1. **S1-01 · Fundament en invoer.** Zelfstandige parser voor kop, UTF-8/BOM, witruimte, lege regels, kalenderdatums, dubbele datums en eindige positieve koersen. Sorteren oplopend, datumgaten behouden, fouten met oorspronkelijk regelnummer.
2. **S1-02 · Richting en vergelijking.** Vijfdaags gemiddelde vanaf vijf waarnemingen. Alleen strikt erboven geeft Hoger. Historische beoordeling uitsluitend tegen de volgende waargenomen rij. Altijd hoger op dezelfde beoordeelbare dagen. Gelijke volgende slotkoersen overslaan. Laatste signaal telt niet mee.
3. **S1-03 · Browserpagina.** Demoknop, lokale bestandskiezer, resultaatvelden, Kleine steekproef, foutmelding en verbergen van oude resultaten.
4. **S1-04 · Tests en uitleg.** Parser-, reken- en toekomstlektests, browsertest, README en dit sprintplan.
5. **S1-05 · Review en oplevering.** Eén PR naar main met testresultaten en head-SHA. Geen automatische merge of deploy.

## Verwachte uitkomsten

De vaste fictieve reeks levert vijf vergelijkingen, één gelijk volgend slot en vier beoordeelde dagen. Goudkompas scoort 1/4 (25%), altijd hoger 2/4 (50%), verschil −25 procentpunt. Laatste slot 102, vijfdaags gemiddelde 101,60, richting Hoger.

## Testmatrix

- Vaste demo en omgekeerde rijvolgorde; BOM, witruimte, lege regels en datumgaten.
- Ongeldige kop, onmogelijke datum, dubbele datum, ontbrekende waarde, niet-eindige, nul en negatieve koers.
- Vier rijen, vijf rijen, slot gelijk aan het gemiddelde, gelijk volgend slot, nul beoordeelbare dagen.
- Toekomstlektest: latere rijen wijzigen, eerder signaal blijft gelijk.
- Browser: demo, geldig bestand, daarna ongeldig bestand; oude uitslag verdwijnt; `file://` zonder externe verzoeken.

## Risico's

De vijfdaagse regel kan slechter scoren dan de benchmark. Een korte steekproef zegt weinig over latere prestaties. De demo test richting, geen rendement of uitvoerbaarheid. Twee kolommen herkennen geen gemengde instrumenten.

## Na de sprint

Beslis pas na de review over merge. Een grotere historische dataset valt buiten deze opdracht.
