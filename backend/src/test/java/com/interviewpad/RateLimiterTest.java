package com.interviewpad;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class RateLimiterTest {
    @Test
    void blocksAfterLimitPerKey() {
        RateLimiter l = new RateLimiter(2);
        assertTrue(l.tryAcquire("a"));
        assertTrue(l.tryAcquire("a"));
        assertFalse(l.tryAcquire("a"));
        assertTrue(l.tryAcquire("b"), "other clients are unaffected");
    }

    @Test
    void zeroDisablesLimiting() {
        RateLimiter l = new RateLimiter(0);
        for (int i = 0; i < 100; i++) assertTrue(l.tryAcquire("a"));
    }
}
