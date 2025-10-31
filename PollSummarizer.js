import FileHelper from './FileHelper.js';
import GeminiTextGeneration from './GeminiTextGeneration.js';
import CondensedReviewBatch from './CondensedReviewBatch.js';

export default class PollSummarizer {
    constructor() {
        this.pollFiles = [];
        this.question = '';
        // Array of rows: [choiceLabel, reason, fileNameString]
        this.arrayChoiceAndReason = null;
    }

    setPollFiles(files) {
        this.pollFiles = Array.from(files).filter(f => (f.name || '').toLowerCase().endsWith('.txt'));
        this.pollFiles.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }

    getPollFiles() { return this.pollFiles; }

    toString() { return `PollSummarizer with files: ${this.pollFiles.map(f => f.name).join(', ')}`; }

    async summarizePolls() {
        if (!this.pollFiles || this.pollFiles.length === 0) {
            CLog('No poll files selected.');
            return null;
        }

        // locate question prompt file (if present)
        for (const f of this.pollFiles) {
            const n = (f.name || '').toLowerCase();
            if (n.includes('question_prompt') || n === 'question_prompt.txt' || n === 'question_prompt') {
                const txt = await FileHelper.getTextFromFile(f);
                if (txt) this.question = txt.trim();
                break;
            }
        }

        // Build prompt to extract choice + reason JSON for each response
        let prompt = `Extract the poll choice and the main reason from each respondent's text.` +
            ` Provide the output as a JSON array where each element is an object with properties: ` +
            `"pollNumber", "choice", "reason", and "fileName". ` +
            `The "choice" should be the respondent's selected answer exactly as written, and "reason" should be the single most important reason (up to 12 words).` +
            ` Example: [{"pollNumber":1, "choice":"Option A", "reason":"Liked the speed of service", "fileName":"resp1.txt"}, ...]` +
            `\nHere is the poll question (if available):\n${this.question || '(No question found)'}\n\n`;

        // Append each response file's text
        let responseIndex = 0;
        for (let i = 0; i < this.pollFiles.length; i++) {
            const f = this.pollFiles[i];
            const nameLower = (f.name || '').toLowerCase();
            if (nameLower.includes('question_prompt')) continue; // skip question prompt

            try {
                const txt = await FileHelper.getTextFromFile(f);
                if (txt == null) {
                    CLog(`Failed to read poll file: ${f.name}`);
                    if (window.updateFileProgress && typeof window.updateFileProgress === 'function') {
                        window.updateFileProgress(f.name, 'error');
                    }
                    continue;
                }
                responseIndex++;
                prompt += `Response ${responseIndex} (file:${f.name}): ${txt}\n`;
                if (window.updateFileProgress && typeof window.updateFileProgress === 'function') {
                    window.updateFileProgress(f.name, 'success');
                }
            } catch (err) {
                CLog(`Failed to read poll file: ${f.name} - ${err.message}`);
                if (window.updateFileProgress && typeof window.updateFileProgress === 'function') {
                    window.updateFileProgress(f.name, 'error');
                }
            }
        }

        prompt += '\nEnd of responses.';

        const gemini = new GeminiTextGeneration();
        gemini.setPrompt(prompt);
        const retrievedResponse = await gemini.generateText();
        CLog('Retrieved poll summary response: ' + String(retrievedResponse).slice(0, 200));

        // Parse the model response into an internal array
        this.arrayChoiceAndReason = this.parseSummaryResultsBoxArray(retrievedResponse || '');

        // Build label/count arrays for dashboard
        const labels = [];
        const counts = [];
        if (this.arrayChoiceAndReason) {
            const order = new Map();
            for (const row of this.arrayChoiceAndReason) {
                const choice = row[0] || 'Unknown';
                if (!order.has(choice)) order.set(choice, 0);
                order.set(choice, order.get(choice) + (row[2] ? (row[2].split(',').length) : 1));
            }
            for (const [k, v] of order.entries()) {
                labels.push(k);
                counts.push(v);
            }
        }

        return {
            // keep a human-readable report (pre-condense)
            finalSummaryReport: this.generateInterimReport(),
            question: this.question,
            choiceLabels: labels,
            choiceCounts: counts,
            type: 'poll'
        };
    }

