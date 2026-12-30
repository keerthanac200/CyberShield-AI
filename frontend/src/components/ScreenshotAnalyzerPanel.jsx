import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  ClipboardCopy,
  FileImage,
  ImageUp,
  Lock,
  RotateCcw,
  ScanText,
} from 'lucide-react';
import {
  analyzeScreenshot,
  validateScreenshotFile,
} from '../services/cybershieldApi.js';
import StatePanel from './StatePanel.jsx';
import BrandedLoader from './BrandedLoader.jsx';
import AnalysisResultCard from './AnalysisResultCard.jsx';

function formatBytes(bytes) {
  if (typeof bytes !== 'number' || Number.isNaN(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ScreenshotAnalyzerPanel({
  onSwitchToMessageAnalyzer,
  onAnalysisComplete = null,
}) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [validationMessage, setValidationMessage] = useState(null);
  const [result, setResult] = useState(null);
  const [copiedText, setCopiedText] = useState(false);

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
    setError(null);
    setCopiedText(false);
    const validationErr = validateScreenshotFile(file);
    if (validationErr) {
      setSelectedFile(null);
      setValidationMessage(validationErr);
      return;
    }
    setSelectedFile(file);
    setValidationMessage(null);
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
    setValidationMessage(null);
    setResult(null);
    setCopiedText(false);
    setIsLoading(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      if (openPicker) {
        fileInputRef.current.click();
      }
    }
  }

  async function handleCopyExtracted() {
    if (!result?.extracted_text) return;
    try {
      await navigator.clipboard.writeText(result.extracted_text);
      setCopiedText(true);
      window.setTimeout(() => setCopiedText(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  }

  async function handleAnalyze() {
    if (!selectedFile) {
      setValidationMessage('Please select a JPG or PNG screenshot first.');
      return;
    }

    const validationErr = validateScreenshotFile(selectedFile);
    if (validationErr) {
      setValidationMessage(validationErr);
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);
    setValidationMessage(null);
    setResult(null);
    setCopiedText(false);

    try {
      const response = await analyzeScreenshot(selectedFile, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setResult(response);
      if (typeof onAnalysisComplete === 'function') {
        onAnalysisComplete(response);
      }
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
      <input
        ref={fileInputRef}
        id="screenshot-file-input"
        type="file"
        accept=".jpg,.jpeg,.png,image/jpeg,image/png"
        onChange={handleFileChange}
        className="sr-only"
      />

      {/* Upload & preview surface */}
      <div className="cs-card space-y-4 p-5">
        <div
          onDragOver={(event) => {
            event.preventDefault();
            if (!isDragging) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-9 text-center transition-colors ${
            isDragging
              ? 'border-[#2E5E96] bg-[#EDF4FB]'
              : validationMessage
                ? 'border-[#E6C2C2] bg-[#FAEDED]/60'
                : 'border-[#CBD3DE] bg-[#F8F9FB] hover:border-[#6B97C7] hover:bg-[#F3F5F8]'
          }`}
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#D2E2F2] bg-white text-[#2E5E96]">
            <ImageUp className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </div>

          <p className="mt-3 text-[14px] font-semibold text-[#1E2430]">
            {isDragging ? 'Drop screenshot here' : 'Drop a suspicious screenshot to scan'}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            Accepts <span className="font-mono text-[#334155]">.jpg</span>,{' '}
            <span className="font-mono text-[#334155]">.jpeg</span>, and{' '}
            <span className="font-mono text-[#334155]">.png</span> images up to 5 MB
          </p>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoading}
            className="cs-btn-secondary mt-4 h-9 px-4 text-xs"
          >
            <FileImage className="h-3.5 w-3.5 text-[#2E5E96]" aria-hidden="true" />
            <span>{selectedFile ? 'Choose a different image' : 'Browse files'}</span>
          </button>
        </div>

        {/* Inline file validation feedback */}
        {validationMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-[#E6C2C2] bg-[#FAEDED] px-3.5 py-2.5 text-xs text-[#872B2B]"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{validationMessage}</span>
          </div>
        )}

        {/* Selected file preview bar */}
        {selectedFile && (
          <div className="flex flex-col gap-4 rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-3.5 sm:flex-row sm:items-center">
            {previewUrl && (
              <img
                src={previewUrl}
                alt={`Preview of ${selectedFile.name}`}
                className="h-20 w-20 shrink-0 rounded-lg border border-[#E5E9F0] bg-white object-cover"
              />
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <p className="truncate text-[13px] font-semibold text-[#1E2430]">
                {selectedFile.name}
              </p>
              <p className="font-mono text-[11px] text-[#64748B]">
                {selectedFile.type || 'image'} &middot; {formatBytes(selectedFile.size)}
              </p>
              <p className="text-[11px] font-medium text-[#246348]">
                File validated &mdash; ready for OCR &amp; analysis
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAnalyze}
                disabled={isLoading}
                className="cs-btn-primary h-9 px-4 text-[13px]"
              >
                <ScanText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isLoading ? 'Processing...' : 'Scan Screenshot'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleReset()}
                disabled={isLoading}
                className="cs-btn-secondary h-9 px-3.5 text-[13px]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Remove</span>
              </button>
            </div>
          </div>
        )}

        <div className="flex items-start gap-2 rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] px-3.5 py-2.5 text-[11.5px] leading-relaxed text-[#475569]">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#64748B]" aria-hidden="true" />
          <span>
            Privacy notice: Crop or blur passwords, OTPs, PINs, CVVs, or full card numbers
            before uploading any screenshot. Selected screenshots are processed in memory. OCR
            text is returned to you and redacted before AI analysis or report storage. Uploaded
            filenames are replaced with anonymous filenames.{' '}
            <Link
              to="/privacy"
              className="whitespace-nowrap font-medium text-[#2E5E96] underline decoration-[#2E5E96]/40 underline-offset-2 transition-colors hover:text-[#244D7D] focus:outline-none focus-visible:rounded focus-visible:ring-2 focus-visible:ring-[#2E5E96]/30"
            >
              How your data is handled
            </Link>
          </span>
        </div>
      </div>

      {/* OCR + AI processing state */}
      {isLoading && (
        <BrandedLoader
          variant="panel"
          label="Extracting text and analyzing threats..."
          description="Running RapidOCR text extraction followed by scam risk analysis. The first OCR request can take up to a minute while models initialize."
          className="min-h-[260px]"
        />
      )}

      {/* Request error state */}
      {!isLoading && error && (
        <StatePanel
          variant="error"
          title="Screenshot analysis failed"
          description={error}
          actionLabel={selectedFile ? 'Retry scan' : 'Select a screenshot'}
          onAction={selectedFile ? handleAnalyze : () => fileInputRef.current?.click()}
        />
      )}

      {/* OCR output + Analysis result */}
      {!isLoading && !error && result && (
        <div className="space-y-5">
          <div className="cs-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E9F0] bg-[#F3F5F8] px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[#1E2430]">
                  Extracted OCR Text
                </span>
                <span className="font-mono text-[11px] text-[#64748B]">
                  {result.filename} &middot; {result.content_type} &middot;{' '}
                  {formatBytes(result.file_size_bytes)}
                </span>
              </div>

              {result.extracted_text && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyExtracted}
                    aria-describedby="clipboard-privacy-note"
                    className="cs-btn-secondary h-7.5 px-2.5 text-[11px]"
                  >
                    {copiedText ? (
                      <>
                        <Check className="h-3 w-3 text-[#246348]" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="h-3 w-3" aria-hidden="true" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                  {onSwitchToMessageAnalyzer && (
                    <button
                      type="button"
                      onClick={() => onSwitchToMessageAnalyzer(result.extracted_text || '')}
                      className="cs-btn-secondary h-7.5 px-2.5 text-[11px]"
                    >
                      Send to Message Analyzer
                    </button>
                  )}
                </div>
              )}
            </div>

            {result.extracted_text && (
              <div
                id="clipboard-privacy-note"
                role="note"
                className="flex items-start gap-2 border-b border-[#E5E9F0] bg-[#F8F9FB] px-4 py-2 text-[11.5px] leading-relaxed text-[#475569]"
              >
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#64748B]" aria-hidden="true" />
                <span>
                  Copied text may remain in your clipboard. Clear your clipboard if it contains
                  sensitive information.
                </span>
              </div>
            )}

            <div className="p-4">
              {result.extracted_text ? (
                <pre className="max-h-52 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] p-3.5 font-mono text-xs leading-relaxed text-[#1E2430]">
                  {result.extracted_text}
                </pre>
              ) : (
                <p className="rounded-lg border border-[#EBD9AE] bg-[#FDF8EC] p-3 text-xs text-[#715312]">
                  No readable text was extracted from this image. Automated scam scoring was
                  skipped &mdash; do not treat this screenshot as safe.
                </p>
              )}
            </div>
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
