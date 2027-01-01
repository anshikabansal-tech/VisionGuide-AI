
import cv2
import pyttsx3
import threading
import queue
import time
from ultralytics import YOLO

# ==================================
# 1. LOAD AI MODEL
# ==================================

model = YOLO("yolo26n.pt")

print("VisionGuide AI Started!")
print("Loading AI Systems...")


# ==================================
# 2. VOICE ASSISTANT
# ==================================

voice_queue = queue.Queue()

def voice_assistant():

    engine = pyttsx3.init()
    engine.setProperty("rate", 165)
    engine.setProperty("volume", 1.0)

    while True:

        message = voice_queue.get()

        if message is None:
            break

        engine.say(message)
        engine.runAndWait()


voice_thread = threading.Thread(
    target=voice_assistant,
    daemon=True
)

voice_thread.start()


# ==================================
# 3. START WEBCAM
# ==================================

camera = cv2.VideoCapture(0)

if not camera.isOpened():
    print("Camera could not be opened!")
    voice_queue.put(None)
    raise SystemExit


# ==================================
# 4. DETECTION SETTINGS
# ==================================

CONFIDENCE = 0.35
COOLDOWN = 5

last_announced = {}

print("Camera Activated!")
print("Voice Assistant Activated!")


# ==================================
# 5. MAIN AI LOOP
# ==================================

try:

    while True:

        success, frame = camera.read()

        if not success:
            print("Camera frame not available!")
            break

        height, width, _ = frame.shape

        current_time = time.time()

        # Run YOLO detection
        results = model(
            frame,
            conf=CONFIDENCE,
            verbose=False
        )

        detected_objects = []

        # ==================================
        # 6. PROCESS DETECTED OBJECTS
        # ==================================

        for result in results:

            for box in result.boxes:

                # Bounding box coordinates
                x1, y1, x2, y2 = map(
                    int, box.xyxy[0]
                )

                # Object information
                class_id = int(box.cls[0])

                object_name = model.names[class_id]

                confidence = float(box.conf[0])

                # Object centre
                center_x = (x1 + x2) // 2

                # ==================================
                # 7. POSITION DETECTION
                # ==================================

                if center_x < width / 3:

                    position = "LEFT"

                elif center_x < 2 * width / 3:

                    position = "CENTER"

                else:

                    position = "RIGHT"


                # ==================================
                # 8. PROXIMITY ESTIMATION
                # ==================================

                box_width = x2 - x1
                box_height = y2 - y1

                object_area = box_width * box_height

                frame_area = width * height

                area_ratio = object_area / frame_area

                if area_ratio > 0.25:

                    proximity = "NEAR"

                elif area_ratio > 0.08:

                    proximity = "MEDIUM"

                else:

                    proximity = "FAR"


                # Save detected object information
                detected_objects.append(
                    (object_name, position, proximity)
                )


                # ==================================
                # 9. DRAW BOUNDING BOX
                # ==================================

                cv2.rectangle(
                    frame,
                    (x1, y1),
                    (x2, y2),
                    (0, 255, 0),
                    2
                )

                label = (
                    f"{object_name} "
                    f"{confidence:.2f}"
                )

                cv2.putText(
                    frame,
                    label,
                    (x1, max(y1 - 10, 20)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.6,
                    (0, 255, 0),
                    2
                )


                # ==================================
                # 10. DISPLAY POSITION
                # ==================================

                cv2.putText(
                    frame,
                    position,
                    (x1, min(y2 + 25, height - 10)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.6,
                    (255, 0, 0),
                    2
                )


                # ==================================
                # 11. DISPLAY PROXIMITY
                # ==================================

                cv2.putText(
                    frame,
                    proximity,
                    (x1, min(y2 + 50, height - 10)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.6,
                    (0, 255, 255),
                    2
                )


                # ==================================
                # 12. VOICE ALERT SYSTEM
                # ==================================

                alert_key = (object_name, position)

                last_time = last_announced.get(
                    alert_key, 0
                )

                if current_time - last_time > COOLDOWN:

                    message = (
                        f"{object_name} detected "
                        f"on your {position.lower()}. "
                        f"Object appears "
                        f"{proximity.lower()}."
                    )

                    voice_queue.put(message)

                    last_announced[alert_key] = current_time


        # ==================================
        # 13. DISPLAY AI STATUS
        # ==================================

        cv2.putText(
            frame,
            "VISIONGUIDE AI ACTIVE",
            (15, 30),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.7,
            (0, 255, 0),
            2
        )

        cv2.putText(
            frame,
            f"Objects Detected: {len(detected_objects)}",
            (15, 60),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.6,
            (255, 255, 255),
            2
        )


        # ==================================
        # 14. SHOW CAMERA OUTPUT
        # ==================================

        cv2.imshow(
            "VisionGuide AI",
            frame
        )

        # Press Q to exit
        if cv2.waitKey(1) & 0xFF == ord('q'):

            break


# ==================================
# 15. CLEANUP
# ==================================

finally:

    camera.release()

    cv2.destroyAllWindows()

    voice_queue.put(None)

    voice_thread.join(timeout=3)

    print("VisionGuide AI Closed Successfully!")
