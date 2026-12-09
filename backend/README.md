# InterviewPad backend

Spring Boot 3 (Java 17, Maven), JPA + file-based H2, plain WebSocket. See `../PLAN.md` for the API contract.

## Run
```
mvn -q spring-boot:run          # http://localhost:8080
# or: mvn -q package -DskipTests && java -jar target/backend-0.0.1.jar
```
Data is stored in `./data/interviewpad.mv.db` (relative to the working directory, git-ignored).
CORS and WebSocket origins allow `http://localhost:5173` and `http://127.0.0.1:5173`.

## Test
```
mvn -q test
```
Covers REST auth (401/403/404), notes/scorecard, replay, and a two-client WebSocket relay with late-joiner history.

## Notes
- Auth is a small service (`RoomAccess`); Spring Security is not used. Tokens are 43-char URL-safe SecureRandom strings.
- Unset scorecard fields are returned as `null` (comments as `""`).
- WebSocket: `/ws/rooms/{roomId}?token=...`; message limit 1 MB; invalid token closes with 1008.
