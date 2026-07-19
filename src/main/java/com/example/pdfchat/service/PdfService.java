package com.example.pdfchat.service;

import com.example.pdfchat.dto.ChatRequest;
import com.example.pdfchat.dto.ChatResponse;
import com.example.pdfchat.dto.DocumentInfo;
import dev.langchain4j.data.embedding.Embedding;
import dev.langchain4j.data.segment.TextSegment;
import dev.langchain4j.data.document.Metadata;
import dev.langchain4j.model.googleai.GoogleAiGeminiChatModel;
import dev.langchain4j.model.googleai.GoogleAiEmbeddingModel;
import dev.langchain4j.store.embedding.EmbeddingMatch;
import dev.langchain4j.store.embedding.EmbeddingSearchRequest;
import dev.langchain4j.store.embedding.inmemory.InMemoryEmbeddingStore;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

@Service
public class PdfService {

    private static class DocumentStore {
        final DocumentInfo info;
        final InMemoryEmbeddingStore<TextSegment> embeddingStore;

        DocumentStore(DocumentInfo info, InMemoryEmbeddingStore<TextSegment> embeddingStore) {
            this.info = info;
            this.embeddingStore = embeddingStore;
        }
    }

    private final Map<String, DocumentStore> documentStores = new ConcurrentHashMap<>();

    public List<DocumentInfo> getAllDocuments() {
        return documentStores.values().stream()
                .map(store -> store.info)
                .sorted(Comparator.comparing(DocumentInfo::getUploadTime).reversed())
                .collect(Collectors.toList());
    }

    public void deleteDocument(String documentId) {
        documentStores.remove(documentId);
    }

    public void clearAll() {
        documentStores.clear();
    }

    public DocumentInfo uploadPdf(MultipartFile file, int chunkSize, int chunkOverlap, String apiKeyValue) throws Exception {
        if (file.isEmpty()) {
            throw new IllegalArgumentException("Uploaded file is empty.");
        }
        String filename = file.getOriginalFilename();
        if (filename == null || !filename.toLowerCase().endsWith(".pdf")) {
            throw new IllegalArgumentException("Only PDF files are supported.");
        }

        // Validate chunk parameters
        if (chunkSize <= 0) {
            throw new IllegalArgumentException("Chunk size must be greater than 0.");
        }
        if (chunkOverlap < 0) {
            throw new IllegalArgumentException("Chunk overlap cannot be negative.");
        }
        if (chunkOverlap >= chunkSize) {
            throw new IllegalArgumentException("Chunk overlap must be less than chunk size.");
        }

        String documentId = UUID.randomUUID().toString();
        List<TextSegment> segments = new ArrayList<>();
        int pageCount = 0;

        // 1. Parse PDF page by page
        try (PDDocument document = Loader.loadPDF(file.getBytes())) {
            pageCount = document.getNumberOfPages();
            PDFTextStripper stripper = new PDFTextStripper();
            
            for (int page = 1; page <= pageCount; page++) {
                stripper.setStartPage(page);
                stripper.setEndPage(page);
                String pageText = stripper.getText(document);
                
                // Chunk this page's text
                List<TextSegment> pageSegments = chunkText(pageText, page, filename, chunkSize, chunkOverlap);
                segments.addAll(pageSegments);
            }
        }

        if (segments.isEmpty()) {
            throw new IllegalArgumentException("No readable text could be extracted from the PDF.");
        }

        // 2. Generate Embeddings
        String apiKey = getApiKey(apiKeyValue);
        GoogleAiEmbeddingModel embeddingModel = GoogleAiEmbeddingModel.builder()
                .apiKey(apiKey)
                .modelName("gemini-embedding-001")
                .build();

        List<Embedding> embeddings = embeddingModel.embedAll(segments).content();

        // 3. Store in isolated InMemoryEmbeddingStore
        InMemoryEmbeddingStore<TextSegment> embeddingStore = new InMemoryEmbeddingStore<>();
        embeddingStore.addAll(embeddings, segments);

        // 4. Save metadata
        DocumentInfo info = DocumentInfo.builder()
                .documentId(documentId)
                .name(filename)
                .size(file.getSize())
                .chunkCount(segments.size())
                .uploadTime(LocalDateTime.now())
                .build();

        documentStores.put(documentId, new DocumentStore(info, embeddingStore));

        return info;
    }

