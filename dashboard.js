/* Dashboard controller: builds bar and pie charts based on summarizer output.
   Exposes window.updateDashboard(data) to be called after summarizer finishes.
   Exposes window.initializeDashboard() for initial setup.
*/

let barChart = null;
let pieChart = null;
let latestResult = null;

function buildRatingCounts(parsedArray) {
    // parsedArray: array length 20, each item [rating, reason, file]
    const counts = [0,0,0,0,0];
    for (let i = 0; i < parsedArray.length; i++) {
        const r = parsedArray[i][0];
        if (!r) continue;
        const num = parseInt(r);
        if (!isNaN(num) && num >=1 && num <=5) counts[num-1]++;
    }
    return counts;
}

function computeStats(counts) {
    const total = counts.reduce((a,b)=>a+b,0);
    if (total === 0) return { total:0, avg:'-', mostCommon:'-', improvement:'-' };
    // average rating (weighted)
    const sum = counts.reduce((acc, c, idx) => acc + c * (idx+1), 0);
    const avg = (sum / total);
    // most common rating
    let maxIdx = 0; for (let i=1;i<counts.length;i++) if (counts[i] > counts[maxIdx]) maxIdx = i;
    const mostCommon = `${maxIdx+1} star(s)`;
    // improvement: percent of reviews with rating <=2
    const improveCount = counts[0] + counts[1];
    const improvement = `${Math.round((improveCount/total)*100)}%`;
    return { total, avg: avg.toFixed(2), mostCommon, improvement };
}

