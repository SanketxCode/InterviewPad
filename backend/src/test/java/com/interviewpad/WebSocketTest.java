package com.interviewpad;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.web.socket.*;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.AbstractWebSocketHandler;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "spring.datasource.url=jdbc:h2:mem:wstest;DB_CLOSE_DELAY=-1")
class WebSocketTest {
    @LocalServerPort int port;
    @Autowired RoomRepository rooms;
    @Autowired RoomUpdateRepository updates;
    final ObjectMapper om = new ObjectMapper();

    static class Client extends AbstractWebSocketHandler {
        final BlockingQueue<Object> in = new LinkedBlockingQueue<>();
        volatile CloseStatus closed;
        final java.util.concurrent.CountDownLatch closeLatch = new java.util.concurrent.CountDownLatch(1);
        WebSocketSession session;
        @Override protected void handleBinaryMessage(WebSocketSession s, BinaryMessage m) {
            byte[] b = new byte[m.getPayloadLength()]; m.getPayload().get(b); in.add(b);
        }
        @Override protected void handleTextMessage(WebSocketSession s, TextMessage m) { in.add(m.getPayload()); }
        @Override public void afterConnectionClosed(WebSocketSession s, CloseStatus st) { closed = st; closeLatch.countDown(); }
        Object next() throws Exception { return in.poll(5, TimeUnit.SECONDS); }
        /** Next message of the given kind, skipping peers messages. */
        byte[] nextBinary() throws Exception {
            Object o;
            while ((o = next()) != null) if (o instanceof byte[] b) return b;
            return null;
        }
        String nextText(String type, ObjectMapper om) throws Exception {
            Object o;
            while ((o = next()) != null)
                if (o instanceof String s && om.readTree(s).get("type").asText().equals(type)) return s;
            return null;
        }
    }

    Client connect(String roomId, String token) throws Exception {
        Client c = new Client();
        c.session = new StandardWebSocketClient().execute(c, new WebSocketHttpHeaders() {{ setOrigin("http://localhost:5173"); }},
                URI.create("ws://localhost:" + port + "/ws/rooms/" + roomId + "?token=" + token)).get(5, TimeUnit.SECONDS);
        return c;
    }

    Room newRoom() {
        Room r = new Room();
        r.setId(java.util.UUID.randomUUID().toString());
        r.setTitle("t"); r.setLanguage("python");
        r.setInterviewerToken(RoomAccess.newToken());
        r.setCandidateToken(RoomAccess.newToken());
        r.setCreatedAt(java.time.Instant.now());
        return rooms.save(r);
    }

    @Test
    void relaysPersistsAndReplaysToLateJoiner() throws Exception {
        Room r = newRoom();
        Client a = connect(r.getId(), r.getInterviewerToken());
        Client b = connect(r.getId(), r.getCandidateToken());
        JsonNode peers = om.readTree(b.nextText("peers", om));
        assertEquals(2, peers.get("peers").size());

        a.session.sendMessage(new BinaryMessage(new byte[]{1, 2, 3}));
        assertArrayEquals(new byte[]{1, 2, 3}, b.nextBinary());
        b.session.sendMessage(new BinaryMessage(new byte[]{4, 5}));
        assertArrayEquals(new byte[]{4, 5}, a.nextBinary());

        a.session.sendMessage(new TextMessage("{\"type\":\"timer\",\"action\":\"start\",\"startedAt\":1,\"durationSec\":60}"));
        a.session.sendMessage(new TextMessage("{\"type\":\"language\",\"language\":\"javascript\"}"));
        assertNotNull(b.nextText("timer", om));
        assertNotNull(b.nextText("language", om));

        // persisted in order
        long deadline = System.currentTimeMillis() + 5000;
        while (updates.findByRoomIdOrderBySeqAsc(r.getId()).size() < 2 && System.currentTimeMillis() < deadline) Thread.sleep(20);
        var stored = updates.findByRoomIdOrderBySeqAsc(r.getId());
        assertEquals(2, stored.size());
        assertEquals(1, stored.get(0).getSeq());
        assertEquals(2, stored.get(1).getSeq());

        // late joiner: history in order first, then sticky state
        Client late = connect(r.getId(), r.getCandidateToken());
        assertArrayEquals(new byte[]{1, 2, 3}, (byte[]) late.next());
        assertArrayEquals(new byte[]{4, 5}, (byte[]) late.next());
        assertEquals("timer", om.readTree((String) late.next()).get("type").asText());
        assertEquals("language", om.readTree((String) late.next()).get("type").asText());

        late.session.close();
        JsonNode after = om.readTree(a.nextText("peers", om));
        assertNotNull(after);
        a.session.close();
        b.session.close();
    }

    @Test
    void invalidTokenIsClosed() throws Exception {
        Room r = newRoom();
        Client bad = connect(r.getId(), "wrong");
        assertTrue(bad.closeLatch.await(5, TimeUnit.SECONDS));
        assertEquals(CloseStatus.POLICY_VIOLATION.getCode(), bad.closed.getCode());
    }
}