    parseSummaryResultsBoxArray(pollSummaryText) {
        // We expect a JSON array in the model output. Build an array of rows [choice, reason, fileName]
        const parsed = [];
        try {
            const jsonMatch = String(pollSummaryText).match(/\[.*\]/s);
            if (!jsonMatch) {
                CLog('No JSON array found in poll summarization response.');
                return parsed;
            }
            const arr = JSON.parse(jsonMatch[0]);
            // Build a map from fileName -> aggregated rows (there may be multiple per file in some cases)
            for (const item of arr) {
                try {
                    const pollNumber = item.pollNumber || null;
                    const choice = item.choice || 'Unknown';
                    const reason = item.reason || '';
                    const fileName = item.fileName || (pollNumber ? `response_${pollNumber}.txt` : 'unknown.txt');
                    parsed.push([choice, reason, fileName]);
                } catch (e) { CLog('Error parsing item: ' + e.message); }
            }
        } catch (err) {
            CLog('Error parsing poll summary JSON: ' + err.message);
        }
        return parsed;
    }

    async condensePolls() {
        // Group the current arrayChoiceAndReason by choice label and ask the model to condense reasons per choice
        if (!this.arrayChoiceAndReason || this.arrayChoiceAndReason.length === 0) {
            CLog('No parsed poll choice/reason data to condense.');
            return;
        }

        const groups = new Map();
        for (const row of this.arrayChoiceAndReason) {
            const choice = row[0] || 'Unknown';
            const reason = row[1] || '';
            const file = row[2] || '';
            if (!groups.has(choice)) groups.set(choice, { reasons: [], files: [] });
            const g = groups.get(choice);
            if (reason) g.reasons.push(reason);
            if (file) g.files.push(file);
        }

        const condensedBatches = [];
        let choiceIndex = 0;
        for (const [choice, data] of groups.entries()) {
            choiceIndex++;
            if (window.updateCondenseProgress && typeof window.updateCondenseProgress === 'function') {
                window.updateCondenseProgress(choice, 'start');
            }

            const prompt = `Condense the following reasons provided by multiple respondents who all chose the same poll option: '${choice}'. ` +
                `Group similar reasons together and provide output as a JSON object with two arrays: 'condensedReasons' and 'additionalReasons'. ` +
                `Each condensedReasons item should be {"reason":"<condensed reason>", "files":["file1.txt","file2.txt"]}. ` +
                `Each additionalReasons item should be {"reason":"<unique reason>", "file":"file.txt"}. ` +
                `Here are the reasons and their originating files:\n` +
                data.reasons.map((r, idx) => `- [${data.files[idx] || ('file' + (idx+1))}]: ${r}`).join('\n') +
                `\nEnd of reasons.`;

            const gemini = new GeminiTextGeneration();
            gemini.setPrompt(prompt);
            let retrieved = await gemini.generateText();
            if (!retrieved) retrieved = '';
            CLog(`Condense response for choice '${choice}': ${String(retrieved).slice(0,200)}`);

            if (window.updateCondenseProgress && typeof window.updateCondenseProgress === 'function') {
                window.updateCondenseProgress(choice, 'group', 'Response received — parsing');
            }

            try {
                const clean = String(retrieved).replace(/\n/g, ' ').trim();
                const objMatch = clean.match(/\{(?:[^{}]|{[^{}]*})*\}/);
                if (!objMatch) {
                    CLog(`No JSON object found in condense response for choice ${choice}`);
                    continue;
                }
                const parsedObj = JSON.parse(objMatch[0]);

                // handle condensedReasons
                if (Array.isArray(parsedObj.condensedReasons)) {
                    for (const it of parsedObj.condensedReasons) {
                        if (it.reason && Array.isArray(it.files) && it.files.length > 0) {
                            condensedBatches.push(new CondensedReviewBatch(it.files, it.reason, choiceIndex));
                            if (window.updateCondenseProgress && typeof window.updateCondenseProgress === 'function') {
                                window.updateCondenseProgress(choice, 'group', `${it.reason} — ${it.files.join(', ')}`);
                            }
                        }
                    }
                }

                // handle additionalReasons
                if (Array.isArray(parsedObj.additionalReasons)) {
                    for (const it of parsedObj.additionalReasons) {
                        if (it.reason && it.file) {
                            condensedBatches.push(new CondensedReviewBatch([it.file], it.reason, choiceIndex));
                            if (window.updateCondenseProgress && typeof window.updateCondenseProgress === 'function') {
                                window.updateCondenseProgress(choice, 'group', `${it.reason} — ${it.file}`);
                            }
                        }
                    }
                }

                if (window.updateCondenseProgress && typeof window.updateCondenseProgress === 'function') {
                    window.updateCondenseProgress(choice, 'done', `Groups: ${condensedBatches.length}`);
                }
            } catch (err) {
                CLog(`Error parsing condense response for choice ${choice}: ${err.message}`);
                continue;
            }
        }

        // Convert condensedBatches into arrayChoiceAndReason format: [choiceLabel, reason, filesString]
        this.arrayChoiceAndReason = new Array(condensedBatches.length).fill(null).map(() => Array(3).fill(''));
        for (let i = 0; i < condensedBatches.length; i++) {
            this.arrayChoiceAndReason[i][0] = groups.keys().next().value || ''; // placeholder filled below
        }

        // We need to set the correct choice label per batch. CondensedReviewBatch stores rating as the numeric choiceIndex we used.
        for (let j = 0; j < condensedBatches.length; j++) {
            const batch = condensedBatches[j];
            const choiceIdx = batch.getRating(); // our stored index
            // find the choice label by index (choiceIdx maps to ordering used when iterating 'groups')
            let idx = 0;
            let label = '';
            for (const k of groups.keys()) {
                idx++;
                if (idx === choiceIdx) { label = k; break; }
            }
            this.arrayChoiceAndReason[j][0] = label;
            this.arrayChoiceAndReason[j][1] = batch.getReviewReason();
            this.arrayChoiceAndReason[j][2] = batch.getReviewFiles().join(',');
        }
    }

