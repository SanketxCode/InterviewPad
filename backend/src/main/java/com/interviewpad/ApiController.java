package com.interviewpad;

import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class ApiController {
    private static final Set<String> RECOMMENDATIONS = Set.of("STRONG_HIRE", "HIRE", "NO_HIRE", "STRONG_NO_HIRE");

    private final RoomRepository rooms;
    private final QuestionRepository questions;
    private final RoomUpdateRepository updates;
    private final RoomAccess access;
    private final RateLimiter createLimiter;
    private final long maxRooms;

    public ApiController(RoomRepository rooms, QuestionRepository questions, RoomUpdateRepository updates, RoomAccess access,
                         RateLimiter createLimiter,
                         @org.springframework.beans.factory.annotation.Value("${app.max-rooms:5000}") long maxRooms) {
        this.rooms = rooms; this.questions = questions; this.updates = updates; this.access = access;
        this.createLimiter = createLimiter; this.maxRooms = maxRooms;
    }

    private static final int MAX_TITLE = 120, MAX_NOTES = 50_000, MAX_COMMENTS = 10_000;

    @GetMapping("/health")
    public Map<String, String> health() { return Map.of("status", "ok"); }

    public record CreateRoomRequest(String title, String language, String questionId) {}
    public record NotesBody(String notes) {}
    public record ScorecardBody(Integer problemSolving, Integer codeQuality, Integer communication, Integer testing,
                                String recommendation, String comments) {}

    @PostMapping("/rooms")
    public Map<String, Object> createRoom(@RequestBody CreateRoomRequest req, jakarta.servlet.http.HttpServletRequest http) {
        if (!createLimiter.tryAcquire(http.getRemoteAddr()))
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "Too many rooms created, try again later");
        if (rooms.count() >= maxRooms) throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Server is at capacity");
        if (req.title() != null && req.title().length() > MAX_TITLE) throw new ApiException(HttpStatus.BAD_REQUEST, "title too long");
        if (req.title() == null || req.title().isBlank()) throw new ApiException(HttpStatus.BAD_REQUEST, "title is required");
        if (req.language() == null || req.language().isBlank()) throw new ApiException(HttpStatus.BAD_REQUEST, "language is required");
        if (!Languages.SUPPORTED.contains(req.language()))
            throw new ApiException(HttpStatus.BAD_REQUEST, "Unsupported language: must be one of javascript, python, java, cpp");
        if (req.questionId() != null && !questions.existsById(req.questionId()))
            throw new ApiException(HttpStatus.BAD_REQUEST, "Unknown questionId");
        Room r = new Room();
        r.setId(java.util.UUID.randomUUID().toString());
        r.setTitle(req.title().trim());
        r.setLanguage(req.language());
        r.setQuestionId(req.questionId());
        r.setInterviewerToken(RoomAccess.newToken());
        r.setCandidateToken(RoomAccess.newToken());
        r.setCreatedAt(Instant.now());
        rooms.save(r);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("roomId", r.getId());
        m.put("interviewerToken", r.getInterviewerToken());
        m.put("candidateToken", r.getCandidateToken());
        return m;
    }

    @GetMapping("/rooms/{roomId}")
    public Map<String, Object> getRoom(@PathVariable String roomId, @RequestHeader(value = "X-Room-Token", required = false) String token) {
        Room r = access.requireRoom(roomId);
        RoomAccess.Role role = access.requireRole(r, token);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("roomId", r.getId());
        m.put("title", r.getTitle());
        m.put("role", role.name());
        m.put("language", r.getLanguage());
        m.put("questionId", r.getQuestionId());
        m.put("createdAt", r.getCreatedAt().toString());
        return m;
    }

    @GetMapping("/questions")
    public List<Map<String, Object>> listQuestions() {
        return questions.findAll().stream()
                .sorted(java.util.Comparator.comparing(Question::getTitle))
                .map(q -> summary(q)).toList();
    }

    @GetMapping("/questions/{id}")
    public Map<String, Object> getQuestion(@PathVariable String id) {
        Question q = questions.findById(id).orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Question not found"));
        Map<String, Object> m = summary(q);
        m.put("prompt", q.getPrompt());
        m.put("starterCode", q.getStarterCode());
        return m;
    }

    private Map<String, Object> summary(Question q) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", q.getId());
        m.put("title", q.getTitle());
        m.put("difficulty", q.getDifficulty());
        m.put("language", q.getLanguage());
        return m;
    }

    @GetMapping("/rooms/{roomId}/notes")
    public Map<String, Object> getNotes(@PathVariable String roomId, @RequestHeader(value = "X-Room-Token", required = false) String token) {
        Room r = access.requireRoom(roomId);
        access.requireInterviewer(r, token);
        return Map.of("notes", r.getNotes() == null ? "" : r.getNotes());
    }

    @PutMapping("/rooms/{roomId}/notes")
    public Map<String, Object> putNotes(@PathVariable String roomId, @RequestHeader(value = "X-Room-Token", required = false) String token,
                                        @RequestBody NotesBody body) {
        Room r = access.requireRoom(roomId);
        access.requireInterviewer(r, token);
        if (body.notes() != null && body.notes().length() > MAX_NOTES) throw new ApiException(HttpStatus.BAD_REQUEST, "notes too long");
        r.setNotes(body.notes() == null ? "" : body.notes());
        rooms.save(r);
        return Map.of("notes", r.getNotes());
    }

    @GetMapping("/rooms/{roomId}/scorecard")
    public Map<String, Object> getScorecard(@PathVariable String roomId, @RequestHeader(value = "X-Room-Token", required = false) String token) {
        Room r = access.requireRoom(roomId);
        access.requireInterviewer(r, token);
        return scorecard(r);
    }

    @PutMapping("/rooms/{roomId}/scorecard")
    public Map<String, Object> putScorecard(@PathVariable String roomId, @RequestHeader(value = "X-Room-Token", required = false) String token,
                                            @RequestBody ScorecardBody b) {
        Room r = access.requireRoom(roomId);
        access.requireInterviewer(r, token);
        for (Integer v : new Integer[]{b.problemSolving(), b.codeQuality(), b.communication(), b.testing()}) {
            if (v != null && (v < 1 || v > 5)) throw new ApiException(HttpStatus.BAD_REQUEST, "Ratings must be between 1 and 5");
        }
        if (b.recommendation() != null && !b.recommendation().isEmpty() && !RECOMMENDATIONS.contains(b.recommendation()))
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid recommendation");
        r.setProblemSolving(b.problemSolving());
        r.setCodeQuality(b.codeQuality());
        r.setCommunication(b.communication());
        r.setTesting(b.testing());
        r.setRecommendation(b.recommendation() == null || b.recommendation().isEmpty() ? null : b.recommendation());
        if (b.comments() != null && b.comments().length() > MAX_COMMENTS) throw new ApiException(HttpStatus.BAD_REQUEST, "comments too long");
        r.setScorecardComments(b.comments() == null ? "" : b.comments());
        rooms.save(r);
        return scorecard(r);
    }

    private Map<String, Object> scorecard(Room r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("problemSolving", r.getProblemSolving());
        m.put("codeQuality", r.getCodeQuality());
        m.put("communication", r.getCommunication());
        m.put("testing", r.getTesting());
        m.put("recommendation", r.getRecommendation());
        m.put("comments", r.getScorecardComments() == null ? "" : r.getScorecardComments());
        return m;
    }

    @GetMapping("/rooms/{roomId}/replay")
    public List<Map<String, Object>> replay(@PathVariable String roomId, @RequestHeader(value = "X-Room-Token", required = false) String token) {
        Room r = access.requireRoom(roomId);
        access.requireInterviewer(r, token);
        Base64.Encoder enc = Base64.getEncoder();
        return updates.findByRoomIdOrderBySeqAsc(roomId).stream().map(u -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("seq", u.getSeq());
            m.put("ts", u.getTs());
            m.put("kind", "update");
            m.put("data", enc.encodeToString(u.getBytes()));
            return m;
        }).toList();
    }
}
