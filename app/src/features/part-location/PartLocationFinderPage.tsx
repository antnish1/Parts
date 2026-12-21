import './part-location-premium.css';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, MapPin, PackageCheck, Plus, RefreshCw, Search, Warehouse, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/useAuth';
import { Button } from '../../components/ui/Button';
import { PageCard } from '../../components/ui/PageCard';
import { findPartLocationResult, type PartLocation, type PartLocationInventory } from '../../services/partLocation.service';
import { lookupTestPartByNo, suggestTestParts, type TestPart } from '../../services/testPart.service';

const RECENT_KEY = 'pc-part-location-recent';
const WRITE_ROLES = new Set(['manager', 'director', 'admin', 'developer']);

type DetectedCode = { rawValue: string };
type CodeDetector = { detect: (source: HTMLVideoElement) => Promise<DetectedCode[]> };
type CodeDetectorConstructor = new (options?: { formats?: string[] }) => CodeDetector;

function codeDetectorConstructor(): CodeDetectorConstructor | undefined {
  return (window as Window & { BarcodeDetector?: CodeDetectorConstructor }).BarcodeDetector;
}

function validScannedPartNumber(value: string): string | null {
  const normalized = normalizePartNo(value);
  // Reject URL payloads, free text and unexpectedly long or unsafe values.
  return normalized.length >= 3 && normalized.length <= 60 && /^[A-Z0-9][A-Z0-9/._-]*$/.test(normalized)
    ? normalized : null;
}

function normalizePartNo(value: string) {
  return value.trim().replace(/\s+/g, '').toUpperCase();
}

function loadRecentSearches() {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string').slice(0, 5) : [];
  } catch {
    return [];
  }
}

function rememberPart(partNo: string) {
  const next = [partNo, ...loadRecentSearches().filter((item) => item !== partNo)].slice(0, 5);
  localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  return next;
}

