# Goudkompas — werkplan Dukascopy

## Doel

We controleren of de vaste omkeerregel ook op een andere goudprijsbron werkt. Daarna maken we de kosten en beperkingen zichtbaar. De uitkomst is onderzoek naar richting en gesimuleerde prijzen. We plaatsen geen orders.

## Vertrekpunt

- De omkeerregel is gemerged in PR #7.
- Op indicatieve Maelumatii-dagmetingen scoorde de regel 141/257 (54,86%) tegenover 125/257 (48,64%) voor altijd hoger. Dit is een verkennende uitkomst.
- Een andere bron over dezelfde periode toetst brongevoeligheid. Die periode is al bekeken en vormt geen nieuwe tijdsholdout.

## Sprint 3 — lokale data en controle

1. Bouw een lokale CSV-import voor XAU/USD met tijdstempel, bid en ask. Kies een expliciet UTC-formaat, wijs ongeldige prijzen, gekruiste quotes en ongeldige of dubbelzinnige tijden af. Documenteer hoe een Dukascopy-export wordt omgezet en hoe de tijdzone wordt gecontroleerd. Beweer alleen ondersteuning voor formaten die getest zijn.
2. Sorteer deterministisch, rapporteer dubbele timestamps en ontbrekende dagen. Vul geen ontbrekende prijzen aan. Leg de SHA-256 van het invoerbestand vast.
3. Maak per UTC-dag een slot op basis van de laatste geldige quote vóór de daggrens. Leg bid, ask en middenprijs vast. Meld de laatste quotetijd en dagen zonder gegevens. Een daggrens is een onderzoekskeuze en kan afwijken van de eerdere snapshot.
4. Houd echte exports lokaal buiten Git. Voeg een ignore-regel voor local-data toe. Alleen fictieve fixtures in de repo.

## Sprint 4 — vaste omkeerregel

- Na een daling voorspellen we hoger, na een stijging lager. Bij gelijke vorige prijzen geen signaal. Vergelijk met altijd hoger op dezelfde dagen. Gelijke volgende prijzen tellen voor beide niet mee. De laatste rij heeft geen doel.
- Voor de bronvergelijking gebruiken we 2025-12-20 t/m 2026-12-19, zonder weekendaanvulling. Rapporteer aantallen, scores, verschil in procentpunten, datumgaten, bron en bestandshash. Leg verschillen in daggrens en bron uit.
- Geen parameters wijzigen na inzage in resultaten. Rapporteer een echte uitkomst alleen als een controleerbaar bronbestand beschikbaar is. Anders blijft de echte toets open.

## Sprint 5 — kosten als scenario

Maak een afzonderlijke lokale simulatie met bid/ask en expliciete aannames voor commissie en slippage. Gebruik uitsluitend quotes die beschikbaar zijn na het signaal en leg het gekozen instap- en uitstapmoment vast. Rapporteer ontbrekende uitvoerquotes en resultaten vóór en na kosten. Spread niet dubbel aftrekken. Simulatie is geen bewijs van uitvoerbaarheid.

## Sprint 6 — leesbaar rapport

Maak een lokaal te openen rapport met aantallen, scores, datumdekking, beperkingen en waar mogelijk scenario-uitkomsten. Gebruik geen externe scripts of netwerkverzoeken. Houd bestaande demo en evaluatie intact.

## Sprint 7 — vooruit vastleggen

Maak een lokale manier om een voorspelling met tijdstip en regelversie vast te leggen en later te beoordelen zodra de volgende waarneming bekend is. Bewaar eerdere voorspellingen onveranderd en leg wijzigingen controleerbaar vast. Een toekomstige evaluatie blijft open tot nieuwe gegevens beschikbaar zijn. Plan een nog niet bekeken tijdvenster vooraf.

## Bronnen en kosten

- Officiële exportinformatie https://www.dukascopy.com/swiss/english/marketwatch/historical/
- Officiële documentatie https://wiki.dukascopy.com/en/development/data-export/
- De exportwidget kan onbeschikbaar zijn. De AWS-route in de documentatie gebruikt Requester Pays en kan kosten veroorzaken. Start die route niet zonder passende toegang en een kostenbesluit.
- Controleer de toepasselijke gebruiksrechten vóór opslag, automatisering of verspreiding. Publiceer geen ruwe koersdata in Git.

## Oplevering

- Node.js 20+, geen nieuwe externe diensten of pakketten nodig voor de lokale kern.
- Tests met fictieve data voor tijdzones, ongeldige en gekruiste quotes, volgorde, dubbele tijden, gaten, gelijke prijzen, geen toekomstlekken, dezelfde benchmarkdagen, kosten en determinisme waar van toepassing.
- Beschrijf commando's en beperkingen in README. Voer tests uit en meld duidelijk welke echte datatoetsen wel of niet zijn gedraaid.
- Eén PR naar main. Laat de exacte head door Claude reviewen. Bij een blokkade maximaal één gerichte correctie en herreview. De eigenaar beslist over merge. Geen deploy, broker, orders of wijzigingen aan QuantMetrics of Agentensemble.
