// Replaced Gemini API usage with a llama-3 compatible local endpoint call
export default class GeminiTextGeneration {
    constructor() {
        // Local endpoint used by the existing app.js; keep same host/port so it works with the UI
        this.apiEndpoint = 'http://localhost:11434/api/generate';
        this.model = 'llama3';
        this.prompt = '';
    }

    setModel(model) {
        this.model = model;
    }

    setPrompt(prompt) {
        this.prompt = prompt;
    }

    getPrompt() {
        return this.prompt;
    }

    getModel() {
        return this.model;
    }

    /**
     * Calls the local generate endpoint used by app.js. Returns the text portion or null on error.
     */
    async generateText() {
        try {
            const response = await fetch(this.apiEndpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ model: this.model, prompt: this.prompt, stream: false })
            });

            if (!response.ok) {
                CLog(`Generation endpoint returned ${response.status}`);
                return null;
            }

            const result = await response.json();
            // The local API used in app.js returns a field named `response` for the text.
            return result.response ?? result.text ?? JSON.stringify(result);
        } catch (e) {
            CLog(`Error calling generation endpoint: ${e.message}`);
            return null;
        }
    }
}
