const dropZone = document.querySelector("#dropZone");
const browseButton = document.querySelector("#browseButton");
const videoInput = document.querySelector("#videoInput");
const videoPreview = document.querySelector("#videoPreview");
const videoFrame = document.querySelector("#videoFrame");
const previewTitle = document.querySelector("#preview-title");
const clearButton = document.querySelector("#clearButton");
const analyzeButton = document.querySelector("#analyzeButton");
const processingStatus = document.querySelector("#processingStatus");
const resultOutput = document.querySelector("#resultOutput");

const fileName = document.querySelector("#fileName");
const fileSize = document.querySelector("#fileSize");
const fileType = document.querySelector("#fileType");
const fileDuration = document.querySelector("#fileDuration");

let activeObjectUrl = null;
let selectedVideo = null;

function isVideoFile(file) {
  if (!file) return false;

  const videoExtensions = /\.(avi|m4v|mkv|mov|mp4|mpeg|mpg|webm)$/i;
  return file.type.startsWith("video/") || videoExtensions.test(file.name);
}

function formatBytes(bytes) {
  if (!bytes) return "0 B";

  const units = ["B", "KB", "MB", "GB"];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exponent;

  return `${value.toFixed(value >= 10 || exponent === 0 ? 0 : 1)} ${units[exponent]}`;
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return "-";

  const rounded = Math.round(seconds);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const remainingSeconds = rounded % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
  }

  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

function resetPreview() {
  if (activeObjectUrl) {
    URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = null;
  }

  videoPreview.pause();
  videoPreview.removeAttribute("src");
  videoPreview.hidden = true;
  videoPreview.load();

  videoFrame.querySelector("p").hidden = false;
  previewTitle.textContent = "No video selected";
  clearButton.hidden = true;
  selectedVideo = null;
  videoInput.value = "";
  analyzeButton.disabled = true;
  processingStatus.textContent = "Select a video to enable backend analysis.";
  resultOutput.hidden = true;
  resultOutput.textContent = "";

  fileName.textContent = "-";
  fileSize.textContent = "-";
  fileType.textContent = "-";
  fileDuration.textContent = "-";
}

function loadVideo(file) {
  if (!isVideoFile(file)) {
    window.alert("Please choose a video file.");
    return;
  }

  if (activeObjectUrl) {
    URL.revokeObjectURL(activeObjectUrl);
  }

  activeObjectUrl = URL.createObjectURL(file);
  selectedVideo = file;
  videoPreview.src = activeObjectUrl;
  videoPreview.hidden = false;
  videoFrame.querySelector("p").hidden = true;
  clearButton.hidden = false;

  previewTitle.textContent = file.name;
  fileName.textContent = file.name;
  fileSize.textContent = formatBytes(file.size);
  fileType.textContent = file.type || "Unknown video type";
  fileDuration.textContent = "Reading...";
  analyzeButton.disabled = false;
  processingStatus.textContent = "Ready to send this video to the backend.";
  resultOutput.hidden = true;
  resultOutput.textContent = "";

  videoPreview.onloadedmetadata = () => {
    fileDuration.textContent = formatDuration(videoPreview.duration);
  };
}

function openFilePicker() {
  videoInput.click();
}

browseButton.addEventListener("click", (event) => {
  event.stopPropagation();
  openFilePicker();
});

dropZone.addEventListener("click", openFilePicker);

dropZone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    openFilePicker();
  }
});

videoInput.addEventListener("change", (event) => {
  loadVideo(event.target.files[0]);
});

["dragenter", "dragover"].forEach((eventName) => {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.add("is-dragging");
  });
});

["dragleave", "drop"].forEach((eventName) => {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.remove("is-dragging");
  });
});

dropZone.addEventListener("drop", (event) => {
  loadVideo(event.dataTransfer.files[0]);
});

clearButton.addEventListener("click", resetPreview);

analyzeButton.addEventListener("click", async () => {
  if (!selectedVideo) return;

  const formData = new FormData();
  formData.append("video", selectedVideo);

  analyzeButton.disabled = true;
  processingStatus.textContent = "Uploading video and starting pose detection...";
  resultOutput.hidden = true;

  try {
    const response = await fetch("/api/pose", {
      method: "POST",
      body: formData,
    });
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.message || "Backend analysis failed.");
    }

    processingStatus.textContent = result.message;
    resultOutput.textContent = JSON.stringify(result, null, 2);
    resultOutput.hidden = false;
  } catch (error) {
    processingStatus.textContent = error.message;
  } finally {
    analyzeButton.disabled = false;
  }
});
