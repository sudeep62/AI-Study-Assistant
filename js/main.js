// ======================================
// AI Study Assistant
// main.js
// ======================================

// Page Loaded

document.addEventListener("DOMContentLoaded", () => {

    console.log("AI Study Assistant Loaded");

    welcomeMessage();

    animateCards();

    buttonEffects();

    showCurrentDate();

    updateDashboard();

});

// --------------------------------------
// Welcome Message
// --------------------------------------

function welcomeMessage() {

    const hour = new Date().getHours();

    let message = "";

    if(hour < 12){

        message = "Good Morning 👋";

    }

    else if(hour < 17){

        message = "Good Afternoon ☀️";

    }

    else{

        message = "Good Evening 🌙";

    }

    const heading = document.querySelector(".welcome h1");

    if(heading){

        heading.innerHTML = message;

    }

}

// --------------------------------------
// Card Animation
// --------------------------------------

function animateCards(){

    const cards = document.querySelectorAll(".card");

    cards.forEach((card,index)=>{

        card.style.opacity = "0";

        card.style.transform = "translateY(40px)";

        setTimeout(()=>{

            card.style.transition = ".5s";

            card.style.opacity = "1";

            card.style.transform = "translateY(0px)";

        },index*150);

    });

}

// --------------------------------------
// Button Ripple Effect
// --------------------------------------

function buttonEffects(){

    const buttons=document.querySelectorAll("button");

    buttons.forEach(btn=>{

        btn.addEventListener("click",function(e){

            const circle=document.createElement("span");

            circle.classList.add("ripple");

            const x=e.clientX-btn.offsetLeft;

            const y=e.clientY-btn.offsetTop;

            circle.style.left=x+"px";

            circle.style.top=y+"px";

            this.appendChild(circle);

            setTimeout(()=>{

                circle.remove();

            },600);

        });

    });

}

// --------------------------------------
// Current Date
// --------------------------------------

function showCurrentDate(){

    const dateContainer=document.querySelector(".current-date");

    if(!dateContainer) return;

    const today=new Date();

    const options={

        weekday:'long',

        day:'numeric',

        month:'long',

        year:'numeric'

    };

    dateContainer.innerHTML=today.toLocaleDateString("en-US",options);

}

// --------------------------------------
// Notification Popup
// --------------------------------------

function showNotification(message,type="success"){

    const popup=document.createElement("div");

    popup.className="notification";

    popup.innerHTML=message;

    popup.style.position="fixed";

    popup.style.right="30px";

    popup.style.bottom="30px";

    popup.style.padding="18px 30px";

    popup.style.borderRadius="12px";

    popup.style.color="white";

    popup.style.fontWeight="600";

    popup.style.zIndex="1000";

    popup.style.background=

    type==="success"

    ? "#10B981"

    : "#EF4444";

    popup.style.boxShadow="0 10px 25px rgba(0,0,0,.15)";

    document.body.appendChild(popup);

    setTimeout(()=>{

        popup.remove();

    },3000);

}

// --------------------------------------
// Counter Animation
// --------------------------------------

function animateCounter(){

    const counters=document.querySelectorAll(".counter");

    counters.forEach(counter=>{

        const target=+counter.dataset.target || 0;

        let current=0;

        const increment=target/100;

        function update(){

            current+=increment;

            if(current<target){

                counter.innerHTML=Math.floor(current);

                requestAnimationFrame(update);

            }

            else{

                counter.innerHTML=target;

            }

        }

        update();

    });

}

function updateDashboard(){

    const chatHistory = readStorage("chatHistory");
    const pyqHistory = readStorage("pyqHistory");
    const sessions = new Set(chatHistory.map(chat => chat.sessionId || "legacy-session"));
    const subjects = new Set(pyqHistory.map(item => item.subject).filter(Boolean));
    const metrics = {
        chats: sessions.size,
        reports: pyqHistory.length,
        uploads: pyqHistory.reduce((total, item) => total + (Number(item.fileCount) || 0), 0),
        subjects: subjects.size
    };

    document.querySelectorAll(".counter[data-metric]").forEach(counter => {
        counter.dataset.target = metrics[counter.dataset.metric] || 0;
    });
    updateDashboardProfile();
    renderRecentActivity(chatHistory, pyqHistory);
    animateCounter();

}

