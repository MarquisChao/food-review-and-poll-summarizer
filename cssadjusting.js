/* Basic visual adjustments for the dashboard created by the assistant.
   This script will apply a few small style tweaks dynamically so the layout
   roughly matches the JDoodle-like preview. Keep this file small — primary
   layout lives in index.html styles and dashboard.js.
*/

(function(){
	// Body background and maximal width for readability
	document.body.style.background = '#fbfaf9';
	document.body.style.color = '#0f172a';

	// Make cards slightly larger on wide screens
	const style = document.createElement('style');
	style.textContent = `
		@media(min-width:900px){
			.card{ padding:20px; }
		}
		.card h2{ margin-top:0; margin-bottom:8px; }
		.final-report{ font-size:13px; }
		canvas{ width:100% !important; }
		.stats-row{ }
		.card-small{ background:#f8fafc; padding:8px 10px; border-radius:6px; min-width:110px; text-align:left; }
		.stat-title{ font-size:12px; color:#475569; }
		.stat-value{ font-size:18px; font-weight:700; color:#0f172a; margin-top:4px; }
	`;
	document.head.appendChild(style);

	// Keep the debug console pinned to bottom of view (but inside page flow)
	const debug = document.getElementById('debugConsole');
	if (debug) {
		debug.style.maxHeight = '180px';
	}
})();