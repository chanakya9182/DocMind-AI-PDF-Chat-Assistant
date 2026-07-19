package com.example.pdfchat.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class ChatRequest {
    private String message;
    private String documentId; // "all" or specific documentId
    private String apiKey;      // optional API key override
}
