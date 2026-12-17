// Die Chat-Oberfläche. Reines JavaScript, das der Browser direkt ausführt.
//
// Alle Aufrufe gehen an /api/… auf demselben Server, von dem auch diese
// Datei kommt. Der Gateway leitet sie an den chat-service weiter (S1).

// Die Elemente der Seite, einmal herausgesucht und mit Namen versehen.
const nameInput = document.getElementById("name-input");
const roomSelect = document.getElementById("room-select");
const sendForm = document.getElementById("send-form");
const messageInput = document.getElementById("message-input");
const sendButton = document.getElementById("send-button");
const errorText = document.getElementById("error-text");
const messageList = document.getElementById("message-list");
const connectionStatus = document.getElementById("connection-status");

// So lange wartet die Seite, bevor sie selbst einen neuen Stream öffnet,
// nachdem die EventSource aufgegeben hat.
const RECONNECT_DELAY_MS = 3000;

// Der offene Stream. Es gibt immer höchstens einen.
let eventSource = null;

// Die geplante Neuverbindung, falls gerade eine wartet. Beim Raumwechsel
// muss sie weg, sonst öffnet sie später einen zweiten Stream.
let reconnectTimer = null;

// Die IDs aller Nachrichten, die schon in der Liste stehen. Damit
// erscheint keine Nachricht doppelt, auch wenn der chat-service sie nach
// einer Neuverbindung nochmals schickt (S5).
const shownMessageIds = new Set();

// Die ID der letzten Nachricht, die angekommen ist. Die braucht der
// chat-service, um das Verpasste nachzuschicken.
let lastMessageId = null;

// Unter diesen Schlüsseln merkt sich der Browser Name und Absender-ID,
// auch über ein Neuladen der Seite hinweg.
const SENDER_ID_KEY = "senderId";
const SENDER_NAME_KEY = "senderName";

const senderId = loadOrCreateSenderId();

/**
 * Liefert die Absender-ID dieses Browsers.
 *
 * Ohne Login gibt es keine echte Benutzer-ID. Darum würfelt der Browser
 * beim ersten Besuch eine und merkt sie sich. Später ersetzt Keycloak das.
 */
function loadOrCreateSenderId() {
    let savedId = localStorage.getItem(SENDER_ID_KEY);
    if (savedId === null) {
        savedId = crypto.randomUUID();
        localStorage.setItem(SENDER_ID_KEY, savedId);
    }
    return savedId;
}

/**
 * Setzt den Namen vom letzten Besuch wieder ins Feld, damit man ihn
 * nicht jedes Mal neu eintippen muss.
 */
function restoreSenderName() {
    const savedName = localStorage.getItem(SENDER_NAME_KEY);
    if (savedName !== null) {
        nameInput.value = savedName;
    }
}

/**
 * Zeigt eine Fehlermeldung unter dem Eingabefeld. Ein leerer Text
 * blendet die Meldung wieder aus.
 */
function showError(message) {
    errorText.textContent = message;
}

/**
 * Läuft beim Klick auf «Senden» und bei Enter.
 *
 * Das Feld wird nur geleert, wenn der chat-service die Nachricht
 * angenommen hat. Geht etwas schief, bleibt der Text stehen, und man
 * kann einfach nochmals senden (S7).
 */
async function handleSend(event) {
    // Ohne diese Zeile schickt der Browser das Formular selbst ab und
    // lädt die Seite neu.
    event.preventDefault();

    const senderName = nameInput.value.trim();
    const content = messageInput.value.trim();

    if (senderName === "") {
        showError("Bitte zuerst oben einen Namen eingeben.");
        return;
    }
    if (content === "") {
        return;
    }

    localStorage.setItem(SENDER_NAME_KEY, senderName);

    setSending(true);
    const accepted = await postMessage(senderName, content);
    setSending(false);

    if (accepted) {
        messageInput.value = "";
        showError("");
    }
}

/**
 * Sperrt den Knopf, solange eine Nachricht unterwegs ist.
 *
 * Ist der Broker weg, kommt die Antwort erst nach gut 20 Sekunden.
 * Ohne Sperre sähe man so lange nichts und würde nochmals klicken.
 */
function setSending(isSending) {
    sendButton.disabled = isSending;
    if (isSending) {
        sendButton.textContent = "Sendet …";
    } else {
        sendButton.textContent = "Senden";
    }
}

/**
 * Schickt eine Nachricht an POST /api/messages.
 *
 * Gibt true zurück, wenn der chat-service mit 202 geantwortet hat.
 * In jedem anderen Fall zeigt sie eine Fehlermeldung und gibt false
 * zurück. id und Zeitstempel vergibt der Server, nicht wir.
 */
