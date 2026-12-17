package ch.benedict.m321.chatservice.stream;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * Prüft, welche letzte ID gilt, wenn sie als Header, als Parameter oder
 * auf beiden Wegen kommt. Braucht weder Spring noch RabbitMQ.
 */
class StreamControllerLastEventIdTest {

    /** Erste Verbindung: weder Header noch Parameter, also kein Nachholen. */
    @Test
    void nothingSetMeansNoLastEventId() {
        String lastEventId = StreamController.chooseLastEventId(null, null);
        assertNull(lastEventId);
    }

    /** Neue EventSource nach einer 502: nur der Parameter ist da. */
    @Test
    void parameterAloneIsUsed() {
        String lastEventId = StreamController.chooseLastEventId(null, "id-aus-adresse");
        assertEquals("id-aus-adresse", lastEventId);
    }

    /** Die EventSource verbindet sich selbst neu: Header neuer als der alte Parameter. */
    @Test
    void headerWinsOverOldParameter() {
        String lastEventId = StreamController.chooseLastEventId("id-aus-header", "alte-id-aus-adresse");
        assertEquals("id-aus-header", lastEventId);
    }

    /** Ein leerer Header zählt als nicht gesetzt. */
    @Test
    void blankHeaderFallsBackToParameter() {
        String lastEventId = StreamController.chooseLastEventId(" ", "id-aus-adresse");
        assertEquals("id-aus-adresse", lastEventId);
    }
}
