// AI Study Assistant
// chat.js


// Elements

const chatBox = document.querySelector(".chat-box");
const input = document.querySelector(".chat-input input[type='text']");
const sendBtn = document.querySelector(".composer-row button");
const fileInput = document.querySelector("#fileInput");
const attachmentPreview = document.querySelector("#attachmentPreview");
const newChatBtn = document.querySelector(".new-chat-button");
const API_BASE = window.location.port === "8000" ? "" : "http://127.0.0.1:8000";
let selectedFile = null;
let currentSessionId = new URLSearchParams(window.location.search).get("session") || createSessionId();

// Chat History

let history = JSON.parse(localStorage.getItem("chatHistory")) || [];
history = migrateHistory(history);
history = removeDuplicateMessages(history);
localStorage.setItem("chatHistory",JSON.stringify(history));


// Load Previous Chats

window.onload = () => {

    if(history.length > 0){

        history.filter(chat => chat.sessionId === currentSessionId).forEach(chat=>{

            addMessage(chat.message,chat.type,false,chat.attachment);

        });

    }

    else{

        addMessage("Hello 👋 How can I help you today?","bot",false);

    }

    scrollBottom();

};

// Send Button

sendBtn.addEventListener("click",sendMessage);
newChatBtn.addEventListener("click",startNewChat);

 
// Enter Key

input.addEventListener("keypress",function(e){

    if(e.key==="Enter"){

        sendMessage();

    }

});

fileInput.addEventListener("change",function(){

    selectedFile=this.files[0] || null;

    if(selectedFile){

        attachmentPreview.textContent=selectedFile.name;
        attachmentPreview.classList.add("visible");

    }

});

document.querySelectorAll(".suggestion").forEach(suggestion=>{

    suggestion.addEventListener("click",()=>{

        input.value=suggestion.textContent.trim();
        input.focus();

    });

});

 
// Send Message
 

async function sendMessage(){

    let message=input.value.trim();

    if(message==="" && !selectedFile) return;

    const attachmentFile=selectedFile;
    const attachment=attachmentFile ? attachmentFile.name : null;
    const displayMessage=message || "Please review this file.";

    addMessage(displayMessage,"user",true,attachment);

    input.value="";
    fileInput.value="";
    selectedFile=null;
    attachmentPreview.textContent="";
    attachmentPreview.classList.remove("visible");

    typingAnimation();

    try{

        const response = await askAI(displayMessage, attachmentFile);
        removeTyping();
        addMessage(response, "bot");

    }catch(error){

        removeTyping();
        addMessage("I could not connect to Gemini. Please start the local server and check GEMINI_API_KEY.", "bot");
        console.error(error);

    }

}

 
// Add Message
 

function addMessage(message,type,save=true,attachment=null){

    const div=document.createElement("div");

    div.className=type;

    div.innerHTML=`

        <div class="message-content">${type === "bot" ? formatAssistantMessage(message) : `<p>${escapeHtml(message)}</p>`}</div>

        ${attachment ? `<div class="message-attachment">&#128206; ${escapeHtml(attachment)}</div>` : ""}

        <div class="time">

        ${currentTime()}

        </div>

    `;

    chatBox.appendChild(div);

    if(save){

        saveChat(message,type,attachment);

    }

    scrollBottom();

}

 
// Save Chat
 

function saveChat(message,type,attachment=null){

    history.push({

        sessionId: currentSessionId,
        message,

        type,

        attachment,

        timestamp: new Date().toISOString()

    });

    localStorage.setItem(

        "chatHistory",

        JSON.stringify(history)

    );

}

function removeDuplicateMessages(messages){

    const seen=new Set();

    return messages.filter(chat=>{

        const key=JSON.stringify([chat.sessionId,chat.type,chat.message,chat.attachment || ""]);

        if(seen.has(key)) return false;

        seen.add(key);
        return true;

    });

}

function createSessionId(){

    return `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

}

function migrateHistory(messages){

    let legacySessionId = null;

    return messages.map(chat => {

        if(chat.sessionId) return chat;

        legacySessionId = legacySessionId || `chat-legacy-${Date.now()}`;
        return {...chat, sessionId:legacySessionId};

    });

}

function startNewChat(){

    currentSessionId = createSessionId();
    chatBox.innerHTML = '<div class="date-divider">New conversation</div>';
    input.value = "";
    fileInput.value = "";
    selectedFile = null;
    attachmentPreview.textContent = "";
    attachmentPreview.classList.remove("visible");
    window.history.replaceState({}, "", "chat.html");
    input.focus();

}

function escapeHtml(value){

    return String(value).replace(/[&<>'"]/g,function(character){

        return {"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;","\"":"&quot;"}[character];

    });

}

