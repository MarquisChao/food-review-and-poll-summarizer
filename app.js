/* * This is where all the behaviors, UI interactions, and app logic are tied together. */

// Import the summarizers and runners we need. Gemini/FileHelper are used in other modules.
import FoodReviewSummarizer from './FoodReviewSummarizer.js';
import FoodReviewRunner from './FoodReviewRunner.js';
import PollSummarizer from './PollSummarizer.js';
import PollRunner from './PollRunner.js';
import './cssadjusting.js';

// Initialize summarizers and mode
const summarizer = new FoodReviewSummarizer();
const pollSummarizer = new PollSummarizer();
let currentMode = 'food'; // 'food' or 'poll'

// Handle folder selection
document.getElementById('folderInput').addEventListener('change', (event) => {
    const files = event.target.files;
    const allFiles = Array.from(files);
    const textFiles = allFiles.filter(file => file.name && file.name.toLowerCase().endsWith('.txt'));
    
    // Update the UI to show selected files
    const selectedFilesDiv = document.getElementById('selectedFiles');
    if (currentMode === 'poll') {
        // For polls, include all files (poll data may not have .txt extension)
        if (allFiles.length > 0) {
            selectedFilesDiv.textContent = `Selected ${allFiles.length} files: ${allFiles.map(f => f.name).join(', ')}`;
            pollSummarizer.setPollFiles(allFiles);
        } else {
            selectedFilesDiv.textContent = 'No files selected';
        }
    } else {
        if (textFiles.length > 0) {
            selectedFilesDiv.textContent = `Selected ${textFiles.length} text files: ${textFiles.map(f => f.name).join(', ')}`;
            summarizer.setReviewFiles(textFiles);
        } else {
            selectedFilesDiv.textContent = 'No text files selected';
        }
    }
    // Clear any previous UI progress lists
    const fp = document.getElementById('fileProgressList'); if (fp) fp.innerHTML = '';
    const sr = document.getElementById('summaryResultsList'); if (sr) sr.innerHTML = '';
    const cp = document.getElementById('condenseProgressList'); if (cp) cp.innerHTML = '';
});
// Expose CLog function globally for other modules
window.CLog = function(input) {
    const debugConsole = document.getElementById('debugConsole');
    if (!debugConsole) return console.log(input); // Fallback to regular console

    const div = document.createElement('div');
    div.textContent = typeof input === 'string' ? input : JSON.stringify(input);
    debugConsole.appendChild(div);
    debugConsole.scrollTop = debugConsole.scrollHeight;
    
    // Also log to browser console for development
    console.log(input);
};

// (runSummarizer defined below as a single, centralized function)

// Status update helper
function updateStatus(message) {
    const status = document.getElementById('status');
    if (status) status.textContent = `Status: ${message}`;
}

// cd C:\Users\marcu\Downloads\apiTesting
//http-server or npx http-server -p 8080
//go to http://localhost:8080/
const API_ENDPOINT = 'http://localhost:11434/api/generate';
const MODEL_NAME = 'llama3'; // Ensure this model is pulled in Ollama

async function getLlamaResponse() {
    const prompt = document.getElementById('promptInput').value;
    const outputElement = document.getElementById('aiOutput');

    if (!prompt) {
        outputElement.innerText = "Please enter a prompt.";
        updateStatus('Waiting for input');
        return;
    }

    updateStatus('Generating response...');
    outputElement.innerText = "Generating response... (This may take a moment)";
    CLog(`Generating response for prompt: ${prompt}`);

    const data = {
        model: MODEL_NAME,
        prompt: prompt,
        stream: false // Set to false to get the full response at once
    };

    try {
        const response = await fetch(API_ENDPOINT, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(data)
        });

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const result = await response.json();

        // The response text is typically in the 'response' field for the /generate endpoint
        const aiText = result.response;

        outputElement.innerText = aiText;

    } catch (error) {
        console.error('Error fetching Llama response:', error);
        outputElement.innerText = `Error: Could not connect to the local AI server. Make sure 'ollama serve' is running. Details: ${error.message}`;
    } 
}

