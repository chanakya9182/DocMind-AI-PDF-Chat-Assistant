package com.example.pdfchat.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DocumentInfo {
    private String documentId;
    private String name;
    private long size;
    private int chunkCount;
    private LocalDateTime uploadTime;
}
