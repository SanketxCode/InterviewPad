package com.interviewpad;

import java.time.Duration;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Deletes rooms (and their edit history) older than the retention period. */
@Component
public class RetentionJob {
    private static final Logger log = LoggerFactory.getLogger(RetentionJob.class);
    private final RoomRepository rooms;
    private final RoomUpdateRepository updates;
    private final RateLimiter limiter;
    private final long retentionDays;

    public RetentionJob(RoomRepository rooms, RoomUpdateRepository updates, RateLimiter limiter,
                        @Value("${app.retention-days:7}") long retentionDays) {
        this.rooms = rooms; this.updates = updates; this.limiter = limiter; this.retentionDays = retentionDays;
    }

    @Scheduled(fixedDelayString = "${app.retention-interval-ms:3600000}", initialDelayString = "${app.retention-initial-delay-ms:60000}")
    @Transactional
    public void purge() {
        limiter.evictIdle();
        if (retentionDays <= 0) return;
        var old = rooms.findByCreatedAtBefore(Instant.now().minus(Duration.ofDays(retentionDays)));
        for (Room r : old) {
            updates.deleteByRoomId(r.getId());
            rooms.delete(r);
        }
        if (!old.isEmpty()) log.info("Retention: deleted {} room(s) older than {} days", old.size(), retentionDays);
    }
}
