import FileHelper from './FileHelper.js';
import GeminiTextGeneration from './GeminiTextGeneration.js';
import CondensedReviewBatch from './CondensedReviewBatch.js';

export default class FoodReviewSummarizer {
    constructor() {
        this.reviewFiles = [];  // Will store File objects from the input
        this.arrayRatingAndReason = null;
    }

    setReviewFiles(files) {
        this.reviewFiles = Array.from(files).filter(file => file.name.endsWith('.txt'));
        this.reviewFiles.sort((a, b) => a.name.localeCompare(b.name));
    }

    setArrayRatingAndReason(arr) {
        this.arrayRatingAndReason = arr;
    }

    getReviewFiles() {
        return this.reviewFiles;
    }

    toString() {
        return `FoodReviewSummarizer with review files: ${this.reviewFiles.map(f => f.name).join(', ')}`;
    }

    async summarizeReviews() {
        let prompt = "Summarize the following food reviews by extracting the rating (1-5) and the MOST dominant reason for that rating."
            + " Provide the output as a JSON array where each element is an object with properties 'reviewNumber', 'rating', and 'reason'."
            + " The rating should be a number between 1-5, and the reason should be up to 5 words (without commas)."
            + " If multiple reasons are given, choose the one that best reflects the overall sentiment of the review."
            + " If the review is neutral or mixed, choose the reason that is mentioned first."
            + " Example output format: [{\"reviewNumber\": 1, \"rating\": 4, \"reason\": \"Excellent food quality\"}, ...]"
            + " Ensure that the reasons are concise and directly related to the food quality, service, ambiance, or overall experience."
            + " Here are the reviews:\n";

        // Read each File object (selected via file input) using FileHelper
        for (let i = 0; i < this.reviewFiles.length; i++) {
            const file = this.reviewFiles[i];
            try {
                const reviewText = await FileHelper.getTextFromFile(file);
                if (reviewText == null) {
                    CLog(`Failed to read review: ${file.name}`);
                    if (window.updateFileProgress && typeof window.updateFileProgress === 'function') {
                        window.updateFileProgress(file.name, 'error');
                    }
                    continue;
                }
                prompt += `Review ${i + 1}: ${reviewText}\n`;
                if (window.updateFileProgress && typeof window.updateFileProgress === 'function') {
                    window.updateFileProgress(file.name, 'success');
                }
            } catch (err) {
                CLog(`Failed to read review: ${file.name} - ${err.message}`);
                if (window.updateFileProgress && typeof window.updateFileProgress === 'function') {
                    window.updateFileProgress(file.name, 'error');
                }
                continue;
            }
        }

        prompt += 'End of reviews.';

        const gemini = new GeminiTextGeneration();
        gemini.setPrompt(prompt);
        const retrievedResponse = await gemini.generateText();
        CLog(`Retrieved Summary Response: ${retrievedResponse}`);
        return retrievedResponse;
    }

    parseSummaryResultsBoxArray(reviewSummaryText) {
    const parsedSummaryArray = Array.from({ length: this.reviewFiles.length }, () => Array(3).fill(''));
        
        try {
            // Find the JSON array in the response
            const jsonMatch = reviewSummaryText.match(/\[.*\]/s);
            if (!jsonMatch) {
                CLog('No JSON array found in the response');
                return parsedSummaryArray;
            }

            const reviews = JSON.parse(jsonMatch[0]);
            
            // Validate and process each review
            reviews.forEach(review => {
                if (review.reviewNumber && review.rating && review.reason) {
                    const index = review.reviewNumber - 1;
                    if (index >= 0 && index < this.reviewFiles.length) {
                        parsedSummaryArray[index][0] = review.rating.toString();
                        parsedSummaryArray[index][1] = review.reason;
                        parsedSummaryArray[index][2] = this.reviewFiles[index].name;
                    }
                }
            });
        } catch (error) {
            CLog(`Error parsing review summary: ${error.message}`);
        }

        return parsedSummaryArray;
    }

