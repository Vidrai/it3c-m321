package ch.benedict.m321.chatservice.stream;

import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter.SseEventBuilder;

import java.io.IOException;
import java.util.UUID;

/**
 * Der Stream, an dem die Clients hängen: GET /stream?roomId=…
 *
 * Server-Sent Events heisst: Der Client öffnet eine HTTP-Verbindung, und
 * der Server lässt sie offen. Jede neue Nachricht schreibt er als Ereignis
 * hinein (Content-Type text/event-stream). Der Client fragt also nicht
 * ständig nach, der Server schiebt.
 */
@RestController
@RequiredArgsConstructor
public class StreamController {

    /** 0 heisst: Die Verbindung läuft nie von selbst ab. Ein Chat bleibt offen. */
    private static final long NO_TIMEOUT = 0L;

    private final LiveDelivery liveDelivery;

    /**
     * Öffnet den Stream für einen Raum.
     *
     * Last-Event-ID schickt ein Client mit, der sich nach einem Abbruch neu
     * verbindet: die id der letzten Nachricht, die er bekommen hat. Dann
     * holt er zuerst alles Verpasste nach (S7). Beim ersten Verbinden
     * fehlt der Header.
     *
     * Der Kommentar "connected" ist für SSE-Clients unsichtbar. Er sorgt
     * nur dafür, dass sofort etwas über die Leitung geht und der Client
     * sieht, dass die Verbindung steht, auch wenn noch niemand schreibt.
     *
     * Die letzte ID darf auch als Parameter ?lastEventId=… kommen. Das
     * braucht die Chat-Oberfläche: Gibt die EventSource im Browser auf
     * (zum Beispiel bei einer 502, während der chat-service neu startet),
     * öffnet die Seite eine neue. Eine neue EventSource kann aber keinen
     * eigenen Header setzen, nur die Adresse wählen.
     */
    @GetMapping(path = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter stream(@RequestParam UUID roomId,
                             @RequestHeader(name = "Last-Event-ID", required = false) String lastEventIdHeader,
                             @RequestParam(name = "lastEventId", required = false) String lastEventIdParameter)
            throws IOException {
        String lastEventId = chooseLastEventId(lastEventIdHeader, lastEventIdParameter);

        SseEmitter client = new SseEmitter(NO_TIMEOUT);

        SseEventBuilder connected = SseEmitter.event().comment("connected");
        client.send(connected);

        liveDelivery.connect(roomId, client, lastEventId);
        return client;
    }

    /**
     * Entscheidet, welche letzte ID gilt, wenn Header und Parameter kommen.
     *
     * Der Header gewinnt, weil er immer der neuere Wert ist: Verbindet sich
     * die EventSource selbst neu, nimmt sie dieselbe Adresse wie zuvor,
     * also auch den alten Parameter, setzt aber den Header auf die ID der
     * letzten Nachricht, die sie wirklich bekommen hat.
     */
    static String chooseLastEventId(String lastEventIdHeader, String lastEventIdParameter) {
        boolean headerIsSet = lastEventIdHeader != null && !lastEventIdHeader.isBlank();
        if (headerIsSet) {
            return lastEventIdHeader;
        }
        return lastEventIdParameter;
    }
}
