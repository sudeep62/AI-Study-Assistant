const sampleAnalyses = [
    { subject: "Operating Systems", fileName: "OS_Previous_Year_Paper.pdf", questions: 68, repeated: 21, topics: 15, analyzedAt: "Today" },
    { subject: "Computer Networks", fileName: "CN_End_Sem_2025.pdf", questions: 54, repeated: 17, topics: 12, analyzedAt: "Yesterday" },
    { subject: "Analysis and Design of Algorithms", fileName: "ADA_PYQ_Collection.pdf", questions: 61, repeated: 19, topics: 14, analyzedAt: "17 Sep 2026" },
    { subject: "Database Management Systems", fileName: "DBMS_Question_Paper.pdf", questions: 47, repeated: 13, topics: 10, analyzedAt: "14 Sep 2026" }
];

function getAnalysisHistory() {
    const history = JSON.parse(localStorage.getItem("pyqHistory")) || [];
    return history.map(item => ({
        ...item,
        analyzedAt: formatDate(item.analyzedAt)
    }));
}

function formatDate(timestamp) {
    if (!timestamp) return "Recent";
    return new Date(timestamp).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

function renderAnalysisHistory() {
    const list = document.querySelector("#pyqHistoryList");
    const analyses = getAnalysisHistory();
    const entries = analyses.length ? analyses : sampleAnalyses;

    list.innerHTML = entries.map((analysis, index) => `
        <article class="history-item">
            <div class="history-icon">${String(index + 1).padStart(2, "0")}</div>
            <div>
                <h2>${analysis.subject}</h2>
                <p>${analysis.fileName}</p>
            </div>
            <div class="history-meta">
                <strong>${analysis.questions} questions</strong>
                ${analysis.repeated} repeated &middot; ${analysis.topics} topics<br>
                ${analysis.analyzedAt}
            </div>
        </article>
    `).join("");
}

renderAnalysisHistory();
