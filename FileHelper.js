export default class FileHelper {
    /**
     * Attempts to read a text file. Accepts either a URL string or a File/Blob-like object.
     * Returns the file text or null on error.
     * @param {string|File|Blob} fileInput
     */
    static async getTextFromFile(fileInput) {
        try {
            let text;
            // Some environments may not share the same File constructor across realms
            // so prefer duck-typing: if the input has a .text() method, treat it as a File/Blob
            if (fileInput && typeof fileInput === 'object' && typeof fileInput.text === 'function') {
                // Handle File/Blob-like object from file input
                text = await fileInput.text();
                const name = fileInput.name || (fileInput.path || 'unknown');
                CLog(`Successfully read file: ${name}`);
            } else if (typeof fileInput === 'string') {
                // Handle URL string
                const resp = await fetch(fileInput);
                if (!resp.ok) {
                    CLog(`Failed to fetch ${fileInput}: status ${resp.status}`);
                    return null;
                }
                text = await resp.text();
                CLog(`Successfully read file: ${fileInput}`);
            } else {
                CLog(`Invalid file input passed to getTextFromFile: ${String(fileInput)}`);
                return null;
            }
            return text;
        } catch (e) {
            let displayName = '';
            try {
                if (fileInput && typeof fileInput === 'object') displayName = fileInput.name || String(fileInput);
                else displayName = String(fileInput);
            } catch (ex) {
                displayName = 'unknown';
            }
            CLog(`Error reading file ${displayName}: ${e.message}`);
            return null;
        }
    }

    /**
     * Triggers a download of a text file (works from the browser).
     */
    static writeLocalTextFile(fileName, content) {
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        CLog(`File written (download started): ${fileName}`);
    }
}
