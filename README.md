
# VisionGuide AI
### AI-Powered Visual Assistance System

VisionGuide AI is an AI-powered visual assistance prototype designed to help visually impaired individuals understand their surroundings through real-time object detection and voice-based announcements.

## Features

- Real-time object detection using YOLO.
- Object position identification: Left, Center and Right.
- Approximate proximity estimation: Near, Medium and Far.
- Voice announcements for detected objects.
- Live camera feed through a web dashboard.
- User authentication using Firebase.
- Detection results displayed through a React interface.

## Technology Stack

**Frontend**
- React.js
- Vite
- CSS

**Backend**
- Python
- FastAPI
- OpenCV
- Ultralytics YOLO
- pyttsx3

**Database & Authentication**
- Firebase Authentication
- Cloud Firestore

## Project Structure

```text
VisionGuideAI/
├── frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── Auth.jsx
│   │   ├── App.css
│   │   └── firebase.js
│   └── package.json
├── main.py
├── object_detection.py
└── .gitignore
```

## How It Works

1. The webcam captures the live video feed.
2. YOLO processes frames to identify objects.
3. The system estimates object position and approximate proximity.
4. Detected information is displayed on the dashboard.
5. Voice guidance announces detected objects.

## Installation and Setup

### 1. Clone the Repository

```bash
git clone https://github.com/anshikabansal-tech/VisionGuide-AI.git
cd VisionGuide-AI
```

### 2. Set Up Python Backend

```bash
python -m venv venv
```

Activate the virtual environment on Windows:

```powershell
.\venv\Scripts\Activate.ps1
```

Install the required Python dependencies:

```bash
pip install fastapi uvicorn ultralytics opencv-python numpy pyttsx3
```

### 3. Start the Backend

```bash
python -m uvicorn main:app
```

Backend runs at:

`http://127.0.0.1:8000`

### 4. Start the Frontend

Open another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the local URL displayed by Vite.

## Important Note

VisionGuide AI is an experimental assistive prototype. Proximity estimation is approximate and should not be relied upon for safety-critical navigation or obstacle avoidance.

## Future Improvements

- Improved OCR integration.
- Persistent user-specific detection history.
- Enhanced real-time performance.
- Cloud deployment and accessibility improvements.

## Author

**Anshika Bansal**

Computer Science & Engineering
