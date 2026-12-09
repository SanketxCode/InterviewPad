package com.interviewpad;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class DatabaseUrlPostProcessorTest {
    @Test
    void convertsProviderUrlAndDropsChannelBinding() {
        var r = DatabaseUrlPostProcessor.normalize(
            " \"postgresql://me:s3cret@host.example.com/mydb?sslmode=require&channel_binding=require\" ");
        assertEquals("jdbc:postgresql://host.example.com/mydb?sslmode=require", r.jdbcUrl());
        assertEquals("me", r.username());
        assertEquals("s3cret", r.password());
    }

    @Test
    void keepsPortAndJdbcUrls() {
        assertEquals("jdbc:postgresql://h:5433/d", DatabaseUrlPostProcessor.normalize("postgres://u:p@h:5433/d").jdbcUrl());
        var j = DatabaseUrlPostProcessor.normalize("jdbc:postgresql://h/d?sslmode=require&channel_binding=require");
        assertEquals("jdbc:postgresql://h/d?sslmode=require", j.jdbcUrl());
        assertNull(j.username());
    }

    @Test
    void leavesH2Alone() {
        assertEquals("jdbc:h2:file:./data/x", DatabaseUrlPostProcessor.normalize("jdbc:h2:file:./data/x").jdbcUrl());
    }
}