export function PartLocationFinderPage() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const [partNo, setPartNo] = useState('');
  const [searchedPartNo, setSearchedPartNo] = useState('');
  const [part, setPart] = useState<TestPart | null>(null);
  const [locations, setLocations] = useState<PartLocation[]>([]);
  const [inventory, setInventory] = useState<PartLocationInventory | null>(null);
  const [recent, setRecent] = useState<string[]>(() => loadRecentSearches());
  const [isSearching, setIsSearching] = useState(false);
  const [lookupWarning, setLookupWarning] = useState('');
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState<TestPart[]>([]);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [hasSuggested, setHasSuggested] = useState(false);

  const canManage = useMemo(() => WRITE_ROLES.has(profile?.role ?? ''), [profile?.role]);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerError, setScannerError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const scanLockedRef = useRef(false);
  const searchSequenceRef = useRef(0);

  function stopCamera() {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  useEffect(() => {
    if (!scannerOpen) return;
    let cancelled = false;
    const Detector = codeDetectorConstructor();
    if (!Detector || !navigator.mediaDevices?.getUserMedia) {
      setScannerError('Camera scanning is not supported in this browser. Use a Chrome-based mobile browser or a USB/Bluetooth scanner.');
      return;
    }

    async function beginScan() {
      try {
        const detector = new Detector!();
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (cancelled) { stream.getTracks().forEach((track) => track.stop()); return; }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) { stopCamera(); return; }
        video.srcObject = stream;
        await video.play();
        if (cancelled) return;
        const scan = async () => {
          if (cancelled || scanLockedRef.current) return;
          try {
            const codes = await detector.detect(video);
            const value = codes.map((code) => validScannedPartNumber(code.rawValue)).find((code) => code != null);
            if (value && !cancelled) {
              scanLockedRef.current = true;
              stopCamera();
              setScannerOpen(false);
              setShowSuggestions(false);
              void searchForPart(value);
              return;
            }
          } catch {
            // One missed/unsupported frame should not stop the scanner.
          }
          if (!cancelled) frameRef.current = requestAnimationFrame(scan);
        };
        frameRef.current = requestAnimationFrame(scan);
      } catch (cause) {
        if (cancelled) return;
        setScannerError(cause instanceof Error && cause.name === 'NotAllowedError'
          ? 'Camera permission denied. Allow camera access in your browser settings or enter the part number manually.'
          : 'Could not start the camera. Check camera availability and browser permissions.');
        stopCamera();
      }
    }
    void beginScan();
    return () => { cancelled = true; stopCamera(); };
  // searchForPart uses current React setters and service functions; scanning begins only when opened.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scannerOpen]);

  useEffect(() => () => stopCamera(), []);


  useEffect(() => {
    const query = normalizePartNo(partNo);
    if (query.length < 2 || query === searchedPartNo) {
      setSuggestions([]);
      setIsSuggesting(false);
      setHasSuggested(false);
      return;
    }

    let cancelled = false;
    setIsSuggesting(true);
    setHasSuggested(false);
    const timer = window.setTimeout(() => {
      void suggestTestParts(query)
        .then((items) => {
          if (cancelled) return;
          setSuggestions(items);
          setHasSuggested(true);
          setShowSuggestions(true);
        })
        .catch(() => {
          if (!cancelled) {
            setSuggestions([]);
            setHasSuggested(true);
          }
        })
        .finally(() => {
          if (!cancelled) setIsSuggesting(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [partNo, searchedPartNo]);

  async function searchForPart(rawPartNo: string) {
    const normalized = normalizePartNo(rawPartNo);
    if (!normalized) {
      setError('Enter a part number to search.');
      return;
    }

    const sequence = ++searchSequenceRef.current;
    setPartNo(normalized);
    setShowSuggestions(false);
    setSearchedPartNo(normalized);
    setIsSearching(true);
    setError('');
    setLookupWarning('');
    setPart(null);
    setLocations([]);
    setInventory(null);

    const [locationResult, partResult] = await Promise.allSettled([
      findPartLocationResult(normalized),
      lookupTestPartByNo(normalized),
    ]);

    if (sequence !== searchSequenceRef.current) return;

    if (locationResult.status === 'fulfilled') {
      setLocations(locationResult.value.locations);
      setInventory(locationResult.value.inventory);
    } else {
      setError(locationResult.reason instanceof Error ? locationResult.reason.message : 'Location lookup failed.');
    }

    if (partResult.status === 'fulfilled') {
      setPart(partResult.value);
    } else {
      setLookupWarning('Part details are temporarily unavailable. Location results are shown independently.');
    }

    setRecent(rememberPart(normalized));
    setIsSearching(false);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void searchForPart(partNo);
  }

  const inventoryDate = inventory?.reportDate ? inventory.reportDate.split('-').reverse().join('/') : 'Not uploaded';

  return (
    <PageCard eyebrow="Inventory" title="Part Location Finder" description="Find the physical storage location of a part.">
      <div className="pc-locator-premium pc-locator-unified w-full space-y-3"><div className="pc-locator-unified-header pc-contrast-dark flex items-center justify-between rounded-xl bg-gradient-to-r from-[#082b57] via-[#0b4c96] to-[#1479cb] px-4 py-3 text-white"><div className="flex items-center gap-3"><Warehouse className="h-6 w-6" /><div><h2 className="text-sm font-black text-white">Part Location Finder</h2><p className="text-[11px] text-blue-100">Find parts and check Jabalpur stock availability</p></div></div><span className="pc-contrast-light rounded-full bg-white px-3 py-1 text-[10px] font-bold text-[#0b3765]">INVENTORY</span></div>
        <form onSubmit={handleSubmit} className="pc-locator-search grid gap-3 rounded-xl border border-[#d9e2ec] bg-white p-3 shadow-sm md:grid-cols-[180px_minmax(0,1fr)]">
          <div className="pc-locator-intro row-span-2 flex min-h-[110px] flex-col items-center justify-center gap-2 rounded-xl border border-[#dbe8f5] bg-[#eff7ff] p-3 text-center"><span className="rounded-xl bg-[#dbeafe] p-3 text-[#0b3765]"><Warehouse className="h-5 w-5" /></span><div><p className="text-sm font-black text-[#0b2a52]">Find a Part</p><p className="text-xs text-[#64748b]">Search Jabalpur stock and storage locations</p></div></div>
          <label htmlFor="part-location-search" className="mb-1 block text-[11px] font-black uppercase tracking-[0.08em] text-[#475569]">Part Number</label>
          <div className="pc-locator-input-row flex flex-wrap gap-2 sm:flex-nowrap">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748b]" />
              <input
                id="part-location-search"
                value={partNo}
                onChange={(event) => {
                  setPartNo(event.target.value);
                  setShowSuggestions(true);
                }}
                onFocus={() => {
                  if (suggestions.length > 0) setShowSuggestions(true);
                }}
                onBlur={() => window.setTimeout(() => setShowSuggestions(false), 120)}
                placeholder="Enter part number"
                autoCapitalize="characters"
                autoComplete="off"
                aria-autocomplete="list"
                aria-expanded={showSuggestions && (isSuggesting || hasSuggested)}
                aria-controls="part-location-suggestions"
                enterKeyHint="search"
                className="pc-locator-input h-10 w-full rounded-xl border border-[#cbd5e1] bg-white pl-9 pr-9 text-sm font-bold text-[#0f172a] outline-none transition focus:border-[#0f4c81] focus:ring-2 focus:ring-[#0f4c81]/10"
              />
              {partNo ? <button type="button" onClick={() => { setPartNo(''); setSuggestions([]); setHasSuggested(false); setShowSuggestions(false); }} aria-label="Clear part number" className="absolute right-2 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-[#64748b] hover:bg-[#f1f5f9]"><X className="h-4 w-4" /></button> : null}

              {showSuggestions && (isSuggesting || hasSuggested) ? (
                <div id="part-location-suggestions" role="listbox" className="absolute left-0 right-0 top-[48px] z-30 max-h-72 overflow-y-auto rounded-xl border border-[#d9e2ec] bg-white p-1.5 shadow-xl">
                  {isSuggesting && suggestions.length === 0 ? (
                    <div className="px-3 py-2 text-xs font-semibold text-[#64748b]">Finding matching parts…</div>
                  ) : null}
                  {!isSuggesting && hasSuggested && suggestions.length === 0 ? (
                    <div className="px-3 py-2 text-xs font-semibold text-[#64748b]">No matching parts found.</div>
                  ) : null}
                  {suggestions.map((item) => (
                    <button
                      key={item.part_no}
                      type="button"
                      role="option"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setPartNo(item.part_no);
                        setSuggestions([]);
                        setShowSuggestions(false);
                        void searchForPart(item.part_no);
                      }}
                      className="block w-full rounded-lg px-3 py-2 text-left hover:bg-[#eef8ff] focus:bg-[#eef8ff] focus:outline-none"
                    >
                      <span className="block text-sm font-black text-[#0f172a]">{item.part_no}</span>
                      {item.description ? <span className="mt-0.5 block truncate text-xs font-semibold text-[#64748b]">{item.description}</span> : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <button type="button" disabled={isSearching} onClick={() => { scanLockedRef.current = false; setScannerError(''); setScannerOpen(true); }} aria-label="Scan part barcode or QR code" title="Scan part barcode or QR code" className="pc-locator-scan inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#cbd5e1] bg-[#f8fbff] text-[#0f4c81] hover:bg-[#eef8ff] disabled:opacity-50"><Camera className="h-5 w-5" /></button>
            <Button type="submit" disabled={isSearching} className="pc-locator-submit h-10 w-full shrink-0 rounded-xl px-4 sm:w-auto">{isSearching ? 'Searching…' : 'Search'}</Button>
          </div>

          {!searchedPartNo && recent.length > 0 ? (
            <div className="mt-3">
              <p className="mb-1.5 text-[10px] font-black uppercase tracking-[0.12em] text-[#94a3b8]">Recent</p>
              <div className="flex flex-wrap gap-1.5">
                {recent.map((item) => <button key={item} type="button" onClick={() => void searchForPart(item)} className="rounded-lg border border-[#dbe4ee] bg-[#f8fafc] px-2.5 py-1.5 text-xs font-extrabold text-[#334155] hover:border-[#82C8E5] hover:bg-[#eef8ff]">{item}</button>)}
              </div>
            </div>
          ) : null}
        </form>

        {scannerOpen ? (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#07182d]/80 p-3" role="dialog" aria-modal="true" aria-label="Scan part number">
            <div className="w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#dbe4ee] px-4 py-3">
                <div><p className="font-bold text-[#0f172a]">Scan Part Number</p><p className="text-xs text-[#64748b]">Align a barcode or QR code inside the camera view.</p></div>
                <button type="button" onClick={() => setScannerOpen(false)} aria-label="Close scanner" className="rounded-lg p-2 text-[#475569] hover:bg-[#f1f5f9]"><X className="h-5 w-5" /></button>
              </div>
              <div className="relative bg-[#07182d]">
                <video ref={videoRef} autoPlay playsInline muted className="max-h-[65vh] w-full object-contain" />
                <div aria-hidden="true" className="pointer-events-none absolute inset-[18%] rounded-xl border-2 border-[#83c9e6]" />
              </div>
              {scannerError ? <p role="alert" className="px-4 py-3 text-sm text-[#b91c1c]">{scannerError}</p> : <p className="px-4 py-3 text-center text-xs text-[#475569]">Successful scans automatically search the part location.</p>}
            </div>
          </div>
        ) : null}

        {error ? <div className="rounded-xl border border-[#fecaca] bg-[#fff7f7] px-3 py-2.5 text-sm font-semibold text-[#b91c1c]">{error}</div> : null}
        {lookupWarning ? <div className="rounded-xl border border-[#fde68a] bg-[#fffbeb] px-3 py-2.5 text-xs font-semibold text-[#92400e]">{lookupWarning}</div> : null}

        {searchedPartNo && !isSearching ? (
          <section aria-label="Part lookup result" className="pc-locator-results overflow-hidden rounded-xl border border-[#d9e2ec] bg-white shadow-sm">
            <div className="pc-locator-part-head flex flex-wrap items-start justify-between gap-3 border-b border-[#e2e8f0] p-3 sm:p-4">
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[#64748b]">Verified lookup</p>
                <h2 className="break-all text-lg font-black text-[#0b2a52]">{searchedPartNo}</h2>
                <p className="mt-1 text-sm text-[#475569]">{part?.description || 'Description unavailable'}</p>
                {part?.dnp != null ? <p className="mt-1 text-xs font-bold text-[#0f4c81]">DNP ₹{part.dnp.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p> : null}
              </div>
              <div className="flex shrink-0 gap-2">
                <button type="button" onClick={() => void searchForPart(searchedPartNo)} aria-label="Refresh Jabalpur stock and locations" className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#cbd5e1] bg-white px-3 text-xs font-bold text-[#0b2a52] hover:bg-[#f1f7fd]"><RefreshCw className="h-4 w-4" /><span className="hidden sm:inline">Refresh</span></button>
                {canManage ? <Button type="button" variant="secondary" className="rounded-lg px-3 py-2 text-xs" onClick={() => navigate(`/parts/location-finder/manage?partNo=${encodeURIComponent(searchedPartNo)}`)}><Plus className="h-4 w-4" />Add</Button> : null}
              </div>
            </div>
            <div className="pc-locator-metrics grid grid-cols-2 gap-2 p-3 sm:gap-3 sm:p-4">
              <div className="min-w-0 rounded-xl border border-[#dce6f1] bg-[#f0f6fd] p-3">
                <p className="text-[10px] font-black uppercase tracking-wide text-[#58708d]">Jabalpur Available Qty</p>
                <p className="pc-locator-qty mt-1 text-2xl font-black tabular-nums text-[#0b2a52]">{inventory?.available && inventory.quantity != null ? inventory.quantity.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '—'}</p>
                <p className="mt-1 text-[10px] font-semibold text-[#64748b]">{inventory?.available ? `DBMS inventory · ${inventoryDate}` : inventory?.warning || 'Not in latest Jabalpur report'}</p>
              </div>
              <div className="min-w-0 rounded-xl border border-[#dce6f1] bg-[#f8fbff] p-3">
                <p className="text-[10px] font-black uppercase tracking-wide text-[#58708d]">Mapped Locations</p>
                <p className="pc-locator-location-count mt-1 text-2xl font-black tabular-nums text-[#0b2a52]">{locations.length}</p>
                <p className="mt-1 text-[10px] font-semibold text-[#64748b]">Active location master</p>
              </div>
            </div>
            {inventory?.warning ? <p role="status" className="mx-3 mb-2 rounded-lg bg-[#fffbeb] px-3 py-2 text-xs font-semibold text-[#92400e]">{inventory.warning}</p> : null}
            <div className="pc-locator-storage px-3 pb-3 sm:px-4 sm:pb-4">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-black uppercase tracking-wide text-[#334155]">Storage Locations</p>
                <span className="text-xs font-semibold text-[#64748b]">{locations.length} found</span>
              </div>
              {locations.length ? (
                <div className="pc-locator-location-list grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {locations.map((item, index) => (
                    <div key={item.id} className="pc-locator-location flex min-h-[64px] items-center gap-3 rounded-xl border border-[#dbe4ee] bg-white p-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#eaf3fc] text-[#0f4c81]"><MapPin className="h-4 w-4" /></span>
                      <div className="min-w-0 flex-1"><p className="break-words text-sm font-black text-[#0f172a]">{item.location}</p><p className="mt-0.5 text-[10px] font-semibold text-[#64748b]">Location {index + 1}</p></div>
                      <PackageCheck className="h-4 w-4 shrink-0 text-[#17835f]" aria-hidden="true" />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[#cbd5e1] bg-[#f8fafc] p-5 text-center"><MapPin className="mx-auto h-6 w-6 text-[#94a3b8]" /><p className="mt-2 text-sm font-bold text-[#334155]">No location mapped</p><p className="mt-1 text-xs text-[#64748b]">This part does not have an active storage location yet.</p>{canManage ? <Button type="button" className="mt-3 rounded-lg px-3 py-2 text-xs" onClick={() => navigate(`/parts/location-finder/manage?partNo=${encodeURIComponent(searchedPartNo)}`)}><Plus className="h-4 w-4" />Add Location</Button> : null}</div>
              )}
              <p className="mt-3 text-[10px] text-[#64748b]">Jabalpur quantity is the total DBMS stock, not a rack-wise physical count. Other branches are excluded.</p>
            </div>
          </section>
        ) : null}
      </div>
    </PageCard>
  );
}