    public ChatResponse chat(ChatRequest request) {
        String apiKey = getApiKey(request.getApiKey());

        if (documentStores.isEmpty()) {
            throw new IllegalStateException("No documents have been uploaded yet. Please upload a PDF first.");
        }

        // 1. Generate query embedding
        GoogleAiEmbeddingModel embeddingModel = GoogleAiEmbeddingModel.builder()
                .apiKey(apiKey)
                .modelName("gemini-embedding-001")
                .build();
        Embedding queryEmbedding = embeddingModel.embed(request.getMessage()).content();

        // 2. Find relevant matches from selected document(s)
        List<EmbeddingMatch<TextSegment>> matches = new ArrayList<>();
        if ("all".equalsIgnoreCase(request.getDocumentId()) || request.getDocumentId() == null) {
            for (DocumentStore store : documentStores.values()) {
                List<EmbeddingMatch<TextSegment>> storeMatches = store.embeddingStore.search(
                        EmbeddingSearchRequest.builder()
                                .queryEmbedding(queryEmbedding)
                                .maxResults(5)
                                .minScore(0.0)
                                .build()
                ).matches();
                matches.addAll(storeMatches);
            }
            // Sort matches globally by similarity score descending
            matches.sort((a, b) -> Double.compare(b.score(), a.score()));
            if (matches.size() > 5) {
                matches = matches.subList(0, 5);
            }
        } else {
            DocumentStore store = documentStores.get(request.getDocumentId());
            if (store == null) {
                throw new IllegalArgumentException("Requested document not found.");
            }
            matches = store.embeddingStore.search(
                    EmbeddingSearchRequest.builder()
                            .queryEmbedding(queryEmbedding)
                            .maxResults(5)
                            .minScore(0.0)
                            .build()
            ).matches();
        }

        if (matches.isEmpty()) {
            return ChatResponse.builder()
                    .answer("No relevant information found in the document context to answer your question.")
                    .sources(Collections.emptyList())
                    .build();
        }

        // 3. Build Prompt Context
        StringBuilder contextBuilder = new StringBuilder();
        List<ChatResponse.SourceChunk> sources = new ArrayList<>();

        for (EmbeddingMatch<TextSegment> match : matches) {
            TextSegment segment = match.embedded();
            String pageStr = segment.metadata().getString("page");
            String docName = segment.metadata().getString("document_name");
            int pageNum = pageStr != null ? Integer.parseInt(pageStr) : 1;

            contextBuilder.append(String.format("--- SOURCE FROM %s (PAGE %d) ---\n%s\n\n", docName, pageNum, segment.text()));

            sources.add(ChatResponse.SourceChunk.builder()
                    .text(segment.text())
                    .pageNumber(pageNum)
                    .similarityScore(match.score())
                    .documentName(docName)
                    .build());
        }

        // 4. Construct Prompt & Query Gemini LLM
        String systemPrompt = "You are a professional PDF Chat Assistant.\n" +
                "Your goal is to answer the user's question accurately using ONLY the provided context from the uploaded PDF document(s) below.\n" +
                "If the answer cannot be found or inferred from the context, politely state that the information is not present in the document. Do not make up answers.\n" +
                "Maintain a helpful, objective tone. Use Markdown formatting (bullet points, bold, code syntax, tables) for your responses to make them clean and readable.\n\n" +
                "Here is the context retrieved from the document(s):\n" +
                contextBuilder.toString() + "\n" +
                "User Question: " + request.getMessage() + "\n\n" +
                "Answer:";

        GoogleAiGeminiChatModel chatModel = GoogleAiGeminiChatModel.builder()
                .apiKey(apiKey)
                .modelName("gemini-2.0-flash")
                .temperature(0.2) // Low temperature for high factual accuracy
                .build();

        String answer = chatModel.chat(systemPrompt);

        return ChatResponse.builder()
                .answer(answer)
                .sources(sources)
                .build();
    }

    private List<TextSegment> chunkText(String text, int pageNumber, String docName, int chunkSize, int chunkOverlap) {
        List<TextSegment> segments = new ArrayList<>();
        if (text == null || text.trim().isEmpty()) {
            return segments;
        }

        int length = text.length();
        int start = 0;
        int chunkIndex = 0;

        while (start < length) {
            int end = Math.min(start + chunkSize, length);

            // Try splitting on a word boundary
            if (end < length) {
                int lastSpace = text.lastIndexOf(' ', end);
                if (lastSpace > start + (chunkSize / 2)) {
                    end = lastSpace + 1; // Split after space
                }
            }

            String chunkText = text.substring(start, end).trim();
            if (!chunkText.isEmpty()) {
                Metadata metadata = new Metadata();
                metadata.put("page", String.valueOf(pageNumber));
                metadata.put("document_name", docName);
                metadata.put("chunk_index", String.valueOf(chunkIndex++));

                segments.add(TextSegment.from(chunkText, metadata));
            }

            if (end == length) {
                break;
            }

            start = end - chunkOverlap;
            if (start >= end) {
                start = end - 1; // Ensure we always make progress
            }
        }
        return segments;
    }

    private String getApiKey(String customKey) {
        if (customKey != null && !customKey.trim().isEmpty()) {
            return customKey.trim();
        }
        String envKey = System.getenv("GEMINI_API_KEY");
        if (envKey == null || envKey.trim().isEmpty()) {
            envKey = System.getProperty("GEMINI_API_KEY");
        }
        if (envKey == null || envKey.trim().isEmpty()) {
            throw new IllegalArgumentException("Google Gemini API Key is missing. Please set the GEMINI_API_KEY environment variable on the server, or enter it in the API Key override field in the web UI.");
        }
        return envKey.trim();
    }
}