// Expose a convenience function to run the summarizer flow from the UI/console.
async function runSummarizer() {
    const outputElement = document.getElementById('aiOutput');
    outputElement.innerText = 'Running summarizer...';
    updateStatus('Starting summarizer...');
    CLog('Starting review summarization process');
    /*temporarily disables button until its finished summarizing. */
    document.getElementById('summarizerButton').disabled = true;

    try {
            let result = null;
            if (currentMode === 'poll') {
                result = await PollRunner.action(pollSummarizer);
            } else {
                result = await FoodReviewRunner.action(summarizer);
            }
        outputElement.innerText = 'Summarizer finished; downloaded summary (if available).';
        updateStatus('Summary complete');
        document.getElementById('summarizerButton').disabled = false;
        CLog('Summary process completed successfully');

        // If dashboard module is loaded, update it with the returned data
        try {
            if (window.updateDashboard && typeof window.updateDashboard === 'function') {
                window.updateDashboard(result);
            }
        } catch (e) {
            CLog('Error updating dashboard: ' + e.message);
        }
    } catch (e) {
        CLog(`Error running summarizer: ${e.message}`);
        console.error('Error running summarizer', e);
        outputElement.innerText = 'Error running summarizer. Check debug console.';
        updateStatus('Error: Summarization failed');
    }
}

// Attach to global so index.html button onclick can call it if desired.
window.getLlamaResponse = getLlamaResponse;
window.runSummarizer = runSummarizer;

// UI helper: update per-file summarized results
window.updateSummaryResults = function(fileName, rating, reasonOrCmd) {
    const list = document.getElementById('summaryResultsList');
    if (!list) return;
    if (reasonOrCmd === 'clear' || fileName === null) { list.innerHTML = ''; return; }
    let li = list.querySelector(`li[data-file="${CSS.escape(fileName)}"]`);
    if (!li) {
        li = document.createElement('li');
        li.setAttribute('data-file', fileName);
        li.style.padding = '4px 6px';
        li.style.borderBottom = '1px solid #f1f5f9';
        const nameSpan = document.createElement('span'); nameSpan.textContent = fileName; nameSpan.style.fontWeight = '600';
        const infoSpan = document.createElement('span'); infoSpan.style.marginLeft = '8px'; infoSpan.className = 'summary-info';
        li.appendChild(nameSpan); li.appendChild(infoSpan); list.appendChild(li);
    }
    const infoSpan = li.querySelector('.summary-info');
    infoSpan.textContent = rating ? `Rating: ${rating} — ${reasonOrCmd || ''}` : (reasonOrCmd || 'No summary');
};

// UI helper: update condense progress per rating level
window.updateCondenseProgress = function(ratingLevel, status, detail) {
    const list = document.getElementById('condenseProgressList');
    if (!list) return;
    if (status === 'clear' || ratingLevel === null) { list.innerHTML = ''; return; }
    let li = list.querySelector(`li[data-rating="${ratingLevel}"]`);
    if (!li) {
        li = document.createElement('li');
        li.setAttribute('data-rating', ratingLevel);
        li.style.padding = '6px';
        li.style.borderBottom = '1px solid #f1f5f9';
        const title = document.createElement('div'); title.textContent = `Rating ${ratingLevel}`; title.style.fontWeight = '600';
        const statusDiv = document.createElement('div'); statusDiv.className = 'condense-status'; statusDiv.style.marginTop = '4px';
        const detailsDiv = document.createElement('div'); detailsDiv.className = 'condense-details'; detailsDiv.style.marginTop = '6px'; detailsDiv.style.fontSize = '13px';
        li.appendChild(title); li.appendChild(statusDiv); li.appendChild(detailsDiv); list.appendChild(li);
    }
    const statusDiv = li.querySelector('.condense-status');
    const detailsDiv = li.querySelector('.condense-details');
    if (status === 'start') {
        statusDiv.textContent = 'Processing...';
        statusDiv.style.color = '#2563eb';
    } else if (status === 'group') {
        // append a detail line
        const d = document.createElement('div'); d.textContent = detail || ''; d.style.padding = '4px 0'; detailsDiv.appendChild(d);
    } else if (status === 'done') {
        statusDiv.textContent = `Done${detail ? ': ' + detail : ''}`;
        statusDiv.style.color = '#16a34a';
    } else if (status === 'error') {
        statusDiv.textContent = `Error${detail ? ': ' + detail : ''}`;
        statusDiv.style.color = '#dc2626';
    }
};

