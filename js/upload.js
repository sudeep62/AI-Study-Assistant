 
// AI Study Assistant
// upload.js
 

// Elements

const fileInput = document.querySelector("input[type='file']");
const analyzeBtn = document.querySelector(".upload-box button");
const results = document.querySelector(".results");
const selectedFilesList = document.querySelector(".selected-files");
const API_BASE = window.location.port === "8000" ? "" : "http://127.0.0.1:8000";

// Selected File

let selectedFiles = [];

 
// File Selection
 

fileInput.addEventListener("change", () => {

    selectedFiles = Array.from(fileInput.files);

    if(selectedFiles.length > 0){

        renderSelectedFiles();
        showSuccess(selectedFiles.length + " file(s) selected.");

    }

});

 
// Analyze Button
 

analyzeBtn.addEventListener("click", () => {

    if(selectedFiles.length === 0){

        showError("Please select at least one PDF.");

        return;

    }

    startAnalysis();

});

 
// Start Analysis
 

async function startAnalysis(){

    results.innerHTML = "";

    showLoader();

    try{

        const response = await analyzeFiles(selectedFiles);
        removeLoader();
        generateReport(response);

    }catch(error){

        removeLoader();
        showError(error.message || "PYQ analysis failed. Please start the local server.");
        console.error(error);

    }

}

 
// Demo Report
 

function generateReport(report){

    const analysisHistory = JSON.parse(localStorage.getItem("pyqHistory")) || [];
    const subject = report.subject || subjectFromFileName(selectedFiles[0]?.name);

    analysisHistory.unshift({
        subject,
        fileName: selectedFiles.map(file => file.name).join(", "),
        fileCount: selectedFiles.length,
        questions: report.questions,
        repeated: report.rows.filter(row => row["Rep."] !== "1x").length,
        topics: 0,
        analyzedAt: new Date().toISOString()
    });

    localStorage.setItem("pyqHistory", JSON.stringify(analysisHistory.slice(0, 20)));

    const reportMarkup = `
    <div class="results-heading">
        <div>
            <h2>PYQ Analysis</h2>
            <p>${report.papers} paper(s) · ${report.questions} question(s)</p>
        </div>
        <div class="export-buttons">
            <button class="export-button" type="button" onclick="downloadCsv()">Download CSV</button>
            <button class="export-button" type="button" onclick="downloadPdf()">Download PDF</button>
        </div>
    </div>
    <div class="question-table-wrap">
        <table class="question-table">
            <thead><tr><th>Sr. No.</th><th>Question</th><th>Rep.</th><th>Marks</th><th>Year</th></tr></thead>
            <tbody>
                ${report.rows.map(row => `<tr class="${row.Level ? "subquestion-row" : ""}"><td>${row["Sr. No."]}</td><td>${escapeHtml(row.Question)}</td><td>${escapeHtml(row["Rep."])}</td><td>${escapeHtml(row.Marks)}</td><td>${escapeHtml(row.Year)}</td></tr>`).join("")}
            </tbody>
        </table>
    </div>`;

    results.innerHTML = reportMarkup;
    window.latestAnalysis = report;

}

function subjectFromFileName(fileName){

    if(!fileName) return "Unknown subject";
    return fileName
        .replace(/\.[^.]+$/, "")
        .replace(/[_-]+/g, " ")
        .replace(/\b(pyq|question|paper|previous|year|exam)\b/gi, " ")
        .replace(/\s+/g, " ")
        .trim() || "Unknown subject";

}

 
// Loader
 

function showLoader(){

    const loader = document.createElement("div");

    loader.className = "loader";

    loader.id = "loader";

    results.appendChild(loader);

}

function removeLoader(){

    const loader = document.getElementById("loader");

    if(loader){

        loader.remove();

    }

}

 
// Download Report
 

function downloadReport(){

    downloadCsv();

}

 
// Success Message
 

function showSuccess(message){

    removeAlert();

    const div = document.createElement("div");

    div.className = "success";

    div.id = "alert";

    div.innerHTML = message;

    document.querySelector(".upload-box").appendChild(div);

}

 
// Error Message
 

function showError(message){

    removeAlert();

    const div = document.createElement("div");

    div.className = "error";

    div.id = "alert";

    div.innerHTML = message;

    document.querySelector(".upload-box").appendChild(div);

}

 
// Remove Alert
 

function removeAlert(){

    const alert = document.getElementById("alert");

    if(alert){

        alert.remove();

    }

}

function renderSelectedFiles(){

    selectedFilesList.innerHTML = `
        <strong>${selectedFiles.length} file(s) ready to analyze</strong>
        <ul>
            ${selectedFiles.map(file => `<li>${file.name}</li>`).join("")}
        </ul>
    `;

}

function escapeHtml(value){

    return String(value).replace(/[&<>'"]/g,function(character){

        return {"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;","\"":"&quot;"}[character];

    });

}

 
// Drag & Drop Support
 

const uploadBox = document.querySelector(".upload-box");

uploadBox.addEventListener("dragover",(e)=>{

    e.preventDefault();

    uploadBox.style.borderColor="#2563EB";

});

uploadBox.addEventListener("dragleave",()=>{

    uploadBox.style.borderColor="#CBD5E1";

});

uploadBox.addEventListener("drop",(e)=>{

    e.preventDefault();

    uploadBox.style.borderColor="#CBD5E1";

    if(e.dataTransfer.files.length > 0){

        selectedFiles = Array.from(e.dataTransfer.files);

        fileInput.files=e.dataTransfer.files;

        renderSelectedFiles();
        showSuccess(selectedFiles.length + " file(s) selected.");

    }

});

 
// Future Backend API
 

async function analyzePDF(file){

    /*
    Example

    const formData = new FormData();

    formData.append("pdf",file);

    const response = await fetch(`${API_BASE}/api/analyze`,{

        method:"POST",

        body:formData

    });

    const data = await response.json();

    return data;

    */

}

async function analyzeFiles(files){

    const response = await fetch(`${API_BASE}/api/analyze-pyq`,{

        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
            files:await Promise.all(files.map(async file => ({
                name:file.name,
                mimeType:file.type || "application/pdf",
                data:await fileToBase64(file)
            })))
        })

    });

    const data = await response.json();

    if(!response.ok) throw new Error(data.error || "Gemini request failed");

    return data;

}

function downloadCsv(){

    if(!window.latestAnalysis) return;

    const columns = ["Sr. No.", "Question", "Rep.", "Marks", "Year"];
    const csv = [columns, ...window.latestAnalysis.rows.map(row => columns.map(column => row[column]))]
        .map(row => row.map(value => `"${String(value ?? "").replace(/"/g, '""')}"`).join(","))
        .join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], {type: "text/csv;charset=utf-8"}));
    link.download = "PYQ_Analysis.csv";
    link.click();
    URL.revokeObjectURL(link.href);

}

async function downloadPdf(){

    if(!window.latestAnalysis) return;

    try{
        const response = await fetch(`${API_BASE}/api/download-pyq-pdf`,{
            method:"POST",
            headers:{"Content-Type":"application/json"},
            body:JSON.stringify({
                subject:window.latestAnalysis.subject || subjectFromFileName(selectedFiles[0]?.name),
                rows:window.latestAnalysis.rows
            })
        });
        if(!response.ok){
            const error = await response.json();
            throw new Error(error.error || "Could not generate the PDF.");
        }

        const blob = await response.blob();
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "PYQ_Analysis_Questions.pdf";
        link.click();
        URL.revokeObjectURL(link.href);
    }catch(error){
        showError(error.message || "Could not download the PDF.");
        console.error(error);
    }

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
 