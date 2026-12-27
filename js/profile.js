const defaultAvatar = "images/default_profile.png";
const profileMain = document.querySelector(".profile-main");
const profileForm = document.querySelector("#profileForm");
const profileReadonly = document.querySelector("#profileReadonly");
const editProfileButton = document.querySelector("#editProfileButton");
const cancelProfileButton = document.querySelector("#cancelProfileButton");
const logoutButton = document.querySelector("#logoutButton");
const photoInput = document.querySelector("#profilePhotoInput");
const photoPreview = document.querySelector("#photoPreview");
const removePhotoButton = document.querySelector("#removePhotoButton");
const removeAvatarInput = document.querySelector("#removeAvatarInput");
const statusElement = document.querySelector("#profileStatus");
const bioInput = document.querySelector("#profileBioInput");
const saveButton = document.querySelector("#saveProfileButton");

let currentProfile = null;
let previewUrl = null;

loadAccountProfile();
updateActivityCounts();

window.addEventListener("storage", event => {
    if (event.key === "chatHistory" || event.key === "pyqHistory" || event.key === null) {
        updateActivityCounts();
    }
});

editProfileButton.addEventListener("click", () => {
    fillProfileForm(currentProfile);
    profileForm.hidden = false;
    profileReadonly.hidden = true;
    editProfileButton.hidden = true;
    statusElement.textContent = "";
});

cancelProfileButton.addEventListener("click", () => {
    closeEditor();
    setStatus("");
});

photoInput.addEventListener("change", () => {
    const file = photoInput.files[0];
    if (!file) return;

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
        photoInput.value = "";
        setStatus("Choose a JPEG, PNG, or WebP image.", "error");
        return;
    }
    if (file.size > 4 * 1024 * 1024) {
        photoInput.value = "";
        setStatus("Profile photos must be 4 MB or smaller.", "error");
        return;
    }

    removeAvatarInput.value = "false";
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(file);
    photoPreview.src = previewUrl;
    removePhotoButton.hidden = false;
    setStatus("");
});

removePhotoButton.addEventListener("click", () => {
    photoInput.value = "";
    removeAvatarInput.value = "true";
    photoPreview.src = defaultAvatar;
    removePhotoButton.hidden = true;
    if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        previewUrl = null;
    }
    setStatus("Your profile photo will be removed when you save.", "success");
});

bioInput.addEventListener("input", () => {
    document.querySelector("#bioCharacterCount").textContent =
        `${bioInput.value.length} / 500`;
});

profileForm.addEventListener("submit", async event => {
    event.preventDefault();
    saveButton.disabled = true;
    setStatus("Saving your profile…", "success");

    try {
        const response = await fetch("/api/profile", {
            method: "POST",
            body: new FormData(profileForm)
        });
        const result = await response.json();

        if (response.status === 401) {
            window.location.assign("login.html");
            return;
        }
        if (!response.ok) {
            setStatus(result.error || "Could not save your profile.", "error");
            return;
        }

        currentProfile = result.user;
        renderProfile(currentProfile);
        closeEditor();
        setStatus("Your profile has been saved.", "success");
    } catch (error) {
        console.error("Could not save the profile:", error);
        setStatus("Could not connect to the server. Your changes were not saved.", "error");
    } finally {
        saveButton.disabled = false;
    }
});

logoutButton.addEventListener("click", signOut);

async function loadAccountProfile() {
    try {
        const response = await fetch("/api/profile");
        if (response.status === 401) {
            window.location.assign("login.html");
            return;
        }
        const result = await response.json();
        if (!response.ok) {
            throw new Error(result.error || "Could not load your profile.");
        }

        currentProfile = result.user;
        renderProfile(currentProfile);
        editProfileButton.disabled = false;
        profileMain.setAttribute("aria-busy", "false");
    } catch (error) {
        console.error("Could not load the profile:", error);
        setStatus(error.message || "Could not load your profile. Please try again.", "error");
        profileMain.setAttribute("aria-busy", "false");
    }
}

async function signOut() {
    logoutButton.disabled = true;
    try {
        const response = await fetch("/api/logout", { method: "POST" });
        if (!response.ok) {
            const result = await response.json();
            throw new Error(result.error || "Could not sign out.");
        }
        window.location.assign("login.html");
    } catch (error) {
        console.error("Could not sign out:", error);
        setStatus("Could not sign out. Please try again.", "error");
        logoutButton.disabled = false;
    }
}

function updateActivityCounts() {
    const chatHistory = readActivityHistory("chatHistory");
    const pyqHistory = readActivityHistory("pyqHistory");
    const chatSessions = new Set(chatHistory.map(chat => chat.sessionId || "legacy-session"));

    document.querySelector("#chatSessionCount").textContent = chatSessions.size;
    document.querySelector("#pyqAnalysisCount").textContent = pyqHistory.length;
    document.querySelector("#reportCount").textContent = pyqHistory.length;
}

function readActivityHistory(key) {
    try {
        const value = JSON.parse(localStorage.getItem(key) || "[]");
        return Array.isArray(value) ? value : [];
    } catch (error) {
        console.error(`Could not read ${key} for profile activity counts:`, error);
        return [];
    }
}

function renderProfile(values) {
    document.querySelector("#profileName").textContent = values.name || "Student";
    document.querySelector("#profileRole").textContent = values.role || "Student";
    document.querySelector("#profileBio").textContent =
        values.bio || "Add a short introduction about yourself.";
    document.querySelector("#profileEmail").textContent = values.email || "Not added";
    document.querySelector("#profilePhone").textContent = values.phone || "Not added";
    document.querySelector("#profileJoined").textContent = formatMemberDate(values.created_at);

    const avatarUrl = values.avatar_url || defaultAvatar;
    document.querySelector("#profileAvatar").src = avatarUrl;
    document.querySelector("#profileAvatar").alt = `${values.name || "Student"} profile photo`;
    photoPreview.src = avatarUrl;
    removePhotoButton.hidden = !values.avatar_url;
}

function fillProfileForm(values) {
    profileForm.elements.namedItem("name").value = values.name || "";
    profileForm.elements.namedItem("role").value = values.role || "Student";
    profileForm.elements.namedItem("email").value = values.email || "";
    profileForm.elements.namedItem("phone").value = values.phone || "";
    bioInput.value = values.bio || "";
    document.querySelector("#bioCharacterCount").textContent = `${bioInput.value.length} / 500`;
    photoInput.value = "";
    removeAvatarInput.value = "false";
    photoPreview.src = values.avatar_url || defaultAvatar;
    removePhotoButton.hidden = !values.avatar_url;
    if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        previewUrl = null;
    }
}

function closeEditor() {
    profileForm.hidden = true;
    profileReadonly.hidden = false;
    editProfileButton.hidden = false;
    if (currentProfile) renderProfile(currentProfile);
    if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        previewUrl = null;
    }
}

function setStatus(message, type = "") {
    statusElement.textContent = message;
    statusElement.className = "profile-status";
    if (type) statusElement.classList.add(`is-${type}`);
}

function formatMemberDate(value) {
    if (!value) return "Recently";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Recently";
    return new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(date);
}