// UI helper: update per-file read progress (success/error)
window.updateFileProgress = function(fileName, status) {
    const list = document.getElementById('fileProgressList');
    if (!list) return;
    if (status === 'clear' || fileName === null) { list.innerHTML = ''; return; }
    let li = list.querySelector(`li[data-file="${CSS.escape(fileName)}"]`);
    if (!li) {
        li = document.createElement('li');
        li.setAttribute('data-file', fileName);
        li.style.padding = '4px 6px';
        li.style.borderBottom = '1px solid #f1f5f9';
        li.style.display = 'flex'; li.style.justifyContent = 'space-between';
        const nameSpan = document.createElement('span'); nameSpan.textContent = fileName; nameSpan.style.flex = '1';
        const statusSpan = document.createElement('span'); statusSpan.className = 'file-status'; statusSpan.style.marginLeft = '12px';
        li.appendChild(nameSpan); li.appendChild(statusSpan); list.appendChild(li);
    }
    const statusSpan = li.querySelector('.file-status');
    if (status === 'success') { statusSpan.textContent = '✓'; statusSpan.style.color = '#16a34a'; }
    else if (status === 'error') { statusSpan.textContent = '✖'; statusSpan.style.color = '#ef4444'; }
    else { statusSpan.textContent = status; statusSpan.style.color = '#374151'; }
};

// Toggle visibility of a section body by id (used by collapsible headers)
window.toggleSection = function(bodyId) {
    try {
        const body = document.getElementById(bodyId);
        if (!body) return;
        const btn = document.querySelector(`button[data-target="${bodyId}"]`);
        if (body.style.display === 'none') {
            body.style.display = '';
            if (btn) { btn.textContent = 'Hide'; btn.setAttribute('aria-expanded','true'); }
        } else {
            body.style.display = 'none';
            if (btn) { btn.textContent = 'Show'; btn.setAttribute('aria-expanded','false'); }
        }
    } catch (e) {
        CLog(`toggleSection error: ${e.message}`);
    }
};

// Mode switching: handle user request to switch summarizers
window.handleModeChange = function(requestedMode) {
    if (!requestedMode) return;
    if (requestedMode === currentMode) return; // nothing to do
    const ok = window.confirm('By switching, you are going to lose the folder or any changes done in this summarizer. Are you sure?');
    const select = document.getElementById('modeSelect');
    if (!ok) {
        // revert selection
        if (select) select.value = currentMode;
        return;
    }
    // proceed with switch
    setMode(requestedMode);
};

function setMode(mode) {
    currentMode = mode === 'poll' ? 'poll' : 'food';
    // Update page header to reflect selected mode
    try {
        const h1 = document.querySelector('h1');
        if (h1) h1.textContent = currentMode === 'poll' ? 'Poll Summarizer' : 'Food Review Summarizer';
    } catch (e) { CLog('Error updating header: ' + e.message); }
    // Clear UI and stored files
    const selectedFilesDiv = document.getElementById('selectedFiles'); if (selectedFilesDiv) selectedFilesDiv.textContent = '';
    document.getElementById('folderInput').value = null;
    const fp = document.getElementById('fileProgressList'); if (fp) fp.innerHTML = '';
    const sr = document.getElementById('summaryResultsList'); if (sr) sr.innerHTML = '';
    const cp = document.getElementById('condenseProgressList'); if (cp) cp.innerHTML = '';
    // reset internal summarizers
    summarizer.setReviewFiles([]);
    pollSummarizer.setPollFiles([]);
    // Update chart title default
    const titleEl = document.getElementById('chartTitle'); if (titleEl) titleEl.textContent = mode === 'poll' ? 'Poll Results' : 'Rating Distribution';
}

// Initialize header and chart title to current mode on load
try { setMode(currentMode); } catch (e) { CLog('Error initializing mode: ' + e.message); }
