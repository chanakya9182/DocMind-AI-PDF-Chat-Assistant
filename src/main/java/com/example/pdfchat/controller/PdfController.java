package com.example.pdfchat.controller;

import com.example.pdfchat.dto.ChatRequest;
import com.example.pdfchat.dto.ChatResponse;
import com.example.pdfchat.dto.DocumentInfo;
import com.example.pdfchat.service.PdfService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/pdf")
@CrossOrigin(origins = "*")
public class PdfController {

    private final PdfService pdfService;

    @Autowired
    public PdfController(PdfService pdfService) {
        this.pdfService = pdfService;
    }

    @GetMapping("/documents")
    public ResponseEntity<List<DocumentInfo>> getDocuments() {
        return ResponseEntity.ok(pdfService.getAllDocuments());
    }

    @PostMapping("/upload")
    public ResponseEntity<?> uploadPdf(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "chunkSize", defaultValue = "800") int chunkSize,
            @RequestParam(value = "chunkOverlap", defaultValue = "100") int chunkOverlap,
            @RequestHeader(value = "X-Gemini-API-Key", required = false) String headerApiKey) {
        try {
            DocumentInfo info = pdfService.uploadPdf(file, chunkSize, chunkOverlap, headerApiKey);
            return ResponseEntity.ok(info);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "An error occurred while parsing and embedding the PDF: " + e.getMessage()));
        }
    }

    @PostMapping("/chat")
    public ResponseEntity<?> chat(
            @RequestBody ChatRequest request,
            @RequestHeader(value = "X-Gemini-API-Key", required = false) String headerApiKey) {
        try {
            // Set header key as override if not present in request body
            if (request.getApiKey() == null || request.getApiKey().trim().isEmpty()) {
                request.setApiKey(headerApiKey);
            }
            ChatResponse response = pdfService.chat(request);
            return ResponseEntity.ok(response);
        } catch (IllegalArgumentException | IllegalStateException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "An error occurred while generating the response: " + e.getMessage()));
        }
    }

    @DeleteMapping("/documents/{id}")
    public ResponseEntity<?> deleteDocument(@PathVariable("id") String id) {
        try {
            pdfService.deleteDocument(id);
            return ResponseEntity.ok(Map.of("message", "Document deleted successfully."));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Failed to delete document: " + e.getMessage()));
        }
    }

    @DeleteMapping("/documents")
    public ResponseEntity<?> clearAll() {
        try {
            pdfService.clearAll();
            return ResponseEntity.ok(Map.of("message", "All documents deleted successfully."));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Failed to clear documents: " + e.getMessage()));
        }
    }
}
