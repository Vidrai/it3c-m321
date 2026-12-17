# M321 — Chat-App (Klasse IT3c)

Lernprojekt zum Modul **M321 Verteilte Systeme / Microservices**. Wir bauen gemeinsam eine
Chat-Anwendung aus mehreren Services, die über eine Message Queue miteinander reden und mit
docker-compose gestartet werden.

## Für Lernende: so startest du

1. Dieses Repository **forken** (Button «Fork» oben rechts).
2. Deinen Fork klonen:
   ```bash
   git clone https://github.com/<dein-benutzername>/it3c-m321.git
   cd it3c-m321
   ```
3. Voraussetzungen installieren: **Java 21**, **Maven**, **Docker Desktop**, **Git**.
4. Lokale Umgebungsdatei anlegen und die Werte anpassen:
   ```bash
   cp .env.example .env
   ```
5. Die Planung lesen (siehe unten) — erst verstehen, dann programmieren.

Alle Aufgaben werden in **deinem Fork** gelöst. Das Original-Repository bleibt die Referenz.

## Bauen, testen, starten

```bash
mvn clean test                   # alle Tests beider Dienste, RabbitMQ und PostgreSQL per Testcontainers
docker compose up -d --build     # RabbitMQ, chat-service, PostgreSQL, batch-writer und gateway im Netz chat-net
bash scripts/szenarien.sh        # Szenarien S2 bis S8 der Bewertung gegen den laufenden Stack
```

**Chat-Oberfläche:** <http://localhost:8080> im Browser öffnen, Namen eintippen, Raum wählen. Für
einen Test mit zwei Personen ein zweites Fenster im privaten Modus öffnen (sonst teilen sich beide
dieselbe Absender-ID).

Der einzige offene Port des Gesamtsystems ist `8080` am `gateway`. Alle anderen Dienste erreichst
du nur von innen, aus dem Netz `chat-net`:

```bash
docker run --rm --network chat-net curlimages/curl -s -X POST http://chat-service:8080/messages \
  -H "Content-Type: application/json" \
  -d '{"roomId":"3f2b1c4e-0000-0000-0000-000000000001","senderId":"anna","senderName":"Anna","content":"Hallo"}'

docker compose exec postgres psql -U chat -d chat -c "SELECT sender_name, content, sent_at FROM message"
```

Live mitlesen, was in einem Raum geschrieben wird (in einem zweiten Fenster, Strg+C beendet):

```bash
docker run --rm --network chat-net curlimages/curl -N \
  "http://chat-service:8080/stream?roomId=3f2b1c4e-0000-0000-0000-000000000001"
```

## Was gebaut wird

| Baustein | Technologie | Aufgabe | Stand |
|---|---|---|---|
| chat-service | Spring Boot 3, Java 21 | Nimmt Nachrichten per `POST /messages` an, legt sie auf Queue und Fanout-Exchange. Stellt sie live per `GET /stream?roomId=…` (Server-Sent Events) an die Clients des Raums zu, mit Nachholen über `Last-Event-ID` | vorhanden, skalierbar mit `--scale chat-service=2` |
| rabbitmq | RabbitMQ 3.13 | Message Queue zwischen den Services | vorhanden |
| batch-writer | Spring Boot 3, Java 21 | Einziger Schreiber in die Datenbank: holt Nachrichten aus `chat.persist` und schreibt sie stapelweise | vorhanden |
| postgres | PostgreSQL 16 | Speichert den Chat-Verlauf in der Tabelle `message`, Schema per Flyway aus dem batch-writer | vorhanden |
| keycloak | Keycloak | Login (OIDC) | folgt |
| gateway | nginx | Einziger nach aussen offener Port (`8080`). Liefert die Oberfläche aus und leitet `/api/…` an den chat-service weiter, für den Stream ohne Puffer | vorhanden |
| web-ui | HTML + JavaScript | Chat im Browser: senden, live mitlesen, Raum wechseln, Neuverbindung ohne Doppelte | vorhanden |

Alles unterhalb des Gateways läuft in einem internen Docker-Netzwerk und ist von aussen nicht
erreichbar.

## Dokumente

- [`PLANUNG.md`](PLANUNG.md) — Auftrag, Stack, Architektur, Nachrichtenfluss, Queues, Datenmodell,
  Umsetzungsreihenfolge. Das ist die Grundlage für alles Weitere.
- [`docs/design/2026-08-28-chat-app-planung.html`](docs/design/2026-08-28-chat-app-planung.html)
  — grafische Fassung der Planung, lokal im Browser öffnen.
- [`docs/plan-chat-service.md`](docs/plan-chat-service.md) — Schritt-für-Schritt-Plan, nach dem
  der `chat-service` gebaut wurde. Jeder Schritt mit Test.
- [`docs/spec-batch-writer.md`](docs/spec-batch-writer.md) — Spezifikation des `batch-writer`:
  Vertrag der Queue, Verhalten in jedem Fehlerfall, Datenmodell, Abnahmekriterien.
- [`docs/plan-batch-writer.md`](docs/plan-batch-writer.md) — Umsetzungsplan des `batch-writer`,
  eine Aufgabe pro Commit.
- [`docs/spec-live-zustellung.md`](docs/spec-live-zustellung.md) — Spezifikation der
  Live-Zustellung: Vertrag am Stream, Verhalten je Szenario, Queues, Abnahmekriterien.
- [`docs/plan-live-zustellung.md`](docs/plan-live-zustellung.md) — Umsetzungsplan der
  Live-Zustellung, mit den Aufträgen an die KI und den Prüfnotizen.
- [`docs/spec-chat-oberflaeche.md`](docs/spec-chat-oberflaeche.md) — Spezifikation der
  Chat-Oberfläche: Gateway, Vertrag Browser–Gateway, Verhalten je Szenario, Abnahmekriterien.
- [`docs/plan-chat-oberflaeche.md`](docs/plan-chat-oberflaeche.md) — Umsetzungsplan der
  Chat-Oberfläche, mit den Prüfnotizen.
- [`CLAUDE.md`](CLAUDE.md) — Codestil-Regeln für dieses Projekt. Gelten auch für dich.
- [`docs/flipchart-chat-app.png`](docs/flipchart-chat-app.png) — das Flipchart aus der Lektion,
  von dem die Planung ausgeht.

## Codestil, kurz

Der Massstab ist: **kann eine lernende Person jede Zeile vorlesen und sagen, was sie tut?**

- Eine Anweisung pro Zeile, Zwischenresultate in benannte Variablen.
- `for`-Schleife statt Stream, `if` statt verschachteltem Ternary.
- Sprechende Namen in ganzen Wörtern.
- Über jeder Methode ein bis zwei Sätze: was sie tut und warum es sie gibt.
- Kommentare auf Deutsch, als Erklärung an eine Mitlernende.

Die vollständigen Regeln stehen in [`CLAUDE.md`](CLAUDE.md).
