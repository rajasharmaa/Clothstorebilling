import React, { useEffect, useRef, useState } from 'react';
import { Camera, X, AlertCircle, Flashlight, Repeat, RefreshCw } from 'lucide-react';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import { toast } from 'sonner';

interface CameraScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (barcode: string) => void;
  allowContinuous?: boolean;
  title?: string;
}

function playScanBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1400, ctx.currentTime);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
    navigator.vibrate?.(70);
  } catch {
    // Ignore audio/vibration errors
  }
}

export const CameraScannerModal: React.FC<CameraScannerModalProps> = ({
  isOpen,
  onClose,
  onScan,
  allowContinuous = true,
  title = 'Scan Barcode / QR Code',
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const lastScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const continuousRef = useRef<boolean>(allowContinuous);

  const [errorMsg, setErrorMsg] = useState<string>('');
  const [manualCode, setManualCode] = useState<string>('');
  const [continuous, setContinuous] = useState<boolean>(allowContinuous);
  const [torchSupported, setTorchSupported] = useState<boolean>(false);
  const [torchOn, setTorchOn] = useState<boolean>(false);
  const [lastScanned, setLastScanned] = useState<string>('');

  useEffect(() => {
    continuousRef.current = continuous;
  }, [continuous]);

  useEffect(() => {
    if (!isOpen) {
      stopScanner();
      return;
    }
    setLastScanned('');
    startScanner();

    return () => {
      stopScanner();
    };
  }, [isOpen]);

  const stopScanner = () => {
    try {
      controlsRef.current?.stop();
    } catch {
      // Ignore stop error
    }
    controlsRef.current = null;
    setTorchOn(false);
    setTorchSupported(false);
  };

  const startScanner = async () => {
    setErrorMsg('');
    stopScanner();

    try {
      // Prompt native Android CAMERA permission if inside APK
      const androidPrint = (window as unknown as { AndroidPrint?: { requestCameraPermission?: () => boolean } }).AndroidPrint;
      if (androidPrint && typeof androidPrint.requestCameraPermission === 'function') {
        const granted = androidPrint.requestCameraPermission();
        if (!granted) {
          // Give user a moment to accept OS permission dialog, then retry automatically once
          setTimeout(() => {
            if (isOpen && !controlsRef.current) startScannerInternal();
          }, 1200);
          return;
        }
      }
    } catch {
      // Ignore native check error
    }

    await startScannerInternal();
  };

  const startScannerInternal = async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setErrorMsg('Camera is not supported on this device/browser.');
        return;
      }

      if (!videoRef.current) return;
      const reader = new BrowserMultiFormatReader();

      const controls = await reader.decodeFromConstraints(
        {
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        },
        videoRef.current,
        (result) => {
          if (!result) return;
          const code = result.getText()?.trim();
          if (!code) return;

          const now = Date.now();
          // Debounce duplicate scans within 1.4 seconds
          if (lastScanRef.current.code === code && now - lastScanRef.current.time < 1400) {
            return;
          }
          lastScanRef.current = { code, time: now };

          playScanBeep();
          setLastScanned(code);
          onScan(code);

          if (!continuousRef.current) {
            stopScanner();
            onClose();
          }
        }
      );

      controlsRef.current = controls;
      videoRef.current?.play().catch(() => {});

      // Check flashlight / torch capability on active video track
      const stream = videoRef.current?.srcObject as MediaStream | null;
      const track = stream?.getVideoTracks()?.[0];
      const capabilities = track?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
      if (capabilities?.torch) {
        setTorchSupported(true);
      }
    } catch (err: unknown) {
      console.warn('Camera scanner failed:', err);
      setErrorMsg(
        'Camera permission denied or camera busy. Allow camera access and tap Retry, or enter barcode below.'
      );
    }
  };

  const toggleTorch = async () => {
    try {
      const stream = videoRef.current?.srcObject as MediaStream | null;
      const track = stream?.getVideoTracks()?.[0];
      if (!track) return;
      const next = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet & { torch: boolean }] });
      setTorchOn(next);
    } catch {
      toast.error('Flashlight not supported on this camera');
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    playScanBeep();
    onScan(manualCode.trim());
    setManualCode('');
    if (!continuous) {
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-sm overflow-hidden text-white flex flex-col shadow-2xl animate-in fade-in zoom-in-95">
        {/* Header */}
        <div className="p-3.5 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center space-x-2">
            <Camera className="w-5 h-5 text-blue-400" />
            <h3 className="font-bold text-sm">{title}</h3>
          </div>
          <div className="flex items-center space-x-1.5">
            {torchSupported && (
              <button
                type="button"
                onClick={toggleTorch}
                className={`p-1.5 rounded-lg text-xs font-bold transition-colors ${
                  torchOn ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:text-white'
                }`}
                title="Toggle Flashlight"
              >
                <Flashlight className="w-4 h-4" />
              </button>
            )}
            {allowContinuous && (
              <button
                type="button"
                onClick={() => setContinuous((v) => !v)}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold flex items-center space-x-1 transition-colors ${
                  continuous
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:text-white'
                }`}
                title="Keep scanning multiple items without closing"
              >
                <Repeat className="w-3.5 h-3.5" />
                <span>{continuous ? 'Multi ON' : 'Single'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Video Camera Viewport */}
        <div className="relative aspect-square bg-black flex items-center justify-center overflow-hidden">
          <video
            ref={videoRef}
            className="w-full h-full object-cover"
            poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
            autoPlay
            playsInline
            muted
          />

          {/* Scanner Overlay Laser Line */}
          <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-0.5 bg-red-500 shadow-[0_0_8px_#ef4444] animate-pulse" />
          <div className="absolute inset-10 border-2 border-dashed border-blue-400/70 rounded-xl pointer-events-none" />

          {lastScanned && (
            <div className="absolute bottom-3 inset-x-4 bg-emerald-600/95 text-white text-xs font-bold px-3 py-1.5 rounded-xl text-center shadow-lg">
              ✓ Scanned: {lastScanned}
            </div>
          )}

          {errorMsg && (
            <div className="absolute inset-4 bg-slate-900/95 rounded-xl p-4 flex flex-col items-center justify-center text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-amber-400" />
              <p className="text-xs text-slate-300">{errorMsg}</p>
              <button
                type="button"
                onClick={startScannerInternal}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-lg flex items-center space-x-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Camera</span>
              </button>
            </div>
          )}
        </div>

        {/* Manual Barcode Input Fallback */}
        <form onSubmit={handleManualSubmit} className="p-3.5 bg-slate-950 space-y-2.5">
          <p className="text-[11px] text-slate-400 text-center">
            Point camera at garment barcode/QR, or type code:
          </p>
          <div className="flex space-x-2">
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Barcode / SKU (e.g. 8901001001)"
              className="flex-1 px-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl"
            >
              Add
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
