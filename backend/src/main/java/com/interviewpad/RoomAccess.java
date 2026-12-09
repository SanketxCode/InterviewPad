package com.interviewpad;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/** Token generation and role resolution (no Spring Security). */
@Service
public class RoomAccess {
    public enum Role { INTERVIEWER, CANDIDATE }

    private static final SecureRandom RANDOM = new SecureRandom();
    private final RoomRepository rooms;

    public RoomAccess(RoomRepository rooms) { this.rooms = rooms; }

    public static String newToken() {
        byte[] b = new byte[32];
        RANDOM.nextBytes(b);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(b); // 43 chars
    }

    /** Role for token in room, empty if the token matches neither. */
    public Optional<Role> resolve(Room room, String token) {
        if (token == null || token.isEmpty()) return Optional.empty();
        if (constantEquals(room.getInterviewerToken(), token)) return Optional.of(Role.INTERVIEWER);
        if (constantEquals(room.getCandidateToken(), token)) return Optional.of(Role.CANDIDATE);
        return Optional.empty();
    }

    private static boolean constantEquals(String a, String b) {
        return java.security.MessageDigest.isEqual(a.getBytes(java.nio.charset.StandardCharsets.UTF_8),
                b.getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }

    public Room requireRoom(String roomId) {
        return rooms.findById(roomId).orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Room not found"));
    }

    public Role requireRole(Room room, String token) {
        return resolve(room, token).orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "Missing or invalid token"));
    }

    public void requireInterviewer(Room room, String token) {
        if (requireRole(room, token) != Role.INTERVIEWER)
            throw new ApiException(HttpStatus.FORBIDDEN, "Interviewer role required");
    }
}
