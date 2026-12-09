package com.interviewpad;

import jakarta.persistence.*;

@Entity
@Table(name = "questions")
public class Question {
    @Id
    private String id;
    private String title;
    private String difficulty;
    private String language;
    @Lob
    @Column(columnDefinition = "CLOB")
    private String prompt;
    @Lob
    @Column(columnDefinition = "CLOB")
    private String starterCode;

    public Question() {}
    public Question(String id, String title, String difficulty, String language, String prompt, String starterCode) {
        this.id = id; this.title = title; this.difficulty = difficulty; this.language = language;
        this.prompt = prompt; this.starterCode = starterCode;
    }
    public String getId() { return id; }
    public String getTitle() { return title; }
    public String getDifficulty() { return difficulty; }
    public String getLanguage() { return language; }
    public String getPrompt() { return prompt; }
    public String getStarterCode() { return starterCode; }
}
