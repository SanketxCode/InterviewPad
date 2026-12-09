package com.interviewpad;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "rooms")
public class Room {
    @Id
    private String id;
    private String title;
    private String language;
    private String questionId;
    @Column(nullable = false, unique = true)
    private String interviewerToken;
    @Column(nullable = false, unique = true)
    private String candidateToken;
    @Lob
    @Column(columnDefinition = "CLOB")
    private String notes = "";
    private Integer problemSolving;
    private Integer codeQuality;
    private Integer communication;
    private Integer testing;
    private String recommendation;
    @Lob
    @Column(columnDefinition = "CLOB")
    private String scorecardComments = "";
    private Instant createdAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getLanguage() { return language; }
    public void setLanguage(String language) { this.language = language; }
    public String getQuestionId() { return questionId; }
    public void setQuestionId(String questionId) { this.questionId = questionId; }
    public String getInterviewerToken() { return interviewerToken; }
    public void setInterviewerToken(String t) { this.interviewerToken = t; }
    public String getCandidateToken() { return candidateToken; }
    public void setCandidateToken(String t) { this.candidateToken = t; }
    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }
    public Integer getProblemSolving() { return problemSolving; }
    public void setProblemSolving(Integer v) { this.problemSolving = v; }
    public Integer getCodeQuality() { return codeQuality; }
    public void setCodeQuality(Integer v) { this.codeQuality = v; }
    public Integer getCommunication() { return communication; }
    public void setCommunication(Integer v) { this.communication = v; }
    public Integer getTesting() { return testing; }
    public void setTesting(Integer v) { this.testing = v; }
    public String getRecommendation() { return recommendation; }
    public void setRecommendation(String v) { this.recommendation = v; }
    public String getScorecardComments() { return scorecardComments; }
    public void setScorecardComments(String v) { this.scorecardComments = v; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
