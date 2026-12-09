package com.interviewpad;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface RoomUpdateRepository extends JpaRepository<RoomUpdate, Long> {
    List<RoomUpdate> findByRoomIdOrderBySeqAsc(String roomId);

    @Query("select coalesce(max(u.seq), 0) from RoomUpdate u where u.roomId = :roomId")
    long maxSeq(String roomId);
}
