export default class CondensedReviewBatch {
    constructor(associatedReviewFiles = [], reviewReason = '', rating = 0) {
        this.associatedReviewFiles = associatedReviewFiles;
        this.reviewReason = reviewReason;
        this.rating = rating;
    }

    getReviewFiles() {
        return this.associatedReviewFiles;
    }

    getReviewReason() {
        return this.reviewReason;
    }

    getRating() {
        return this.rating;
    }

    addReviewFile(reviewFile) {
        this.associatedReviewFiles.push(reviewFile);
    }
}
