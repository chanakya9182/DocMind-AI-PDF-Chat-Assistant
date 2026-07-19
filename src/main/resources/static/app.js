// Core Frontend State and Logic for AetherPDF

document.addEventListener('DOMContentLoaded', () => {
    // State Variables
    let uploadedDocuments = [];
    let selectedDocumentId = 'all';
    let isUploading = false;
    let isChatting = false;

    // DOM Elements - Settings & Config
    const apiKeyInput = document.getElementById('api-key-input');
    const toggleKeyVisibilityBtn = document.getElementById('toggle-key-visibility');
    const chunkSizeInput = document.getElementById('chunk-size-input');
    const chunkSizeVal = document.getElementById('chunk-size-val');
    const chunkOverlapInput = document.getElementById('chunk-overlap-input');
    const chunkOverlapVal = document.getElementById('chunk-overlap-val');

    // DOM Elements - Upload
    const dropZone = document.getElementById('drop-zone');
    const fileInput = document.getElementById('file-input');
    const progressContainer = document.getElementById('upload-progress-container');
    const progressFilename = document.getElementById('upload-filename');
    const progressPercent = document.getElementById('upload-percent');
    const progressBarFill = document.getElementById('upload-progress-bar');
    const progressStatusText = document.getElementById('upload-status');

    // DOM Elements - Document List
    const documentList = document.getElementById('document-list');
    const clearAllDocsBtn = document.getElementById('clear-all-docs-btn');

    // DOM Elements - Chat Workspace
    const docSelect = document.getElementById('doc-select');
    const clearChatBtn = document.getElementById('clear-chat-btn');
    const chatThread = document.getElementById('chat-thread');
    const welcomeScreen = document.getElementById('welcome-screen');
    const chatInput = document.getElementById('chat-input');
    const sendBtn = document.getElementById('send-btn');
    const toast = document.getElementById('toast');

    // Initialize Marked options for markdown parsing
    marked.setOptions({
        breaks: true,
        gfm: true
    });

    // ----------------------------------------------------
    // INITIALIZATION & API KEY
    // ----------------------------------------------------

    // Load saved API key from SessionStorage on load
    const savedKey = sessionStorage.getItem('gemini_api_key');
    if (savedKey) {
        apiKeyInput.value = savedKey;
    }

    // Toggle API Key visibility
    toggleKeyVisibilityBtn.addEventListener('click', () => {
        const isPassword = apiKeyInput.type === 'password';
        apiKeyInput.type = isPassword ? 'text' : 'password';
        const icon = toggleKeyVisibilityBtn.querySelector('i');
        icon.className = isPassword ? 'fa-regular fa-eye' : 'fa-regular fa-eye-slash';
    });

    // Save API key on change
    apiKeyInput.addEventListener('input', () => {
        sessionStorage.setItem('gemini_api_key', apiKeyInput.value.trim());
    });

    // ----------------------------------------------------
    // CHUNK SETTING SLIDERS
    // ----------------------------------------------------
    chunkSizeInput.addEventListener('input', () => {
        chunkSizeVal.textContent = `${chunkSizeInput.value} chars`;
        // Ensure overlap is always less than chunk size
        const sizeVal = parseInt(chunkSizeInput.value);
        const overlapVal = parseInt(chunkOverlapInput.value);
        if (overlapVal >= sizeVal) {
            chunkOverlapInput.value = Math.max(0, sizeVal - 100);
            chunkOverlapVal.textContent = `${chunkOverlapInput.value} chars`;
        }
        chunkOverlapInput.max = sizeVal - 50;
    });

    chunkOverlapInput.addEventListener('input', () => {
        chunkOverlapVal.textContent = `${chunkOverlapInput.value} chars`;
    });

    // ----------------------------------------------------
    // FILE UPLOAD AND DRAG-AND-DROP
    // ----------------------------------------------------
    
    // Click drop-zone to browse files
    dropZone.addEventListener('click', () => {
        if (!isUploading) {
            fileInput.click();
        }
    });

    fileInput.addEventListener('change', (e) => {
        if (e.target.files.length > 0) {
            handleFileUpload(e.target.files[0]);
        }
    });

    // Drag-over states
    ['dragenter', 'dragover'].forEach(eventName => {
        dropZone.addEventListener(eventName, (e) => {
            e.preventDefault();
            if (!isUploading) {
                dropZone.classList.add('dragover');
            }
        }, false);
    });

    ['dragleave', 'drop'].forEach(eventName => {
        dropZone.addEventListener(eventName, (e) => {
            e.preventDefault();
            dropZone.classList.remove('dragover');
        }, false);
    });

    dropZone.addEventListener('drop', (e) => {
        if (isUploading) return;
        const dt = e.dataTransfer;
        const files = dt.files;
        if (files.length > 0) {
            handleFileUpload(files[0]);
        }
    });

    // Upload processing
    function handleFileUpload(file) {
        if (!file.name.toLowerCase().endsWith('.pdf')) {
            showToast('Only PDF files are supported.', 'error');
            return;
        }

        isUploading = true;
        progressContainer.classList.remove('hidden');
        progressFilename.textContent = file.name;
        progressPercent.textContent = '0%';
        progressBarFill.style.width = '0%';
        progressStatusText.textContent = 'Reading PDF...';

        const formData = new FormData();
        formData.append('file', file);
        formData.append('chunkSize', chunkSizeInput.value);
        formData.append('chunkOverlap', chunkOverlapInput.value);

        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/pdf/upload', true);

        // Include Gemini API Key header if provided in UI
        const customApiKey = apiKeyInput.value.trim();
        if (customApiKey) {
            xhr.setRequestHeader('X-Gemini-API-Key', customApiKey);
        }

        // Track upload progress
        xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) {
                const percent = Math.round((e.loaded / e.total) * 100);
                // First 50% is upload, next 50% is backend processing
                const progressPercentage = Math.round(percent / 2);
                progressPercent.textContent = `${progressPercentage}%`;
                progressBarFill.style.width = `${progressPercentage}%`;
                progressStatusText.textContent = 'Uploading file to server...';
            }
        };

        xhr.onload = () => {
            if (xhr.status === 200) {
                // Success
                progressPercent.textContent = '100%';
                progressBarFill.style.width = '100%';
                progressStatusText.textContent = 'Ingested successfully!';
                
                showToast('Document processed and embedded successfully!', 'success');
                fileInput.value = ''; // clear input
                
                setTimeout(() => {
                    progressContainer.classList.add('hidden');
                    isUploading = false;
                    fetchDocuments();
                }, 1000);
            } else {
                // Failure
                let errMsg = 'Failed to process document.';
                try {
                    const res = JSON.parse(xhr.responseText);
                    if (res.error) errMsg = res.error;
                } catch(err) {}

                progressStatusText.textContent = 'Failed to ingest.';
                progressBarFill.classList.add('error');
                showToast(errMsg, 'error');
                
                setTimeout(() => {
                    progressContainer.classList.add('hidden');
                    isUploading = false;
                }, 4000);
            }
        };

        xhr.onerror = () => {
            progressStatusText.textContent = 'Network error.';
            showToast('A network error occurred while uploading.', 'error');
            setTimeout(() => {
                progressContainer.classList.add('hidden');
                isUploading = false;
            }, 3000);
        };

        // Simulate backend embedding stage (50% -> 95%) since embedding generation is synchronous and takes time
        let simulatedPercent = 50;
        const progressTimer = setInterval(() => {
            if (!isUploading) {
                clearInterval(progressTimer);
                return;
            }
            if (simulatedPercent < 95) {
                simulatedPercent += Math.floor(Math.random() * 5) + 1;
                progressPercent.textContent = `${simulatedPercent}%`;
                progressBarFill.style.width = `${simulatedPercent}%`;
                
                if (simulatedPercent > 80) {
                    progressStatusText.textContent = 'Generating Gemini Vector Embeddings...';
                } else if (simulatedPercent > 60) {
                    progressStatusText.textContent = 'Parsing text content...';
                }
            } else {
                clearInterval(progressTimer);
            }
        }, 400);

        xhr.send(formData);
    }

    // ----------------------------------------------------
    // GET & RENDER DOCUMENTS
    // ----------------------------------------------------
    function fetchDocuments() {
        const headers = {};
        const customApiKey = apiKeyInput.value.trim();
        if (customApiKey) {
            headers['X-Gemini-API-Key'] = customApiKey;
        }

        fetch('/api/pdf/documents', { headers })
            .then(res => res.json())
            .then(data => {
                uploadedDocuments = data;
                renderDocuments();
                updateChatInterfaceState();
            })
            .catch(err => {
                console.error('Error fetching documents:', err);
                showToast('Failed to load document list from server.', 'error');
            });
    }

    function renderDocuments() {
        // Render document dropdown choices
        const prevSelected = docSelect.value;
        docSelect.innerHTML = '<option value="all">Search Across All Documents</option>';
        
        uploadedDocuments.forEach(doc => {
            const option = document.createElement('option');
            option.value = doc.documentId;
            option.textContent = doc.name;
            docSelect.appendChild(option);
        });

        // Restore selected item if it still exists
        if (uploadedDocuments.some(d => d.documentId === prevSelected)) {
            docSelect.value = prevSelected;
        } else {
            docSelect.value = 'all';
        }
        selectedDocumentId = docSelect.value;

        // Render documents in the sidebar
        if (uploadedDocuments.length === 0) {
            documentList.innerHTML = '<div class="empty-list-msg">No documents loaded yet.</div>';
            clearAllDocsBtn.classList.add('hidden');
            return;
        }

        clearAllDocsBtn.classList.remove('hidden');
        documentList.innerHTML = '';
        
        uploadedDocuments.forEach(doc => {
            const sizeInKb = (doc.size / 1024).toFixed(1);
            
            const docItem = document.createElement('div');
            docItem.className = 'doc-item';
            docItem.innerHTML = `
                <i class="fa-regular fa-file-pdf doc-item-icon"></i>
                <div class="doc-item-details">
                    <span class="doc-item-name" title="${doc.name}">${doc.name}</span>
                    <div class="doc-item-meta">
                        <span>${sizeInKb} KB</span>
                        <span>•</span>
                        <span>${doc.chunkCount} chunks</span>
                    </div>
                </div>
                <button class="doc-item-delete" data-id="${doc.documentId}" title="Delete document">
                    <i class="fa-regular fa-trash-can"></i>
                </button>
            `;

            // Delete event
            docItem.querySelector('.doc-item-delete').addEventListener('click', (e) => {
                e.stopPropagation();
                const docId = e.currentTarget.getAttribute('data-id');
                deleteDoc(docId);
            });

            documentList.appendChild(docItem);
        });
    }

    function deleteDoc(docId) {
        fetch(`/api/pdf/documents/${docId}`, {
            method: 'DELETE'
        })
        .then(res => {
            if (res.ok) {
                showToast('Document removed.', 'success');
                fetchDocuments();
            } else {
                showToast('Failed to delete document.', 'error');
            }
        })
        .catch(err => {
            console.error('Error deleting document:', err);
            showToast('Error deleting document.', 'error');
        });
    }

    // Clear All Documents
    clearAllDocsBtn.addEventListener('click', () => {
        if (confirm('Are you sure you want to delete all uploaded documents? This will reset the vector database.')) {
            fetch('/api/pdf/documents', {
                method: 'DELETE'
            })
            .then(res => {
                if (res.ok) {
                    showToast('All documents cleared.', 'success');
                    fetchDocuments();
                } else {
                    showToast('Failed to clear documents.', 'error');
                }
            })
            .catch(err => {
                console.error('Error clearing documents:', err);
                showToast('Error clearing documents.', 'error');
            });
        }
    });

    // ----------------------------------------------------
    // CHAT MANAGEMENT
    // ----------------------------------------------------
    
    docSelect.addEventListener('change', () => {
        selectedDocumentId = docSelect.value;
    });

    function updateChatInterfaceState() {
        const hasDocs = uploadedDocuments.length > 0;
        chatInput.disabled = !hasDocs;
        sendBtn.disabled = !hasDocs;
        
        if (hasDocs) {
            chatInput.placeholder = 'Ask a question about the uploaded document(s)...';
        } else {
            chatInput.placeholder = 'Upload a PDF to begin chatting...';
            // Show welcome screen if chat thread is empty
            if (chatThread.children.length <= 1) {
                welcomeScreen.classList.remove('hidden');
            }
        }
    }

    // Auto-grow textarea height
    chatInput.addEventListener('input', () => {
        chatInput.style.height = 'auto';
        chatInput.style.height = `${chatInput.scrollHeight}px`;
    });

    // Send on Enter (but allow Shift+Enter for newline)
    chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            submitChat();
        }
    });

    sendBtn.addEventListener('click', submitChat);

    function submitChat() {
        const message = chatInput.value.trim();
        if (!message || isChatting || uploadedDocuments.length === 0) return;

        isChatting = true;
        chatInput.value = '';
        chatInput.style.height = 'auto';
        chatInput.disabled = true;
        sendBtn.disabled = true;

        // Hide welcome screen
        welcomeScreen.classList.add('hidden');

        // Render User Message
        appendMessage('user', message);

        // Render Typing Indicator
        showTypingIndicator();

        // Build request body
        const chatReq = {
            message: message,
            documentId: selectedDocumentId
        };
        
        const customApiKey = apiKeyInput.value.trim();
        if (customApiKey) {
            chatReq.apiKey = customApiKey;
        }

        // Fetch AI Response
        fetch('/api/pdf/chat', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Gemini-API-Key': customApiKey
            },
            body: JSON.stringify(chatReq)
        })
        .then(res => {
            removeTypingIndicator();
            if (res.ok) {
                return res.json();
            } else {
                return res.json().then(data => {
                    throw new Error(data.error || 'Failed to generate answer.');
                });
            }
        })
        .then(data => {
            appendMessage('assistant', data.answer, data.sources);
        })
        .catch(err => {
            console.error('Error generating chat:', err);
            appendMessage('assistant', `⚠️ **Error:** ${err.message || 'An error occurred while communicating with Gemini.'}`);
        })
        .finally(() => {
            isChatting = false;
            updateChatInterfaceState();
            chatInput.focus();
        });
    }

    // Append Message to Thread
    function appendMessage(sender, text, sources = []) {
        const msgWrapper = document.createElement('div');
        msgWrapper.className = `msg-wrapper ${sender}`;

        const msgBubble = document.createElement('div');
        msgBubble.className = 'msg-bubble';
        
        if (sender === 'user') {
            msgBubble.textContent = text;
        } else {
            // Render markdown content
            msgBubble.innerHTML = marked.parse(text);
        }
        
        msgWrapper.appendChild(msgBubble);

        // If assistant has source citations, render collapsible source accordion
        if (sender === 'assistant' && sources && sources.length > 0) {
            const sourcesContainer = document.createElement('div');
            sourcesContainer.className = 'msg-sources';
            
            const triggerBtn = document.createElement('button');
            triggerBtn.className = 'sources-trigger';
            triggerBtn.innerHTML = `<i class="fa-solid fa-chevron-down"></i> Inspect Sources (${sources.length})`;
            
            const contentDiv = document.createElement('div');
            contentDiv.className = 'sources-content hidden';
            
            sources.forEach((source, index) => {
                const scorePercent = Math.round(source.similarityScore * 100);
                const scoreText = isNaN(scorePercent) ? '' : `<span class="source-score">(Relevance: ${scorePercent}%)</span>`;
                
                const sourceCard = document.createElement('div');
                sourceCard.className = 'source-card';
                sourceCard.innerHTML = `
                    <div class="source-card-header">
                        <span>Source #${index + 1}: ${source.documentName}</span>
                        <div>
                            ${scoreText}
                            <span class="source-badge">Page ${source.pageNumber}</span>
                        </div>
                    </div>
                    <div class="source-card-body">${escapeHtml(source.text)}</div>
                `;
                contentDiv.appendChild(sourceCard);
            });

            // Toggle sources visibility
            triggerBtn.addEventListener('click', () => {
                const isHidden = contentDiv.classList.contains('hidden');
                if (isHidden) {
                    contentDiv.classList.remove('hidden');
                    triggerBtn.classList.add('active');
                } else {
                    contentDiv.classList.add('hidden');
                    triggerBtn.classList.remove('active');
                }
            });

            sourcesContainer.appendChild(triggerBtn);
            sourcesContainer.appendChild(contentDiv);
            msgWrapper.appendChild(sourcesContainer);
        }

        chatThread.appendChild(msgWrapper);
        scrollChatThreadToBottom();
    }

    // Typing Loader indicator helpers
    function showTypingIndicator() {
        const typingWrapper = document.createElement('div');
        typingWrapper.className = 'msg-wrapper assistant';
        typingWrapper.id = 'typing-indicator';

        const bubble = document.createElement('div');
        bubble.className = 'msg-bubble loading-bubble';
        bubble.innerHTML = `
            <div class="dot"></div>
            <div class="dot"></div>
            <div class="dot"></div>
        `;
        
        typingWrapper.appendChild(bubble);
        chatThread.appendChild(typingWrapper);
        scrollChatThreadToBottom();
    }

    function removeTypingIndicator() {
        const indicator = document.getElementById('typing-indicator');
        if (indicator) {
            indicator.remove();
        }
    }

    function scrollChatThreadToBottom() {
        chatThread.scrollTo({
            top: chatThread.scrollHeight,
            behavior: 'smooth'
        });
    }

    // Clear conversation window
    clearChatBtn.addEventListener('click', () => {
        // Keep only welcome screen if no documents, otherwise empty chat
        const welcomeHtml = welcomeScreen.outerHTML;
        chatThread.innerHTML = welcomeHtml;
        const newWelcome = document.getElementById('welcome-screen');
        
        if (uploadedDocuments.length === 0) {
            newWelcome.classList.remove('hidden');
        } else {
            newWelcome.classList.add('hidden');
        }
        showToast('Chat history cleared.', 'success');
    });

    // ----------------------------------------------------
    // UTILITY HELPERS
    // ----------------------------------------------------
    
    // Toast Alert
    let toastTimeout;
    function showToast(message, type = 'info') {
        clearTimeout(toastTimeout);
        toast.textContent = message;
        toast.className = `toast ${type}`;
        toast.classList.remove('hidden');
        
        // Add matching icon
        let iconHtml = '';
        if (type === 'success') {
            iconHtml = '<i class="fa-solid fa-circle-check"></i> ';
        } else if (type === 'error') {
            iconHtml = '<i class="fa-solid fa-circle-exclamation"></i> ';
        }
        toast.innerHTML = iconHtml + message;

        toastTimeout = setTimeout(() => {
            toast.classList.add('hidden');
        }, 4000);
    }

    // HTML escape utility
    function escapeHtml(text) {
        const map = {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#039;'
        };
        return text.replace(/[&<>"']/g, function(m) { return map[m]; });
    }

    // ----------------------------------------------------
    // INITIAL LOAD ACTIONS
    // ----------------------------------------------------
    fetchDocuments();
});
