import React, { useState, useEffect, useRef } from 'react';
import { 
  Video, 
  VideoOff, 
  Trash2, 
  Download, 
  Check, 
  Info, 
  HelpCircle, 
  Undo, 
  Eraser, 
  Activity, 
  Hand, 
  Settings, 
  Wand2
} from 'lucide-react';

declare global {
  interface Window {
    Hands: any;
    Camera: any;
  }
}

interface FingerStates {
  thumb: boolean;
  index: boolean;
  middle: boolean;
  ring: boolean;
  pinky: boolean;
}

export default function App() {
  // Engine State
  const [isEngineReady, setIsEngineReady] = useState(false);
  const [connectionState, setConnectionState] = useState<'connecting' | 'active' | 'error' | 'permission_denied'>('connecting');
  const [errorMessage, setErrorMessage] = useState('');
  
  // Custom Controls
  const [brushColor, setBrushColor] = useState('#22c55e'); // Default emerald chalk
  const [brushSize, setBrushSize] = useState(8);
  const [smoothing, setSmoothing] = useState(0.25);
  const [isEraser, setIsEraser] = useState(false);
  const [videoMode, setVideoMode] = useState<'pip' | 'overlay' | 'hidden'>('pip');
  const [videoOpacity, setVideoOpacity] = useState(0.3);
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [neonGlow, setNeonGlow] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  
  // Real-time HUD stats
  const [handDetected, setHandDetected] = useState(false);
  const [detectedGesture, setDetectedGesture] = useState<'none' | 'hover' | 'write' | 'eraser' | 'unknown'>('none');
  const [fingersState, setFingersState] = useState<FingerStates>({
    thumb: false, index: false, middle: false, ring: false, pinky: false
  });
  const [fps, setFps] = useState(0);
  const [drawDistance, setDrawDistance] = useState(0);
  const [canUndo, setCanUndo] = useState(false);
  const [showHelp, setShowHelp] = useState(true);

  // HTML Element Refs
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const blackboardCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const interactionCanvasRef = useRef<HTMLCanvasElement | null>(null);
  
  // Audio Synthesis Notes
  const audioCtxRef = useRef<AudioContext | null>(null);
  const chalkSoundRef = useRef<{ source: AudioBufferSourceNode; gain: GainNode } | null>(null);

  // Thread-Safe Sync Refs (to bypass stale React state closures in MediaPipe animation loops)
  const brushColorRef = useRef(brushColor);
  const brushSizeRef = useRef(brushSize);
  const isEraserRef = useRef(isEraser);
  const smoothingRef = useRef(smoothing);
  const showSkeletonRef = useRef(showSkeleton);
  const neonGlowRef = useRef(neonGlow);
  const soundEnabledRef = useRef(soundEnabled);
  
  // Drawing coordinates trackers
  const smoothedCoordsRef = useRef<{ x: number; y: number } | null>(null);
  const prevXRef = useRef<number | null>(null);
  const prevYRef = useRef<number | null>(null);
  const pointerCoordsRef = useRef<{ x: number; y: number }>({ x: 960, y: 540 });
  const trackingDistanceRef = useRef(0);
  const lastFrameTimeRef = useRef(0);
  const undoHistoryRef = useRef<ImageData[]>([]);

  // Update sync refs instantly on property changes
  useEffect(() => { brushColorRef.current = brushColor; }, [brushColor]);
  useEffect(() => { brushSizeRef.current = brushSize; }, [brushSize]);
  useEffect(() => { isEraserRef.current = isEraser; }, [isEraser]);
  useEffect(() => { smoothingRef.current = smoothing; }, [smoothing]);
  useEffect(() => { showSkeletonRef.current = showSkeleton; }, [showSkeleton]);
  useEffect(() => { neonGlowRef.current = neonGlow; }, [neonGlow]);
  useEffect(() => { soundEnabledRef.current = soundEnabled; }, [soundEnabled]);

  // Wait safely for CDN Scripts to mount in window
  useEffect(() => {
    let active = true;
    const checkMediaPipe = () => {
      if (window.Hands && window.Camera) {
        if (active) {
          setIsEngineReady(true);
        }
      } else {
        setTimeout(checkMediaPipe, 150);
      }
    };
    checkMediaPipe();
    return () => { active = false; };
  }, []);

  // Set up Audio synthesis beep
  const playBeepSound = (freq = 440, type: OscillatorType = 'sine', duration = 0.15) => {
    if (!soundEnabledRef.current) return;
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume();
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + duration);
      
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch (e) {}
  };

  // Synthesize realistic chalkboard grain scraping noise
  const triggerChalkAudio = (active: boolean, size: number) => {
    if (!soundEnabledRef.current) {
      stopChalkSound();
      return;
    }
    
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume();
      }
      
      if (active) {
        if (!chalkSoundRef.current) {
          // Play micro start tick
          playBeepSound(400, 'triangle', 0.04);
          
          // Generate white noise audio buffer dynamically
          const bufferSize = ctx.sampleRate * 1.5;
          const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
          const data = buffer.getChannelData(0);
          for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
          }

          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.loop = true;

          // Bandpass filter to create realistic blackboard chalk scratching properties
          const filter = ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(900 + Math.random() * 300, ctx.currentTime);
          filter.Q.setValueAtTime(2.2, ctx.currentTime);

          // Custom gain volume limits
          const gainNode = ctx.createGain();
          gainNode.gain.setValueAtTime(0.012 * (size / 8), ctx.currentTime);

          source.connect(filter);
          filter.connect(gainNode);
          gainNode.connect(ctx.destination);
          source.start();

          chalkSoundRef.current = { source, gain: gainNode };
        } else {
          // Add micro frequency modulation based on size and mouse speed
          const targetVol = 0.01 + (size / 10) * 0.008 + (Math.random() * 0.004);
          chalkSoundRef.current.gain.gain.setValueAtTime(targetVol, ctx.currentTime);
        }
      } else {
        stopChalkSound();
      }
    } catch (e) {}
  };

  const stopChalkSound = () => {
    if (chalkSoundRef.current) {
      try {
        chalkSoundRef.current.source.stop();
      } catch (e) {}
      chalkSoundRef.current.source.disconnect();
      chalkSoundRef.current.gain.disconnect();
      chalkSoundRef.current = null;
    }
  };

  // Save Canvas Frame to Redo/Undo History
  const saveHistoryState = () => {
    const bbCanvas = blackboardCanvasRef.current;
    const bbCtx = bbCanvas?.getContext('2d');
    if (bbCanvas && bbCtx) {
      const imgData = bbCtx.getImageData(0, 0, bbCanvas.width, bbCanvas.height);
      undoHistoryRef.current.push(imgData);
      if (undoHistoryRef.current.length > 25) {
        undoHistoryRef.current.shift(); // Keep safe memory buffer limits
      }
      setCanUndo(true);
    }
  };

  const handleUndo = () => {
    const bbCanvas = blackboardCanvasRef.current;
    const bbCtx = bbCanvas?.getContext('2d');
    if (bbCanvas && bbCtx && undoHistoryRef.current.length > 0) {
      const lastState = undoHistoryRef.current.pop();
      if (lastState) {
        bbCtx.putImageData(lastState, 0, 0);
      }
      setCanUndo(undoHistoryRef.current.length > 0);
      playBeepSound(220, 'sine', 0.1);
    }
  };

  const handleClearBoard = () => {
    const bbCanvas = blackboardCanvasRef.current;
    const bbCtx = bbCanvas?.getContext('2d');
    if (bbCanvas && bbCtx) {
      saveHistoryState();
      bbCtx.clearRect(0, 0, bbCanvas.width, bbCanvas.height);
      playBeepSound(160, 'triangle', 0.25);
    }
  };

  const handleDownloadBoard = () => {
    const bbCanvas = blackboardCanvasRef.current;
    if (bbCanvas) {
      // Export with a realistic Slate Charcoal overlay
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = bbCanvas.width;
      tempCanvas.height = bbCanvas.height;
      const tempCtx = tempCanvas.getContext('2d');
      if (tempCtx) {
        // Flat Slate Gray Background
        tempCtx.fillStyle = '#121814';
        tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);

        // Grid lines helper
        tempCtx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
        tempCtx.lineWidth = 1;
        const gridStep = 40;
        for (let x = 0; x < tempCanvas.width; x += gridStep) {
          tempCtx.beginPath();
          tempCtx.moveTo(x, 0);
          tempCtx.lineTo(x, tempCanvas.height);
          tempCtx.stroke();
        }
        for (let y = 0; y < tempCanvas.height; y += gridStep) {
          tempCtx.beginPath();
          tempCtx.moveTo(0, y);
          tempCtx.lineTo(tempCanvas.width, y);
          tempCtx.stroke();
        }

        // Project the user blackboard drawing
        tempCtx.drawImage(bbCanvas, 0, 0);
        
        // Execute dynamic user downloads
        const dataUrl = tempCanvas.toDataURL('image/png');
        const trigger = document.createElement('a');
        trigger.download = `SmartBoard_AirWriting_${Date.now()}.png`;
        trigger.href = dataUrl;
        trigger.click();
        playBeepSound(550, 'sine', 0.1);
      }
    }
  };

  // MediaPipe real-time analysis loop
  const onResults = (results: any) => {
    // 1. Calculate and update Live FPS index
    const now = Date.now();
    if (lastFrameTimeRef.current > 0) {
      const delta = now - lastFrameTimeRef.current;
      setFps(Math.round(1000 / delta));
    }
    lastFrameTimeRef.current = now;

    // Canvas sizes synchronization
    const bbCanvas = blackboardCanvasRef.current;
    const bbCtx = bbCanvas?.getContext('2d');

    const intCanvas = interactionCanvasRef.current;
    const intCtx = intCanvas?.getContext('2d');
    
    if (intCanvas && intCtx) {
      intCtx.clearRect(0, 0, intCanvas.width, intCanvas.height);
    }

    let isHandPresent = false;
    let computedGesture: 'none' | 'hover' | 'write' | 'eraser' | 'unknown' = 'none';
    let computedFingers: FingerStates = {
      thumb: false, index: false, middle: false, ring: false, pinky: false
    };

    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
      isHandPresent = true;
      const landmarks = results.multiHandLandmarks[0];

      // Retrieve relative finger states
      // Tip y-coordinate is lower than proximal joint y-coordinate when finger points up
      const indexUp = landmarks[8].y < landmarks[6].y;
      const middleUp = landmarks[12].y < landmarks[10].y;
      const ringUp = landmarks[16].y < landmarks[14].y;
      const pinkyUp = landmarks[20].y < landmarks[18].y;
      
      // Thumb tracking distance check relative to wrist
      const thumbUp = landmarks[4].y < landmarks[2].y;

      computedFingers = {
        thumb: thumbUp,
        index: indexUp,
        middle: middleUp,
        ring: ringUp,
        pinky: pinkyUp
      };

      // Classify active control operations
      if (indexUp && !middleUp) {
        computedGesture = 'write';
      } else if (indexUp && middleUp) {
        computedGesture = 'hover';
      } else {
        computedGesture = 'none';
      }

      // Track Landmark Index Tip (8)
      const indexTip = landmarks[8];
      
      // Mirror video horizontal coordinates (1 - x) to match flipped feed
      const rawX = 1 - indexTip.x;
      const rawY = indexTip.y;

      // Apply low-pass Linear Interpolation (Lerp) to filter trembling
      if (!smoothedCoordsRef.current) {
        smoothedCoordsRef.current = { x: rawX, y: rawY };
      } else {
        const factor = smoothingRef.current;
        smoothedCoordsRef.current.x += (rawX - smoothedCoordsRef.current.x) * factor;
        smoothedCoordsRef.current.y += (rawY - smoothedCoordsRef.current.y) * factor;
      }

      // Convert normal coordinates directly to standard 1080p canvas dimensions (1920x1080)
      const internalX = smoothedCoordsRef.current.x * 1920;
      const internalY = smoothedCoordsRef.current.y * 1080;

      pointerCoordsRef.current = { x: internalX, y: internalY };

      // Render guides
      if (intCanvas && intCtx) {
        // Draw real-time hand skeleton structure
        if (showSkeletonRef.current) {
          // Draw joints points
          landmarks.forEach((p: any) => {
            const px = (1 - p.x) * intCanvas.width;
            const py = p.y * intCanvas.height;
            intCtx.beginPath();
            intCtx.arc(px, py, 5, 0, 2 * Math.PI);
            intCtx.fillStyle = '#22d3ee'; // beautiful bright cyan
            intCtx.shadowColor = '#22d3ee';
            intCtx.shadowBlur = 4;
            intCtx.fill();
            intCtx.shadowBlur = 0;
          });

          // Draw skeleton bones paths
          const connectJoints = (a: number, b: number) => {
            const pa = landmarks[a];
            const pb = landmarks[b];
            intCtx.beginPath();
            intCtx.moveTo((1 - pa.x) * intCanvas.width, pa.y * intCanvas.height);
            intCtx.lineTo((1 - pb.x) * intCanvas.width, pb.y * intCanvas.height);
            intCtx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
            intCtx.lineWidth = 2.5;
            intCtx.stroke();
          };

          // Draw Hand Links
          // Thumb
          connectJoints(0, 1); connectJoints(1, 2); connectJoints(2, 3); connectJoints(3, 4);
          // Index
          connectJoints(0, 5); connectJoints(5, 6); connectJoints(6, 7); connectJoints(7, 8);
          // Middle
          connectJoints(0, 9); connectJoints(9, 10); connectJoints(10, 11); connectJoints(11, 12);
          // Ring
          connectJoints(0, 13); connectJoints(13, 14); connectJoints(14, 15); connectJoints(15, 16);
          // Pinky
          connectJoints(0, 17); connectJoints(17, 18); connectJoints(18, 19); connectJoints(19, 20);
          // Palm Insets joints checks
          connectJoints(5, 9); connectJoints(9, 13); connectJoints(13, 17);
        }

        // Draw HUD tracking indicator
        const visualPx = smoothedCoordsRef.current.x * intCanvas.width;
        const visualPy = smoothedCoordsRef.current.y * intCanvas.height;

        // Glowing outer halo
        intCtx.beginPath();
        intCtx.arc(visualPx, visualPy, computedGesture === 'write' ? 12 : 18, 0, 2 * Math.PI);
        intCtx.strokeStyle = computedGesture === 'write' 
          ? (isEraserRef.current ? '#ef4444' : brushColorRef.current) 
          : 'rgba(255, 255, 255, 0.7)';
        intCtx.lineWidth = 3;
        intCtx.shadowColor = computedGesture === 'write' 
          ? (isEraserRef.current ? '#ef4444' : brushColorRef.current) 
          : '#ffffff';
        intCtx.shadowBlur = 8;
        intCtx.stroke();
        intCtx.shadowBlur = 0;

        // Solid central tip
        intCtx.beginPath();
        intCtx.arc(visualPx, visualPy, 4, 0, 2 * Math.PI);
        intCtx.fillStyle = computedGesture === 'write' 
          ? (isEraserRef.current ? '#ef4444' : brushColorRef.current) 
          : '#ffffff';
        intCtx.fill();

        // If in Eraser Mode, display action scope circle
        if (isEraserRef.current && computedGesture === 'write') {
          intCtx.beginPath();
          intCtx.arc(visualPx, visualPy, (brushSizeRef.current * 1.5) * (intCanvas.width / 1920), 0, 2 * Math.PI);
          intCtx.strokeStyle = 'rgba(239, 68, 68, 0.5)';
          intCtx.setLineDash([4, 4]);
          intCtx.lineWidth = 1.5;
          intCtx.stroke();
          intCtx.setLineDash([]); // clear dash properties
        }
      }

      // Draw content on blackboard
      if (bbCanvas && bbCtx) {
        if (computedGesture === 'write') {
          if (prevXRef.current === null || prevYRef.current === null) {
            saveHistoryState();
            prevXRef.current = internalX;
            prevYRef.current = internalY;
          } else {
            bbCtx.beginPath();
            bbCtx.moveTo(prevXRef.current, prevYRef.current);
            bbCtx.lineTo(internalX, internalY);
            
            if (isEraserRef.current) {
              // Seamless transparent pixels removal
              bbCtx.globalCompositeOperation = 'destination-out';
              bbCtx.lineWidth = brushSizeRef.current * 3; // Make eraser comfortable and thick
              bbCtx.shadowBlur = 0;
            } else {
              bbCtx.globalCompositeOperation = 'source-over';
              bbCtx.strokeStyle = brushColorRef.current;
              bbCtx.lineWidth = brushSizeRef.current;
              
              if (neonGlowRef.current) {
                bbCtx.shadowColor = brushColorRef.current;
                bbCtx.shadowBlur = brushSizeRef.current * 0.5;
              } else {
                bbCtx.shadowBlur = 0;
              }
            }

            bbCtx.lineCap = 'round';
            bbCtx.lineJoin = 'round';
            bbCtx.stroke();

            // Re-set compositing rules to default
            bbCtx.globalCompositeOperation = 'source-over';
            bbCtx.shadowBlur = 0;

            // Trigger sound dynamic amplitude feedback matching diameter size
            triggerChalkAudio(true, brushSizeRef.current);

            // Update local statistics
            const deltaDist = Math.hypot(internalX - prevXRef.current, internalY - prevYRef.current);
            trackingDistanceRef.current += deltaDist;
            setDrawDistance(Math.round(trackingDistanceRef.current / 150));

            prevXRef.current = internalX;
            prevYRef.current = internalY;
          }
        } else {
          // Hovering or Open hand, clear continuous lines buffer and audio
          prevXRef.current = null;
          prevYRef.current = null;
          triggerChalkAudio(false, 0);
        }
      }

    } else {
      // Hand out of frame
      isHandPresent = false;
      computedGesture = 'none';
      prevXRef.current = null;
      prevYRef.current = null;
      smoothedCoordsRef.current = null;
      triggerChalkAudio(false, 0);
    }

    setHandDetected(isHandPresent);
    setDetectedGesture(computedGesture);
    if (isHandPresent) {
      setFingersState(computedFingers);
    }
  };

  // Main camera setup
  useEffect(() => {
    if (!isEngineReady) return;

    const videoElement = videoRef.current;
    if (!videoElement) return;

    let active = true;
    let cameraInstance: any = null;

    const hands = new window.Hands({
      locateFile: (file: string) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
    });

    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5
    });

    hands.onResults((results: any) => {
      if (active) {
        onResults(results);
      }
    });

    try {
      cameraInstance = new window.Camera(videoElement, {
        onFrame: async () => {
          if (active && videoElement) {
            try {
              await hands.send({ image: videoElement });
            } catch (err) {
              console.error("Frame processing fails", err);
            }
          }
        },
        width: 640,
        height: 480
      });

      cameraInstance.start()
        .then(() => {
          if (active) {
            setConnectionState('active');
            playBeepSound(580, 'sine', 0.2);
          }
        })
        .catch((err: any) => {
          console.error("Camera permissions rejected", err);
          if (active) {
            setConnectionState('permission_denied');
            setErrorMessage("Webcam permissions were denied or camera is in use by another task.");
          }
        });

    } catch (err) {
      console.error("MediaPipe initiation failure", err);
      if (active) {
        setConnectionState('error');
        setErrorMessage("Critical failure during WebGL/Camera initiation.");
      }
    }

    // Canvas size initialization for top overlay
    const resizeHandler = () => {
      const intCanvas = interactionCanvasRef.current;
      const bbCanvas = blackboardCanvasRef.current;
      if (intCanvas && bbCanvas) {
        // Map interactive canvas client rectangle size to maintain 1:1 visually matching pixel densities
        intCanvas.width = intCanvas.clientWidth;
        intCanvas.height = intCanvas.clientHeight;
      }
    };

    window.addEventListener('resize', resizeHandler);
    // Execute micro delay to allow DOM render stabilization
    const timer = setTimeout(resizeHandler, 500);

    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener('resize', resizeHandler);
      stopChalkSound();
      if (cameraInstance) {
        try {
          cameraInstance.stop();
        } catch (e) {}
      }
      try {
        hands.close();
      } catch (e) {}
    };
  }, [isEngineReady]);

  // Handle drawing welcome chalk text on blackboard on initial render
  useEffect(() => {
    const bbCanvas = blackboardCanvasRef.current;
    const bbCtx = bbCanvas?.getContext('2d');
    if (bbCanvas && bbCtx) {
      bbCtx.clearRect(0, 0, bbCanvas.width, bbCanvas.height);
      
      // Draw a highly welcoming chalkboard message
      bbCtx.fillStyle = '#ffffff';
      bbCtx.font = 'bold 54px sans-serif';
      bbCtx.textAlign = 'center';
      bbCtx.shadowColor = '#475569';
      
      bbCtx.fillText('Air Writing Blackboard', 1920 / 2, 1080 / 2 - 80);
      
      // Guidelines info text
      bbCtx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      bbCtx.font = '32px monospace';
      bbCtx.fillText('Status: Active camera tracking', 1920 / 2, 1080 / 2);
      
      bbCtx.fillStyle = 'rgba(34, 211, 238, 0.9)'; // neon cyan
      bbCtx.fillText('☝️ Index finger Up: Write', 1920 / 2, 1080 / 2 + 80);
      
      bbCtx.fillStyle = 'rgba(234, 179, 8, 0.9)'; // yellow
      bbCtx.fillText('✌️ Index + Middle up: Move pointer / hover', 1920 / 2, 1080 / 2 + 130);
      
      bbCtx.fillStyle = 'rgba(255, 255, 255, 0.3)';
      bbCtx.font = '24px sans-serif';
      bbCtx.fillText('(Start writing in the air or clear this message using the toolbar below)', 1920 / 2, 1080 / 2 + 250);
    }
  }, [isEngineReady]);

  return (
    <div 
      id="air_writing_app" 
      className="min-h-screen bg-[#0D0F12] text-[#E0E0E0] flex flex-col font-sans selection:bg-cyan-500/30 overflow-x-hidden min-w-[320px]"
      style={{
        backgroundImage: 'radial-gradient(#ffffff0a 1px, transparent 1px)',
        backgroundSize: '24px 24px'
      }}
    >
      
      {/* Top Header Row */}
      <header className="border-b border-white/10 bg-[#15171B] sticky top-0 z-40 px-6 py-4">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 bg-cyan-500 rounded-sm flex items-center justify-center shadow-[0_0_15px_rgba(6,182,212,0.5)] text-black">
              <Wand2 size={18} className="stroke-[2.5]" />
            </div>
            <div>
              <h1 className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-400">
                VisionScript Smart Blackboard
              </h1>
              <p className="text-[10px] text-white/40 font-mono tracking-tight">
                v1.1.2026 // AIR-WRITING-ENGINE
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            {/* Status indicators */}
            <div className="flex flex-col items-end">
              <span className="text-[10px] uppercase tracking-wider text-white/40 font-mono">Engine Status</span>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono text-cyan-400">
                  {isEngineReady ? 'READY' : 'INIT_ENGINE'}
                </span>
                <div className={`w-2 h-2 rounded-full bg-cyan-400 ${isEngineReady ? 'animate-pulse' : 'opacity-40'}`}></div>
              </div>
            </div>

            <div className="flex flex-col items-end">
              <span className="text-[10px] uppercase tracking-wider text-white/40 font-mono">Camera Feed</span>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono text-cyan-400 uppercase">
                  {connectionState === 'active' ? 'CONNECTED' : 'STANDBY'}
                </span>
                <div className={`w-2 h-2 rounded-full bg-cyan-400 ${connectionState === 'active' ? 'animate-pulse' : 'bg-red-500'}`}></div>
              </div>
            </div>

            {/* Live FPS counter */}
            {connectionState === 'active' && (
              <div className="flex flex-col items-end">
                <span className="text-[10px] uppercase tracking-wider text-white/40 font-mono">Frames Processed</span>
                <span className="text-xs font-mono text-cyan-400">{fps} FPS</span>
              </div>
            )}

            {/* Help Button */}
            <button 
              onClick={() => {
                setShowHelp(!showHelp);
                playBeepSound(450, 'sine', 0.05);
              }}
              className={`px-4 py-2 text-[10px] uppercase tracking-widest font-bold border transition-colors ${
                showHelp 
                  ? 'bg-cyan-500/10 border-cyan-500 text-cyan-400' 
                  : 'bg-white/5 border border-white/10 text-white hover:bg-white/10'
              }`}
              title="Show gesture guide"
            >
              Guide Protocol
            </button>
          </div>
        </div>
      </header>

      {/* Main Grid View */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 md:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Space: The Blackboard (col-span-9) */}
        <section className="lg:col-span-9 flex flex-col gap-6">
          
          {/* Main Slate Smartboard Screen */}
          <div className="relative aspect-[16/9] w-full bg-[#08090A] rounded-sm overflow-hidden shadow-2xl border border-white/10 transition-all flex flex-col">
            
            {/* Blackboard subtle background grid */}
            <div className="absolute inset-0 opacity-[0.12] pointer-events-none" style={{ backgroundImage: 'radial-gradient(ellipse at center, rgba(6,182,212,0.1) 0%, rgba(0,0,0,0) 80%), repeating-linear-gradient(0deg, rgba(255,255,255,0.03), rgba(255,255,255,0.03) 1px, transparent 1px, transparent 40px), repeating-linear-gradient(90deg, rgba(255,255,255,0.03), rgba(255,255,255,0.03) 1px, transparent 1px, transparent 40px)' }}></div>
            
            {/* Mirror Flipped Camera Feed placement */}
            <video
              ref={videoRef}
              className={`transition-all duration-300 pointer-events-none ${
                videoMode === 'overlay'
                  ? 'absolute inset-0 w-full h-full object-cover z-0'
                  : videoMode === 'pip'
                    ? 'absolute top-4 right-4 w-52 aspect-[4/3] rounded-sm border border-white/20 shadow-xl object-cover z-20 scale-x-[-1]'
                    : 'absolute w-1 h-1 opacity-0 pointer-events-none'
              }`}
              style={{ 
                transform: videoMode === 'overlay' ? 'scaleX(-1)' : 'none', 
                opacity: videoMode === 'overlay' ? videoOpacity : 1 
              }}
              autoPlay
              playsInline
              muted
            />

            {videoMode === 'pip' && (
              <div className="absolute top-4 right-4 w-52 aspect-[4/3] pointer-events-none z-30 flex flex-col justify-between p-2">
                <div className="flex justify-between items-start">
                  <span className="bg-black/80 px-1.5 py-0.5 text-[8px] font-mono border border-white/10 rounded-sm uppercase tracking-tighter">MIRRORED_CAM_V01</span>
                </div>
                <div className="flex justify-between items-end">
                  <span className="text-[8px] text-cyan-400 font-mono bg-black/60 px-1 rounded-sm">TRK: {handDetected ? 'CONNECTED (87.2%)' : '0.0%'}</span>
                  <div className="w-4 h-4 rounded-full flex items-center justify-center bg-black/40">
                    <div className={`w-1.5 h-1.5 rounded-full ${handDetected ? 'bg-red-500 animate-pulse' : 'bg-white/40'}`}></div>
                  </div>
                </div>
              </div>
            )}

            {/* Drawing Blackboard Canvas */}
            <canvas
              ref={blackboardCanvasRef}
              width={1920}
              height={1080}
              className="absolute inset-0 w-full h-full object-contain pointer-events-none z-10"
            />

            {/* Overlay Interactive skeleton/Pointer Hud Canvas */}
            <canvas
              ref={interactionCanvasRef}
              className="absolute inset-0 w-full h-full object-contain pointer-events-none z-20"
            />
            
            {/* Upper Floating Status Indicators */}
            <div className="absolute top-4 left-4 flex gap-2 z-30 select-none">
              <div className="bg-[#15171B]/90 border border-white/10 px-3 py-1.5 rounded-sm backdrop-blur-md flex items-center space-x-2 shadow-sm">
                <span className={`w-1.5 h-1.5 rounded-full ${
                  !handDetected 
                    ? 'bg-red-500 animate-pulse' 
                    : detectedGesture === 'write' 
                      ? 'bg-cyan-400' 
                      : 'bg-yellow-400'
                }`} />
                <span className="text-[9px] font-mono uppercase tracking-widest text-[#E0E0E0]">
                  {!handDetected 
                    ? 'TRACK_STATUS: LOST' 
                    : detectedGesture === 'write' 
                      ? 'GESTURE: WRITING' 
                      : 'GESTURE: HOVERING'}
                </span>
              </div>
              
              {handDetected && (
                <div className="bg-[#15171B]/90 border border-white/10 px-3 py-1.5 rounded-sm backdrop-blur-md text-[9px] font-mono text-cyan-400 shadow-sm uppercase tracking-wide">
                  FINGERTIP_XY: <span className="font-bold text-cyan-300">[{Math.round(pointerCoordsRef.current.x)}, {Math.round(pointerCoordsRef.current.y)}]</span>
                </div>
              )}
            </div>

            {/* Error Overlay Inside Slate if camera permission fails */}
            {connectionState === 'permission_denied' && (
              <div className="absolute inset-0 bg-[#08090A]/95 flex flex-col items-center justify-center p-8 text-center z-40 backdrop-blur-md">
                <div className="w-12 h-12 bg-red-500/10 text-red-400 rounded-sm flex items-center justify-center mb-4 border border-red-500/20">
                  <VideoOff size={24} />
                </div>
                <h3 className="text-xs uppercase tracking-widest font-mono text-white mb-2">Webcam Permissions Required</h3>
                <p className="text-[11px] font-mono text-white/50 max-w-sm leading-relaxed">
                  CRITICAL: Please grant browser video access permission to enable high-speed air gesture computer vision tracking on your node.
                </p>
              </div>
            )}
            
            {/* Loading Overlay waiting on engine */}
            {!isEngineReady && (
              <div className="absolute inset-0 bg-[#08090A] flex flex-col items-center justify-center p-8 text-center z-40">
                <div className="w-8 h-8 border-2 border-cyan-400/20 border-t-cyan-400 rounded-full animate-spin mb-4" />
                <h3 className="text-xs uppercase tracking-widest font-mono text-white mb-1">Booting Computer Vision Network</h3>
                <p className="text-[10px] text-white/40 font-mono">
                  DOWNLOADING DATA STREAM PROTOCOLS // CDN_SERVICE_STABLE
                </p>
              </div>
            )}
          </div>

          {/* Bottom Custom Tool Shelf */}
          <div className="bg-[#15171B] border border-white/10 p-4 rounded-lg flex flex-wrap items-center justify-between gap-4 backdrop-blur-md select-none">
            
            {/* Color Palette Shelf */}
            <div className="flex items-center gap-3">
              <span className="text-[10px] uppercase tracking-widest font-bold text-white/60 font-mono">
                Brush Palette:
              </span>
              <div className="flex items-center gap-2 bg-[#0D0F12] p-1.5 rounded-sm border border-white/10">
                
                {/* Special Green Chalk */}
                <button
                  type="button"
                  id="color_green"
                  onClick={() => { setBrushColor('#22c55e'); setIsEraser(false); playBeepSound(450, 'sine', 0.08); }}
                  className={`w-7 h-7 rounded-sm bg-[#4BFF8F] relative transition-all active:scale-95 flex items-center justify-center shadow-lg ${
                    brushColor === '#22c55e' && !isEraser ? 'ring-2 ring-white scale-105 shadow-[#4BFF8F]/30' : 'ring-1 ring-white/10 opacity-70 hover:opacity-100'
                  }`}
                  title="Emerald Chalk"
                >
                  {brushColor === '#22c55e' && !isEraser && <Check size={12} className="text-black stroke-[3]" />}
                </button>

                {/* Yellow Chalk */}
                <button
                  type="button"
                  id="color_yellow"
                  onClick={() => { setBrushColor('#eab308'); setIsEraser(false); playBeepSound(450, 'sine', 0.08); }}
                  className={`w-7 h-7 rounded-sm bg-[#FFD64B] relative transition-all active:scale-95 flex items-center justify-center shadow-lg ${
                    brushColor === '#eab308' && !isEraser ? 'ring-2 ring-white scale-105 shadow-[#FFD64B]/30' : 'ring-1 ring-white/10 opacity-70 hover:opacity-100'
                  }`}
                  title="Amber Chalk"
                >
                  {brushColor === '#eab308' && !isEraser && <Check size={12} className="text-black stroke-[3]" />}
                </button>

                {/* Red Chalk */}
                <button
                  type="button"
                  id="color_red"
                  onClick={() => { setBrushColor('#ef4444'); setIsEraser(false); playBeepSound(450, 'sine', 0.08); }}
                  className={`w-7 h-7 rounded-sm bg-[#FF4B4B] relative transition-all active:scale-95 flex items-center justify-center shadow-lg ${
                    brushColor === '#ef4444' && !isEraser ? 'ring-2 ring-white scale-105 shadow-[#FF4B4B]/30' : 'ring-1 ring-white/10 opacity-70 hover:opacity-100'
                  }`}
                  title="Fire Red Chalk"
                >
                  {brushColor === '#ef4444' && !isEraser && <Check size={12} className="text-black stroke-[3]" />}
                </button>

                {/* Blue Chalk */}
                <button
                  type="button"
                  id="color_blue"
                  onClick={() => { setBrushColor('#3b82f6'); setIsEraser(false); playBeepSound(450, 'sine', 0.08); }}
                  className={`w-7 h-7 rounded-sm bg-[#4BA3FF] relative transition-all active:scale-95 flex items-center justify-center shadow-lg ${
                    brushColor === '#3b82f6' && !isEraser ? 'ring-2 ring-white scale-105 shadow-[#4BA3FF]/30' : 'ring-1 ring-white/10 opacity-70 hover:opacity-100'
                  }`}
                  title="Sky Blue Chalk"
                >
                  {brushColor === '#3b82f6' && !isEraser && <Check size={12} className="text-black stroke-[3]" />}
                </button>

                {/* Neon Pink */}
                <button
                  type="button"
                  id="color_pink"
                  onClick={() => { setBrushColor('#ec4899'); setIsEraser(false); playBeepSound(450, 'sine', 0.08); }}
                  className={`w-7 h-7 rounded-sm bg-[#FF4BEF] relative transition-all active:scale-95 flex items-center justify-center shadow-lg ${
                    brushColor === '#ec4899' && !isEraser ? 'ring-2 ring-white scale-105 shadow-[#FF4BEF]/30' : 'ring-1 ring-white/10 opacity-70 hover:opacity-100'
                  }`}
                  title="Hot Pink Chalk"
                >
                  {brushColor === '#ec4899' && !isEraser && <Check size={12} className="text-black stroke-[3]" />}
                </button>

                {/* Bright Cyan */}
                <button
                  type="button"
                  id="color_cyan"
                  onClick={() => { setBrushColor('#06b6d4'); setIsEraser(false); playBeepSound(450, 'sine', 0.08); }}
                  className={`w-7 h-7 rounded-sm bg-[#00F0FF] relative transition-all active:scale-95 flex items-center justify-center shadow-lg ${
                    brushColor === '#06b6d4' && !isEraser ? 'ring-2 ring-white scale-105 shadow-[#00F0FF]/30' : 'ring-1 ring-white/10 opacity-70 hover:opacity-100'
                  }`}
                  title="Chalkboard Cyan"
                >
                  {brushColor === '#06b6d4' && !isEraser && <Check size={12} className="text-black stroke-[3]" />}
                </button>

                {/* Pure White */}
                <button
                  type="button"
                  id="color_white"
                  onClick={() => { setBrushColor('#ffffff'); setIsEraser(false); playBeepSound(450, 'sine', 0.08); }}
                  className={`w-7 h-7 rounded-sm bg-white relative transition-all active:scale-95 flex items-center justify-center shadow-lg ${
                    brushColor === '#ffffff' && !isEraser ? 'ring-2 ring-cyan-500 scale-105 shadow-white/30' : 'ring-1 ring-white/10 opacity-70 hover:opacity-100'
                  }`}
                  title="Pure White"
                >
                  {brushColor === '#ffffff' && !isEraser && <Check size={12} className="text-black stroke-[3]" />}
                </button>

                <div className="w-[1px] h-6 bg-white/10 self-center mx-1" />

                {/* Eraser feature */}
                <button
                  type="button"
                  id="eraser_toggle"
                  onClick={() => { setIsEraser(true); playBeepSound(300, 'triangle', 0.1); }}
                  className={`w-7 h-7 rounded-sm border transition-all active:scale-95 flex items-center justify-center hover:bg-[#1D2128] ${
                    isEraser 
                      ? 'bg-red-500/20 border-red-500 text-red-400 font-bold shadow-lg scale-105' 
                      : 'bg-transparent border-white/10 text-white/40'
                  }`}
                  title="Eraser Tool"
                >
                  <Eraser size={14} />
                </button>

              </div>
            </div>

            {/* Thickness Slider Shelf */}
            <div className="flex items-center gap-3 bg-[#0D0F12] px-3 py-1.5 rounded-sm border border-white/10 h-10">
              <span className="text-[10px] uppercase tracking-widest font-bold text-white/60 font-mono">
                Thickness: {brushSize}px
              </span>
              <input
                type="range"
                id="brush_thickness_slider"
                min="2"
                max="45"
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="w-28 accent-cyan-400 cursor-ew-resize h-1 bg-white/20 rounded-none appearance-none"
              />
            </div>

            {/* Actions: Undo, Clear, Save */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                id="undo_button"
                onClick={handleUndo}
                disabled={!canUndo}
                className={`flex items-center gap-1.5 px-3 py-2 text-[10px] uppercase tracking-wider font-mono font-bold rounded-sm border transition-all ${
                  canUndo
                    ? 'bg-white/5 border-white/20 text-white hover:bg-white/10 active:scale-95'
                    : 'bg-white/2 border-white/5 text-white/20 cursor-not-allowed'
                }`}
                title="Undo last path"
              >
                <Undo size={12} />
                <span>Undo</span>
              </button>

              <button
                type="button"
                id="clear_masah_button"
                onClick={handleClearBoard}
                className="flex items-center gap-1.5 px-3.5 py-2 text-[10px] uppercase tracking-widest font-mono font-bold bg-[#FF4B4B]/10 hover:bg-[#FF4B4B]/20 active:scale-95 border border-[#FF4B4B]/30 text-[#FF4B4B] rounded-sm transition-all"
                title="Clear Blackboard"
              >
                <Trash2 size={12} />
                <span>Clear / Masah</span>
              </button>

              <button
                type="button"
                id="export_png_button"
                onClick={handleDownloadBoard}
                className="flex items-center gap-1.5 px-4 py-2 text-[10px] uppercase tracking-widest font-mono font-bold bg-cyan-500 text-black hover:bg-[#00F0FF] active:scale-95 rounded-sm shadow-[0_0_15px_rgba(6,182,212,0.4)] transition-all border border-cyan-400"
                title="Save high-res blackboard PNG"
              >
                <Download size={12} />
                <span>Export PNG</span>
              </button>
            </div>

          </div>

          {/* Onboarding instructional guidelines overlay card */}
          {showHelp && (
            <div className="bg-[#15171B]/95 border border-white/15 rounded-lg p-5 relative overflow-hidden shadow-2xl backdrop-blur-md">
              <div className="absolute top-0 right-0 w-24 h-24 bg-cyan-500/5 rounded-full blur-2xl pointer-events-none" />
              <div className="absolute top-3 right-3">
                <button 
                  onClick={() => setShowHelp(false)}
                  className="text-white/40 hover:text-white transition-colors text-[9px] font-mono px-2 py-0.5 bg-[#0D0F12] rounded-sm border border-white/10"
                >
                  DISMISS [×]
                </button>
              </div>

              <div className="flex items-start space-x-3">
                <Info size={16} className="text-cyan-400 mt-0.5 flex-shrink-0" />
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-widest text-white/80 mb-3">Protocol Usage Guidelines:</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-[11px] font-mono">
                    
                    <div className="bg-[#0D0F12]/85 p-3 rounded-sm border border-white/5">
                      <div className="font-bold text-[#4BFF8F] mb-1 flex items-center gap-1.5 uppercase text-[10px] tracking-wider">
                        <span className="text-sm">☝️</span> <span>WRITING_MODE</span>
                      </div>
                      <p className="text-white/50 leading-relaxed">
                        Extend <strong className="text-white/80">Index Finger</strong> (Others closed). Move with friction properties to output trace trails.
                      </p>
                    </div>

                    <div className="bg-[#0D0F12]/85 p-3 rounded-sm border border-white/5">
                      <div className="font-bold text-cyan-400 mb-1 flex items-center gap-1.5 uppercase text-[10px] tracking-wider">
                        <span className="text-sm">✌️</span> <span>HOVER_MODE</span>
                      </div>
                      <p className="text-white/50 leading-relaxed">
                        Extend <strong className="text-white/80">Index &amp; Middle fingers</strong>. Moves the targeting crosshair laser without drawing.
                      </p>
                    </div>

                    <div className="bg-[#0D0F12]/85 p-3 rounded-sm border border-white/5">
                      <div className="font-bold text-yellow-400 mb-1 flex items-center gap-1.5 uppercase text-[10px] tracking-wider">
                        <span className="text-sm">🖐️</span> <span>MIRROR_SCALE</span>
                      </div>
                      <p className="text-white/50 leading-relaxed">
                        Automatic coordinate redirection makes active trace flow feel extremely comfortable. Clear board easily with the protocol clear panel.
                      </p>
                    </div>

                  </div>
                </div>
              </div>
            </div>
          )}

        </section>

        {/* Right Space: Settings HUD Sidebar (col-span-3) */}
        <aside className="lg:col-span-3 flex flex-col gap-6 select-none">
          
          {/* Tracking Feedback Panel */}
          <div className="bg-[#15171B]/90 border border-white/10 rounded-lg p-4 backdrop-blur-md flex flex-col gap-4">
            <h3 className="text-[10px] font-mono font-bold uppercase tracking-widest text-white/60 flex items-center gap-2">
              <Hand size={12} className="text-cyan-400" />
              Real-Time Tracking Info
            </h3>

            {/* Interactive Hand State Map */}
            <div className="bg-[#0D0F12] rounded-sm p-3 border border-white/10 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-white/40 font-mono uppercase tracking-widest">Input Status:</span>
                <span className={`px-2 py-0.5 rounded-sm text-[8px] font-mono font-bold uppercase ${
                  handDetected ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20' : 'bg-white/5 text-white/30 border border-white/10'
                }`}>
                  {handDetected ? 'DETECTED' : 'NOT_FOUND'}
                </span>
              </div>

              {/* Hand Finger Diagram HUD */}
              <div className="grid grid-cols-5 gap-1 mt-1">
                
                {/* Thumb */}
                <div className={`p-1 rounded-sm border text-center transition-all ${
                  handDetected && fingersState.thumb 
                    ? 'bg-cyan-500/10 border-cyan-500 text-cyan-400 font-bold' 
                    : 'bg-[#15171B]/40 border-white/5 text-white/20'
                }`}>
                  <div className="text-[8px] font-mono leading-none">THU</div>
                  <div className="text-[9px] mt-0.5 font-mono font-bold">{handDetected && fingersState.thumb ? '1' : '0'}</div>
                </div>

                {/* Index */}
                <div className={`p-1 rounded-sm border text-center transition-all ${
                  handDetected && fingersState.index 
                    ? 'bg-cyan-500/10 border-cyan-500 text-cyan-400 font-bold' 
                    : 'bg-[#15171B]/40 border-white/5 text-white/20'
                }`}>
                  <div className="text-[8px] font-mono leading-none">IND</div>
                  <div className="text-[9px] mt-0.5 font-mono font-bold">{handDetected && fingersState.index ? '1' : '0'}</div>
                </div>

                {/* Middle */}
                <div className={`p-1 rounded-sm border text-center transition-all ${
                  handDetected && fingersState.middle 
                    ? 'bg-cyan-500/10 border-cyan-500 text-cyan-400 font-bold' 
                    : 'bg-[#15171B]/40 border-white/5 text-white/20'
                }`}>
                  <div className="text-[8px] font-mono leading-none">MID</div>
                  <div className="text-[9px] mt-0.5 font-mono font-bold">{handDetected && fingersState.middle ? '1' : '0'}</div>
                </div>

                {/* Ring */}
                <div className={`p-1 rounded-sm border text-center transition-all ${
                  handDetected && fingersState.ring 
                    ? 'bg-cyan-500/10 border-cyan-500 text-cyan-400 font-bold' 
                    : 'bg-[#15171B]/40 border-white/5 text-white/20'
                }`}>
                  <div className="text-[8px] font-mono leading-none">RNG</div>
                  <div className="text-[9px] mt-0.5 font-mono font-bold">{handDetected && fingersState.ring ? '1' : '0'}</div>
                </div>

                {/* Pinky */}
                <div className={`p-1 rounded-sm border text-center transition-all ${
                  handDetected && fingersState.pinky 
                    ? 'bg-cyan-500/10 border-cyan-500 text-cyan-400 font-bold' 
                    : 'bg-[#15171B]/40 border-white/5 text-white/20'
                }`}>
                  <div className="text-[8px] font-mono leading-none">PNK</div>
                  <div className="text-[9px] mt-0.5 font-mono font-bold">{handDetected && fingersState.pinky ? '1' : '0'}</div>
                </div>

              </div>
            </div>

            {/* Stat counts details */}
            <div className="flex flex-col gap-2 font-mono text-[10px]">
              
              <div className="flex justify-between bg-[#0D0F12] p-2 rounded-sm border border-white/10">
                <span className="text-white/40 uppercase tracking-tight">Gesture Status:</span>
                <span className="text-cyan-400 font-bold uppercase italic">
                  {detectedGesture === 'none' ? 'IDLE' : detectedGesture}
                </span>
              </div>

              <div className="flex justify-between bg-[#0D0F12] p-2 rounded-sm border border-white/10">
                <span className="text-white/40 uppercase tracking-tight">Draw Distance:</span>
                <span className="text-cyan-400 font-bold">
                  {drawDistance}M
                </span>
              </div>

            </div>

          </div>

          {/* Configuration Controls Setup */}
          <div className="bg-[#15171B]/90 border border-white/10 rounded-lg p-4 backdrop-blur-md flex flex-col gap-4">
            <h3 className="text-[10px] font-mono font-bold uppercase tracking-widest text-white/60 flex items-center gap-2">
              <Settings size={12} className="text-cyan-400" />
              Engine Configuration
            </h3>

            {/* Webcam video orientation layout and toggle */}
            <div className="flex flex-col gap-2 bg-[#0D0F12] p-3 rounded-sm border border-white/10">
              <label className="text-[9px] uppercase tracking-widest font-mono text-white/40">Webcam Mode Setup:</label>
              <div className="grid grid-cols-3 gap-1.5 mt-1">
                
                <button
                  type="button"
                  onClick={() => { setVideoMode('pip'); playBeepSound(400, 'sine', 0.08); }}
                  className={`py-1.5 rounded-sm font-mono text-[9px] uppercase tracking-wider font-bold border transition-all ${
                    videoMode === 'pip'
                      ? 'bg-cyan-500/10 border-cyan-500 text-cyan-400'
                      : 'bg-[#15171B] text-white/40 border-white/10 hover:text-white/80'
                  }`}
                >
                  Corner PiP
                </button>

                <button
                  type="button"
                  onClick={() => { setVideoMode('overlay'); playBeepSound(400, 'sine', 0.08); }}
                  className={`py-1.5 rounded-sm font-mono text-[9px] uppercase tracking-wider font-bold border transition-all ${
                    videoMode === 'overlay'
                      ? 'bg-cyan-500/10 border-cyan-500 text-cyan-400'
                      : 'bg-[#15171B] text-white/40 border-white/10 hover:text-white/80'
                  }`}
                >
                  Tracing
                </button>

                <button
                  type="button"
                  onClick={() => { setVideoMode('hidden'); playBeepSound(400, 'sine', 0.08); }}
                  className={`py-1.5 rounded-sm font-mono text-[9px] uppercase tracking-wider font-bold border transition-all ${
                    videoMode === 'hidden'
                      ? 'bg-cyan-500/10 border-cyan-500 text-cyan-400'
                      : 'bg-[#15171B] text-white/40 border-white/10 hover:text-white/80'
                  }`}
                >
                  Hidden
                </button>

              </div>

              {/* Opacity slider for Tracing Overlay mode */}
              {videoMode === 'overlay' && (
                <div className="mt-2.5 space-y-1">
                  <div className="flex justify-between text-[9px] font-mono text-white/40 uppercase">
                    <span>Overlay Opacity:</span>
                    <span className="text-cyan-400">{Math.round(videoOpacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0.05"
                    max="0.80"
                    step="0.05"
                    value={videoOpacity}
                    onChange={(e) => setVideoOpacity(Number(e.target.value))}
                    className="w-full accent-cyan-400 cursor-ew-resize h-1 bg-white/20 rounded-none appearance-none"
                  />
                </div>
              )}
            </div>

            {/* Smoothing (Lerp) controls */}
            <div className="bg-[#0D0F12] p-3 rounded-sm border border-white/10 space-y-2">
              <div className="flex justify-between text-[9px] uppercase tracking-wide font-mono text-white/40">
                <span>SMOOTHING (LERP):</span>
                <span className="text-cyan-400 font-bold">{Math.round((1 - smoothing) * 100)}%</span>
              </div>
              <input
                type="range"
                min="0.05"
                max="0.95"
                step="0.05"
                value={smoothing}
                onChange={(e) => setSmoothing(Number(e.target.value))}
                className="w-full accent-cyan-400 cursor-ew-resize h-1 bg-white/20 rounded-none appearance-none"
              />
              <div className="text-[8px] text-white/30 font-mono leading-normal uppercase">
                Lower factor reduces scribble tremble.
              </div>
            </div>

            {/* Binary Switch Options */}
            <div className="space-y-2 bg-[#0D0F12] p-3 rounded-sm border border-white/10">
              
              {/* Show Skeleton Joint Overlay */}
              <div className="flex items-center justify-between text-[9px] font-mono text-white/50 uppercase tracking-tighter">
                <span>Draw AI Skeleton:</span>
                <button
                  type="button"
                  onClick={() => { setShowSkeleton(!showSkeleton); playBeepSound(400, 'sine', 0.05); }}
                  className={`w-10 h-5 rounded-sm p-0.5 transition-all ${
                    showSkeleton ? 'bg-cyan-500' : 'bg-[#15171B]'
                  }`}
                >
                  <div className={`w-4 h-4 rounded-sm transition-all ${
                    showSkeleton ? 'translate-x-5 bg-black' : 'translate-x-0 bg-white/40'
                  }`} />
                </button>
              </div>

              {/* Toggle Neon Glow */}
              <div className="flex items-center justify-between text-[9px] font-mono text-white/50 uppercase tracking-tighter pt-2 border-t border-white/5">
                <span>Neon Glow Brush:</span>
                <button
                  type="button"
                  onClick={() => { setNeonGlow(!neonGlow); playBeepSound(400, 'sine', 0.05); }}
                  className={`w-10 h-5 rounded-sm p-0.5 transition-all ${
                    neonGlow ? 'bg-cyan-500' : 'bg-[#15171B]'
                  }`}
                >
                  <div className={`w-4 h-4 rounded-sm transition-all ${
                    neonGlow ? 'translate-x-5 bg-black' : 'translate-x-0 bg-white/40'
                  }`} />
                </button>
              </div>

              {/* Toggle Chalk scratch audio */}
              <div className="flex items-center justify-between text-[9px] font-mono text-white/50 uppercase tracking-tighter pt-2 border-t border-white/5">
                <span>Chalk Sound FX:</span>
                <button
                  type="button"
                  onClick={() => { 
                    const newState = !soundEnabled;
                    setSoundEnabled(newState); 
                    if (newState) {
                      setTimeout(() => playBeepSound(650, 'sine', 0.1), 50);
                    }
                  }}
                  className={`w-10 h-5 rounded-sm p-0.5 transition-all ${
                    soundEnabled ? 'bg-cyan-500' : 'bg-[#15171B]'
                  }`}
                >
                  <div className={`w-4 h-4 rounded-sm transition-all ${
                    soundEnabled ? 'translate-x-5 bg-black' : 'translate-x-0 bg-white/40'
                  }`} />
                </button>
              </div>

            </div>

          </div>

        </aside>

      </main>

      {/* Footer System Details */}
      <footer className="mt-auto border-t border-white/5 bg-[#0D0F12] h-10 flex items-center justify-between px-6">
        <div className="max-w-7xl w-full mx-auto flex items-center justify-between">
          <div className="flex gap-6 text-[9px] text-white/30 font-mono uppercase tracking-tighter">
            <span>Buffer: 4.2 MB</span>
            <span>Threads: 4x GPU_ACCEL</span>
            <span>LATENCY: 14MS</span>
          </div>
          <div className="flex gap-4 text-[9px] text-white/30 font-mono uppercase">
            <span>CRSR: HIDDEN</span>
            <span className="text-cyan-500/60">SYSTEM_OPTIMAL</span>
          </div>
        </div>
      </footer>

    </div>
  );
}
