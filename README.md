# AetherPDF — AI-Powered PDF Chat Assistant

A web application for uploading text-based PDF documents and asking questions about their contents. The backend extracts PDF text, splits it into configurable chunks, creates Gemini embeddings, retrieves relevant chunks by semantic similarity, and sends the retrieved context to Gemini for an answer.

> **Project note:** Uploaded documents and their embeddings are held in memory. They are cleared when the application process restarts. This project does not currently provide persistent document storage or user accounts.

## Features

- Upload PDF files through a browser interface (maximum request/file size configured as 30 MB).
- Extract text page by page using Apache PDFBox.
- Configure chunk size and overlap before ingestion.
- Generate vector embeddings with Google's `gemini-embedding-001`.
- Retrieve up to five relevant chunks for a question.
- Generate context-grounded answers with Google's `gemini-2.0-flash`.
- Ask questions about one selected PDF or across all uploaded PDFs.
- Inspect source chunks, page numbers, and similarity scores.
- Delete one document or clear all in-memory documents.

## Technology Stack

| Area | Technologies |
|---|---|
| Language | Java 21 |
| Backend | Spring Boot 4.1.0, Spring Web |
| RAG / embeddings | LangChain4j 1.17.2, Gemini |
| PDF processing | Apache PDFBox 3.0.3 |
| Frontend | HTML, CSS, JavaScript |
| Build | Maven, Maven Wrapper |

## How it works

1. **Upload:** The browser sends a PDF to the Spring Boot API.
2. **Extract:** PDFBox extracts readable text one page at a time.
3. **Chunk:** The service splits page text into overlapping character-based chunks and stores page/document metadata with each chunk.
4. **Embed:** Gemini creates an embedding for every chunk.
5. **Index:** The embeddings and text segments are stored in an isolated in-memory embedding store for that document.
6. **Retrieve:** A user's question is embedded. The service searches the selected document or all documents and selects up to five highest-scoring chunks.
7. **Answer:** The retrieved context and question are sent to Gemini Flash. The prompt instructs the model to answer from the supplied context and say when the information is not present.
8. **Citations:** The API returns the answer with source text, page number, document name and similarity score.

## Prerequisites

- Java 21
- Internet access for Gemini API requests
- A Google Gemini API key
- Git (to clone the repository)

## Run locally

### 1. Clone the repository

```bash
git clone https://github.com/chanakya9182/DocMind-AI-PDF-Chat-Assistant.git
cd DocMind-AI-PDF-Chat-Assistant
```

### 2. Configure your Gemini API key

The application accepts a key from the browser's **Gemini API Key** field. The frontend sends it in the `X-Gemini-API-Key` request header.

Alternatively, configure the environment variable on the machine running Spring Boot.

**Windows PowerShell**
```powershell
$env:GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
```

**macOS / Linux**
```bash
export GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
```

Do not commit API keys to the repository or paste them into source files.

### 3. Start the application

**Windows**
```powershell
.\mvnw.cmd spring-boot:run
```

**macOS / Linux**
```bash
./mvnw spring-boot:run
```

The Maven Wrapper downloads/uses the Maven distribution configured by the wrapper when needed.

### 4. Open the application

Visit [http://localhost:8080](http://localhost:8080).

## REST API

All endpoints use the `/api/pdf` base path.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/pdf/documents` | List documents currently held in memory |
| POST | `/api/pdf/upload` | Upload and index a PDF |
| POST | `/api/pdf/chat` | Ask a question about uploaded documents |
| DELETE | `/api/pdf/documents/{id}` | Delete one in-memory document |
| DELETE | `/api/pdf/documents` | Clear all in-memory documents |

### Upload a PDF

Send a multipart/form-data request with a `file` field. Optional parameters are `chunkSize` (default `800`) and `chunkOverlap` (default `100`). The optional `X-Gemini-API-Key` header overrides the server environment key for that request.

Example:

```bash
curl -X POST "http://localhost:8080/api/pdf/upload?chunkSize=800&chunkOverlap=100" \
  -H "X-Gemini-API-Key: YOUR_GEMINI_API_KEY" \
  -F "file=@document.pdf"
```

### Chat with documents

Send JSON containing `message`, `documentId` and optionally `apiKey`. Use `"all"` for `documentId` to search across all currently uploaded PDFs, or provide a specific document ID returned by the upload endpoint.

```bash
curl -X POST "http://localhost:8080/api/pdf/chat" \
  -H "Content-Type: application/json" \
  -H "X-Gemini-API-Key: YOUR_GEMINI_API_KEY" \
  -d '{
    "message": "Summarize the main points",
    "documentId": "all"
  }'
```

The response includes an `answer` and a `sources` array. Each source contains the matched text, page number, similarity score and document name.

## Project structure

```text
src/
├── main/
│   ├── java/com/example/pdfchat/
│   │   ├── controller/
│   │   │   └── PdfController.java
│   │   ├── dto/
│   │   │   ├── ChatRequest.java
│   │   │   ├── ChatResponse.java
│   │   │   └── DocumentInfo.java
│   │   ├── service/
│   │   │   └── PdfService.java
│   │   └── PdfchatApplication.java
│   └── resources/
│       ├── application.properties
│       └── static/
│           ├── index.html
│           ├── style.css
│           └── app.js
└── test/
    └── java/com/example/pdfchat/
        └── PdfchatApplicationTests.java
```

## Current limitations

- The embedding store and document metadata exist only in application memory; restarting the backend clears uploaded documents.
- PDF text extraction depends on readable/selectable text. OCR for scanned image-only PDFs is not implemented.
- Authentication, user-specific document ownership and persistent chat history are not implemented.
- Gemini API access requires a valid API key and network connectivity.
- The application currently retrieves up to five chunks; answers should be checked against the displayed source passages for important decisions.

## Potential future enhancements

- Persistent vector storage and document metadata.
- User authentication and per-user document collections.
- OCR for scanned PDFs.
- Persistent chat history and export.
- Automated tests for upload, retrieval and API error handling.

## Author

**Chanakya Srinivas**

- GitHub: [@chanakya9182](https://github.com/chanakya9182)
- LinkedIn: [chanakya9182](https://www.linkedin.com/in/chanakya9182)
- Email: [chanakyasrinivas12@gmail.com](mailto:chanakyasrinivas12@gmail.com)

---

If you find this project useful, consider giving the repository a star.
