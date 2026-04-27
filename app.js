const dropZone = document.querySelector("#dropZone");
const browseButton = document.querySelector("#browseButton");
const videoInput = document.querySelector("#videoInput");
const videoPreview = document.querySelector("#videoPreview");
const poseOverlay = document.querySelector("#poseOverlay");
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
let poseData = null;
let overlayAnimationId = null;

const poseContext = poseOverlay.getContext("2d");
const fallbackConnections = [
  ["nose", "left_eye_inner"],
  ["left_eye_inner", "left_eye"],
  ["left_eye", "left_eye_outer"],
  ["left_eye_outer", "left_ear"],
  ["nose", "right_eye_inner"],
  ["right_eye_inner", "right_eye"],
  ["right_eye", "right_eye_outer"],
  ["right_eye_outer", "right_ear"],
  ["mouth_left", "mouth_right"],
  ["left_shoulder", "right_shoulder"],
  ["left_shoulder", "left_elbow"],
  ["left_elbow", "left_wrist"],
  ["right_shoulder", "right_elbow"],
  ["right_elbow", "right_wrist"],
  ["left_shoulder", "left_hip"],
  ["right_shoulder", "right_hip"],
  ["left_hip", "right_hip"],
  ["left_hip", "left_knee"],
  ["left_knee", "left_ankle"],
  ["right_hip", "right_knee"],
  ["right_knee", "right_ankle"],
];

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

function resizePoseOverlay() {
  const bounds = videoFrame.getBoundingClientRect();
  const scale = window.devicePixelRatio || 1;
  poseOverlay.width = Math.round(bounds.width * scale);
  poseOverlay.height = Math.round(bounds.height * scale);
  poseContext.setTransform(scale, 0, 0, scale, 0, 0);
}

function clearPoseOverlay() {
  resizePoseOverlay();
  poseContext.clearRect(0, 0, poseOverlay.width, poseOverlay.height);
}

function getRenderedVideoBox() {
  const frameBounds = videoFrame.getBoundingClientRect();
  const videoWidth = videoPreview.videoWidth || 16;
  const videoHeight = videoPreview.videoHeight || 9;
  const frameRatio = frameBounds.width / frameBounds.height;
  const videoRatio = videoWidth / videoHeight;

  if (videoRatio > frameRatio) {
    const width = frameBounds.width;
    const height = width / videoRatio;
    return {
      x: 0,
      y: (frameBounds.height - height) / 2,
      width,
      height,
    };
  }

  const height = frameBounds.height;
  const width = height * videoRatio;
  return {
    x: (frameBounds.width - width) / 2,
    y: 0,
    width,
    height,
  };
}

function findNearestPoseFrame() {
  if (!poseData?.joints?.length) return null;

  const currentTime = videoPreview.currentTime;
  return poseData.joints.reduce((nearest, frame) => {
    if (!nearest) return frame;

    const nearestTime = nearest.timeSeconds ?? nearest.frame / (poseData.fps || 1);
    const frameTime = frame.timeSeconds ?? frame.frame / (poseData.fps || 1);
    return Math.abs(frameTime - currentTime) < Math.abs(nearestTime - currentTime) ? frame : nearest;
  }, null);
}

function drawPoseFrame(frame) {
  clearPoseOverlay();
  if (!frame?.landmarks?.length) return;

  const videoBox = getRenderedVideoBox();
  const landmarkByName = new Map(frame.landmarks.map((landmark) => [landmark.name, landmark]));
  const connections = poseData.connections || fallbackConnections;

  poseContext.lineCap = "round";
  poseContext.lineJoin = "round";
  poseContext.lineWidth = 4;
  poseContext.strokeStyle = "#20d6a3";
  poseContext.shadowColor = "rgba(0, 0, 0, 0.5)";
  poseContext.shadowBlur = 6;

  connections.forEach(([fromName, toName]) => {
    const from = landmarkByName.get(fromName);
    const to = landmarkByName.get(toName);
    if (!from || !to || from.visibility < 0.35 || to.visibility < 0.35) return;

    poseContext.beginPath();
    poseContext.moveTo(videoBox.x + from.x * videoBox.width, videoBox.y + from.y * videoBox.height);
    poseContext.lineTo(videoBox.x + to.x * videoBox.width, videoBox.y + to.y * videoBox.height);
    poseContext.stroke();
  });

  poseContext.shadowBlur = 0;
  poseContext.fillStyle = "#ffcf33";
  poseContext.strokeStyle = "#101714";
  poseContext.lineWidth = 2;

  frame.landmarks.forEach((landmark) => {
    if (landmark.visibility < 0.35) return;

    const x = videoBox.x + landmark.x * videoBox.width;
    const y = videoBox.y + landmark.y * videoBox.height;

    poseContext.beginPath();
    poseContext.arc(x, y, 4.5, 0, Math.PI * 2);
    poseContext.fill();
    poseContext.stroke();
  });
}

function drawCurrentPose() {
  if (!poseData) {
    clearPoseOverlay();
    return;
  }

  drawPoseFrame(findNearestPoseFrame());
}

function startPoseOverlayLoop() {
  if (overlayAnimationId) return;

  const render = () => {
    drawCurrentPose();
    overlayAnimationId = requestAnimationFrame(render);
  };

  overlayAnimationId = requestAnimationFrame(render);
}

function stopPoseOverlayLoop() {
  if (overlayAnimationId) {
    cancelAnimationFrame(overlayAnimationId);
    overlayAnimationId = null;
  }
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
  poseData = null;
  stopPoseOverlayLoop();
  clearPoseOverlay();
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
  poseData = null;
  clearPoseOverlay();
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

    poseData = result.posesDetected > 0 ? result : null;
    if (poseData) {
      drawCurrentPose();
      startPoseOverlayLoop();
      processingStatus.textContent = `${result.message} Overlaying pose on the video.`;
    } else {
      stopPoseOverlayLoop();
      clearPoseOverlay();
    }
  } catch (error) {
    processingStatus.textContent = error.message;
  } finally {
    analyzeButton.disabled = false;
  }
});

videoPreview.addEventListener("loadedmetadata", () => {
  resizePoseOverlay();
  drawCurrentPose();
});

videoPreview.addEventListener("play", startPoseOverlayLoop);
videoPreview.addEventListener("pause", () => {
  stopPoseOverlayLoop();
  drawCurrentPose();
});
videoPreview.addEventListener("seeked", drawCurrentPose);
window.addEventListener("resize", drawCurrentPose);
