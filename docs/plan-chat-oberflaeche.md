# Umsetzungsplan Chat-Oberfläche

Grundlage: [`spec-chat-oberflaeche.md`](spec-chat-oberflaeche.md)

## Schritt 1: Gateway und leere Seite

**Ziel:** nginx-Container `gateway` liefert `web-ui/index.html` auf `localhost:8080` aus und leitet `/api/…` an den chat-service weiter. Einziger offener Port.

**Warum an dieser Stelle:** Ohne Gateway erreicht der Browser nichts. Alles andere baut darauf auf.

**Auftrag an die KI:** Erstelle `gateway/Dockerfile` und `gateway/nginx.conf`. `/` liefert die Dateien aus `web-ui/`, `/api/` geht ohne das Präfix an `chat-service:8080`. Für `/api/stream` kein Puffer und ein langer Timeout. Trage den `gateway` mit `8080:8080` in `docker-compose.yml` ein.

**Test:** S2. `curl http://localhost:8080/` liefert die Seite, `curl -N "http://localhost:8080/api/stream?roomId=…"` hält die Verbindung offen.

**Geprüft und korrigiert:** `docker compose ps`: nur der `gateway` hat einen Port nach aussen. `POST /api/messages` gibt `202`, die Nachricht kommt im Stream über den Gateway an, auch nach einem Neustart des chat-service (dafür der `resolver`). Nachgefragt: Puffer verwechselt (mit Puffer bleiben Nachrichten hängen, `off` schaltet ihn aus); CORS (gleicher Ursprung, darum keins) und `rewrite` (schneidet `/api` ab, sonst 404) erklärt.

## Schritt 2: Name, Raum und Senden

**Ziel:** Name eingeben, Raum wählen, Nachricht mit `POST /api/messages` schicken. Bei einem Fehler bleibt der Text im Feld.

**Warum an dieser Stelle:** Senden lässt sich mit `curl` am Stream prüfen, bevor die Seite selbst etwas anzeigt.

**Auftrag an die KI:** Baue in `index.html` ein Namensfeld, eine Raumauswahl und ein Formular zum Senden. In `app.js` schickt das Formular die Nachricht, leert das Feld nur bei `202` und zeigt sonst eine Fehlermeldung.

**Test:** S7, und eine gesendete Nachricht erscheint im `curl`-Stream.

**Geprüft und korrigiert:** Im Browser getestet (Edge, playwright-core): ohne Name Meldung, mit `202` wird das Feld leer, mit gestopptem RabbitMQ bleibt der Text. Fehler gefunden: Ohne Broker kommt die `503` erst nach rund 22 Sekunden, bis dahin zeigte die Seite nichts. Korrigiert mit `setSending()`, der Knopf ist gesperrt und zeigt «Sendet …». Nachgefragt: `preventDefault` (sonst lädt die Seite neu), `if (accepted)` hält den Text, `id` und Zeit vergibt der Server — alles richtig.

## Schritt 3: Stream anzeigen

**Ziel:** `EventSource` auf den Raum, jede Nachricht mit `textContent` unten anhängen, doppelte IDs überspringen, Verbindungsanzeige.

**Warum an dieser Stelle:** Braucht das Senden aus Schritt 2, damit man etwas sieht.

**Auftrag an die KI:** Öffne eine `EventSource` auf `/api/stream?roomId=…`. Zeige jede Nachricht mit Name, Uhrzeit und Text an, nur mit `textContent`. Merke dir die IDs in einem `Set`. Zeige «verbunden» oder «getrennt» an.

**Test:** S3, S5, S6.

**Geprüft und korrigiert:** Beim Bauen gefunden: Startet der chat-service neu, gibt nginx `502`, und die `EventSource` gibt dann endgültig auf. Die Seite öffnet darum selbst eine neue. Eine neue `EventSource` kann keinen `Last-Event-ID`-Header setzen, darum nimmt der chat-service die ID jetzt auch als `?lastEventId=…` an (Header gewinnt, 4 neue Tests). Zwei Fenster im Browser: S3 nach 233 ms, S6 kein `img`, S5 getrennt → verbunden ohne Doppelte (im Gateway-Log: `502`, dann `200` mit `lastEventId`), nach 130 s Ruhe noch verbunden. Nachgefragt: Doppelte, `textContent` und `CLOSED` richtig; ergänzt: doppelt nur, wenn die ID unbekannt ist; der Code liefe beim Empfänger.

## Schritt 4: Raumwechsel

**Ziel:** Beim Wechsel alten Stream schliessen, Liste leeren, neuen Stream öffnen.

**Warum an dieser Stelle:** Braucht den Stream aus Schritt 3.

**Auftrag an die KI:** Beim Ändern der Raumauswahl `close()` auf der alten `EventSource`, Liste und ID-`Set` leeren, neue `EventSource` öffnen.

**Test:** S4.

**Geprüft und korrigiert:** Beim Bauen gefunden: Eine wartende Neuverbindung (`setTimeout`) aus dem alten Raum hätte nach dem Wechsel einen zweiten Stream geöffnet. Korrigiert mit `reconnectTimer` und `clearTimeout` in `closeStream()`. Im Browser: Anna in B sieht nichts aus A; Wechsel bei gestopptem chat-service öffnet nur Streams für den neuen Raum. Offen: Beim Betreten eines Raums gibt es keinen Verlauf. Nachgefragt: alle drei richtig; ergänzt: eine fremde ID liefert alle gemerkten Nachrichten von Raum B.

## Schritt 5: Doku

**Ziel:** README-Tabelle «Stand» und Kommentar oben in `docker-compose.yml` nachführen.

**Warum an dieser Stelle:** Erst wenn alles läuft.

**Auftrag an die KI:** Ergänze die README um `gateway` und `web-ui` und wie man die Oberfläche öffnet.

**Test:** S1 bis S7 von Hand nach der Tabelle in der Spec.

**Geprüft und korrigiert:** README: Tabelle «Stand», Anleitung zur Oberfläche, Links auf Spec und Plan. S1 bis S7 in den Schritten 1–4 im Browser geprüft. Gefunden: `scripts/szenarien.sh` (Abgabe 2) prüft in S2, dass kein Port offen ist, und schlägt jetzt fehl; bewusst nicht geändert, weil es zu Abgabe 2 gehört. Nachgefragt: linke Zahl in `ports:` ist der Port am eigenen Rechner; zwei normale Tabs teilen sich die Absender-ID im `localStorage` — beides richtig.
