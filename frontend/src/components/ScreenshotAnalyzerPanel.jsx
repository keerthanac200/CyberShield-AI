import { useEffect, useRef, useState } from 'react';
import { FileImage, ImageUp, Lock, RotateCcw, ScanText } from 'lucide-react';
import {
  analyzeScreenshot,
  validateScreenshotFile,
} from '../services/cybershieldApi.js';
import StatePanel from './StatePanel.jsx';
import AnalysisResultCard from './AnalysisResultCard.jsx';

function formatBytes(bytes) {
  if (typeof bytes !== 'number' || Number.isNaN(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ScreenshotAnalyzerPanel({ onSwitchToMessageAnalyzer }) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const fileInputRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl('');
      return undefined;
    }

    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  function applyFile(file) {
    setResult(null);
    const validationErr = validateScreenshotFile(file);
    if (validationErr) {
      setSelectedFile(null);
      setError(validationErr);
      return;
    }
    setSelectedFile(file);
    setError(null);
  }

  function handleFileChange(event) {
    const file = event.target.files?.[0];
    if (file) {
      applyFile(file);
    }
  }

  function handleDrop(event) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      applyFile(file);
    }
  }

  function handleReset({ openPicker = false } = {}) {
    if (abortRef.current) abortRef.current.abort();
    setSelectedFile(null);
    setError(null);
    setResult(null);
    setIsLoading(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      if (openPicker) {
        fileInputRef.current.click();
      }
    }
  }

  async function handleAnalyze() {
    if (!selectedFile) {
      setError('Please select a JPG or PNG screenshot first.');
      return;
    }

    const validationErr = validateScreenshotFile(selectedFile);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);
    setResult(null);

    try {
      const response = await analyzeScreenshot(selectedFile, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setResult(response);
    } catch (err) {
      if (controller.signal.aborted || err?.code === 'aborted') return;
      setError(err?.message || 'Unable to analyze this screenshot right now.');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Hidden native input */}
      <input
        ref={fileInputRef}
        id="screenshot-file-input"
        type="file"
        accept=".jpg,.jpeg,.png,image/jpeg,image/png"
        onChange={handleFileChange}
        className="sr-only"
      />

      {/* Upload dropzone */}
      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!isDragging) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
          isDragging
            ? 'border-cyan-400 bg-cyan-500/10'
            : 'border-navy-600 bg-navy-950/60 hover:border-cyan-500/50'
        }`}
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-500/12 text-cyan-400 ring-1 ring-cyan-500/25">
          <ImageUp className="h-6 w-6" aria-hidden="true" />
        </div>

        <p className="mt-3 text-sm font-semibold text-white">
          Upload a suspicious screenshot
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Drag and drop or browse &bull; Supports <span className="font-mono">.jpg</span>,{' '}
          <span className="font-mono">.jpeg</span>, <span className="font-mono">.png</span>{' '}
          (max 5 MB)
        </p>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isLoading}
          className="mt-4 inline-flex items-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-4 py-2 text-xs font-semibold text-cyan-100 transition-colors hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <FileImage className="h-4 w-4" aria-hidden="true" />
          <span>{selectedFile ? 'Choose a different image' : 'Select screenshot'}</span>
        </button>
      </div>

      {/* Selected file preview & actions */}
      {selectedFile && (
        <div className="flex flex-col gap-4 rounded-xl border border-navy-700/80 bg-navy-950/70 p-4 sm:flex-row sm:items-center">
          {previewUrl && (
            <img
              src={previewUrl}
              alt={`Preview of ${selectedFile.name}`}
              className="h-24 w-24 shrink-0 rounded-lg border border-navy-700 object-cover bg-navy-900"
            />
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <p className="truncate text-sm font-medium text-white">
              {selectedFile.name}
            </p>
            <p className="font-mono text-xs text-slate-400">
              {selectedFile.type || 'image'} &bull; {formatBytes(selectedFile.size)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={isLoading}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-cyan-500/20 transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <ScanText className="h-4 w-4" aria-hidden="true" />
              <span>{isLoading ? 'Scanning...' : 'Scan Screenshot'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleReset()}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-navy-600 bg-navy-850 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:text-white disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Remove</span>
            </button>
          </div>
        </div>
      )}

      <div className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/5 px-3.5 py-2.5 text-xs leading-relaxed text-amber-200/90">
        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
        <span>
          Privacy notice: Crop or blur passwords, OTPs, PINs, CVVs, or full card
          numbers before uploading any screenshot.
        </span>
      </div>

      {isLoading && (
        <StatePanel
          variant="loading"
          title="Extracting text (OCR) and analyzing screenshot..."
          description="The first OCR request can take up to a minute while the backend initializes English OCR models."
          skeletonCount={3}
        />
      )}

      {!isLoading && error && (
        <StatePanel
          variant="error"
          title="Screenshot analysis failed"
          description={error}
          actionLabel={selectedFile ? 'Retry scan' : 'Select a screenshot'}
          onAction={selectedFile ? handleAnalyze : () => fileInputRef.current?.click()}
        />
      )}

      {!isLoading && !error && result && (
        <div className="space-y-4">
          {/* File & OCR extracted text panel */}
          <div className="space-y-2.5 rounded-xl border border-navy-700/80 bg-navy-900/75 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold uppercase tracking-wider text-slate-400">
                Extracted OCR Text
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                {result.filename} &bull; {result.content_type} &bull;{' '}
                {formatBytes(result.file_size_bytes)}
              </span>
            </div>

            {result.extracted_text ? (
              <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-navy-700/70 bg-navy-950/85 p-3 font-mono text-xs leading-relaxed text-slate-200">
                {result.extracted_text}
              </pre>
            ) : (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                No readable text was extracted from this image. Automated scam scoring
                was skipped &mdash; do not treat this screenshot as safe.
              </p>
            )}
          </div>

          <AnalysisResultCard
            result={result}
            isScreenshot
            onUploadClearer={() => handleReset({ openPicker: true })}
            onUseMessageAnalyzer={
              onSwitchToMessageAnalyzer
                ? () => onSwitchToMessageAnalyzer(result.extracted_text || '')
                : null
            }
          />
        </div>
      )}
    </div>
  );
}
