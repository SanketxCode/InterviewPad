package com.interviewpad;

import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Sliding-window limiter keyed by client address. In-memory, which is fine for a single instance. */
@Component
public class RateLimiter {
    private final int limit;
    private final long windowMillis = Duration.ofHours(1).toMillis();
    private final ConcurrentHashMap<String, Deque<Long>> hits = new ConcurrentHashMap<>();

    public RateLimiter(@Value("${app.rooms-per-hour:30}") int limit) { this.limit = limit; }

    public boolean tryAcquire(String key) {
        if (limit <= 0) return true;
        long now = System.currentTimeMillis();
        Deque<Long> q = hits.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (q) {
            while (!q.isEmpty() && now - q.peekFirst() > windowMillis) q.pollFirst();
            if (q.size() >= limit) return false;
            q.addLast(now);
            return true;
        }
    }

    /** Drops idle keys so the map cannot grow without bound. */
    public void evictIdle() {
        long now = System.currentTimeMillis();
        hits.entrySet().removeIf(e -> {
            synchronized (e.getValue()) {
                return e.getValue().isEmpty() || now - e.getValue().peekLast() > windowMillis;
            }
        });
    }
}
