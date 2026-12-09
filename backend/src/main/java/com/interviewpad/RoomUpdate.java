package com.interviewpad;

import jakarta.persistence.*;

@Entity
@Table(name = "room_updates", indexes = @Index(name = "idx_room_seq", columnList = "roomId,seq", unique = true))
public class RoomUpdate {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false)
    private String roomId;
    private long seq;
    private long ts;
    @Lob
    @Column(nullable = false)
    private byte[] bytes;

    public RoomUpdate() {}
    public RoomUpdate(String roomId, long seq, long ts, byte[] bytes) {
        this.roomId = roomId; this.seq = seq; this.ts = ts; this.bytes = bytes;
    }
    public Long getId() { return id; }
    public String getRoomId() { return roomId; }
    public long getSeq() { return seq; }
    public long getTs() { return ts; }
    public byte[] getBytes() { return bytes; }
}
