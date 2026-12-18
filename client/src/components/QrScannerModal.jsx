import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, ImageUp, Info, QrCode, RefreshCw, X } from 'lucide-react';
import api from '../services/api';
import { parseTableQrPayload } from '../utils/qrParser';

export default function QrScannerModal({ open, tables = [], onClose, onTableConnected }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const processingRef = useRef(false);

  const [cameraState, setCameraState] = useState('initializing'); // initializing | active | denied | unavailable
  const [statusMessage, setStatusMessage] = useState('Requesting camera permission...');
  const [errorMessage, setErrorMessage] = useState('');
  const [validating, setValidating] = useState(false);
  const [manualTable, setManualTable] = useState('');

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const verifyScannedText = useCallback(
    async (rawText) => {
      if (processingRef.current) return;
      processingRef.current = true;
      setErrorMessage('');

      const parsed = parseTableQrPayload(rawText);
      if (!parsed.valid) {
        setErrorMessage(parsed.error);
        processingRef.current = false;
        return;
      }

      setValidating(true);
      try {
        const res = await api.post('/tables/verify-qr', {
          tableId: parsed.tableId || '',
          tableNumber: parsed.tableNumber || '',
          token: parsed.token || '',
        });
        stopCamera();
        onTableConnected({
          table: res.data,
          tableNumber: String(res.data.tableNumber),
          token: parsed.token || res.data.qrToken || '',
        });
      } catch (err) {
        setErrorMessage(
          err.response?.data?.message ||
            'Invalid QR code. Please scan a valid DineFlow restaurant table QR code or select a table manually.'
        );
      } finally {
        setValidating(false);
        setTimeout(() => {
          processingRef.current = false;
        }, 1200);
      }
    },
    [onTableConnected, stopCamera]
  );

  const startCamera = useCallback(async () => {
    stopCamera();
    processingRef.current = false;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      await Promise.resolve();
      setErrorMessage('');
      setCameraState('unavailable');
      setStatusMessage('Camera scanning is not supported in this browser. Upload a QR image or select your table manually below.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;

      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      video.srcObject = stream;
      await video.play();
      setErrorMessage('');
      setCameraState('active');
      setStatusMessage('Point your camera at the table QR code');

      let lastScanAt = 0;
      const scanFrame = (ts) => {
        if (!streamRef.current || !videoRef.current) return;
        const vid = videoRef.current;

        if (ts - lastScanAt >= 180 && vid.readyState >= 2 && vid.videoWidth > 0 && !processingRef.current) {
          lastScanAt = ts;
          const canvas = canvasRef.current;
          if (canvas) {
            canvas.width = vid.videoWidth;
            canvas.height = vid.videoHeight;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: 'attemptBoth',
              });
              if (decoded?.data) {
                verifyScannedText(decoded.data);
              }
            }
          }
        }
        rafRef.current = requestAnimationFrame(scanFrame);
      };

      rafRef.current = requestAnimationFrame(scanFrame);
    } catch (err) {
      const name = err?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraState('denied');
        setStatusMessage('Camera permission was denied. Allow camera access or use manual table selection / QR image upload below.');
      } else {
        setCameraState('unavailable');
        setStatusMessage('No accessible camera was found on this device. Upload a QR image or select your table manually below.');
      }
    }
  }, [stopCamera, verifyScannedText]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        setErrorMessage('');
        setCameraState('initializing');
        setStatusMessage('Requesting camera permission...');
        startCamera();
      }
    });
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, startCamera, stopCamera]);

  const handleImageFileScan = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMessage('');
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current || document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          setErrorMessage('Could not read the uploaded image.');
          return;
        }
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (!decoded?.data) {
          setErrorMessage('No valid QR code was detected in the uploaded image.');
          return;
        }
        verifyScannedText(decoded.data);
      };
      img.onerror = () => setErrorMessage('Unable to load the selected image file.');
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleManualConnect = async () => {
    if (!manualTable) {
      setErrorMessage('Please choose a table from the list first.');
      return;
    }
    await verifyScannedText(`table:${manualTable}`);
  };

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Scan Table QR Code">
      <div className="modal-card" style={{ maxWidth: 460 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <QrCode size={19} color="var(--primary)" /> Scan Table QR Code
          </h3>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-label="Close QR scanner"
            onClick={() => {
              stopCamera();
              onClose();
            }}
          >
            <X size={16} />
          </button>
        </div>

        <p className="muted" style={{ fontSize: '0.86rem', marginBottom: '0.85rem' }}>
          {statusMessage}
        </p>

        <div className="qr-viewport">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              display: cameraState === 'active' ? 'block' : 'none',
            }}
          />
          {cameraState === 'active' && <div className="qr-reticle" aria-hidden="true" />}
          {cameraState !== 'active' && (
            <div style={{ textAlign: 'center', padding: '1.25rem', color: 'rgba(255,255,255,0.86)' }}>
              <Camera size={32} style={{ margin: '0 auto 0.5rem', opacity: 0.85 }} />
              <div style={{ fontSize: '0.88rem', fontWeight: 600 }}>
                {cameraState === 'initializing' ? 'Starting camera...' : 'Camera preview unavailable'}
              </div>
            </div>
          )}
        </div>
        <canvas ref={canvasRef} style={{ display: 'none' }} />

        {errorMessage && (
          <div className="alert alert-danger" style={{ marginTop: '0.85rem' }}>
            <Info size={17} style={{ flexShrink: 0 }} />
            <span>{errorMessage}</span>
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.9rem' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setErrorMessage('');
              setCameraState('initializing');
              setStatusMessage('Requesting camera permission...');
              startCamera();
            }}
            disabled={validating}
          >
            <RefreshCw size={14} /> Retry Camera
          </button>

          <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
            <ImageUp size={14} /> Scan QR Image
            <input type="file" accept="image/*" onChange={handleImageFileScan} style={{ display: 'none' }} />
          </label>
        </div>

        <div style={{ borderTop: '1px solid var(--border)', marginTop: '1rem', paddingTop: '0.9rem' }}>
          <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '0.45rem' }}>
            Manual Table Fallback
          </label>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <select
              className="select"
              style={{ flex: '1 1 200px' }}
              value={manualTable}
              onChange={(e) => setManualTable(e.target.value)}
              aria-label="Manual table fallback selector"
            >
              <option value="">Choose dining table...</option>
              {tables.map((t) => (
                <option key={t._id} value={t.tableNumber}>
                  Table #{t.tableNumber} · {t.location} ({t.capacity} seats)
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!manualTable || validating}
              onClick={handleManualConnect}
            >
              {validating ? 'Connecting...' : 'Connect Table'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
