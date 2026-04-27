from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any


POSE_CONNECTIONS = [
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
]


@dataclass(frozen=True)
class PoseEstimationResult:
    status: str
    engine: str
    message: str
    frames_analyzed: int
    poses_detected: int
    fps: float
    frame_count: int
    duration_seconds: float
    joints: list[dict[str, Any]]

    def to_dict(self) -> dict[str, Any]:
        return {
            "status": self.status,
            "engine": self.engine,
            "message": self.message,
            "framesAnalyzed": self.frames_analyzed,
            "posesDetected": self.poses_detected,
            "fps": self.fps,
            "frameCount": self.frame_count,
            "durationSeconds": self.duration_seconds,
            "connections": POSE_CONNECTIONS,
            "joints": self.joints,
        }


class PoseEstimator:
    """Runs pose landmark detection over sampled video frames."""

    max_frames_to_analyze = 120
    model_path = Path(__file__).resolve().parent / "models" / "pose_landmarker_lite.task"

    def analyze_video(self, video_path: Path) -> PoseEstimationResult:
        matplotlib_cache = Path(__file__).resolve().parent / ".cache" / "matplotlib"
        matplotlib_cache.mkdir(parents=True, exist_ok=True)
        os.environ.setdefault("MPLCONFIGDIR", str(matplotlib_cache))

        try:
            import cv2  # type: ignore
            import mediapipe as mp  # type: ignore
        except ImportError:
            return PoseEstimationResult(
                status="engine_not_configured",
                engine="none",
                message=(
                    "Video uploaded successfully. Install MediaPipe and OpenCV "
                    "to run pose estimation on the backend."
                ),
                frames_analyzed=0,
                poses_detected=0,
                fps=0,
                frame_count=0,
                duration_seconds=0,
                joints=[],
            )

        if not self.model_path.is_file():
            return PoseEstimationResult(
                status="model_not_configured",
                engine="mediapipe",
                message=(
                    "MediaPipe is installed, but models/pose_landmarker_lite.task "
                    "is missing."
                ),
                frames_analyzed=0,
                poses_detected=0,
                fps=0,
                frame_count=0,
                duration_seconds=0,
                joints=[],
            )

        capture = cv2.VideoCapture(str(video_path))
        if not capture.isOpened():
            return PoseEstimationResult(
                status="error",
                engine="mediapipe",
                message="The backend could not open this video file.",
                frames_analyzed=0,
                poses_detected=0,
                fps=0,
                frame_count=0,
                duration_seconds=0,
                joints=[],
            )

        fps = capture.get(cv2.CAP_PROP_FPS) or 0
        frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        duration_seconds = frame_count / fps if fps > 0 else 0
        sample_every = max(1, frame_count // self.max_frames_to_analyze) if frame_count else 1

        pose_frames: list[dict[str, Any]] = []
        frames_analyzed = 0

        vision = mp.tasks.vision
        options = vision.PoseLandmarkerOptions(
            base_options=mp.tasks.BaseOptions(model_asset_path=str(self.model_path)),
            running_mode=vision.RunningMode.VIDEO,
            num_poses=1,
            min_pose_detection_confidence=0.5,
            min_pose_presence_confidence=0.5,
            min_tracking_confidence=0.5,
            output_segmentation_masks=False,
        )
        landmark_names = [landmark.name.lower() for landmark in vision.PoseLandmark]

        with vision.PoseLandmarker.create_from_options(options) as landmarker:
            frame_index = 0

            while True:
                ok, frame = capture.read()
                if not ok:
                    break

                should_sample = frame_index % sample_every == 0
                if should_sample:
                    rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                    image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_frame)
                    timestamp_ms = int((frame_index / fps) * 1000) if fps > 0 else frame_index
                    result = landmarker.detect_for_video(image, timestamp_ms)
                    frames_analyzed += 1

                    if result.pose_landmarks and result.pose_landmarks[0]:
                        pose_frames.append(
                            {
                                "frame": frame_index,
                                "timeSeconds": frame_index / fps if fps > 0 else None,
                                "landmarks": [
                                    {
                                        "name": landmark_names[index],
                                        "x": landmark.x,
                                        "y": landmark.y,
                                        "z": landmark.z,
                                        "visibility": landmark.visibility,
                                    }
                                    for index, landmark in enumerate(result.pose_landmarks[0])
                                ],
                            }
                        )

                frame_index += 1
                if frames_analyzed >= self.max_frames_to_analyze:
                    break

        capture.release()

        if pose_frames:
            message = f"Detected pose landmarks in {len(pose_frames)} sampled frame(s)."
        else:
            message = "No pose landmarks were detected in the sampled frames."

        return PoseEstimationResult(
            status="complete",
            engine="mediapipe",
            message=message,
            frames_analyzed=frames_analyzed,
            poses_detected=len(pose_frames),
            fps=round(fps, 3),
            frame_count=frame_count,
            duration_seconds=round(duration_seconds, 3),
            joints=pose_frames,
        )
