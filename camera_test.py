
import cv2

# Step 1: Open webcam
camera = cv2.VideoCapture(0)

# Step 2: Check camera
if not camera.isOpened():
    print("Camera not detected!")
    exit()

print("VisionGuide AI Camera Started!")

count = 0

# Step 3: Capture frames continuously
while True:

    success, frame = camera.read()

    if not success:
        print("Frame not captured!")
        break

    # Step 4: Print image dimensions
    if count == 0:
        print("Image Shape:", frame.shape)

        # Step 5: Read one pixel value
        print("Pixel Value:", frame[100, 100])

        count += 1

    # Step 6: Display live camera
    cv2.imshow("VisionGuide AI", frame)

    # Step 7: Press Q to exit
    if cv2.waitKey(1) & 0xFF == ord('q'):
        break

# Step 8: Release resources
camera.release()
cv2.destroyAllWindows()

print("Camera Closed Successfully!")
