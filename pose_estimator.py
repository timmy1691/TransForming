from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any


@dataclass(frozen=True)
class PoseEstimationResult:
    status: str
    engine: str
    message: str
    frames_analyzed: int
    joints: list[dict[str, Any]]

    def to_dict(self) -> dict[str, Any]:
        return {
            "status": self.status,
            "engine": self.engine,
            "message": self.message,
            "framesAnalyzed": self.frames_analyzed,
            "joints": self.joints,
        }


class PoseEstimator:
    """Backend boundary for video pose estimation.

    The upload/API path is real. Install a pose backend such as MediaPipe plus
    OpenCV and replace the fallback below with frame-by-frame inference.
    """

    def analyze_video(self, video_path: Path) -> PoseEstimationResult:
        try:
            import cv2  # type: ignore  # noqa: F401
            import mediapipe  # type: ignore  # noqa: F401
        except ImportError:
            return PoseEstimationResult(
                status="engine_not_configured",
                engine="none",
                message=(
                    "Video uploaded successfully. Install MediaPipe and OpenCV "
                    "to run pose estimation on the backend."
                ),
                frames_analyzed=0,
                joints=[],
            )

        return PoseEstimationResult(
            status="engine_ready",
            engine="mediapipe",
            message=f"Pose engine is available for {video_path.name}.",
            frames_analyzed=0,
            joints=[],
        )