function initCharts() {
    const barCtx = document.getElementById('barChart').getContext('2d');
    const pieCtx = document.getElementById('pieChart').getContext('2d');

    barChart = new Chart(barCtx, {
        type: 'bar',
        data: {
            labels: ['1 Star','2 Stars','3 Stars','4 Stars','5 Stars'],
            datasets: [{ label: 'Number of Reviews', data: [0,0,0,0,0], backgroundColor: ['#f87171','#fb923c','#facc15','#34d399','#60a5fa'] }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            onClick: (evt, elements) => {
                if (elements && elements.length) {
                    const idx = elements[0].index; // 0..4
                    selectRating(idx+1);
                }
            },
            plugins: { legend: { display: false } }
        }
    });

    pieChart = new Chart(pieCtx, {
        type: 'pie',
        data: {
            labels: [],
            datasets: [{ data: [], backgroundColor: [] }]
        },
        options: { responsive:true, maintainAspectRatio:false }
    });
}

function showBarPlaceholder(visible) {
    const el = document.getElementById('barPlaceholder');
    if (!el) return;
    el.style.display = visible ? 'flex' : 'none';
}

function showPiePlaceholder(visible) {
    const el = document.getElementById('piePlaceholder');
    if (!el) return;
    el.style.display = visible ? 'flex' : 'none';
}

function colorsForN(n) {
    const palette = ['#60a5fa','#34d399','#facc15','#fb923c','#f87171','#c084fc','#93c5fd','#f472b6'];
    const out = [];
    for (let i=0;i<n;i++) out.push(palette[i%palette.length]);
    return out;
}

function selectRating(rating) {
    if (!latestResult) return;

    // If poll mode, rating is actually the bar index of the choice
    if (latestResult.type === 'poll') {
        const choiceIndex = rating - 1; // because chart click passes 1-based here
        const labelsAll = latestResult.choiceLabels || [];
        const choiceLabel = labelsAll[choiceIndex] || null;
        if (!choiceLabel) {
            updatePie([], []);
            updateSummaryHighlights(choiceLabel || ('Choice ' + (choiceIndex+1)), [], []);
            showPiePlaceholder(true);
            return;
        }

    // condensedArray rows are [choice, reason, filesString]
    const cArr = latestResult.condensedArray || latestResult.condensed || [];
        const items = cArr.filter(x => (x[0] || '') === choiceLabel);

        // items are [choiceLabel, reason, filesString]
        const labels = items.map(it => it[1] || 'reason');
        const counts = items.map(it => (it[2] || '').split(',').map(s=>s.trim()).filter(Boolean).length || 1);

        if (labels.length === 0) {
            // fallback: aggregate from parsed responses if available
            const parsed = latestResult.parsed || [];
            const groups = {};
            for (const row of parsed) {
                if (!row) continue;
                // for polls parsed rows are [choice, reason, file]
                const ch = row[0] || '';
                if (ch !== choiceLabel) continue;
                const reason = (row[1] || '').trim() || 'Other';
                groups[reason] = (groups[reason] || 0) + 1;
            }
            const lbls = Object.keys(groups);
            const cts = lbls.map(k=>groups[k]);
            if (lbls.length === 0) {
                updatePie([], []);
                updateSummaryHighlights(choiceLabel, [], []);
                showPiePlaceholder(true);
            } else {
                showPiePlaceholder(false);
                updatePie(lbls, cts);
                updateSummaryHighlights(choiceLabel, lbls, cts);
            }
            return;
        }

        showPiePlaceholder(false);
        updatePie(labels, counts);
        updateSummaryHighlights(choiceLabel, labels, counts);
        return;
    }

    // fallback original behavior for ratings
    const condensed = latestResult.condensed || [];
    const items = condensed.filter(x => Number(x[0]) === rating);

    // items are [rating, reason, filesString]
    const labels = items.map(it => it[1] || 'reason');
    const counts = items.map(it => {
        const files = (it[2] || '').split(',').map(s=>s.trim()).filter(Boolean);
        return files.length;
    });

    // If no condensed entries for this rating, fallback: try parsedArray to show top reasons (group by reason)
    if (labels.length === 0) {
        // build group by reason from parsedArray
        const parsed = latestResult.parsed || [];
        const groups = {};
        for (const row of parsed) {
            if (!row || !row[0]) continue;
            if (Number(row[0]) !== rating) continue;
            const reason = (row[1]||'').trim() || 'Other';
            const key = reason;
            groups[key] = (groups[key] || 0) + 1;
        }
        const lbls = Object.keys(groups);
        const cts = lbls.map(k=>groups[k]);
        if (lbls.length === 0) {
            // nothing to show
            updatePie([], []);
            updateSummaryHighlights(rating, [], []);
            showPiePlaceholder(true);
        } else {
            showPiePlaceholder(false);
            updatePie(lbls, cts);
            updateSummaryHighlights(rating, lbls, cts);
        }
        return;
    }
    showPiePlaceholder(false);
    updatePie(labels, counts);
    updateSummaryHighlights(rating, labels, counts);
}

function updatePie(labels, data) {
    pieChart.data.labels = labels;
    pieChart.data.datasets[0].data = data;
    pieChart.data.datasets[0].backgroundColor = colorsForN(labels.length);
    pieChart.update();
}

function updateBar(counts) {
    barChart.data.datasets[0].data = counts;
    barChart.update();
}

function updateSummaryHighlights(ratingOrLabel, labels, counts) {
    const container = document.getElementById('summaryHighlights');
    if (!container) return;
    // ratingOrLabel can be a number (rating) or a string (choice label)
    const heading = (latestResult && latestResult.type === 'poll') ? `Reasons for: ${ratingOrLabel}` : `Reasons for ${ratingOrLabel} star(s)`;
    container.innerHTML = `<h4>${heading}</h4>`;
    if (!labels || labels.length === 0) {
        container.innerHTML += `<div>(No reasons found for ${ratingOrLabel}.)</div>`;
        return;
    }
    const ul = document.createElement('ul');
    for (let i=0;i<labels.length;i++) {
        const li = document.createElement('li');
        li.textContent = `${labels[i]} — ${counts[i] || 0} review(s)`;
        ul.appendChild(li);
    }
    container.appendChild(ul);
}

// Accept the result object returned from FoodReviewRunner.action()
export function updateDashboard(result) {
    // result may be from food summarizer or poll summarizer
    if (!result) return;
    if (result.type === 'poll' || result.choiceCounts) {
        // Poll mode
        const labels = result.choiceLabels || [];
        const counts = result.choiceCounts || [];
        latestResult = {
            final: result.finalSummaryReport || result.final,
            question: result.question || '',
            choiceLabels: labels,
            choiceCounts: counts,
            condensedArray: result.condensedArray || result.condensed || [],
            parsed: result.parsedArray || result.parsed || [],
            type: 'poll'
        };

        // Set chart title to the question
        const titleEl = document.getElementById('chartTitle'); if (titleEl) titleEl.textContent = latestResult.question || 'Poll Results';

    // Update bar chart labels and data
    barChart.data.labels = labels.map((lab, idx) => `Choice ${idx+1}: ${lab}`);
    barChart.data.datasets[0].data = counts;
    barChart.data.datasets[0].backgroundColor = colorsForN(labels.length);
    barChart.update();

    // Update pie chart to show same distribution (placeholder until a bar is clicked)
    pieChart.data.labels = [];
    pieChart.data.datasets[0].data = [];
    pieChart.data.datasets[0].backgroundColor = colorsForN(0);
    pieChart.update();

        // Hide stat cards (not relevant for polls)
        const statsArea = document.querySelectorAll('.stat-card');
        statsArea.forEach(el => el.style.display = 'none');

        // Set final report text and download link
        const fr = document.getElementById('finalReport'); if (fr) fr.textContent = latestResult.final || '(No final summary)';
        const dl = document.getElementById('downloadSummaryLink');
        if (dl) {
            dl.href = '#';
            dl.onclick = (e) => {
                e.preventDefault();
                const text = latestResult.final || '';
                const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a'); a.href = url; a.download = 'final_poll_summary.txt'; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
            };
        }

        showBarPlaceholder(counts.length === 0 || counts.reduce((a,b)=>a+b,0) === 0);
        // default select first choice that has >0 count so reasons display immediately
        const total = counts.reduce((a,b)=>a+b,0);
        if (total === 0) {
            showPiePlaceholder(true);
        } else {
            // find first non-zero
            let idx = counts.findIndex(c => c > 0);
            if (idx === -1) idx = 0;
            // bar click handler expects 1-based rating value
            selectRating(idx+1);
        }
        return;
    }

    // expected shape: { finalSummaryReport, parsedArray, condensed }
    latestResult = {
        parsed: result.parsedArray || result.parsed || [],
        condensed: result.condensed || result.condensedArray || [],
        final: result.finalSummaryReport || result.final
    };

    // Build rating counts from parsed (original) array
    const counts = buildRatingCounts(latestResult.parsed || []);
    updateBar(counts);

    // update stat cards
    const stats = computeStats(counts);
    const elTotal = document.getElementById('totalReviews'); if (elTotal) elTotal.textContent = stats.total;
    const elAvg = document.getElementById('avgRating'); if (elAvg) elAvg.textContent = stats.avg;
    const elCommon = document.getElementById('mostCommon'); if (elCommon) elCommon.textContent = stats.mostCommon;
    const elImprove = document.getElementById('improvementNeeded'); if (elImprove) elImprove.textContent = stats.improvement;

    // Ensure stat cards visible
    const statsArea = document.querySelectorAll('.stat-card');
    statsArea.forEach(el => el.style.display = 'block');

    // show/hide bar placeholder depending on data
    const total = stats.total;
    showBarPlaceholder(total === 0);
    // default pie placeholder visible until a rating is selected
    showPiePlaceholder(true);

    // Set final report text
    const fr = document.getElementById('finalReport');
    if (fr) fr.textContent = latestResult.final || '(No final summary)';

    // set download link to trigger blob download of final summary
    const dl = document.getElementById('downloadSummaryLink');
    if (dl) {
        dl.href = '#';
        dl.onclick = (e) => {
            e.preventDefault();
            const text = latestResult.final || '';
            const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'final_review_summary.txt';
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
        };
    }

    // default selection: highest rating with some reviews
    for (let r=5; r>=1; r--) {
        const c = counts[r-1];
        if (c>0) { selectRating(r); break; }
    }
}

export function initializeDashboard() {
    initCharts();
    // start with placeholders visible
    showBarPlaceholder(true);
    showPiePlaceholder(true);
}

// Attach to window for non-module callers (app.js will import module and call updateDashboard)
window.updateDashboard = (data) => updateDashboard(data);
window.initializeDashboard = () => initializeDashboard();

// If module hot loaded directly, initialize
if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(() => initializeDashboard(), 50);
} else {
    window.addEventListener('DOMContentLoaded', () => initializeDashboard());
}
