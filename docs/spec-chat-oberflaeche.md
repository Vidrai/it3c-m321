# Spezifikation Chat-Oberfläche (Abgabe 3)

> **Hinweis:** Die Nummern S1–S7 sind aus den Prüffragen zu Abgabe 3 abgeleitet.
> Vor der Abgabe mit dem Auftrag des Lehrers abgleichen.

## Ziel

Zwei Personen öffnen `http://localhost:8080` in zwei Browserfenstern, wählen einen Namen
und einen Raum und schreiben sich. Eine Nachricht aus Fenster 1 erscheint in Fenster 2,
ohne dass jemand die Seite neu lädt.

## Bausteine

| Baustein | Was | Warum |
|---|---|---|
| `web-ui/` | `index.html`, `app.js`, `style.css`. Reines HTML und JavaScript, kein Build-Schritt | Jede Zeile ist ohne Werkzeug lesbar und erklärbar |
| `gateway/` | nginx. Liefert die Dateien aus `web-ui/` aus und leitet `/api/…` an den chat-service weiter | Der einzige Container mit einem Port nach aussen (`8080`) |
| `chat-service/` | Bleibt, wie er ist: `POST /messages` und `GET /stream?roomId=…` | Die Schnittstelle aus Abgabe 2 reicht |

Login mit Keycloak gehört **nicht** zu dieser Abgabe. Den Namen tippt man beim Start ein.
Die Absender-ID erzeugt der Browser einmal zufällig (`crypto.randomUUID()`) und merkt sie
sich im `localStorage`.

## Vertrag zwischen Browser und Gateway

| Browser ruft auf | Gateway leitet weiter an | Antwort |
|---|---|---|
| `GET /` | Datei `web-ui/index.html` | die Seite |
| `POST /api/messages` | `POST http://chat-service:8080/messages` | `202` mit `{ id, sentAt }`, `400` bei leerem Text, `503` wenn der Broker weg ist |
| `GET /api/stream?roomId=…` | `GET http://chat-service:8080/stream?roomId=…` | `text/event-stream`, jede Nachricht als `id:` und `data:` |

Der Gateway schneidet das `/api` vorne ab. Der chat-service merkt also nicht, dass ein Proxy
davor steht.

## Räume

Es gibt zwei feste Räume, dieselben wie in den Szenarien von Abgabe 2:

| Name | roomId |
|---|---|
| Raum A | `3f2b1c4e-0000-0000-0000-00000000000a` |
| Raum B | `3f2b1c4e-0000-0000-0000-00000000000b` |

## Verhalten (je Szenario)

### S1 — Ein Ursprung, kein CORS

Seite und Schnittstelle kommen vom selben Ursprung: `http://localhost:8080`. Der Browser
ruft nur `/api/…` auf, also eine Adresse auf demselben Server. CORS ist eine Regel für
Aufrufe an einen **anderen** Ursprung. Darum braucht es kein CORS, weder im Gateway noch im
chat-service.

### S2 — Nur der Gateway ist offen

In `docker-compose.yml` hat nur der `gateway` einen `ports:`-Eintrag (`8080:8080`). Alle
anderen Container sind nur im Netz `chat-net` erreichbar.

### S3 — Live im zweiten Fenster

Fenster 1 schickt die Nachricht mit `POST /api/messages`. Der chat-service legt sie auf
`chat.delivery`. Die Instanz schickt sie in den Stream. Fenster 2 hängt mit einer
`EventSource` am Stream, bekommt das Ereignis und hängt die Nachricht unten an die Liste an.

Auch das eigene Fenster zeigt die Nachricht erst, wenn sie aus dem Stream zurückkommt. So
sehen beide Fenster dieselbe Reihenfolge.

### S4 — Raumwechsel

Beim Wechsel schliesst die Seite zuerst den alten Stream (`eventSource.close()`). Dann leert
sie die Liste und öffnet einen neuen Stream für den neuen Raum. Es ist also nie mehr als ein
Stream offen. Nachrichten aus dem alten Raum erscheinen nicht mehr.

### S5 — Neuverbindung ohne Doppelte

Reisst der Stream ab, zum Beispiel weil der chat-service neu startet, verbindet die
`EventSource` sich **selbst** neu. Dabei schickt sie die `id:` der letzten Nachricht als
Header `Last-Event-ID` mit. Der chat-service schickt dann das Verpasste nach (S7 aus
Abgabe 2).

Kennt der chat-service die ID nicht mehr, schickt er alles, was er im Speicher hat. Darin
können Nachrichten sein, die schon in der Liste stehen. Darum merkt sich die Seite die IDs
aller angezeigten Nachrichten in einem `Set` und zeigt eine ID nur einmal an.

Oben zeigt die Seite den Zustand der Verbindung: «verbunden» oder «getrennt, verbinde neu …».

**Gateway:** nginx puffert Antworten normalerweise und schliesst eine Verbindung, über die
60 Sekunden nichts kommt. Beides würde den Stream kaputt machen: Nachrichten blieben im
Puffer hängen, und ein ruhiger Raum würde jede Minute getrennt. Darum gilt für `/api/stream`:
`proxy_buffering off` und `proxy_read_timeout 1h`.

### S6 — Fremder Text ist Text

Die Seite setzt Name und Text einer Nachricht mit `textContent` in die Seite, nie mit
`innerHTML`. Schickt jemand `<img src=x onerror=alert(1)>`, steht genau dieser Text im Chat,
und es läuft kein Code.

### S7 — Senden schlägt fehl

Das Eingabefeld wird erst geleert, wenn der chat-service mit `202` geantwortet hat. Bei jedem
anderen Status oder wenn der Server nicht erreichbar ist, bleibt der Text im Feld, und unter
dem Feld steht eine Fehlermeldung. Man kann einfach nochmals auf «Senden» drücken.

## Abnahmekriterien

| Szenario | Vorgehen | Erwartung |
|---|---|---|
| S1 | Browser-Entwicklertools, Reiter Netzwerk, eine Nachricht senden | Alle Aufrufe gehen an `localhost:8080`. Kein `OPTIONS`-Aufruf, keine CORS-Meldung in der Konsole |
| S2 | `docker compose up -d --build`, dann `docker compose ps` | Nur beim `gateway` steht ein `->` (`0.0.0.0:8080->8080/tcp`) |
| S3 | Zwei Fenster, beide in Raum A, in Fenster 1 senden | Die Nachricht erscheint in beiden Fenstern innerhalb einer Sekunde, mit Name und Uhrzeit |
| S4 | Fenster 1 wechselt zu Raum B, Fenster 2 sendet in Raum A | Fenster 1 zeigt nichts davon. Im Reiter Netzwerk ist der alte Stream beendet |
| S5 | Beide Fenster in Raum A, `docker compose restart chat-service`, danach senden | Die Anzeige wechselt auf «getrennt» und zurück auf «verbunden». Neue Nachrichten kommen an, keine erscheint doppelt |
| S5 (Proxy) | Ein Fenster offen lassen, 2 Minuten nichts schreiben, dann senden | Die Nachricht kommt sofort an |
| S6 | `<img src=x onerror=alert(1)>` senden | Der Text steht wörtlich im Chat, kein Fenster geht auf |
| S7 | `docker compose stop rabbitmq`, Nachricht senden | Fehlermeldung erscheint, der Text bleibt im Feld. Nach `docker compose start rabbitmq` geht derselbe Text mit einem Klick raus |
