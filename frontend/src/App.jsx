import { useEffect, useRef, useState } from "react";
import {
  Eye,
  LayoutDashboard,
  Camera,
  History,
  UserRound,
  Settings,
  LogOut,
  Bell,
  Play,
  Square,
  ScanEye,
  Clock3,
  Activity,
  ShieldCheck,
  Wifi,
  AlertCircle,
  Menu,
  Volume2,
  Crosshair,
  ChevronDown,
  Search,
  ArrowUpRight,
  Trash2,
  Save,
  CheckCircle2,
  FileText
} from "lucide-react";

import Auth from "./Auth";
import "./App.css";

const API = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const navigation = [
  { name: "Dashboard", icon: LayoutDashboard },
  { name: "Live Detection", icon: Camera },
  { name: "Activity History", icon: History },
  { name: "My Profile", icon: UserRound },
  { name: "Settings", icon: Settings }
];

function App() {
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("visionguide_user")) || null;
    } catch {
      return null;
    }
  });

  const [activePage, setActivePage] = useState("Dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [profileOpen, setProfileOpen] = useState(false);

  const [backendConnected, setBackendConnected] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState("");

  // Browser camera and detection references
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const lastSpokenRef = useRef({});
  const [processedImage, setProcessedImage] = useState("");

  const [detections, setDetections] = useState([]);
  const [texts, setTexts] = useState([]);
  const [sessionSeconds, setSessionSeconds] = useState(0);

  const [history, setHistory] = useState(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem("visionguide_history")
      );
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });

  const [profileName, setProfileName] = useState("");
  const [profileEmail, setProfileEmail] = useState("");
  const [saveMessage, setSaveMessage] = useState("");

  const displayEmail = user?.email || "Standard Account";

  const displayName =
    user?.name ||
    user?.full_name ||
    user?.displayName ||
    (displayEmail.includes("@")
      ? displayEmail.split("@")[0]
      : "User");

  const safeHistory = Array.isArray(history) ? history : [];
  const safeDetections = Array.isArray(detections) ? detections : [];

  // CHECK BACKEND CONNECTION
  useEffect(() => {
    let mounted = true;

    async function checkBackend() {
      try {
        const response = await fetch(`${API}/api/health`);

        if (!response.ok) {
          throw new Error("Backend unavailable");
        }

        if (mounted) {
          setBackendConnected(true);
        }
      } catch {
        if (mounted) {
          setBackendConnected(false);
        }
      }
    }

    checkBackend();

    const interval = setInterval(checkBackend, 3000);

    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, []);

  // CONNECT THE BROWSER CAMERA TO THE VIDEO ELEMENT
  useEffect(() => {
    if (!cameraOn || !streamRef.current || !videoRef.current) return;

    videoRef.current.srcObject = streamRef.current;

    videoRef.current.play().catch(error => {
      console.error("Camera playback error:", error);
      setCameraError("Unable to start camera preview.");
    });
  }, [cameraOn]);

  // SEND BROWSER CAMERA FRAMES TO THE YOLO BACKEND
  useEffect(() => {
    if (!cameraOn) return;

    let cancelled = false;
    let timer;

    async function processFrame() {
      try {
        const video = videoRef.current;
        const canvas = canvasRef.current;

        if (
          !video ||
          !canvas ||
          video.readyState < 2 ||
          !video.videoWidth
        ) {
          timer = setTimeout(processFrame, 300);
          return;
        }

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;

        const context = canvas.getContext("2d");

        context.drawImage(
          video,
          0,
          0,
          canvas.width,
          canvas.height
        );

        const blob = await new Promise(resolve =>
          canvas.toBlob(resolve, "image/jpeg", 0.7)
        );

        if (!blob || cancelled) return;

        const formData = new FormData();

        formData.append("file", blob, "frame.jpg");

        const response = await fetch(`${API}/api/detect`, {
          method: "POST",
          body: formData
        });

        if (!response.ok) {
          throw new Error(
            `Detection request failed (${response.status})`
          );
        }

        const data = await response.json();

        if (cancelled) return;

        const newDetections = Array.isArray(data.detections)
          ? data.detections
          : [];

        const newTexts = Array.isArray(data.texts)
          ? data.texts
          : [];

        setDetections(newDetections);
        setTexts(newTexts);
        setProcessedImage(data.image || "");

        // BROWSER VOICE ANNOUNCEMENTS
        // Repeat cooldown: 5 seconds
        if ("speechSynthesis" in window) {
          const now = Date.now();

          newDetections.forEach(item => {
            const key =
              `${item.object}-${item.position}-${item.proximity}`;

            const lastTime = lastSpokenRef.current[key] || 0;

            if (now - lastTime >= 5000) {
              const utterance = new SpeechSynthesisUtterance(
                `${item.object}, ${item.position}, ${String(
                  item.proximity
                ).toLowerCase()}`
              );

              utterance.rate = 1;

              window.speechSynthesis.speak(utterance);

              lastSpokenRef.current[key] = now;
            }
          });
        }

        // SAVE HISTORY WHEN DETECTED SCENE CHANGES
        if (newDetections.length > 0 || newTexts.length > 0) {
          setHistory(previous => {
            const entry = {
              id: Date.now(),
              time: new Date().toLocaleString(),

              objects: newDetections.map(
                item => item.object
              ),

              details: newDetections.map(
                item =>
                  `${item.object} · ${item.position} · ${item.proximity}`
              ),

              texts: newTexts.map(item =>
                typeof item === "string" ? item : item.text
              )
            };

            const last = previous[0];

            if (
              last &&
              JSON.stringify(last.details) ===
                JSON.stringify(entry.details) &&
              JSON.stringify(last.texts) ===
                JSON.stringify(entry.texts)
            ) {
              return previous;
            }

            const updated = [entry, ...previous].slice(0, 100);

            try {
              localStorage.setItem(
                "visionguide_history",
                JSON.stringify(updated)
              );
            } catch (error) {
              console.error("History storage error:", error);
            }

            return updated;
          });
        }

        timer = setTimeout(processFrame, 900);

      } catch (error) {
        if (!cancelled) {
          console.error("Detection error:", error);

          setCameraError(
            "Detection failed. Please check your backend connection."
          );

          timer = setTimeout(processFrame, 2000);
        }
      }
    }

    processFrame();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [cameraOn]);

  // SESSION TIMER
  useEffect(() => {
    if (!cameraOn) return;

    const timer = setInterval(() => {
      setSessionSeconds(seconds => seconds + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [cameraOn]);

  // LOAD PROFILE INFORMATION
  useEffect(() => {
    setProfileName(user?.name || user?.full_name || "");
    setProfileEmail(user?.email || "");
  }, [user]);

  // LOGIN
  function handleLogin(data) {
    setUser(data);

    localStorage.setItem(
      "visionguide_user",
      JSON.stringify(data)
    );
  }

  // START CAMERA
  async function startCamera() {
    setCameraError("");

    if (!backendConnected) {
      setCameraError(
        "AI backend is not connected. Start the Python backend first."
      );
      return;
    }

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          "Browser camera access is not supported."
        );
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 640 },
          height: { ideal: 480 }
        },
        audio: false
      });

      streamRef.current = stream;
      lastSpokenRef.current = {};

      setDetections([]);
      setTexts([]);
      setProcessedImage("");
      setSessionSeconds(0);

      setCameraOn(true);

    } catch (error) {
      console.error("Camera error:", error);

      setCameraError(
        error.name === "NotAllowedError"
          ? "Camera permission denied. Please allow camera access."
          : "Unable to access camera. Please check your camera and browser permissions."
      );
    }
  }

  // STOP CAMERA AND VOICE
  function stopCamera() {
    setCameraOn(false);

    if (streamRef.current) {
      streamRef.current
        .getTracks()
        .forEach(track => track.stop());

      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    setProcessedImage("");
    setDetections([]);
    setTexts([]);
    setSessionSeconds(0);

    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  // LOGOUT
  function handleLogout() {
    stopCamera();

    localStorage.removeItem("visionguide_user");

    setUser(null);
    setProfileOpen(false);
  }

  // SAVE PROFILE
  function saveProfile() {
    const updatedUser = {
      ...user,
      name: profileName.trim() || "VisionGuide User",
      email: profileEmail.trim()
    };

    setUser(updatedUser);

    localStorage.setItem(
      "visionguide_user",
      JSON.stringify(updatedUser)
    );

    setSaveMessage("Profile updated successfully.");

    setTimeout(() => {
      setSaveMessage("");
    }, 2500);
  }

  // CLEAR HISTORY
  function clearHistory() {
    setHistory([]);
    localStorage.removeItem("visionguide_history");
  }

  // DETECTION COUNTS
  const leftCount = safeDetections.filter(
    item => item.position === "Left"
  ).length;

  const centreCount = safeDetections.filter(
    item =>
      item.position === "Centre" ||
      item.position === "Center"
  ).length;

  const rightCount = safeDetections.filter(
    item => item.position === "Right"
  ).length;

  // FORMAT SESSION TIME
  function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;

    return `${String(mins).padStart(2, "0")}:${String(
      secs
    ).padStart(2, "0")}`;
  }

  if (!user) {
    return <Auth onLogin={handleLogin} />;
  }

  // CAMERA PANEL
  function CameraPanel() {
    return (
      <div className="vg-panel vg-camera-panel">
        <div className="vg-panel-header">
          <div>
            <h3>Live Camera Feed</h3>
            <p>Real-time visual monitoring</p>
          </div>

          <div
            className={`vg-camera-status ${
              cameraOn ? "online" : ""
            }`}
          >
            <span />
            {cameraOn ? "CAMERA ACTIVE" : "CAMERA OFF"}
          </div>
        </div>

        <div className="vg-camera-screen">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            style={{
              display: processedImage
                ? "none"
                : cameraOn
                  ? "block"
                  : "none",

              width: "100%",
              height: "100%",
              objectFit: "contain"
            }}
          />

          {cameraOn && processedImage && (
            <img
              src={processedImage}
              alt="AI processed camera feed"
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain"
              }}
            />
          )}

          <canvas
            ref={canvasRef}
            style={{ display: "none" }}
          />

          {!cameraOn && (
            <div className="vg-camera-placeholder">
              <div className="vg-camera-symbol">
                <Camera size={40} />
              </div>

              <h3>Camera is not active</h3>
              <p>Start your camera to view the live feed.</p>
            </div>
          )}

          {cameraOn && (
            <div className="vg-live-label">
              <span /> LIVE
            </div>
          )}
        </div>

        {cameraError && (
          <div className="vg-camera-error">
            <AlertCircle size={18} />
            {cameraError}
          </div>
        )}

        <div className="vg-camera-footer">
          <div className="vg-camera-info">
            <Wifi size={17} />
            Python YOLO backend
          </div>

          {!cameraOn ? (
            <button
              className="vg-start-button"
              onClick={startCamera}
            >
              <Play size={17} fill="currentColor" />
              Start Camera
            </button>
          ) : (
            <button
              className="vg-stop-button"
              onClick={stopCamera}
            >
              <Square size={15} fill="currentColor" />
              Stop Camera
            </button>
          )}
        </div>
      </div>
    );
  }

  // DETECTION RESULTS PANEL
  function DetectionPanel() {
    return (
      <div className="vg-panel vg-detection-panel">
        <div className="vg-panel-header">
          <div>
            <h3>Detection Results</h3>
            <p>AI object recognition output</p>
          </div>

          <Crosshair
            size={22}
            className="vg-blue-icon"
          />
        </div>

        {safeDetections.length === 0 ? (
          <div className="vg-empty-state">
            <ScanEye size={40} />

            <h4>
              {cameraOn
                ? "Scanning surroundings..."
                : "Waiting for AI model"}
            </h4>

            <p>Detected objects will appear here.</p>
          </div>
        ) : (
          <div className="vg-detection-list">
            {safeDetections.map((item, index) => (
              <div
                className="vg-detection-item"
                key={`${item.object}-${index}`}
              >
                <div>
                  <strong>{item.object}</strong>

                  <span>
                    {item.position} · {item.proximity}
                  </span>
                </div>

                <strong>{item.confidence}%</strong>
              </div>
            ))}
          </div>
        )}

        <div className="vg-position-list">
          <div>
            <span>Left</span>
            <strong>{leftCount}</strong>
          </div>

          <div>
            <span>Centre</span>
            <strong>{centreCount}</strong>
          </div>

          <div>
            <span>Right</span>
            <strong>{rightCount}</strong>
          </div>
        </div>
      </div>
    );
  }

  // OCR PANEL
  function OCRPanel() {
    return (
      <div className="vg-panel vg-ocr-panel">
        <div className="vg-panel-header">
          <div>
            <h3>Text Reading (OCR)</h3>
            <p>Text detected from camera</p>
          </div>

          <FileText
            size={22}
            className="vg-blue-icon"
          />
        </div>

        {texts.length === 0 ? (
          <div className="vg-empty-state">
            <Eye size={32} />

            <h4>
              {cameraOn
                ? "Scanning for text..."
                : "Waiting for camera"}
            </h4>

            <p>Point the camera towards printed text.</p>
          </div>
        ) : (
          <div className="vg-ocr-results">
            {texts.map((item, index) => (
              <p key={index}>
                {typeof item === "string"
                  ? item
                  : item.text}
              </p>
            ))}
          </div>
        )}
      </div>
    );
  }

  // VOICE ASSISTANT PANEL
  function VoicePanel() {
    return (
      <div className="vg-voice-panel">
        <div className="vg-voice-heading">
          <div className="vg-voice-icon">
            <Volume2 size={21} />
          </div>

          <h3>Voice Assistant</h3>
        </div>

        <p>
          {cameraOn
            ? "Voice guidance announces detected objects and positions."
            : "Start the camera to activate voice guidance."}
        </p>

        <div className="vg-integration-status">
          <span />
          {cameraOn
            ? "Voice guidance enabled"
            : "Waiting for camera"}
        </div>
      </div>
    );
  }

  // RECENT ACTIVITY
  function RecentActivity(limit = 5) {
    if (safeHistory.length === 0) {
      return (
        <div className="vg-empty-state">
          <History size={32} />

          <h4>No recent activity</h4>

          <p>
            Start the camera to record detection activity.
          </p>
        </div>
      );
    }

    return safeHistory.slice(0, limit).map((item, index) => (
      <div
        className="vg-activity-item"
        key={item.id || index}
      >
        <div className="vg-activity-icon">
          <ScanEye size={20} />
        </div>

        <div>
          <h4>VisionGuide AI detection update</h4>

          <p>
            {Array.isArray(item.details)
              ? item.details.join(", ")
              : `Objects: ${(item.objects || []).join(", ")}`}

            {item.texts?.length > 0
              ? ` | Text: ${item.texts.join(", ")}`
              : ""}
          </p>
        </div>

        <span>{item.time || ""}</span>
      </div>
    ));
  }

  // DASHBOARD PAGE
  function DashboardPage() {
    return (
      <>
        <section className="vg-welcome">
          <div>
            <span className="vg-eyebrow">
              YOUR AI ASSISTANT
            </span>

            <h2>Welcome, {displayName}!</h2>

            <p>
              Experience smarter visual assistance in real time.
            </p>
          </div>

          <div className="vg-backend-status">
            <span
              style={{
                background: backendConnected
                  ? "#22c55e"
                  : "#eab308"
              }}
            />

            {backendConnected
              ? "AI backend connected"
              : "AI backend offline"}
          </div>
        </section>

        <section className="vg-stats">
          <div className="vg-stat-card">
            <div className="vg-stat-top">
              <span>Objects Detected</span>

              <div className="vg-stat-icon blue">
                <ScanEye size={21} />
              </div>
            </div>

            <h3>
              {cameraOn ? safeDetections.length : "—"}
            </h3>

            <p>
              {cameraOn
                ? "Live YOLO detections"
                : "Waiting for camera"}
            </p>
          </div>

          <div className="vg-stat-card">
            <div className="vg-stat-top">
              <span>Current Session</span>

              <div className="vg-stat-icon purple">
                <Clock3 size={21} />
              </div>
            </div>

            <h3>{formatTime(sessionSeconds)}</h3>

            <p>
              {cameraOn
                ? "Session in progress"
                : "No active session"}
            </p>
          </div>

          <div className="vg-stat-card">
            <div className="vg-stat-top">
              <span>Detection Status</span>

              <div className="vg-stat-icon green">
                <Activity size={21} />
              </div>
            </div>

            <h3>{cameraOn ? "Active" : "Inactive"}</h3>

            <p>
              {cameraOn
                ? "YOLO detection running"
                : "Start camera to begin"}
            </p>
          </div>
        </section>

        <section className="vg-workspace">
          {CameraPanel()}

          <div className="vg-right-column">
            {DetectionPanel()}
            {VoicePanel()}
            {OCRPanel()}
          </div>
        </section>

        <section className="vg-panel vg-activity-panel">
          <div className="vg-activity-header">
            <div>
              <h3>Recent Activity</h3>
              <p>Your latest detection activity</p>
            </div>

            <button
              onClick={() =>
                setActivePage("Activity History")
              }
            >
              View history <ArrowUpRight size={16} />
            </button>
          </div>

          {RecentActivity()}
        </section>
      </>
    );
  }

  // LIVE DETECTION PAGE
  function LiveDetectionPage() {
    return (
      <>
        <section className="vg-page-intro">
          <span className="vg-eyebrow">REAL-TIME AI</span>

          <h2>Live Detection</h2>

          <p>
            Monitor your camera feed and detected objects.
          </p>
        </section>

        <section className="vg-workspace">
          {CameraPanel()}

          <div className="vg-right-column">
            {DetectionPanel()}
            {VoicePanel()}
            {OCRPanel()}
          </div>
        </section>

        <div className="vg-info-note">
          <ShieldCheck size={20} />

          <p>
            Proximity labels are rough visual estimates based on
            bounding-box size. They are not measured distances
            or safety-critical navigation.
          </p>
        </div>
      </>
    );
  }

  // ACTIVITY HISTORY PAGE
  function HistoryPage() {
    return (
      <>
        <section className="vg-page-intro vg-page-heading-row">
          <div>
            <span className="vg-eyebrow">
              YOUR RECORDS
            </span>

            <h2>Activity History</h2>

            <p>
              Review recent objects detected during your sessions.
            </p>
          </div>

          <button
            className="vg-secondary-button"
            onClick={clearHistory}
            disabled={safeHistory.length === 0}
          >
            <Trash2 size={16} />
            Clear history
          </button>
        </section>

        <section className="vg-panel vg-history-panel">
          <div className="vg-history-summary">
            <div>
              <span>Total activity entries</span>
              <strong>{safeHistory.length}</strong>
            </div>

            <div>
              <span>Camera status</span>
              <strong>
                {cameraOn ? "Active" : "Inactive"}
              </strong>
            </div>
          </div>

          {RecentActivity(100)}
        </section>
      </>
    );
  }

  // MY PROFILE PAGE
  function ProfilePage() {
    return (
      <>
        <section className="vg-page-intro">
          <span className="vg-eyebrow">ACCOUNT</span>

          <h2>My Profile</h2>

          <p>
            View and update your account information.
          </p>
        </section>

        <section className="vg-panel vg-form-panel">
          <div className="vg-profile-large">
            <div className="vg-avatar vg-avatar-large">
              {displayName.charAt(0).toUpperCase()}
            </div>

            <div>
              <h3>{displayName}</h3>
              <p>{displayEmail}</p>
            </div>
          </div>

          <div className="vg-form-grid">
            <label>
              Full name

              <input
                value={profileName}
                onChange={event =>
                  setProfileName(event.target.value)
                }
                placeholder="Enter your name"
              />
            </label>

            <label>
              Email address

              <input
                type="email"
                value={profileEmail}
                onChange={event =>
                  setProfileEmail(event.target.value)
                }
                placeholder="Enter your email"
              />
            </label>
          </div>

          <button
            className="vg-start-button"
            onClick={saveProfile}
          >
            <Save size={16} />
            Save changes
          </button>

          {saveMessage && (
            <p className="vg-success-message">
              <CheckCircle2 size={16} />
              {saveMessage}
            </p>
          )}
        </section>
      </>
    );
  }

  // SETTINGS PAGE
  function SettingsPage() {
    return (
      <>
        <section className="vg-page-intro">
          <span className="vg-eyebrow">
            PREFERENCES & SYSTEM
          </span>

          <h2>Settings</h2>

          <p>
            Check your application and AI service configuration.
          </p>
        </section>

        <section className="vg-settings-list">
          <div className="vg-panel vg-setting-card">
            <div className="vg-setting-icon">
              <Activity size={21} />
            </div>

            <div>
              <h3>AI Backend Connection</h3>
              <p>
                Connection to the Python FastAPI service.
              </p>
            </div>

            <span
              className={`vg-setting-state ${
                backendConnected ? "good" : "bad"
              }`}
            >
              {backendConnected ? "Connected" : "Offline"}
            </span>
          </div>

          <div className="vg-panel vg-setting-card">
            <div className="vg-setting-icon">
              <Camera size={21} />
            </div>

            <div>
              <h3>Camera Service</h3>
              <p>
                Camera starts when you press Start Camera.
              </p>
            </div>

            <span
              className={`vg-setting-state ${
                cameraOn ? "good" : ""
              }`}
            >
              {cameraOn ? "Running" : "Stopped"}
            </span>
          </div>

          <div className="vg-panel vg-setting-card">
            <div className="vg-setting-icon">
              <Volume2 size={21} />
            </div>

            <div>
              <h3>Voice Announcements</h3>
              <p>
                Voice announcements use your browser's speech service.
              </p>
            </div>

            <span className="vg-setting-state good">
              Browser enabled
            </span>
          </div>

          <div className="vg-panel vg-setting-card">
            <div className="vg-setting-icon">
              <ShieldCheck size={21} />
            </div>

            <div>
              <h3>Privacy</h3>
              <p>
                Camera access is controlled by your camera session.
              </p>
            </div>

            <span className="vg-setting-state good">
              User controlled
            </span>
          </div>
        </section>

        <div className="vg-info-note">
          <ShieldCheck size={20} />

          <p>
            This is an experimental assistive prototype, not a
            certified navigation or obstacle-avoidance system.
          </p>
        </div>
      </>
    );
  }

  // SELECT THE PAGE TO DISPLAY
  let pageContent;

  switch (activePage) {
    case "Live Detection":
      pageContent = LiveDetectionPage();
      break;

    case "Activity History":
      pageContent = HistoryPage();
      break;

    case "My Profile":
      pageContent = ProfilePage();
      break;

    case "Settings":
      pageContent = SettingsPage();
      break;

    case "Dashboard":
    default:
      pageContent = DashboardPage();
      break;
  }

  // MAIN APPLICATION LAYOUT
  return (
    <div className="vg-app">
      {/* SIDEBAR */}
      <aside
        className={`vg-sidebar ${
          sidebarOpen ? "" : "collapsed"
        }`}
      >
        <div className="vg-brand">
          <div className="vg-brand-icon">
            <Eye size={25} />
          </div>

          {sidebarOpen && (
            <div>
              <h2>VisionGuide</h2>
              <span>AI Assistant</span>
            </div>
          )}
        </div>

        <div className="vg-nav-heading">
          {sidebarOpen && "WORKSPACE"}
        </div>

        <nav className="vg-navigation">
          {navigation.map(item => {
            const Icon = item.icon;
            const active = activePage === item.name;

            return (
              <button
                key={item.name}
                title={!sidebarOpen ? item.name : ""}
                className={`vg-nav-item ${
                  active ? "active" : ""
                }`}
                onClick={() => setActivePage(item.name)}
              >
                <Icon size={20} />

                {sidebarOpen && (
                  <span>{item.name}</span>
                )}

                {active && sidebarOpen && <i />}
              </button>
            );
          })}
        </nav>

        {sidebarOpen && (
          <div className="vg-privacy">
            <ShieldCheck size={25} />

            <h4>Your privacy matters</h4>

            <p>Camera access is controlled by you.</p>
          </div>
        )}

        <button
          className="vg-logout"
          onClick={handleLogout}
        >
          <LogOut size={19} />
          {sidebarOpen && "Sign out"}
        </button>
      </aside>

      {/* MAIN AREA */}
      <main className="vg-main">
        {/* HEADER */}
        <header className="vg-header">
          <div className="vg-header-left">
            <button
              className="vg-menu-button"
              onClick={() =>
                setSidebarOpen(!sidebarOpen)
              }
            >
              <Menu size={22} />
            </button>

            <div>
              <h1>{activePage}</h1>
              <p>Visual intelligence at your service</p>
            </div>
          </div>

          <div className="vg-header-right">
            <div className="vg-header-icon">
              <Search size={20} />
            </div>

            <div className="vg-header-icon notification">
              <Bell size={20} />
              <span />
            </div>

            <div className="vg-profile-wrapper">
              <button
                className="vg-profile-button"
                onClick={() =>
                  setProfileOpen(!profileOpen)
                }
              >
                <div className="vg-avatar">
                  {displayName.charAt(0).toUpperCase()}
                </div>

                <div className="vg-profile-text">
                  <strong>{displayName}</strong>
                  <span>{displayEmail}</span>
                </div>

                <ChevronDown size={16} />
              </button>

              {profileOpen && (
                <div className="vg-profile-menu">
                  <button
                    onClick={() => {
                      setActivePage("My Profile");
                      setProfileOpen(false);
                    }}
                  >
                    <UserRound size={17} />
                    My Profile
                  </button>

                  <button onClick={handleLogout}>
                    <LogOut size={17} />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* PAGE CONTENT */}
        <div className="vg-content">
          {pageContent}

          <footer className="vg-footer">
            <Eye size={16} />
            VisionGuide AI · Visual Intelligence Assistant
          </footer>
        </div>
      </main>
    </div>
  );
}

export default App;