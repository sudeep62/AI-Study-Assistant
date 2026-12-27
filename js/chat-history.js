const sampleChats = [
    { topic: "Operating System Deadlocks", preview: "Explain deadlock prevention and avoidance.", messages: 6, date: "Today" },
    { topic: "Computer Networks Basics", preview: "What is the difference between TCP and UDP?", messages: 4, date: "Yesterday" },
    { topic: "Python Data Structures", preview: "Help me compare lists, tuples, and sets.", messages: 8, date: "18 Sep 2026" },
    { topic: "ADA Sorting Algorithms", preview: "Walk me through the quicksort algorithm.", messages: 5, date: "16 Sep 2026" }
];

function getChatHistory() {
    const messages = JSON.parse(localStorage.getItem("chatHistory")) || [];
    const groups = new Map();

    messages.forEach((message, index) => {
        const sessionId = message.sessionId || "legacy-session";
        if (!groups.has(sessionId)) groups.set(sessionId, []);
        groups.get(sessionId).push({...message, index});
    });

    return Array.from(groups, ([sessionId, sessionMessages]) => {
        const firstUser = sessionMessages.find(message => message.type === "user");
        const firstMessage = firstUser || sessionMessages[0];
        const latest = sessionMessages[sessionMessages.length - 1];

        return {
            sessionId,
            topic: firstUser ? topicFromMessage(firstUser.message) : "New study conversation",
            preview: latest ? latest.message : "No messages yet",
            messages: sessionMessages.length,
            date: formatDate(latest && latest.timestamp)
        };
    }).reverse();
}

function topicFromMessage(message) {
    const cleaned = message.replace(/[?!.,]/g, "").trim();
    const words = cleaned.split(/\s+/).slice(0, 5);
    return words.join(" ") || "Untitled Conversation";
}

function formatDate(timestamp) {
    if (!timestamp) return "Recent";
    return new Date(timestamp).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

function renderChatHistory() {
    const list = document.querySelector("#chatHistoryList");
    const conversations = getChatHistory();
    const entries = conversations.length ? conversations : sampleChats;

    list.innerHTML = entries.map((chat, index) => `
        ${chat.sessionId ? `<a class="history-item" href="chat.html?session=${encodeURIComponent(chat.sessionId)}">` : `<article class="history-item">`}
            <div class="history-icon">${String(index + 1).padStart(2, "0")}</div>
            <div>
                <h2>${escapeHtml(chat.topic)}</h2>
                <p>${escapeHtml(chat.preview)}</p>
            </div>
            <div class="history-meta">
                <strong>${chat.messages} messages</strong>
                ${chat.date}
            </div>
        ${chat.sessionId ? `</a>` : `</article>`}
    `).join("");
}

function escapeHtml(value) {
    return String(value).replace(/[&<>'"]/g, character => ({
        "&":"&amp;", "<":"&lt;", ">":"&gt;", "'":"&#39;", "\"":"&quot;"
    }[character]));
}

renderChatHistory();
