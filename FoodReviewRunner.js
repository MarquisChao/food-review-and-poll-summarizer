import FoodReviewSummarizer from './FoodReviewSummarizer.js';
import FileHelper from './FileHelper.js';

export default class FoodReviewRunner {
    /**
     * Run the summarization flow.
     * @param {FoodReviewSummarizer} [providedSummarizer] - optional existing summarizer instance (with files set)
     */
    static async action(providedSummarizer = null) {
        CLog('Starting review summarization test...');
        // Use provided summarizer (so selected files are honored) or create a new one
        const summarizer = providedSummarizer || new FoodReviewSummarizer();
        const summaryResult = await summarizer.summarizeReviews();
        if (!summaryResult) {
            CLog('No summary result returned');
            return;
        }
        const parsedarray = summarizer.parseSummaryResultsBoxArray(summaryResult);
        // Update UI with per-file summarization results
        try {
            for (let i = 0; i < parsedarray.length; i++) {
                const rating = parsedarray[i][0] || '';
                const reason = parsedarray[i][1] || '';
                const fname = parsedarray[i][2] || (summarizer.reviewFiles[i] && summarizer.reviewFiles[i].name) || `file${i+1}`;
                if (window.updateSummaryResults && typeof window.updateSummaryResults === 'function') {
                    window.updateSummaryResults(fname, rating, reason);
                }
            }
        } catch (e) {
            CLog(`Error updating summary UI: ${e.message}`);
        }
        summarizer.setArrayRatingAndReason(parsedarray);
        await summarizer.condenseReviews();
        const finalSummaryReport = await summarizer.generateFinalSummaryReport();
        CLog('Final summary report:\n' + finalSummaryReport);
        FileHelper.writeLocalTextFile('final_review_summary.txt', finalSummaryReport);

        // Return structured data for dashboard consumption
        return {
            finalSummaryReport: finalSummaryReport,
            parsedArray: parsedarray,
            condensed: summarizer.arrayRatingAndReason
        };
    }
}