function updateDashboardProfile(){

    document.querySelectorAll("[data-profile-name]").forEach(element => {
        element.textContent = "User";
    });
    document.querySelectorAll("[data-profile-avatar]").forEach(element => {
        element.src = "images/default_profile.png";
        element.alt = "User profile photo";
    });

    fetch("/api/profile")
        .then(async response => {
            if (response.status === 401) return null;
            if (!response.ok) {
                const result = await response.json();
                throw new Error(result.error || "Could not load the signed-in user.");
            }
            return response.json();
        })
        .then(result => {
            if (!result) return;
            document.querySelectorAll("[data-profile-name]").forEach(element => {
                element.textContent = result.user.name;
            });
            document.querySelectorAll("[data-profile-avatar]").forEach(element => {
                element.src = result.user.avatar_url || "images/default_profile.png";
                element.alt = `${result.user.name} profile photo`;
            });
        })
        .catch(error => console.error("Could not load the signed-in user:", error));

}

document.querySelector("#logoutLink")?.addEventListener("click", async event => {
    event.preventDefault();
    try {
        const response = await fetch("/api/logout", { method: "POST" });
        if (!response.ok) {
            const result = await response.json();
            throw new Error(result.error || "Could not sign out.");
        }
        window.location.assign("login.html");
    } catch (error) {
        console.error("Could not sign out:", error);
        window.alert("Could not sign out. Please try again.");
    }
});

function readStorage(key){

    try{
        const value = JSON.parse(localStorage.getItem(key) || "[]");
        return Array.isArray(value) ? value : [];
    }catch(error){
        return [];
    }

}

function renderRecentActivity(chatHistory, pyqHistory){

    const list = document.querySelector("#recentActivityList");
    if(!list) return;

    const activities = [];
    const sessions = new Map();
    chatHistory.forEach(message => {
        const sessionId = message.sessionId || "legacy-session";
        sessions.set(sessionId, message);
    });
    sessions.forEach(message => activities.push({
        label: `Chat: ${String(message.message || "New study conversation").slice(0, 70)}`,
        timestamp: message.timestamp || ""
    }));
    pyqHistory.forEach(item => activities.push({
        label: `PYQ analysis: ${item.subject || "Unknown subject"}`,
        timestamp: item.analyzedAt || ""
    }));
    activities.sort((left, right) => new Date(right.timestamp || 0) - new Date(left.timestamp || 0));
    list.innerHTML = activities.slice(0, 5).map(activity =>
        `<li>${escapeDashboardText(activity.label)}</li>`
    ).join("") || "<li>No recent activity yet.</li>";

}

function escapeDashboardText(value){

    return String(value).replace(/[&<>'"]/g, character => ({
        "&":"&amp;", "<":"&lt;", ">":"&gt;", "'":"&#39;", "\"":"&quot;"
    }[character]));

}

// --------------------------------------
// Sidebar Active Link
// --------------------------------------

const links=document.querySelectorAll(".sidebar a");

links.forEach(link=>{

    link.addEventListener("click",()=>{

        links.forEach(item=>{

            item.classList.remove("active");

        });

        link.classList.add("active");

    });

});

// --------------------------------------
// Dark Mode (Optional)
// --------------------------------------

const toggle=document.querySelector("#themeToggle");

if(toggle){

    toggle.addEventListener("click",()=>{

        document.body.classList.toggle("dark");

        localStorage.setItem(

            "theme",

            document.body.classList.contains("dark")

        );

    });

}

if(localStorage.getItem("theme")==="true"){

    document.body.classList.add("dark");

}

// --------------------------------------
// Scroll To Top
// --------------------------------------

const scrollBtn=document.querySelector("#scrollTop");

if(scrollBtn){

    window.addEventListener("scroll",()=>{

        if(window.scrollY>300){

            scrollBtn.style.display="block";

        }

        else{

            scrollBtn.style.display="none";

        }

    });

    scrollBtn.onclick=()=>{

        window.scrollTo({

            top:0,

            behavior:"smooth"

        });

    }

}

// --------------------------------------
// End
// --------------------------------------