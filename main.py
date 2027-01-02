from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from ultralytics import YOLO

import cv2
import threading
import time
import queue
import subprocess
import numpy as np
import base64


# ==========================================
# FASTAPI APPLICATION
# ==========================================

app = FastAPI(title="VisionGuide AI Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ==========================================
# YOLO MODEL
# ==========================================

print("Loading YOLO model...")

model = YOLO("yolo26n.pt")

print("YOLO model loaded successfully!")


# ==========================================
# GLOBAL VARIABLES
# ==========================================

latest_detections = []
latest_texts = []

camera_active = False
camera_lock = threading.Lock()

speech_queue = queue.Queue(maxsize=1)

last_spoken = {}

speech_process = None
speech_process_lock = threading.Lock()

voice_worker_started = False


# ==========================================
# CLEAR VOICE QUEUE
# ==========================================

def clear_speech_queue():

    while True:
        try:
            speech_queue.get_nowait()
            speech_queue.task_done()

        except queue.Empty:
            break


# ==========================================
# STOP RUNNING VOICE PROCESS
# ==========================================

def stop_speech_process():

    global speech_process

    with speech_process_lock:

        process = speech_process

        if process is not None and process.poll() is None:

            print("Stopping voice process...")

            try:
                subprocess.run(
                    [
                        "taskkill",
                        "/PID",
                        str(process.pid),
                        "/T",
                        "/F"
                    ],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=5
                )

            except Exception as error:
                print("Voice stop error:", error)

        speech_process = None


# ==========================================
# VOICE WORKER
# ==========================================

def speech_worker():

    global speech_process

    print("Voice worker running!")

    while True:

        message = speech_queue.get()

        try:

            if message is None:
                break

            # Do not speak when camera is off
            with speech_process_lock:

                if not camera_active:
                    continue

                safe_message = message.replace("'", "''")

                command = (
                    "Add-Type -AssemblyName System.Speech; "
                    "$speaker = New-Object "
                    "System.Speech.Synthesis.SpeechSynthesizer; "
                    "$speaker.Rate = 0; "
                    "$speaker.Volume = 100; "
                    f"$speaker.Speak('{safe_message}'); "
                    "$speaker.Dispose()"
                )

                process = subprocess.Popen(
                    [
                        "powershell",
                        "-NoProfile",
                        "-Command",
                        command
                    ],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL
                )

                speech_process = process

            print("Speaking:", message)

            # Monitor voice process
            while process.poll() is None:

                if not camera_active:

                    stop_speech_process()
                    break

                time.sleep(0.1)

            process.wait()

        except Exception as error:

            print("Voice error:", error)

        finally:

            with speech_process_lock:

                if speech_process is not None:

                    if speech_process.poll() is not None:
                        speech_process = None

            speech_queue.task_done()


# ==========================================
# ANNOUNCE DETECTION
# ==========================================

def announce_detection(
    object_name,
    position,
    proximity
):

    if not camera_active:
        return

    key = (
        object_name,
        position,
        proximity
    )

    current_time = time.monotonic()

    # Avoid repeating the same announcement too frequently
    if current_time - last_spoken.get(key, 0) < 5:
        return

    if position == "Left":

        location = "on your left"

    elif position == "Right":

        location = "on your right"

    else:

        location = "in front of you"

    message = (
        f"{object_name} {location}, "
        f"{proximity.lower()}."
    )

    # Keep only the latest pending announcement
    clear_speech_queue()

    if not camera_active:
        return

    try:

        speech_queue.put_nowait(message)

        last_spoken[key] = current_time

        print("Voice queued:", message)

    except queue.Full:

        print("Voice queue full.")


# ==========================================
# START VOICE WORKER
# ==========================================

@app.on_event("startup")
def start_voice_worker():

    global voice_worker_started

    if not voice_worker_started:

        voice_thread = threading.Thread(
            target=speech_worker,
            daemon=True
        )

        voice_thread.start()

        voice_worker_started = True

        print("Voice assistant started successfully!")


# ==========================================
# HOME
# ==========================================

@app.get("/")
def home():

    return {
        "message": "VisionGuide AI Backend is running"
    }


# ==========================================
# HEALTH CHECK
# ==========================================

@app.get("/api/health")
def health():

    return {
        "status": "connected",
        "model": "YOLO26 Nano",
        "voice_assistant": "enabled",
        "ocr": "temporarily disabled"
    }


# ==========================================
# STOP CAMERA AND VOICE
# ==========================================

@app.post("/api/stop-camera")
def stop_camera():

    global camera_active

    # Stop camera processing
    camera_active = False

    # Stop currently running voice process
    stop_speech_process()

    # Remove pending announcements
    clear_speech_queue()

    # Clear detection results
    with camera_lock:

        latest_detections.clear()
        latest_texts.clear()

    print("Camera and voice stopped!")

    return {
        "status": "Camera and voice stopped"
    }


# ==========================================
# CAMERA AND OBJECT DETECTION
# ==========================================

def generate_frames():

    global latest_detections
    global latest_texts
    global camera_active
    global last_spoken

    camera_active = True

    last_spoken.clear()

    camera = cv2.VideoCapture(0)

    if not camera.isOpened():

        camera_active = False

        print("Camera could not be opened.")

        camera.release()

        return

    print("Camera started successfully!")

    try:

        while camera_active:

            success, frame = camera.read()

            if not success:

                print("Camera frame could not be read.")

                break

            height, width = frame.shape[:2]

            # YOLO prediction
            results = model.predict(
                frame,
                conf=0.35,
                imgsz=320,
                verbose=False
            )

            detections = []

            for result in results:

                for box in result.boxes:

                    # Bounding box coordinates
                    x1, y1, x2, y2 = map(
                        int,
                        box.xyxy[0].tolist()
                    )

                    class_id = int(box.cls[0])

                    confidence = float(box.conf[0])

                    object_name = model.names[class_id]

                    # Object position
                    center_x = (x1 + x2) // 2

                    if center_x < width / 3:

                        position = "Left"

                    elif center_x > (width * 2 / 3):

                        position = "Right"

                    else:

                        position = "Center"

                    # Rough visual proximity estimate
                    box_area = (
                        max(0, x2 - x1) *
                        max(0, y2 - y1)
                    )

                    area_percentage = (
                        box_area / (width * height)
                    ) * 100

                    if area_percentage > 18:

                        proximity = "Near"

                    elif area_percentage > 7:

                        proximity = "Medium"

                    else:

                        proximity = "Far"

                    # Save detection
                    detections.append({

                        "object": object_name,

                        "confidence": round(
                            confidence * 100,
                            1
                        ),

                        "position": position,

                        "proximity": proximity

                    })

                    # Voice announcement
                    announce_detection(
                        object_name,
                        position,
                        proximity
                    )

                    # Draw bounding box
                    cv2.rectangle(
                        frame,
                        (x1, y1),
                        (x2, y2),
                        (50, 160, 255),
                        2
                    )

                    label = (
                        f"{object_name} "
                        f"{confidence:.2f} "
                        f"{position} {proximity}"
                    )

                    cv2.putText(
                        frame,
                        label,
                        (x1, max(y1 - 10, 20)),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        0.6,
                        (50, 160, 255),
                        2
                    )

            # Update latest detections
            with camera_lock:

                latest_detections = detections

            # Encode camera frame
            encoded, buffer = cv2.imencode(
                ".jpg",
                frame
            )

            if not encoded:
                continue

            frame_bytes = buffer.tobytes()

            # Send frame to frontend
            yield (
                b"--frame\r\n"
                b"Content-Type: image/jpeg\r\n\r\n"
                + frame_bytes
                + b"\r\n"
            )

    except Exception as error:

        print("Camera error:", error)

    finally:

        camera.release()

        camera_active = False

        # Stop voice and clear pending announcements
        stop_speech_process()

        clear_speech_queue()

        # Clear detection results
        with camera_lock:

            latest_detections = []
            latest_texts = []

        print("Camera stopped. Voice cleared.")


# ==========================================
# VIDEO FEED
# ==========================================

@app.get("/video_feed")
def video_feed():

    return StreamingResponse(
        generate_frames(),
        media_type="multipart/x-mixed-replace; boundary=frame"
    )


# ==========================================
# GET DETECTIONS
# ==========================================

@app.get("/api/detections")
def get_detections():

    with camera_lock:

        return {

            "camera_active": camera_active,

            "count": len(latest_detections),

            "detections": list(latest_detections),

            "texts": list(latest_texts)

        }
# ==========================================
# CLOUD CAMERA FRAME DETECTION
# ==========================================

model_lock = threading.Lock()


@app.post("/api/detect")
async def detect_frame(file: UploadFile = File(...)):

    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(
            status_code=400,
            detail="Invalid image uploaded"
        )

    image_bytes = await file.read()

    if not image_bytes:
        raise HTTPException(
            status_code=400,
            detail="Empty image received"
        )

    try:
        image_array = np.frombuffer(image_bytes, np.uint8)

        frame = cv2.imdecode(
            image_array,
            cv2.IMREAD_COLOR
        )

        if frame is None:
            raise HTTPException(
                status_code=400,
                detail="Could not read image"
            )

        height, width = frame.shape[:2]

        with model_lock:
            results = model.predict(
                frame,
                conf=0.35,
                imgsz=320,
                verbose=False
            )

        detections = []

        for result in results:
            for box in result.boxes:

                x1, y1, x2, y2 = map(
                    int,
                    box.xyxy[0].tolist()
                )

                class_id = int(box.cls[0])
                confidence = float(box.conf[0])
                object_name = model.names[class_id]

                center_x = (x1 + x2) // 2

                if center_x < width / 3:
                    position = "Left"
                elif center_x > width * 2 / 3:
                    position = "Right"
                else:
                    position = "Center"

                box_area = (
                    max(0, x2 - x1) *
                    max(0, y2 - y1)
                )

                area_percentage = (
                    box_area / (width * height)
                ) * 100

                if area_percentage > 18:
                    proximity = "Near"
                elif area_percentage > 7:
                    proximity = "Medium"
                else:
                    proximity = "Far"

                detections.append({
                    "object": object_name,
                    "confidence": round(confidence * 100, 1),
                    "position": position,
                    "proximity": proximity
                })

                label = (
                    f"{object_name} "
                    f"{confidence:.2f} "
                    f"{position} {proximity}"
                )

                cv2.rectangle(
                    frame,
                    (x1, y1),
                    (x2, y2),
                    (50, 160, 255),
                    2
                )

                cv2.putText(
                    frame,
                    label,
                    (x1, max(y1 - 10, 20)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.6,
                    (50, 160, 255),
                    2
                )

        success, buffer = cv2.imencode(".jpg", frame)

        if not success:
            raise HTTPException(
                status_code=500,
                detail="Image encoding failed"
            )

        encoded_image = base64.b64encode(
            buffer.tobytes()
        ).decode("utf-8")

        return {
            "camera_active": True,
            "count": len(detections),
            "detections": detections,
            "texts": [],
            "image": f"data:image/jpeg;base64,{encoded_image}"
        }

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=str(error)
        )