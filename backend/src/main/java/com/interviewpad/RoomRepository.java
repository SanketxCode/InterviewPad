package com.interviewpad;

import org.springframework.data.jpa.repository.JpaRepository;

public interface RoomRepository extends JpaRepository<Room, String> {
    java.util.List<Room> findByCreatedAtBefore(java.time.Instant cutoff);
}
