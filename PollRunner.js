import PollSummarizer from './PollSummarizer.js';
import FileHelper from './FileHelper.js';

export default class PollRunner {
    /**
     * Run the poll summarization flow. Accepts an optional existing summarizer.
     */
    static async action(providedSummarizer = null) {
        CLog('Starting poll summarization...');
        const summarizer = providedSummarizer || new PollSummarizer();
        const result = await summarizer.summarizePolls();
        if (!result) {
            CLog('No poll summary returned');
            return null;
        }

        // Now perform condensing (grouping similar reasons by choice) using the model
        try {
            await summarizer.condensePolls();
        } catch (e) {
            CLog(`Condensing failed: ${e.message}`);
        }

        // Generate final report from condensed results
        let finalReport = '';
        try {
            finalReport = await summarizer.generateFinalSummaryReport();
        } catch (e) {
            CLog(`Failed to generate final poll report: ${e.message}`);
            finalReport = result.finalSummaryReport || '';
        }

        // Write the summary to a file for download convenience
        try {
            FileHelper.writeLocalTextFile('final_poll_summary.txt', finalReport || '');
        } catch (e) {
            CLog(`Failed to write poll summary: ${e.message}`);
        }

        // Recompute labels and counts based on condensed data if available
        let labels = result.choiceLabels || [];
        let counts = result.choiceCounts || [];
        if (summarizer.arrayChoiceAndReason && summarizer.arrayChoiceAndReason.length > 0) {
            const order = new Map();
            for (const row of summarizer.arrayChoiceAndReason) {
                const choice = row[0] || 'Unknown';
                if (!order.has(choice)) order.set(choice, 0);
                // number of responses represented by this condensed row
                const num = row[2] ? row[2].split(',').length : 1;
                order.set(choice, order.get(choice) + num);
            }
            labels = [];
            counts = [];
            for (const [k, v] of order.entries()) { labels.push(k); counts.push(v); }
        }

        // Return structured data for the dashboard, include condensed details for UI
        return {
            finalSummaryReport: finalReport,
            question: result.question,
            choiceLabels: labels,
            choiceCounts: counts,
            condensedArray: summarizer.arrayChoiceAndReason || [],
            type: 'poll'
        };
    }
}
