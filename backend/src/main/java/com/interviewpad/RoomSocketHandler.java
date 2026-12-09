package com.interviewpad;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.*;
import org.springframework.web.socket.handler.AbstractWebSocketHandler;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.util.UriComponentsBuilder;

@Component
public class RoomSocketHandler extends AbstractWebSocketHandler {
    private static final Logger log = LoggerFactory.getLogger(RoomSocketHandler.class);
    private static final List<String> STICKY_TYPES = List.of("timer", "language", "question");

    /** All state of one room; every mutation happens while holding the monitor of this object. */
    private static final class RoomState {
        final Map<String, Peer> sessions = new LinkedHashMap<>();
        final Map<String, String> latest = new LinkedHashMap<>();
        Long nextSeq; // lazily initialised from DB
    }

    private record Peer(WebSocketSession session, RoomAccess.Role role) {}

    private final RoomRepository rooms;
    private final RoomUpdateRepository updates;
    private final RoomAccess access;
    private final ObjectMapper mapper = new ObjectMapper();
    private final Map<String, RoomState> states = new ConcurrentHashMap<>();

    private final long maxUpdatesPerRoom;
    private final java.util.concurrent.ExecutorService persister = java.util.concurrent.Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "update-persister");
        t.setDaemon(true);
        return t;
    });

    private void flushPending() throws Exception {
        persister.submit(() -> { }).get(30, java.util.concurrent.TimeUnit.SECONDS);
    }

    @jakarta.annotation.PreDestroy
    void shutdown() {
        persister.shutdown();
        try { persister.awaitTermination(10, java.util.concurrent.TimeUnit.SECONDS); } catch (InterruptedException ignored) { }
    }

    public RoomSocketHandler(RoomRepository rooms, RoomUpdateRepository updates, RoomAccess access,
                             @org.springframework.beans.factory.annotation.Value("${app.max-updates-per-room:20000}") long maxUpdatesPerRoom) {
        this.rooms = rooms; this.updates = updates; this.access = access; this.maxUpdatesPerRoom = maxUpdatesPerRoom;
    }

    private static String roomIdOf(WebSocketSession s) {
        URI uri = s.getUri();
        if (uri == null) return null;
        String path = uri.getPath();
        return path.substring(path.lastIndexOf('/') + 1);
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession raw) throws Exception {
        String roomId = roomIdOf(raw);
        String token = UriComponentsBuilder.fromUri(raw.getUri()).build().getQueryParams().getFirst("token");
        Room room = roomId == null ? null : rooms.findById(roomId).orElse(null);
        RoomAccess.Role role = room == null ? null : access.resolve(room, token).orElse(null);
        if (role == null) {
            raw.close(CloseStatus.POLICY_VIOLATION.withReason("Invalid room or token"));
            return;
        }
        WebSocketSession session = new ConcurrentWebSocketSessionDecorator(raw, 10_000, 8 * 1024 * 1024);
        raw.getAttributes().put("roomId", roomId);
        raw.getAttributes().put("decorated", session);
        RoomState st = states.computeIfAbsent(roomId, k -> new RoomState());
        synchronized (st) {
            try {
                flushPending(); // make sure queued writes are visible before reading history
                for (RoomUpdate u : updates.findByRoomIdOrderBySeqAsc(roomId)) {
                    session.sendMessage(new BinaryMessage(u.getBytes()));
                }
                for (String type : STICKY_TYPES) {
                    String msg = st.latest.get(type);
                    if (msg != null) session.sendMessage(new TextMessage(msg));
                }
            } catch (Exception e) {
                log.warn("Failed to sync new session: {}", e.toString());
                closeQuietly(session);
                return;
            }
            st.sessions.put(raw.getId(), new Peer(session, role));
            broadcastPeers(st);
        }
    }

    @Override
    protected void handleBinaryMessage(WebSocketSession raw, BinaryMessage message) {
        String roomId = (String) raw.getAttributes().get("roomId");
        RoomState st = roomId == null ? null : states.get(roomId);
        if (st == null) return;
        byte[] bytes = new byte[message.getPayloadLength()];
        message.getPayload().duplicate().get(bytes);
        synchronized (st) {
            if (st.nextSeq == null) st.nextSeq = updates.maxSeq(roomId) + 1;
            if (st.nextSeq > maxUpdatesPerRoom) {
                log.warn("Room {} reached the stored-update cap ({}); dropping update", roomId, maxUpdatesPerRoom);
                return;
            }
            RoomUpdate row = new RoomUpdate(roomId, st.nextSeq++, System.currentTimeMillis(), bytes);
            // Relay first so collaborators never wait on the database; persist in order on a single writer thread.
            relay(st, raw.getId(), new BinaryMessage(bytes));
            persister.execute(() -> {
                try { updates.save(row); } catch (Exception e) { log.error("Failed to persist update {}/{}", roomId, row.getSeq(), e); }
            });
        }
    }

    @Override
    protected void handleTextMessage(WebSocketSession raw, TextMessage message) {
        String roomId = (String) raw.getAttributes().get("roomId");
        RoomState st = roomId == null ? null : states.get(roomId);
        if (st == null) return;
        String payload = message.getPayload();
        String type = null;
        try {
            JsonNode n = mapper.readTree(payload);
            if (n != null && n.hasNonNull("type")) type = n.get("type").asText();
        } catch (IOException ignored) {
            // relay anyway
        }
        synchronized (st) {
            if (type != null && STICKY_TYPES.contains(type)) st.latest.put(type, payload);
            relay(st, raw.getId(), new TextMessage(payload));
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession raw, CloseStatus status) {
        String roomId = (String) raw.getAttributes().get("roomId");
        RoomState st = roomId == null ? null : states.get(roomId);
        if (st == null) return;
        synchronized (st) {
            if (st.sessions.remove(raw.getId()) != null) broadcastPeers(st);
        }
    }

    @Override
    public void handleTransportError(WebSocketSession raw, Throwable exception) {
        log.debug("Transport error: {}", exception.toString());
        try { raw.close(CloseStatus.SERVER_ERROR); } catch (IOException ignored) { }
    }

    private void relay(RoomState st, String fromId, WebSocketMessage<?> msg) {
        for (Map.Entry<String, Peer> e : st.sessions.entrySet()) {
            if (e.getKey().equals(fromId)) continue;
            send(e.getValue().session(), msg);
        }
    }

    private void broadcastPeers(RoomState st) {
        StringBuilder sb = new StringBuilder("{\"type\":\"peers\",\"peers\":[");
        boolean first = true;
        for (Peer p : st.sessions.values()) {
            if (!first) sb.append(',');
            sb.append("{\"role\":\"").append(p.role().name()).append("\"}");
            first = false;
        }
        sb.append("]}");
        TextMessage msg = new TextMessage(sb.toString());
        for (Peer p : st.sessions.values()) send(p.session(), msg);
    }

    private void send(WebSocketSession s, WebSocketMessage<?> msg) {
        try {
            s.sendMessage(msg);
        } catch (Exception e) {
            log.debug("Send failed, closing session: {}", e.toString());
            closeQuietly(s);
        }
    }

    private void closeQuietly(WebSocketSession s) {
        try { s.close(CloseStatus.SERVER_ERROR); } catch (Exception ignored) { }
    }
}