    generateInterimReport() {
        // simple human-readable report built from parsed (pre-condensed) data
        let out = '';
        out += `Q: ${this.question || '(No question found)'}\n\n`;
        out += `Answer Choices: \n`;
        if (!this.arrayChoiceAndReason || this.arrayChoiceAndReason.length === 0) {
            out += '(No parsed responses)\n';
            return out;
        }
        const map = new Map();
        for (const r of this.arrayChoiceAndReason) {
            const choice = r[0] || 'Unknown';
            if (!map.has(choice)) map.set(choice, []);
            map.get(choice).push({ reason: r[1], file: r[2] });
        }
        for (const [choice, arr] of map.entries()) {
            out += ` ${choice} ->\n`;
            for (const it of arr) {
                out += `-Reason: ${it.reason} [${it.file}]\n`;
            }
        }
        return out;
    }

    async generateFinalSummaryReport() {
        // Use the condensed arrayChoiceAndReason to generate final human-readable report
        let report = '';
        report += `Q: ${this.question || '(No question found)'}\n\n`;
        report += `Answer Choices: \n`;
        if (!this.arrayChoiceAndReason || this.arrayChoiceAndReason.length === 0) {
            report += '(No condensed data available)\n';
            return report;
        }

        for (const row of this.arrayChoiceAndReason) {
            const choice = row[0] || 'Unknown';
            const reason = row[1] || '';
            const files = row[2] || '';
            report += ` ${choice} ->\n`;
            report += `-Reason: ${reason} [Responses: ${files}]\n`;
        }

        return report;
    }
}
