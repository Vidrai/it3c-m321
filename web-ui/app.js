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

restoreSenderName();
sendForm.addEventListener("submit", handleSend);