async function postMessage(senderName, content) {
    const request = {
        roomId: roomSelect.value,
        senderId: senderId,
        senderName: senderName,
        content: content,
    };
    const requestJson = JSON.stringify(request);

    let response;
    try {
        response = await fetch("/api/messages", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: requestJson,
        });
    } catch (networkError) {
        // fetch wirft nur, wenn gar keine Antwort kam, z. B. Gateway weg.
        showError("Server nicht erreichbar. Der Text bleibt im Feld, bitte nochmals senden.");
        return false;
    }

    if (response.status !== 202) {
        showError("Nicht gesendet (Status " + response.status + "). Der Text bleibt im Feld, bitte nochmals senden.");
        return false;
    }
    return true;
}

/**
 * Öffnet den Stream für einen Raum.
 *
 * Kennt die Seite schon eine letzte Nachricht, hängt sie deren ID an die
 * Adresse. Dann schickt der chat-service zuerst alles nach, was seither
 * kam. Mehr Platz als die Adresse gibt es nicht: Eine EventSource kann
 * keine eigenen Header setzen.
 */
function openStream(roomId) {
    let streamUrl = "/api/stream?roomId=" + roomId;
    if (lastMessageId !== null) {
        streamUrl = streamUrl + "&lastEventId=" + lastMessageId;
    }

    eventSource = new EventSource(streamUrl);
    eventSource.addEventListener("open", handleStreamOpen);
    eventSource.addEventListener("message", handleStreamMessage);
    eventSource.addEventListener("error", handleStreamError);
}

/** Läuft, sobald der Stream steht, auch nach jeder Neuverbindung. */
function handleStreamOpen() {
    connectionStatus.textContent = "verbunden";
    connectionStatus.className = "connected";
}

/**
 * Läuft bei jeder Nachricht aus dem Stream.
 *
 * Eine ID, die schon in der Liste steht, wird übersprungen. Das ist die
 * Zeile, die Doppelte verhindert (S5).
 */
function handleStreamMessage(event) {
    const message = JSON.parse(event.data);

    if (shownMessageIds.has(message.id)) {
        return;
    }
    shownMessageIds.add(message.id);
    lastMessageId = message.id;

    appendMessage(message);
}

/**
 * Läuft, wenn der Stream abreisst.
 *
 * Meist verbindet sich die EventSource danach selbst neu und schickt die
 * letzte ID im Header Last-Event-ID mit. Antwortet der Server aber nicht
 * mit 200 (zum Beispiel 502, solange der chat-service neu startet), gibt
 * sie auf: readyState ist dann CLOSED. Nur in diesem Fall öffnen wir
 * selbst einen neuen Stream.
 */
function handleStreamError() {
    connectionStatus.textContent = "getrennt, verbinde neu …";
    connectionStatus.className = "disconnected";

    if (eventSource.readyState === EventSource.CLOSED) {
        reconnectTimer = setTimeout(reopenStream, RECONNECT_DELAY_MS);
    }
}

/** Öffnet den Stream für den Raum, der gerade gewählt ist, nochmals. */
function reopenStream() {
    const roomId = roomSelect.value;
    openStream(roomId);
}

/**
 * Läuft, wenn jemand einen anderen Raum wählt (S4).
 *
 * Zuerst der alte Stream zu, dann alles vom alten Raum vergessen, dann
 * der neue Stream auf. Die Reihenfolge zählt: Bliebe der alte offen,
 * kämen seine Nachrichten in die Liste des neuen Raums.
 */
function switchRoom() {
    closeStream();

    messageList.replaceChildren();
    shownMessageIds.clear();
    lastMessageId = null;
    connectionStatus.textContent = "verbinde …";
    connectionStatus.className = "";

    reopenStream();
}

/**
 * Schliesst den Stream und löscht eine geplante Neuverbindung.
 *
 * close() beendet die Verbindung, und die EventSource verbindet sich
 * danach auch nicht mehr selbst neu.
 */
function closeStream() {
    clearTimeout(reconnectTimer);
    eventSource.close();
}

/**
 * Hängt eine Nachricht unten an die Liste an.
 *
 * Name und Text kommen von anderen Personen. Darum setzen wir sie nur
 * mit textContent ein: Der Browser zeigt sie als Text an und führt nichts
 * davon als HTML oder Skript aus (S6). Mit innerHTML könnte jeder, der
 * schreiben darf, Code in fremden Browsern laufen lassen.
 */
function appendMessage(message) {
    const item = document.createElement("li");
    if (message.senderId === senderId) {
        item.className = "own";
    }

    const sentAt = new Date(message.sentAt);
    const timeText = sentAt.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });

    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = message.senderName + " · " + timeText;

    const content = document.createElement("div");
    content.textContent = message.content;

    item.appendChild(meta);
    item.appendChild(content);
    messageList.appendChild(item);

    // Nach unten scrollen, damit die neue Nachricht zu sehen ist.
    messageList.scrollTop = messageList.scrollHeight;
}

restoreSenderName();
sendForm.addEventListener("submit", handleSend);
roomSelect.addEventListener("change", switchRoom);
reopenStream();