function formatAssistantMessage(value){

    const blocks = escapeHtml(value).split(/\n\s*\n/);
    let html = "";

    blocks.forEach(block => {

        const lines = block.split("\n").map(line => line.trim()).filter(Boolean);
        const heading = lines[0].match(/^#{1,3}\s+(.+)$/);
        const bullets = lines.map(line => line.match(/^[-*]\s+(.+)$/));
        const numbered = lines.map(line => line.match(/^\d+[.)]\s+(.+)$/));

        if(heading){
            html += `<h3>${formatInline(heading[1])}</h3>`;
            if(lines.length > 1){
                html += `<p>${formatInline(lines.slice(1).join(" "))}</p>`;
            }
        }else if(bullets.every(Boolean)){
            html += `<ul>${bullets.map(item => `<li>${formatInline(item[1])}</li>`).join("")}</ul>`;
        }else if(numbered.every(Boolean)){
            html += `<ol>${numbered.map(item => `<li>${formatInline(item[1])}</li>`).join("")}</ol>`;
        }else{
            html += `<p>${formatInline(lines.join(" "))}</p>`;
        }

    });

    return html;

}

function formatInline(value){

    return value
        .replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/__([^_]+)__/g, "<strong>$1</strong>");

}

 
// Bot Response
 

function botReply(userMessage){

    let response="";

    const text=userMessage.toLowerCase();

    if(text.includes("hello")){

        response="Hello 👋 How can I help you today?";

    }

    else if(text.includes("deadlock")){

        response="Deadlock is a condition where multiple processes wait indefinitely for resources held by each other.";

    }

    else if(text.includes("os")){

        response="Operating System is software that manages hardware resources and provides services for applications.";

    }

    else if(text.includes("network")){

        response="Computer Network is a collection of interconnected devices used to exchange information.";

    }

    else if(text.includes("python")){

        response="Python is a high-level programming language widely used in AI, Data Science, Automation, and Web Development.";

    }

    else{

        response="This is a demo response. Once you connect your AI API, the answer will come from the AI model.";

    }

    addMessage(response,"bot");

}

 
// Typing Animation
 

function typingAnimation(){

    const typing=document.createElement("div");

    typing.className="typing";

    typing.id="typing";

    typing.innerHTML=`

        <span></span>

        <span></span>

        <span></span>

    `;

    chatBox.appendChild(typing);

    scrollBottom();

}

 
// Remove Typing
 

function removeTyping(){

    const typing=document.getElementById("typing");

    if(typing){

        typing.remove();

    }

}

 
// Current Time
 

function currentTime(){

    const now=new Date();

    return now.toLocaleTimeString([],{

        hour:'2-digit',

        minute:'2-digit'

    });

}

 
// Auto Scroll
 

function scrollBottom(){

    chatBox.scrollTop=chatBox.scrollHeight;

}

 
// Clear Chat
 

function clearChat(){

    history = history.filter(chat => chat.sessionId !== currentSessionId);
    localStorage.setItem("chatHistory",JSON.stringify(history));
    startNewChat();

}

 
// Export Chat
 

function exportChat(){

    const text=history

    .map(chat=>`${chat.type.toUpperCase()} : ${chat.message}`)

    .join("\n");

    const blob=new Blob([text],{

        type:"text/plain"

    });

    const link=document.createElement("a");

    link.href=URL.createObjectURL(blob);

    link.download="chat-history.txt";

    link.click();

}

 
// Copy Last Response
 

function copyLastResponse(){

    const bots=document.querySelectorAll(".bot");

    if(bots.length===0) return;

    navigator.clipboard.writeText(

        bots[bots.length-1].innerText

    );

}

 
// API Placeholder
 

async function askAI(prompt, attachment=null){
    const attachmentPayload = await serializeAttachment(attachment);

    const response = await fetch(`${API_BASE}/api/chat`,{

        method:"POST",

        headers:{
            "Content-Type":"application/json"
        },

        body:JSON.stringify({
            message:prompt,
            history:history.slice(-12),
            attachment: attachmentPayload
        })

    });

    const data = await response.json();

    if(!response.ok) throw new Error(data.error || "Gemini request failed");

    return data.reply;

}

async function serializeAttachment(file){
    if(!file) return null;

    if(file.name.toLowerCase().endsWith(".c")){
        return {
            name:file.name,
            text:await file.text()
        };
    }

    return {
        name:file.name,
        mimeType:file.type || "application/octet-stream",
        data:await fileToBase64(file)
    };
}

async function fileToBase64(file){

    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = "";

    for(let index=0; index<bytes.length; index++){
        binary += String.fromCharCode(bytes[index]);
    }

    return btoa(binary);

}

 
// End
 