    static convertBackToStringList(input_str) {
        const result = [];
        const trimmed = input_str.trim();
        if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
            const inner = trimmed.slice(1, -1);
            inner.split(',').forEach(s => result.push(s.trim()));
        } else {
            result.push(trimmed);
        }
        return result;
    }

    static convertToSingleString(input_list) {
        return input_list.join(', ');
    }

    async condenseReviews() {
        const condensedReviewBatches = [];

        CLog('Condensing reviews based on ratings and reasons...');

        // Call the model per-rating and parse each response separately to avoid cross-rating parsing issues.
        for (let ratingLevel = 1; ratingLevel <= 5; ratingLevel++) {
            const reasonsForRating = [];
            const reviewsForRating = [];

            if (!this.arrayRatingAndReason) break;
            for (let i = 0; i < this.arrayRatingAndReason.length; i++){
                if (this.arrayRatingAndReason[i][0] === String(ratingLevel)) {
                    reasonsForRating.push(this.arrayRatingAndReason[i][1]);
                    reviewsForRating.push(this.arrayRatingAndReason[i][2]);
                }
            }

            if (reasonsForRating.length === 0) {
                CLog(`No reviews found for rating ${ratingLevel}.`);
                continue;
            }

            // Notify UI that condensing for this rating has started
            if (window.updateCondenseProgress && typeof window.updateCondenseProgress === 'function') {
                window.updateCondenseProgress(ratingLevel, 'start');
            }

            let prompt = `Condense the following reasons from each of the reviews given that they are all a rating of ${ratingLevel} into a single concise reason if they are similar. ` +
                `If they are not similar, list them as separate reasons. Analyze all reviews and group similar reasons together. ` +
                `Provide the output as a JSON array containing two properties: "condensedReasons" and "additionalReasons". ` +
                `For condensedReasons, each object should have: {"reason": "the condensed reason", "files": ["file1.txt", "file2.txt"]}. ` +
                `For additionalReasons, each object should have: {"reason": "the unique reason", "file": "filename.txt"}. ` +
                `Example output format: {
                    "condensedReasons": [
                        {"reason": "Excellent food quality and service", "files": ["review1.txt", "review3.txt", "review7.txt"]}
                    ],
                    "additionalReasons": [
                        {"reason": "Slow service", "file": "review12.txt"}
                    ]
                }` +
                `Ensure that the reasons are concise and directly related to the food quality, service, ambiance, or overall experience. ` +
                `Here are the reasons from each review file:\n`;

            for (let i = 0; i < reviewsForRating.length; i++){
                prompt += `[${reviewsForRating[i]} - ${reasonsForRating[i]}]\n`;
            }
            prompt += 'End of reasons.';
            CLog(prompt);

            const gemini = new GeminiTextGeneration();
            gemini.setPrompt(prompt);
            let retrievedResponse = await gemini.generateText();
            if (!retrievedResponse) retrievedResponse = '';
            CLog("condensed response:" + retrievedResponse);

            // Notify UI that a response was received (processing)
            if (window.updateCondenseProgress && typeof window.updateCondenseProgress === 'function') {
                window.updateCondenseProgress(ratingLevel, 'group', 'Response received — parsing');
            }

            // Find and parse the JSON response
            try {
                // First clean up the response to find the JSON object
                const cleanResponse = retrievedResponse.replace(/\n/g, ' ').trim();
                const jsonMatch = cleanResponse.match(/\{(?:[^{}]|{[^{}]*})*\}/);
                
                if (jsonMatch) {
                    let responseData;
                    try {
                        responseData = JSON.parse(jsonMatch[0]);
                    } catch (parseError) {
                        CLog(`Invalid JSON format for rating ${ratingLevel}: ${parseError.message}`);
                        CLog(`Attempted to parse: ${jsonMatch[0]}`);
                        continue; // Skip this rating but continue processing others
                    }
                    
                    // Process condensed reasons
                    let groupCount = 0;
                    if (Array.isArray(responseData.condensedReasons)) {
                        for (const item of responseData.condensedReasons) {
                            if (item.reason && Array.isArray(item.files) && item.files.length > 0) {
                                condensedReviewBatches.push(new CondensedReviewBatch(
                                    item.files,
                                    item.reason,
                                    ratingLevel
                                ));
                                groupCount++;
                                if (window.updateCondenseProgress && typeof window.updateCondenseProgress === 'function') {
                                    window.updateCondenseProgress(ratingLevel, 'group', `${item.reason} — ${item.files.join(', ')}`);
                                }
                            }
                        }
                    }
                    
                    // Process additional reasons
                    if (Array.isArray(responseData.additionalReasons)) {
                        for (const item of responseData.additionalReasons) {
                            if (item.reason && item.file) {
                                condensedReviewBatches.push(new CondensedReviewBatch(
                                    [item.file],
                                    item.reason,
                                    ratingLevel
                                ));
                                if (window.updateCondenseProgress && typeof window.updateCondenseProgress === 'function') {
                                    window.updateCondenseProgress(ratingLevel, 'group', `${item.reason} — ${item.file}`);
                                }
                            }
                        }
                    }
                    // Notify UI that condensing for this rating is done
                    if (window.updateCondenseProgress && typeof window.updateCondenseProgress === 'function') {
                        window.updateCondenseProgress(ratingLevel, 'done', `Groups: ${groupCount}`);
                    }
                } else {
                    CLog(`No valid JSON structure found in response for rating ${ratingLevel}`);
                    CLog(`Raw response: ${retrievedResponse}`);
                    continue; // Skip this rating but continue processing others
                }
            } catch (error) {
                CLog(`Error processing response for rating ${ratingLevel}: ${error.message}`);
                continue; // Continue to next rating even if this one failed
            }
        }

        // Update arrayRatingAndReason with condensed results
        this.arrayRatingAndReason = new Array(condensedReviewBatches.length).fill(null).map(() => Array(3).fill(''));
        for (let j = 0; j < condensedReviewBatches.length; j++) {
            this.arrayRatingAndReason[j][0] = String(condensedReviewBatches[j].getRating());
            this.arrayRatingAndReason[j][1] = condensedReviewBatches[j].getReviewReason();
            this.arrayRatingAndReason[j][2] = FoodReviewSummarizer.convertToSingleString(condensedReviewBatches[j].getReviewFiles());
        }
    }

    async generateFinalSummaryReport() {
        let reportBuild = '';
        
        reportBuild += 'Final Summary Report of Food Reviews: The River Cafe (Brooklyn, NY) \n\n';
        
        for (let rateLevel = 1; rateLevel <= 5; rateLevel++) {
            reportBuild += `Rating ${rateLevel} -> \n`;
            
            let countOfReasonsForThisRating = 0;
            for (let i = 0; i < this.arrayRatingAndReason.length; i++) {
                if (this.arrayRatingAndReason[i][0] === String(rateLevel)) {
                    reportBuild += `\n- Reason: ${this.arrayRatingAndReason[i][1]} [Reviews: ${this.arrayRatingAndReason[i][2]}]\n`;
                    countOfReasonsForThisRating++;
                }
            }
            
            if (countOfReasonsForThisRating === 0) {
                reportBuild += ' ( No reasons found for this rating. )\n';
            }
        }
        
        const summaryReport = reportBuild;
        return summaryReport;
    }
}

