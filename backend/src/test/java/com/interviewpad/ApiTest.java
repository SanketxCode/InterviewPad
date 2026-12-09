package com.interviewpad;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "spring.datasource.url=jdbc:h2:mem:apitest;DB_CLOSE_DELAY=-1")
class ApiTest {
    @Autowired TestRestTemplate rest;
    @Autowired RoomUpdateRepository updates;
    @LocalServerPort int port;
    final ObjectMapper om = new ObjectMapper();

    JsonNode createRoom() throws Exception {
        ResponseEntity<String> r = rest.postForEntity("/api/rooms",
                new HttpEntity<>("{\"title\":\"T\",\"language\":\"python\",\"questionId\":\"two-sum\"}", json(null)), String.class);
        assertEquals(HttpStatus.OK, r.getStatusCode());
        return om.readTree(r.getBody());
    }

    HttpHeaders json(String token) {
        HttpHeaders h = new HttpHeaders();
        h.setContentType(MediaType.APPLICATION_JSON);
        if (token != null) h.set("X-Room-Token", token);
        return h;
    }

    ResponseEntity<String> get(String path, String token) {
        return rest.exchange(path, HttpMethod.GET, new HttpEntity<>(json(token)), String.class);
    }

    @Test
    void createRoomAndResolveRoles() throws Exception {
        JsonNode c = createRoom();
        String id = c.get("roomId").asText();
        String it = c.get("interviewerToken").asText(), ct = c.get("candidateToken").asText();
        assertTrue(it.length() >= 32 && it.matches("[A-Za-z0-9_-]+"));
        assertNotEquals(it, ct);

        assertEquals("INTERVIEWER", om.readTree(get("/api/rooms/" + id, it).getBody()).get("role").asText());
        JsonNode cand = om.readTree(get("/api/rooms/" + id, ct).getBody());
        assertEquals("CANDIDATE", cand.get("role").asText());
        assertEquals("two-sum", cand.get("questionId").asText());

        assertEquals(HttpStatus.UNAUTHORIZED, get("/api/rooms/" + id, null).getStatusCode());
        assertEquals(HttpStatus.UNAUTHORIZED, get("/api/rooms/" + id, "bogus").getStatusCode());
        ResponseEntity<String> nf = get("/api/rooms/nope", it);
        assertEquals(HttpStatus.NOT_FOUND, nf.getStatusCode());
        assertNotNull(om.readTree(nf.getBody()).get("error"));
    }

    @Test
    void interviewerOnlyEndpointsForbidCandidate() throws Exception {
        JsonNode c = createRoom();
        String id = c.get("roomId").asText();
        String ct = c.get("candidateToken").asText();
        for (String p : new String[]{"notes", "scorecard", "replay"}) {
            ResponseEntity<String> r = get("/api/rooms/" + id + "/" + p, ct);
            assertEquals(HttpStatus.FORBIDDEN, r.getStatusCode(), p);
            assertNotNull(om.readTree(r.getBody()).get("error"));
            assertEquals(HttpStatus.UNAUTHORIZED, get("/api/rooms/" + id + "/" + p, null).getStatusCode());
        }
    }

    @Test
    void notesAndScorecardRoundTrip() throws Exception {
        JsonNode c = createRoom();
        String id = c.get("roomId").asText();
        String it = c.get("interviewerToken").asText();

        rest.exchange("/api/rooms/" + id + "/notes", HttpMethod.PUT,
                new HttpEntity<>("{\"notes\":\"solid\\nwork\"}", json(it)), String.class);
        assertEquals("solid\nwork", om.readTree(get("/api/rooms/" + id + "/notes", it).getBody()).get("notes").asText());

        String sc = "{\"problemSolving\":4,\"codeQuality\":3,\"communication\":5,\"testing\":2,\"recommendation\":\"HIRE\",\"comments\":\"good\"}";
        assertEquals(HttpStatus.OK, rest.exchange("/api/rooms/" + id + "/scorecard", HttpMethod.PUT,
                new HttpEntity<>(sc, json(it)), String.class).getStatusCode());
        JsonNode got = om.readTree(get("/api/rooms/" + id + "/scorecard", it).getBody());
        assertEquals(om.readTree(sc), got);

        assertEquals(HttpStatus.BAD_REQUEST, rest.exchange("/api/rooms/" + id + "/scorecard", HttpMethod.PUT,
                new HttpEntity<>("{\"problemSolving\":9}", json(it)), String.class).getStatusCode());
    }

    @Test
    void questionsSeeded() throws Exception {
        JsonNode list = om.readTree(get("/api/questions", null).getBody());
        assertTrue(list.size() >= 6);
        JsonNode q = om.readTree(get("/api/questions/" + list.get(0).get("id").asText(), null).getBody());
        assertFalse(q.get("starterCode").asText().isEmpty());
        assertFalse(q.get("prompt").asText().isEmpty());
        assertEquals(HttpStatus.NOT_FOUND, get("/api/questions/zzz", null).getStatusCode());
    }

    @Test
    void roomLanguageValidation() {
        for (String lang : new String[]{"javascript", "python", "java", "cpp"}) {
            ResponseEntity<String> r = rest.postForEntity("/api/rooms",
                    new HttpEntity<>("{\"title\":\"T\",\"language\":\"" + lang + "\"}", json(null)), String.class);
            assertEquals(HttpStatus.OK, r.getStatusCode(), lang);
        }
        for (String lang : new String[]{"ruby", "Java", "c++"}) {
            ResponseEntity<String> r = rest.postForEntity("/api/rooms",
                    new HttpEntity<>("{\"title\":\"T\",\"language\":\"" + lang + "\"}", json(null)), String.class);
            assertEquals(HttpStatus.BAD_REQUEST, r.getStatusCode(), lang);
        }
    }

    @Test
    void javaAndCppQuestionsSeeded() throws Exception {
        String[][] expected = {{"two-sum-java", "java"}, {"reverse-string-cpp", "cpp"}, {"valid-anagram-java", "java"}};
        for (String[] e : expected) {
            JsonNode q = om.readTree(get("/api/questions/" + e[0], null).getBody());
            assertEquals(e[1], q.get("language").asText());
            assertFalse(q.get("prompt").asText().isEmpty());
            if (e[1].equals("java")) assertTrue(q.get("starterCode").asText().contains("public class Main"));
            else assertTrue(q.get("starterCode").asText().contains("int main()"));
        }
    }

    @Test
    void replayReturnsPersistedUpdatesInOrder() throws Exception {
        JsonNode c = createRoom();
        String id = c.get("roomId").asText();
        String it = c.get("interviewerToken").asText();
        for (int i = 1; i <= 3; i++) updates.save(new RoomUpdate(id, i, 1000 + i, new byte[]{(byte) i, 9}));
        JsonNode r = om.readTree(get("/api/rooms/" + id + "/replay", it).getBody());
        assertEquals(3, r.size());
        for (int i = 0; i < 3; i++) {
            assertEquals(i + 1, r.get(i).get("seq").asInt());
            assertEquals("update", r.get(i).get("kind").asText());
            assertArrayEquals(new byte[]{(byte) (i + 1), 9}, java.util.Base64.getDecoder().decode(r.get(i).get("data").asText()));
        }
    }
}
