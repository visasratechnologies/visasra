'use client';

import React, { useState, useEffect, useRef } from 'react';
import '@/styles/worker.css';
import WorkerMainPortal from '@/components/worker/WorkerMainPortal';
import VisasraLaunchLoader from '@/components/worker/VisasraLaunchLoader';
import type { LiveSession, OrderItem, ProductOption, WorkerNotification, WorkerProfile } from '@/types/worker';
import { compressImageClient } from '@/lib/imageCompression';
import { chime } from '@/lib/chime';
import { getWorkerPayForDuration } from '@/lib/slotSchedule';

// =====================================================================
// CONSTANTS & HELPERS (Mirroring visasra-app/worker/worker.js)
// =====================================================================
const ACCEPT_LEAD_MS = 4 * 3600000; // 4 hours lead time

const SLOT_START: Record<string, number> = (() => {
  const m: Record<string, number> = { t1: 9, t2: 11, t3: 14, t4: 16 };
  [1, 2, 3, 5].forEach((dur) => {
    for (let h = 11, n = 1; h + dur <= 21; h += dur, n++) m['h' + dur + '-' + n] = h;
  });
  return m;
})();

const SLOT_END: Record<string, number> = (() => {
  const m: Record<string, number> = { t1: 11, t2: 13, t3: 16, t4: 18 };
  [1, 2, 3, 5].forEach((dur) => {
    for (let h = 11, n = 1; h + dur <= 21; h += dur, n++) m['h' + dur + '-' + n] = h + dur;
  });
  return m;
})();

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtH = (h: number) => (h % 12 || 12) + ':00 ' + (h < 12 ? 'AM' : 'PM');
const inr = (n: number) => '₹' + Math.round(n || 0).toLocaleString('en-IN');
const isoOf = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const todayIso = () => isoOf(new Date());

const getSessionsCacheKey = (workerId: string) => `visasra_worker_sessions_v1_${workerId}`;

function readCachedWorkerSessions(workerId: string): { sessions: LiveSession[]; nextPayoutLabel?: string } | null {
  try {
    const raw = localStorage.getItem(getSessionsCacheKey(workerId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.sessions)) return null;
    return {
      sessions: parsed.sessions as LiveSession[],
      nextPayoutLabel: typeof parsed.nextPayoutLabel === 'string' ? parsed.nextPayoutLabel : undefined,
    };
  } catch {
    return null;
  }
}

function writeCachedWorkerSessions(workerId: string, sessions: LiveSession[], nextPayoutLabel?: string) {
  try {
    localStorage.setItem(
      getSessionsCacheKey(workerId),
      JSON.stringify({ sessions, nextPayoutLabel, cachedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

const DOCS_CONFIG: Record<string, [string, string]> = {
  af: ['Aadhaar — front', 'Front side with your photo and name'],
  ab: ['Aadhaar — back', 'Back side with your address'],
  pan: ['PAN card', 'Clear photo of the whole card'],
  dl: ["Driver's license", 'Front side, clear and fully visible'],
  ph: ['Your photo', 'A clear photo of your face, no sunglasses or cap'],
};

// SVG Icons
const svg = (d: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: d }} />
);

const ICONS = {
  home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  slots: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17M9 15l2 2 4-4"/>',
  pin: '<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 14.5h2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.4-4 4.4-6 8-6s6.6 2 8 6"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  cam: '<path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
  bag: '<path d="M6 8h12l-1 12H7z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  bell: '<path d="M6 17h12l-1.5-2v-4a4.5 4.5 0 0 0-9 0v4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
};

// Shared Worker Interfaces imported from @/types/worker

// =====================================================================
// MAIN COMPONENT
// =====================================================================
export default function WorkerApp() {
  const [mounted, setMounted] = useState(false);
  const [greeting, setGreeting] = useState('Good day,');
  const [todayDateStr, setTodayDateStr] = useState('2026-10-14');

  const [screen, setScreen] = useState<
    'home' | 'slots' | 'map' | 'earn' | 'profile' | 'detail' | 'list' | 'prod' | 'add' | 'complete' | 'notes' | 'login' | 'otp' | 'forgot' | 'kycform' | 'kycwait' | 'kycrej'
  >('login');

  const [activeTab, setActiveTab] = useState<'home' | 'slots' | 'map' | 'earn' | 'profile'>('home');
  const [slotsTab, setSlotsTab] = useState<'today' | 'upcoming' | 'completed'>('today');
  const [earnTab, setEarnTab] = useState<'hist' | 'pay' | 'emerg'>('hist');

  // Selected item / job pointers
  const [selectedSlotKey, setSelectedSlotKey] = useState<string | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  // Worker & Session State - strictly real PostgreSQL data (no mock fallbacks)
  const [worker, setWorker] = useState<WorkerProfile | null>(null);
  const [sessions, setSessions] = useState<LiveSession[]>([]);
  const [initialJobsLoaded, setInitialJobsLoaded] = useState(false);
  const [isSyncingJobs, setIsSyncingJobs] = useState(false);
  const [splashVisible, setSplashVisible] = useState(false);
  const [minSplashElapsed, setMinSplashElapsed] = useState(false);
  const fetchInFlightRef = useRef<Promise<void> | null>(null);
  const [notifications, setNotifications] = useState<WorkerNotification[]>([]);
  const [nextPayoutLabel, setNextPayoutLabel] = useState('Next payout: Wednesday');
  const [toastMsg, setToastMsg] = useState('');
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [zoomImg, setZoomImg] = useState<string | null>(null);

  // Auth Modes & State: 'signin' | 'signup' | 'forgot'
  const [authTab, setAuthTab] = useState<'signin' | 'signup' | 'forgot'>('signin');
  // 1. Sign In (Mobile Number or Email)
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  // 2. Sign Up (NO Aadhaar! Name, mobile number, mail id, password, email OTP)
  const [signupName, setSignupName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPhone, setSignupPhone] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupConfirmPassword, setSignupConfirmPassword] = useState('');
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [showSignupConfirmPassword, setShowSignupConfirmPassword] = useState(false);
  const [signupStep, setSignupStep] = useState<'form' | 'otp'>('form');
  const [signupOtpDigits, setSignupOtpDigits] = useState(['', '', '', '', '', '']);
  // 3. Forgot Password for Email
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotStep, setForgotStep] = useState<'request' | 'reset'>('request');
  const [forgotOtpDigits, setForgotOtpDigits] = useState(['', '', '', '', '', '']);
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [showForgotNewPassword, setShowForgotNewPassword] = useState(false);
  const [showForgotConfirmPassword, setShowForgotConfirmPassword] = useState(false);

  const [authLoading, setAuthLoading] = useState(false);
  const [checkingKyc, setCheckingKyc] = useState(false);
  const [lastKycCheck, setLastKycCheck] = useState<Date | null>(null);
  const [activeOtpCode, setActiveOtpCode] = useState('');
  const [otpShake, setOtpShake] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);
  const lastLocationSentRef = useRef<{ lat: number; lng: number; ts: number }>({ lat: 0, lng: 0, ts: 0 });

  // 4. Post-Login Application Form (Gated Access)
  const [appFullName, setAppFullName] = useState('');
  const [appPhone, setAppPhone] = useState('');
  const [appAltPhone, setAppAltPhone] = useState('');
  const [appEmail, setAppEmail] = useState('');
  const [appCurrentAddress, setAppCurrentAddress] = useState('');
  const [appPermanentAddress, setAppPermanentAddress] = useState('');
  const [sameAsCurrent, setSameAsCurrent] = useState(false);
  const [appAadhaarNumber, setAppAadhaarNumber] = useState('');
  const [appAadhaarFront, setAppAadhaarFront] = useState('');
  const [appAadhaarBack, setAppAadhaarBack] = useState('');
  const [appPanNumber, setAppPanNumber] = useState('');
  const [appPanDoc, setAppPanDoc] = useState('');
  const [appDlNumber, setAppDlNumber] = useState('');
  const [appDlDoc, setAppDlDoc] = useState('');
  const [appSelfie, setAppSelfie] = useState('');
  const [appBankName, setAppBankName] = useState('');
  const [appBankBranch, setAppBankBranch] = useState('');
  const [appBankAccountNumber, setAppBankAccountNumber] = useState('');
  const [appBankConfirmAccountNumber, setAppBankConfirmAccountNumber] = useState('');
  const [appBankIfscCode, setAppBankIfscCode] = useState('');
  const [appPayoutUpi, setAppPayoutUpi] = useState('');
  const [appConsent, setAppConsent] = useState(false);
  const [appSubmitting, setAppSubmitting] = useState(false);
  const [sendingOptions, setSendingOptions] = useState(false);

  // Edit Bank Modal State on Profile Screen
  const [showBankModal, setShowBankModal] = useState(false);
  const [editBankName, setEditBankName] = useState('');
  const [editBankBranch, setEditBankBranch] = useState('');
  const [editBankAccountNumber, setEditBankAccountNumber] = useState('');
  const [editBankConfirmAccountNumber, setEditBankConfirmAccountNumber] = useState('');
  const [editBankIfscCode, setEditBankIfscCode] = useState('');
  const [editPayoutUpi, setEditPayoutUpi] = useState('');
  const [bankUpdating, setBankUpdating] = useState(false);

  // Store Selection & GPS Diagnostics State
  const [storePickerOpen, setStorePickerOpen] = useState(false);
  const [storeNameInput, setStoreNameInput] = useState('');
  const [storeAddressInput, setStoreAddressInput] = useState('');
  const [savingStore, setSavingStore] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsActive, setGpsActive] = useState(false);

  // Add Option Form State
  const [optionImage, setOptionImage] = useState('');
  const [optionPrice, setOptionPrice] = useState('');
  const [optionStore, setOptionStore] = useState('');
  const [optionNote, setOptionNote] = useState('');

  // Shop QR Upload State
  const [shopQrImage, setShopQrImage] = useState('');

  // Complete & Warehouse Handover State
  const [finalPackingNote, setFinalPackingNote] = useState('');
  const [warehouseOtp, setWarehouseOtp] = useState('');
  const [handoverVerified, setHandoverVerified] = useState(false);

  const showToast = (t: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastMsg(t);
    toastTimerRef.current = setTimeout(() => {
      setToastMsg('');
      toastTimerRef.current = null;
    }, 3000);
  };

  const [uploadingDoc, setUploadingDoc] = useState<string | null>(null);

  const handleWorkerFileUpload = async (file: File, docKey: string): Promise<string | null> => {
    setUploadingDoc(docKey);
    try {
      // Client-side off-screen canvas downscaling to 1280px WebP (reduces 6MB camera raw to ~140KB)
      const compressedFile = await compressImageClient(file, { maxDimension: 1280, quality: 0.82 });

      const fd = new FormData();
      fd.append('file', compressedFile);
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (data.success && data.url) {
        showToast('Photo uploaded successfully');
        return data.url;
      } else {
        showToast(data.error || 'Upload failed');
        return null;
      }
    } catch {
      showToast('Image upload failed');
      return null;
    } finally {
      setUploadingDoc(null);
    }
  };

  // Helper to populate application form fields from worker data
  const populateAppState = (w: WorkerProfile) => {
    setAppFullName(w.name || '');
    setAppPhone(w.phone || '');
    setAppEmail(w.email || '');
    setAppAltPhone(w.altPhone || '');
    setAppCurrentAddress(w.currentAddress || '');
    setAppPermanentAddress(w.permanentAddress || '');
    setAppAadhaarNumber(w.aadhaarNumber ? w.aadhaarNumber.replace(/(\d{4})(?=\d)/g, '$1 ') : '');
    setAppPanNumber(w.panNumber || '');
    setAppDlNumber(w.drivingLicenseNumber || '');
    if (w.aadhaarFront) setAppAadhaarFront(w.aadhaarFront);
    if (w.aadhaarBack) setAppAadhaarBack(w.aadhaarBack);
    if (w.panDoc) setAppPanDoc(w.panDoc);
    if (w.drivingLicenseDoc) setAppDlDoc(w.drivingLicenseDoc);
    if (w.selfie) setAppSelfie(w.selfie);
    setAppBankName(w.bankName || '');
    setAppBankBranch(w.bankBranch || '');
    setAppBankAccountNumber(w.bankAccountNumber || '');
    setAppBankConfirmAccountNumber(w.bankAccountNumber || '');
    setAppBankIfscCode(w.bankIfscCode || '');
    setAppPayoutUpi(w.payoutUpi || '');
  };

  const openBankModal = () => {
    setEditBankName(worker?.bankName || '');
    setEditBankBranch(worker?.bankBranch || '');
    setEditBankAccountNumber(worker?.bankAccountNumber || '');
    setEditBankConfirmAccountNumber(worker?.bankAccountNumber || '');
    setEditBankIfscCode(worker?.bankIfscCode || '');
    setEditPayoutUpi(worker?.payoutUpi || '');
    setShowBankModal(true);
  };

  const handleSaveBankDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAcc = editBankAccountNumber.trim();
    if (!cleanAcc || cleanAcc.replace(/\D/g, '').length < 8) {
      showToast('Please enter a valid Account Number (min 8 digits)');
      return;
    }
    if (cleanAcc !== editBankConfirmAccountNumber.trim()) {
      showToast('Account numbers do not match');
      return;
    }
    const cleanIfsc = editBankIfscCode.trim().toUpperCase();
    if (cleanIfsc.length !== 11) {
      showToast('IFSC Code must be exactly 11 characters');
      return;
    }
    setBankUpdating(true);
    try {
      const res = await fetch('/api/worker/bank', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getWorkerAuthHeaders() },
        body: JSON.stringify({
          workerId: worker?.id,
          phone: worker?.phone,
          email: worker?.email,
          bankAccountNumber: cleanAcc,
          bankIfscCode: cleanIfsc,
          bankName: editBankName.trim() || 'HDFC Bank',
          bankBranch: editBankBranch.trim() || 'Hyderabad',
          payoutUpi: editPayoutUpi.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.worker) {
        setWorker(data.worker);
        localStorage.setItem('visasra_worker_profile_v1', JSON.stringify(data.worker));
        showToast('Bank details updated successfully!');
        setShowBankModal(false);
      } else {
        showToast(data.error || 'Failed to update bank details');
      }
    } catch {
      showToast('Network error updating bank details');
    } finally {
      setBankUpdating(false);
    }
  };

  // -------------------------------------------------------------------
  // INITIALIZATION & PERSISTENCE
  // -------------------------------------------------------------------
  useEffect(() => {
    setMounted(true);
    const d = new Date();
    const h = d.getHours();
    setGreeting(h < 12 ? 'Good morning,' : h < 17 ? 'Good afternoon,' : 'Good evening,');
    setTodayDateStr(isoOf(d));

    try {
      const alreadySeenSplash = sessionStorage.getItem('visasra_worker_splash_seen') === '1';
      if (!alreadySeenSplash) {
        setSplashVisible(true);
      } else {
        setMinSplashElapsed(true);
      }
    } catch {
      setMinSplashElapsed(true);
    }

    try {
      const savedWorker = localStorage.getItem('visasra_worker_profile_v1');
      if (savedWorker) {
        const parsed: WorkerProfile = JSON.parse(savedWorker);
        setWorker(parsed);
        populateAppState(parsed);

        if (parsed?.id) {
          const cached = readCachedWorkerSessions(parsed.id);
          if (cached && cached.sessions.length > 0) {
            setSessions(cached.sessions);
            if (cached.nextPayoutLabel) setNextPayoutLabel(cached.nextPayoutLabel);
            setInitialJobsLoaded(true);
          }
        }

        // Strict Gated Access: route based on verification status
        if (parsed.kycStatus === 'pending') {
          setScreen('kycwait');
        } else if (parsed.kycStatus === 'rejected') {
          setScreen('kycrej');
        } else if (parsed.kycStatus === 'verified' || parsed.kycStatus === 'approved') {
          setScreen('home');
          setActiveTab('home');
        } else {
          setScreen('kycform');
        }
      } else {
        setScreen('login');
      }
      const savedNotes = localStorage.getItem('visasra_worker_notes_v1');
      if (savedNotes) {
        setNotifications(JSON.parse(savedNotes));
      }
    } catch (e) {
      console.error('Error loading worker state', e);
      setScreen('login');
    }
  }, []);

  // Play Visasra Charminar launch screen strictly ONCE per browser session while initial DB load runs
  useEffect(() => {
    if (!splashVisible) return;
    const t = setTimeout(() => setMinSplashElapsed(true), 2500);
    return () => clearTimeout(t);
  }, [splashVisible]);

  const dismissSessionSplash = () => {
    try {
      sessionStorage.setItem('visasra_worker_splash_seen', '1');
    } catch {}
    setSplashVisible(false);
  };

  useEffect(() => {
    if (!splashVisible || !minSplashElapsed) return;
    const portalReady = !worker || !['verified', 'approved'].includes(worker.kycStatus) || initialJobsLoaded;
    if (portalReady) {
      dismissSessionSplash();
    }
  }, [splashVisible, minSplashElapsed, worker, initialJobsLoaded]);

  // Sync to localStorage
  useEffect(() => {
    if (worker) {
      localStorage.setItem('visasra_worker_profile_v1', JSON.stringify(worker));
      localStorage.setItem('visasra_worker_session_v1', worker.phone);
    }
  }, [worker]);

  useEffect(() => {
    if (notifications.length) {
      localStorage.setItem('visasra_worker_notes_v1', JSON.stringify(notifications.slice(0, 50)));
    }
  }, [notifications]);

  // Resend OTP countdown
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setInterval(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [resendCooldown]);

  // -------------------------------------------------------------------
  // BACKEND API SYNC
  // -------------------------------------------------------------------
  const getWorkerToken = () => {
    try {
      return typeof window !== 'undefined' ? localStorage.getItem('visasra_worker_token') : null;
    } catch {
      return null;
    }
  };

  const getWorkerAuthHeaders = (): Record<string, string> => {
    const t = getWorkerToken();
    return t ? { Authorization: `Bearer ${t}` } : {};
  };

  const fetchJobs = async (explicitWorkerId?: string) => {
    if (fetchInFlightRef.current) {
      return fetchInFlightRef.current;
    }

    const targetId = typeof explicitWorkerId === 'string' ? explicitWorkerId : worker?.id;
    const run = (async () => {
      setIsSyncingJobs(true);
      try {
        const q = targetId ? `?workerId=${targetId}` : '';
        const res = await fetch(`/api/worker/jobs${q}`, {
          headers: getWorkerAuthHeaders(),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data.sessions)) {
          setSessions(data.sessions);
          if (targetId) {
            writeCachedWorkerSessions(targetId, data.sessions, data.nextPayoutLabel);
          }
        }
        if (data.worker) {
          setWorker(data.worker);
          try {
            localStorage.setItem('visasra_worker_profile_v1', JSON.stringify(data.worker));
          } catch {}
          // Sync verification screen cleanly if admin updated kycStatus / kycReason
          setScreen(prev => {
            if (['login', 'otp', 'forgot'].includes(prev)) return prev;
            if (data.worker.kycStatus === 'rejected') return 'kycrej';
            if (data.worker.kycStatus === 'pending' && prev !== 'kycform') return 'kycwait';
            if ((data.worker.kycStatus === 'verified' || data.worker.kycStatus === 'approved') && ['kycwait', 'kycrej', 'kycform'].includes(prev)) {
              setActiveTab('home');
              return 'home';
            }
            return prev;
          });
        }
        if (data.nextPayoutLabel) {
          setNextPayoutLabel(data.nextPayoutLabel);
        }
      } catch (err) {
        console.error('Fetch worker jobs failed:', err);
      } finally {
        setInitialJobsLoaded(true);
        setIsSyncingJobs(false);
        fetchInFlightRef.current = null;
      }
    })();

    fetchInFlightRef.current = run;
    return run;
  };

  useEffect(() => {
    if (!worker?.id) return;
    fetchJobs();
    // Faster background polling (15s) when visible for prompt job/notification delivery; SSE pushes even faster
    const iv = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      fetchJobs();
    }, 15000);
    return () => clearInterval(iv);
  }, [worker?.id]);

  // Active session for live shopping SSE connection (kills 30s in-store lag)
  const activeLiveSlotKey = sessions.find(
    (s) => s.workerId === worker?.id && (s.status === 'live' || ['heading_to_store', 'shopping'].includes(s.stage))
  )?.slotKey;

  useEffect(() => {
    if (!activeLiveSlotKey || !worker?.id) return;

    let es: EventSource | null = null;
    try {
      es = new EventSource(`/api/live/${encodeURIComponent(activeLiveSlotKey)}/events`);
      es.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          if (parsed.type === 'option_decision') {
            fetchJobs();
            chime.playSuccessChime();
            const isApproved = parsed.payload?.decision === 'approved';
            showToast(isApproved ? 'Customer approved an option!' : 'Customer rejected an option');
          } else if (parsed.type === 'qr_cleared') {
            fetchJobs();
            chime.playPaymentClearedChime();
            showToast('Store merchant payment cleared by Admin!');
          } else if (['stage_changed', 'session_refresh'].includes(parsed.type)) {
            fetchJobs();
          }
        } catch {
          // ignore heartbeat
        }
      };
      es.onerror = () => {
        // Close on serverless environments to avoid reconnect storms and socket exhaustion
        if (es) {
          try { es.close(); } catch { }
          es = null;
        }
      };
    } catch {
      // EventSource fallback
    }

    // Serverless safety sync (5s when visible during active live shopping or awaiting Admin store payment)
    const livePoll = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      fetchJobs();
    }, 5000);

    return () => {
      clearInterval(livePoll);
      if (es) {
        try { es.close(); } catch { }
        es = null;
      }
    };
  }, [activeLiveSlotKey, worker?.id]);

  // Execute Backend Action (Optimistic & fast without redundant blocking full re-fetch)
  const execAction = async (payload: Record<string, unknown>): Promise<Record<string, unknown> | null> => {
    try {
      const res = await fetch('/api/worker/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getWorkerAuthHeaders() },
        body: JSON.stringify({ ...payload, workerId: worker?.id }),
      });
      const data = await res.json();
      if (data.success) {
        if (data.worker) setWorker(data.worker);
        if (data.session) {
          // Direct in-memory session patch + cache persist (0ms network round-trip overhead)
          setSessions((prev) => {
            const next = prev.map((s) => (s.slotKey === data.session.slotKey ? { ...s, ...data.session } : s));
            if (worker?.id) writeCachedWorkerSessions(worker.id, next, nextPayoutLabel);
            return next;
          });
        } else {
          fetchJobs();
        }
        return data;
      } else {
        showToast(data.error || 'Action failed');
        fetchJobs();
        return null;
      }
    } catch {
      showToast('Network error');
      return null;
    }
  };

  // Immediate high-accuracy GPS ping to backend
  const sendImmediateLocation = (slotKey?: string | null) => {
    if (typeof window === 'undefined' || !navigator.geolocation || !worker?.id) return;
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setGpsError(null);
        setGpsActive(true);
        const now = Date.now();
        lastLocationSentRef.current = { lat: p.coords.latitude, lng: p.coords.longitude, ts: now };
        fetch('/api/worker/jobs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getWorkerAuthHeaders() },
          body: JSON.stringify({
            action: 'update_location',
            slotKey: slotKey || undefined,
            workerId: worker.id,
            lat: p.coords.latitude,
            lng: p.coords.longitude,
          }),
        }).catch(() => { });
      },
      (err) => {
        setGpsActive(false);
        setGpsError(
          err.code === 1
            ? 'Location permission blocked. Allow Location access in browser settings so Visasra Admin / Ops can verify your route.'
            : 'Unable to get GPS lock. Move to an open area and tap Retry GPS.'
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  // -------------------------------------------------------------------
  // LIVE GPS TRACKING (Movement-based streaming to Admin Cockpit)
  // -------------------------------------------------------------------
  const currentAssignedSlotKey = sessions.find(
    (s) =>
      s.workerId === worker?.id &&
      !s.handoverCompletedAt &&
      s.locationSharingEnabled !== false &&
      ['assigned', 'heading_to_store', 'shopping'].includes(s.stage)
  )?.slotKey;

  useEffect(() => {
    if (typeof window === 'undefined' || !navigator.geolocation || !worker?.id || worker.status === 'offline') {
      setGpsActive(false);
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (p) => {
        setGpsError(null);
        setGpsActive(true);
        const now = Date.now();
        const last = lastLocationSentRef.current;
        const curLat = p.coords.latitude;
        const curLng = p.coords.longitude;

        // Calculate approximate distance moved in meters
        const dLat = (curLat - last.lat) * 111000;
        const dLng = (curLng - last.lng) * 111000 * Math.cos((curLat * Math.PI) / 180);
        const metersMoved = Math.sqrt(dLat * dLat + dLng * dLng);

        const isFirstFix = last.ts === 0;
        const hasMovedSignificantly = metersMoved >= 20;
        const hasCooldownElapsed = (now - last.ts) >= 10000;
        const isStationaryHeartbeat = (now - last.ts) >= 60000;

        // Only transmit if first fix, or moved >= 20m (with 10s throttle), or 60s stationary heartbeat
        if (!isFirstFix && !isStationaryHeartbeat && (!hasMovedSignificantly || !hasCooldownElapsed)) {
          return;
        }

        lastLocationSentRef.current = { lat: curLat, lng: curLng, ts: now };

        // Send silent ping
        fetch('/api/worker/jobs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getWorkerAuthHeaders() },
          body: JSON.stringify({
            action: 'update_location',
            slotKey: currentAssignedSlotKey || undefined,
            workerId: worker.id,
            lat: curLat,
            lng: curLng,
          }),
        }).catch(() => { });
      },
      (err) => {
        setGpsActive(false);
        setGpsError(
          err.code === 1
            ? 'Location permission blocked. Allow Location access in browser settings for live GPS tracking.'
            : 'Waiting for GPS satellite fix...'
        );
      },
      { enableHighAccuracy: true, maximumAge: 10000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [currentAssignedSlotKey, worker?.id, worker?.status]);

  // -------------------------------------------------------------------
  // SLOT TIMING HELPERS
  // -------------------------------------------------------------------
  const winOf = (slotKey: string) => slotKey.split('|')[1] || 'h2-1';
  const slotDateOf = (slotKey: string) => slotKey.split('|')[0] || todayDateStr;

  const slotAt = (slotKey: string, h: number) => {
    const [y, m, d] = slotDateOf(slotKey).split('-').map(Number);
    return new Date(y, m - 1, d, h, 0, 0, 0).getTime();
  };

  const slotStart = (slotKey: string) => slotAt(slotKey, SLOT_START[winOf(slotKey)] || 11);
  const slotEnd = (slotKey: string) => slotAt(slotKey, SLOT_END[winOf(slotKey)] || 13);
  const acceptAt = (slotKey: string) => slotStart(slotKey) - ACCEPT_LEAD_MS;
  const tooSoon = (slotKey: string) => Date.now() < acceptAt(slotKey);
  const isEarly = (slotKey: string) => Date.now() < slotStart(slotKey);
  const isLate = (slotKey: string) => Date.now() >= slotEnd(slotKey);

  const acceptLabel = (slotKey: string) => {
    const t = new Date(acceptAt(slotKey));
    const h = t.getHours(), m = t.getMinutes();
    const clock = (h % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : ':00') + ' ' + (h < 12 ? 'AM' : 'PM');
    const day = isoOf(t) === todayDateStr ? '' : ', ' + t.getDate() + ' ' + MON[t.getMonth()];
    return clock + day;
  };

  const startLabel = (slotKey: string) => fmtH(SLOT_START[winOf(slotKey)] || 11) + (slotDateOf(slotKey) === todayDateStr ? '' : ', ' + slotDateOf(slotKey));

  // Determine Job Phase (aligned with redesigned Worker Slot Workflow + 2-hour check-in cutoff)
  const phaseOf = (session: LiveSession): 'open' | 'booked' | 'shopping' | 'handover' | 'done' | 'missed' | 'taken' => {
    if (!session.workerId) return isLate(session.slotKey) ? 'missed' : 'open';
    if (session.workerId !== worker?.id) return 'taken';
    const sessionItems = session.order?.items || [];
    const hasPurchasedItem = sessionItems.some((it) => it.status === 'purchased' || Boolean(it.collectedAt));
    if (session.handoverCompletedAt || session.stage === 'packed' || session.status === 'completed') return 'done';
    if (
      (session.stage === 'purchased' || session.stage === 'heading_to_dark_store') &&
      hasPurchasedItem
    ) {
      return 'handover';
    }
    if (
      Boolean(session.onlineStartedAt) ||
      session.status === 'live' ||
      session.stage === 'shopping' ||
      session.stage === 'heading_to_store' ||
      session.stage === 'heading_to_dark_store'
    ) {
      return 'shopping';
    }

    // Check 2-hour max late check-in cutoff for scheduled slots
    const dateStr = session.order?.slotDate || slotDateOf(session.slotKey);
    const labelStr = session.order?.slotLabel || '';
    const m = labelStr.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i);
    if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      let hr = m ? parseInt(m[1], 10) : (SLOT_START[winOf(session.slotKey)] || 11);
      const min = m ? parseInt(m[2] || '0', 10) : 0;
      if (m) {
        const mer = m[3].toUpperCase();
        if (mer === 'PM' && hr < 12) hr += 12;
        if (mer === 'AM' && hr === 12) hr = 0;
      }
      const pad = (n: number) => String(n).padStart(2, '0');
      const startDt = new Date(`${dateStr}T${pad(hr)}:${pad(min)}:00+05:30`);
      if (!Number.isNaN(startDt.getTime()) && Date.now() > startDt.getTime() + 2 * 3600000) {
        return 'missed';
      }
    }
    return 'booked';
  };

  const isKYCOk = () => worker?.kycStatus === 'verified' || worker?.kycStatus === 'approved';

  // -------------------------------------------------------------------
  // ACTIONS: AUTH & GATED APPLICATION WORKFLOW
  // -------------------------------------------------------------------

  // 1. Sign In with Mobile Number or Email & Password
  const handleEmailPasswordLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanLogin = loginEmail.trim();
    if (!cleanLogin || cleanLogin.length < 3) {
      showToast('Please enter your mobile number or email address');
      return;
    }
    if (!loginPassword) {
      showToast('Please enter your password');
      return;
    }
    setAuthLoading(true);
    try {
      const isEmail = cleanLogin.includes('@');
      const res = await fetch('/api/worker/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: isEmail ? cleanLogin.toLowerCase() : undefined,
          phone: !isEmail ? cleanLogin : undefined,
          password: loginPassword,
        }),
      });
      const data = await res.json();
      if (res.ok && data.worker) {
        const w: WorkerProfile = data.worker;
        const cached = w?.id ? readCachedWorkerSessions(w.id) : null;
        if (cached && cached.sessions.length > 0) {
          setSessions(cached.sessions);
          if (cached.nextPayoutLabel) setNextPayoutLabel(cached.nextPayoutLabel);
          setInitialJobsLoaded(true);
        } else {
          setSessions([]);
          setInitialJobsLoaded(false);
        }
        setWorker(w);
        localStorage.setItem('visasra_worker_profile_v1', JSON.stringify(w));
        localStorage.setItem('visasra_worker_session_v1', w.phone);
        if (data.token) {
          localStorage.setItem('visasra_worker_token', data.token);
        }
        showToast(`Welcome back, ${w.name.split(' ')[0]}!`);
        populateAppState(w);

        // Strict Gated Access: cannot access portal until admin accepts
        if (w.kycStatus === 'pending') {
          setScreen('kycwait');
        } else if (w.kycStatus === 'rejected') {
          setScreen('kycrej');
        } else if (w.kycStatus === 'verified' || w.kycStatus === 'approved') {
          setScreen('home');
          setActiveTab('home');
        } else {
          setScreen('kycform');
        }
      } else {
        showToast(data.error || 'Incorrect email or password');
      }
    } catch {
      showToast('Network error during sign in');
    } finally {
      setAuthLoading(false);
    }
  };

  // 2. Sign Up Step 1: Send Email OTP (NO Aadhaar! Name, mobile number, mail id, password)
  const handleSendSignupOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!signupName.trim() || signupName.trim().length < 2) {
      showToast('Please enter your full name');
      return;
    }
    const cleanPhone = signupPhone.replace(/\D/g, '').slice(-10);
    if (cleanPhone.length !== 10) {
      showToast('Please enter a valid 10-digit mobile number');
      return;
    }
    if (!signupEmail.trim() || !signupEmail.includes('@')) {
      showToast('Please enter a valid email address');
      return;
    }
    if (!signupPassword || signupPassword.length < 6) {
      showToast('Password must be at least 6 characters');
      return;
    }
    if (signupPassword !== signupConfirmPassword) {
      showToast('Passwords do not match');
      return;
    }

    setAuthLoading(true);
    try {
      const res = await fetch('/api/worker/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_otp',
          name: signupName.trim(),
          email: signupEmail.trim().toLowerCase(),
          phone: cleanPhone,
          password: signupPassword,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setActiveOtpCode(data.otp || '123456');
        setSignupStep('otp');
        setSignupOtpDigits(['', '', '', '', '', '']);
        showToast(data.message || `Verification code sent to ${signupEmail}`);
      } else {
        showToast(data.error || 'Failed to send verification code');
      }
    } catch {
      showToast('Network error sending verification code');
    } finally {
      setAuthLoading(false);
    }
  };

  // 2. Sign Up Step 2: Verify Email OTP & Create Account
  const handleVerifySignupOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const code = signupOtpDigits.join('');
    if (code.length < 6) {
      showToast('Please enter all 6 digits of the email verification code');
      return;
    }

    setAuthLoading(true);
    try {
      const res = await fetch('/api/worker/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify_and_create',
          name: signupName.trim(),
          email: signupEmail.trim().toLowerCase(),
          phone: signupPhone.replace(/\D/g, '').slice(-10),
          password: signupPassword,
          otp: code,
        }),
      });
      const data = await res.json();
      if (res.ok && data.worker) {
        const w: WorkerProfile = data.worker;
        setWorker(w);
        localStorage.setItem('visasra_worker_profile_v1', JSON.stringify(w));
        localStorage.setItem('visasra_worker_session_v1', w.phone);
        if (data.token) {
          localStorage.setItem('visasra_worker_token', data.token);
        }
        showToast('Account created! Please submit your application form for admin review.');
        populateAppState(w);
        // Post-registration gating: new user goes directly to application form!
        setScreen('kycform');
      } else {
        setOtpShake(true);
        setTimeout(() => setOtpShake(false), 600);
        showToast(data.error || 'Invalid or expired verification code');
      }
    } catch {
      showToast('Network error verifying code');
    } finally {
      setAuthLoading(false);
    }
  };

  // 3. Forgot Password Step 1: Request OTP for Email
  const handleRequestForgotOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!forgotEmail.trim() || !forgotEmail.includes('@')) {
      showToast('Please enter your registered email address');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await fetch('/api/worker/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request_otp',
          email: forgotEmail.trim().toLowerCase(),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setActiveOtpCode(data.otp || '123456');
        setForgotStep('reset');
        setForgotOtpDigits(['', '', '', '', '', '']);
        showToast(data.message || `Password reset code sent to ${forgotEmail}`);
      } else {
        showToast(data.error || 'No account found with this email');
      }
    } catch {
      showToast('Network error requesting reset code');
    } finally {
      setAuthLoading(false);
    }
  };

  // 3. Forgot Password Step 2: Reset Password with OTP
  const handleResetPassword = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const code = forgotOtpDigits.join('');
    if (code.length < 6) {
      showToast('Enter the 6-digit verification code');
      return;
    }
    if (!forgotNewPassword || forgotNewPassword.length < 6) {
      showToast('New password must be at least 6 characters');
      return;
    }
    if (forgotNewPassword !== forgotConfirmPassword) {
      showToast('Passwords do not match');
      return;
    }

    setAuthLoading(true);
    try {
      const res = await fetch('/api/worker/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset_password',
          email: forgotEmail.trim().toLowerCase(),
          otp: code,
          newPassword: forgotNewPassword,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast(data.message || 'Password reset successful! Please sign in.');
        setAuthTab('signin');
        setLoginEmail(forgotEmail);
        setForgotStep('request');
        setForgotOtpDigits(['', '', '', '', '', '']);
        setForgotNewPassword('');
        setForgotConfirmPassword('');
      } else {
        setOtpShake(true);
        setTimeout(() => setOtpShake(false), 600);
        showToast(data.error || 'Password reset failed');
      }
    } catch {
      showToast('Network error resetting password');
    } finally {
      setAuthLoading(false);
    }
  };

  // 4. Submit Application Form with Aadhaar, PAN, DL, Addresses, Photo & Alternate Mobile
  const handleSubmitApplicationForm = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const rawAadhaar = appAadhaarNumber.replace(/\D/g, '');
    if (rawAadhaar.length !== 12) {
      showToast('Please enter your 12-digit Aadhaar number');
      return;
    }
    const cleanPan = appPanNumber.trim().toUpperCase();
    if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(cleanPan)) {
      showToast('Please enter a valid 10-character PAN number (e.g. ABCDE1234F)');
      return;
    }
    if (!appDlNumber.trim() || appDlNumber.trim().length < 5) {
      showToast('Please enter your Driving License number');
      return;
    }
    if (!appCurrentAddress.trim() || appCurrentAddress.trim().length < 8) {
      showToast('Please enter your complete current / present address');
      return;
    }
    const finalPermAddress = sameAsCurrent ? appCurrentAddress : appPermanentAddress;
    if (!finalPermAddress.trim() || finalPermAddress.trim().length < 8) {
      showToast('Please enter your complete permanent address');
      return;
    }
    const cleanAlt = appAltPhone.replace(/\D/g, '').slice(-10);
    if (cleanAlt.length !== 10) {
      showToast('Please enter a valid 10-digit alternate mobile number');
      return;
    }
    if (!appAadhaarFront) {
      showToast('Please upload Aadhaar Front image');
      return;
    }
    if (!appAadhaarBack) {
      showToast('Please upload Aadhaar Back image');
      return;
    }
    if (!appPanDoc) {
      showToast('Please upload PAN card image');
      return;
    }
    if (!appDlDoc) {
      showToast('Please upload Driving License image');
      return;
    }
    if (!appSelfie) {
      showToast('Please upload your current photo / selfie');
      return;
    }
    if (!appConsent) {
      showToast('Please check the confirmation declaration');
      return;
    }

    setAppSubmitting(true);
    try {
      const res = await fetch('/api/worker/kyc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workerId: worker?.id,
          email: worker?.email || loginEmail || signupEmail,
          phone: worker?.phone,
          aadhaarNumber: rawAadhaar,
          aadhaarFront: appAadhaarFront,
          aadhaarBack: appAadhaarBack,
          panNumber: cleanPan,
          panDoc: appPanDoc,
          drivingLicenseNumber: appDlNumber.trim().toUpperCase(),
          drivingLicenseDoc: appDlDoc,
          currentAddress: appCurrentAddress.trim(),
          permanentAddress: finalPermAddress.trim(),
          altPhone: `+91 ${cleanAlt.slice(0, 5)} ${cleanAlt.slice(5)}`,
          selfie: appSelfie,
          bankAccountNumber: appBankAccountNumber.trim(),
          bankIfscCode: appBankIfscCode.trim().toUpperCase(),
          bankName: appBankName.trim(),
          bankBranch: appBankBranch.trim(),
          payoutUpi: appPayoutUpi.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.worker) {
        const w: WorkerProfile = data.worker;
        setWorker(w);
        localStorage.setItem('visasra_worker_profile_v1', JSON.stringify(w));
        showToast('Application submitted! Admin verification in progress.');
        setScreen('kycwait');
      } else {
        showToast(data.error || 'Failed to submit application');
      }
    } catch {
      showToast('Network error submitting application');
    } finally {
      setAppSubmitting(false);
    }
  };

  // Check verification status from Admin
  const checkKycStatus = async (silent = false) => {
    if (!worker?.id && !worker?.email && !worker?.phone) return;
    if (!silent) setCheckingKyc(true);
    try {
      const query = worker?.id ? `workerId=${worker.id}` : worker?.email ? `email=${encodeURIComponent(worker.email)}` : `phone=${worker?.phone}`;
      const res = await fetch(`/api/worker/kyc?${query}`, {
        headers: getWorkerAuthHeaders(),
        cache: 'no-store',
      });
      const data = await res.json();
      setLastKycCheck(new Date());
      if (res.ok && data.worker) {
        const w: WorkerProfile = data.worker;
        setWorker(w);
        localStorage.setItem('visasra_worker_profile_v1', JSON.stringify(w));
        if (w.kycStatus === 'verified' || w.kycStatus === 'approved') {
          setInitialJobsLoaded(false);
          if (!silent) showToast('Congratulations! Admin has approved your application.');
          setScreen('home');
          setActiveTab('home');
          await fetchJobs(w.id);
        } else if (w.kycStatus === 'rejected') {
          if (!silent) showToast(w.kycReason ? 'Loaded latest feedback from Admin.' : 'Application requires updates. Please see note.');
          setScreen('kycrej');
        } else {
          if (!silent) showToast('Verification in progress. Admin is reviewing your submitted documents.');
        }
      } else if (!silent) {
        showToast('Could not fetch updated status. Try again.');
      }
    } catch {
      if (!silent) showToast('Network error checking status. Please try again.');
    } finally {
      if (!silent) setCheckingKyc(false);
    }
  };

  // Auto-sync KYC status & rejection reason on wait/rejected screens + window focus
  useEffect(() => {
    if (!['kycwait', 'kycrej'].includes(screen) || (!worker?.id && !worker?.email && !worker?.phone)) {
      return;
    }
    const onFocusOrVisible = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        checkKycStatus(true);
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    const timer =
      screen === 'kycwait' || (screen === 'kycrej' && !worker?.kycReason)
        ? setInterval(() => checkKycStatus(true), 20000)
        : null;
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      if (timer) clearInterval(timer);
    };
  }, [screen, worker?.id, worker?.email, worker?.phone, worker?.kycReason]);

  // Sign out helper
  const handleSignOut = () => {
    if (worker?.id) {
      try {
        localStorage.removeItem(getSessionsCacheKey(worker.id));
        sessionStorage.removeItem(`visasra_worker_ui_v1_${worker.id}`);
      } catch {}
    }
    localStorage.removeItem('visasra_worker_profile_v1');
    localStorage.removeItem('visasra_worker_session_v1');
    localStorage.removeItem('visasra_worker_token');
    fetchInFlightRef.current = null;
    setSessions([]);
    setInitialJobsLoaded(false);
    setIsSyncingJobs(false);
    setWorker(null);
    setScreen('login');
    setAuthTab('signin');
    setSignupStep('form');
    setForgotStep('request');
    showToast('Signed out successfully');
  };

  // -------------------------------------------------------------------
  // ACTIONS: SHOPPING PROTOCOL (Optimistic Zero-Lag Transitions)
  // -------------------------------------------------------------------
  const handleAcceptSlot = async (slotKey: string) => {
    if (!isKYCOk()) {
      showToast('Complete verification first');
      setScreen('kycform');
      return;
    }
    if (worker?.status === 'offline') {
      showToast('Go online in Profile to accept slots');
      return;
    }
    if (isLate(slotKey)) {
      showToast('This slot has already ended');
      return;
    }
    if (tooSoon(slotKey)) {
      showToast('You can accept this slot from ' + acceptLabel(slotKey));
      return;
    }

    // 1. Optimistic UI: zero-lag instant screen transition & local state update
    setSelectedSlotKey(slotKey);
    setScreen('detail');
    showToast('Slot accepted — customer notified');
    chime.playSuccessChime();

    setSessions((prev) =>
      prev.map((s) =>
        s.slotKey === slotKey
          ? {
            ...s,
            workerId: worker?.id,
            stage: 'assigned',
            status: 'live',
            worker: worker
              ? {
                id: worker.id,
                name: worker.name,
                phone: worker.phone,
                rating: worker.rating,
                status: worker.status,
                currentLat: worker.currentLat,
                currentLng: worker.currentLng,
              }
              : s.worker,
          }
          : s
      )
    );

    // 2. Immediate GPS pin & silent background execution
    sendImmediateLocation(slotKey);
    const ok = await execAction({ action: 'accept', slotKey });
    if (!ok) {
      // Revert if rejected by backend (e.g. taken by another worker)
      fetchJobs();
      setScreen('slots');
    }
  };

  const handleSaveStoreLocation = async (
    slotKey: string,
    customName?: string,
    customAddr?: string,
    coords?: { lat: number; lng: number }
  ) => {
    const cleanName = (customName ?? storeNameInput).trim();
    const cleanAddr = (customAddr ?? storeAddressInput).trim() || cleanName;
    if (!cleanName) {
      showToast('Enter the shop or market name first');
      return;
    }
    setSavingStore(true);
    try {
      const ok = await execAction({
        action: 'set_store',
        slotKey,
        storeName: cleanName,
        storeAddress: cleanAddr,
        ...(coords ? { storeLat: coords.lat, storeLng: coords.lng } : {}),
      });
      if (ok) {
        setStorePickerOpen(false);
        showToast(`Store set to "${cleanName}"`);
      }
    } finally {
      setSavingStore(false);
    }
  };

  const handleStartTrip = async (slotKey: string) => {
    if (worker?.status !== 'active') {
      showToast('Please switch Online at the top first before starting your trip');
      return;
    }
    const curSession = sessions.find((s) => s.slotKey === slotKey);
    if (!curSession?.storeName) {
      setStorePickerOpen(true);
      showToast('Choose which store or market you are shopping at first');
      return;
    }
    if (isEarly(slotKey)) {
      showToast('Shopping opens at ' + startLabel(slotKey));
      return;
    }

    // Optimistic UI: immediate feedback
    showToast('Trip started — customer & Admin are tracking your route');
    setSessions((prev) =>
      prev.map((s) => (s.slotKey === slotKey ? { ...s, stage: 'heading_to_store', status: 'live' } : s))
    );

    sendImmediateLocation(slotKey);
    execAction({ action: 'start_trip', slotKey });
  };

  const handleArrive = async (slotKey: string) => {
    // Optimistic UI: transition to shopping list immediately (0ms)
    showToast('Entered store — open shopping list');
    setSessions((prev) =>
      prev.map((s) => (s.slotKey === slotKey ? { ...s, stage: 'shopping', status: 'live' } : s))
    );
    setScreen('list');

    sendImmediateLocation(slotKey);
    execAction({ action: 'arrive', slotKey });
  };

  const handleSaveOption = async () => {
    if (!selectedSlotKey || !selectedItemId) return;
    if (!optionImage) {
      showToast('Add a photo of the option');
      return;
    }
    const priceNum = Number(optionPrice);
    if (!priceNum || priceNum <= 0 || priceNum > 1000000) {
      showToast('Enter valid price in ₹ (₹1 to ₹10,00,000)');
      return;
    }

    const cleanStore = optionStore.trim();
    const cleanNote = optionNote.trim();
    const optionDesc = [
      cleanStore ? `Sourced at ${cleanStore}` : 'Sourced in-store',
      cleanNote || null,
    ].filter(Boolean).join(' · ');

    const ok = await execAction({
      action: 'upload_option',
      slotKey: selectedSlotKey,
      itemId: selectedItemId,
      optionData: {
        image: optionImage,
        price: priceNum,
        store: cleanStore || 'Local Retail Store',
        description: optionDesc,
      },
    });

    if (ok) {
      setOptionImage('');
      setOptionPrice('');
      setOptionNote('');
      setScreen('prod');
    }
  };

  const handleSendOptionsToCustomer = async () => {
    if (!selectedSlotKey || !selectedItemId || sendingOptions) return;
    setSendingOptions(true);
    try {
      const ok = await execAction({
        action: 'share_options',
        slotKey: selectedSlotKey,
        itemId: selectedItemId,
      });
      if (ok) {
        showToast('Sent! Customer can approve in their app');
        setScreen('list');
      }
    } finally {
      setSendingOptions(false);
    }
  };

  const handleSendShopQr = async () => {
    if (!selectedSlotKey || !selectedItemId) return;
    if (!shopQrImage) {
      showToast('Add shop QR code first');
      return;
    }
    const curSession = sessions.find((s) => s.slotKey === selectedSlotKey);
    const it = curSession?.order?.items.find((i) => i.id === selectedItemId);

    const ok = await execAction({
      action: 'upload_qr',
      slotKey: selectedSlotKey,
      itemId: selectedItemId,
      qrData: {
        qr: shopQrImage,
        amount: it?.approvedAmount || it?.estMin || 2440,
      },
    });

    if (ok) {
      setShopQrImage('');
      showToast('Shop QR sent to Admin for payment clearance');
    }
  };

  const handleMarkPurchased = async (itemId: string) => {
    if (!selectedSlotKey) return;
    const curSession = sessions.find((s) => s.slotKey === selectedSlotKey);
    const it = curSession?.order?.items.find((i) => i.id === itemId);
    if (it?.status !== 'approved' || it?.shopPaymentStatus !== 'paid') {
      showToast('Upload the shop counter QR and wait until Admin clears store payment');
      return;
    }

    const ok = await execAction({
      action: 'bought',
      slotKey: selectedSlotKey,
      itemId,
    });
    if (ok) {
      showToast('Item purchased! Proceeding to next product.');
      setScreen('list');
    }
  };

  const handleFinishPacking = async () => {
    if (!selectedSlotKey) return;
    const cleanOtp = warehouseOtp.trim();
    if (!cleanOtp || !/^\d{4}$/.test(cleanOtp)) {
      showToast('Please enter the 4-digit Handover OTP shown in the Visasra Admin Cockpit');
      return;
    }
    const ok = await execAction({
      action: 'finish',
      slotKey: selectedSlotKey,
      finalNote: finalPackingNote,
      handoverOtp: cleanOtp,
    });
    if (ok) {
      const slotPay = getWorkerPayForDuration(currentSession?.slotDurationHours || 3);
      setHandoverVerified(true);
      showToast(`Warehouse Handover Verified! +₹${slotPay.toLocaleString('en-IN')} credited to wallet!`);
      setTimeout(() => {
        setHandoverVerified(false);
        setWarehouseOtp('');
        setFinalPackingNote('');
        setActiveTab('earn');
        setScreen('earn');
      }, 1600);
    }
  };

  // -------------------------------------------------------------------
  // CURRENT SESSION & ITEM POINTERS
  // -------------------------------------------------------------------
  const currentSession = sessions.find((s) => s.slotKey === selectedSlotKey) || sessions[0];
  const currentItem = currentSession?.order?.items.find((i) => i.id === selectedItemId);

  // Unread Action Counts
  const actionItems: { session: LiveSession; item: OrderItem; type: 'buy' | 'qr' | 'redo' }[] = [];
  sessions
    .filter((s) => s.workerId === worker?.id && phaseOf(s) !== 'done')
    .forEach((s) => {
      s.order?.items.forEach((it) => {
        if (it.status === 'approved') {
          if (!it.shopPaymentStatus || it.shopPaymentStatus === 'none') actionItems.push({ session: s, item: it, type: 'qr' });
          else if (it.shopPaymentStatus === 'paid') actionItems.push({ session: s, item: it, type: 'buy' });
        } else if (it.status === 'needs_options') {
          actionItems.push({ session: s, item: it, type: 'redo' });
        }
      });
    });

  // Today's Slots
  const todaysSlots = sessions.filter((s) => {
    const p = phaseOf(s);
    return !['done', 'missed'].includes(p) && (slotDateOf(s.slotKey) === todayDateStr || ['progress', 'purchased'].includes(p));
  });

  const inPortalMode =
    Boolean(worker) &&
    isKYCOk() &&
    !['login', 'otp', 'forgot', 'kycform', 'kycwait', 'kycrej'].includes(screen);

  return (
    <>
      <VisasraLaunchLoader
        isVisible={splashVisible}
        statusText={
          inPortalMode && !initialJobsLoaded
            ? 'Loading your allocated shopping slots...'
            : 'Preparing Visasra Partner Portal...'
        }
        onSkip={dismissSessionSplash}
      />
      {inPortalMode && worker ? (
        <WorkerMainPortal
          worker={worker}
          sessions={sessions}
          notifications={notifications}
          nextPayoutLabel={nextPayoutLabel}
          greeting={greeting}
          todayDateStr={todayDateStr}
          isLoadingJobs={!initialJobsLoaded}
          isSyncingJobs={isSyncingJobs}
          gpsActive={gpsActive}
          gpsError={gpsError}
          uploadingDoc={uploadingDoc}
          phaseOf={phaseOf}
          slotDateOf={slotDateOf}
          onExecAction={execAction}
          onRefresh={() => fetchJobs()}
          onUploadPhoto={handleWorkerFileUpload}
          onRetryGps={sendImmediateLocation}
          onSignOut={handleSignOut}
          showToast={showToast}
          onMarkNotificationsRead={() =>
            setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
          }
        />
      ) : (
        <div className={`worker-viewport ${['kycwait', 'kycrej', 'kycform'].includes(screen) ? 'viewport-kyc-mode' : ''}`}>
          <div
            id="worker-app"
            className={['kycwait', 'kycrej', 'kycform'].includes(screen) ? 'kyc-wide-container' : ''}
          >

        {/* ============================================================= */}
        {/* SCREEN 1: AUTHENTICATION (SIGN IN / SIGN UP / FORGOT PASSWORD) */}
        {/* ============================================================= */}
        {(screen === 'login' || screen === 'otp' || screen === 'forgot') && (
          <div className="screen login active">
            <img className="logo" src="/logo.png" alt="Visasra" />
            <div className="wm">Visasra</div>
            <p>Shopper Partner Portal<br />Shop, pack &amp; deliver authentic Indian goods</p>


            {/* Segmented Auth Mode Switcher */}
            {authTab !== 'forgot' ? (
              <div className="seg" style={{ marginBottom: 18 }}>
                <button
                  type="button"
                  className={authTab === 'signin' ? 'on' : ''}
                  onClick={() => { setAuthTab('signin'); setScreen('login'); }}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  className={authTab === 'signup' ? 'on' : ''}
                  onClick={() => { setAuthTab('signup'); setSignupStep('form'); setScreen('login'); }}
                >
                  Create account
                </button>
              </div>
            ) : (
              <div style={{ marginBottom: 16, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 2px' }}>
                <button
                  type="button"
                  className="link"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#BFDBFE', fontWeight: 700 }}
                  onClick={() => setAuthTab('signin')}
                >
                  ← Back to Sign in
                </button>
                <span style={{ fontSize: 13, fontWeight: 700, color: '#fff' }}>Reset Password</span>
              </div>
            )}

            {/* TAB 1: SIGN IN WITH MOBILE OR EMAIL & PASSWORD */}
            {authTab === 'signin' && (
              <form onSubmit={handleEmailPasswordLogin} style={{ width: '100%', display: 'flex', flexDirection: 'column' }}>
                <input
                  type="text"
                  placeholder="Mobile Number or Email ID"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  autoComplete="username"
                  required
                />
                <div style={{ position: 'relative', width: '100%', marginBottom: 6 }}>
                  <input
                    type={showLoginPassword ? 'text' : 'password'}
                    placeholder="Password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    autoComplete="current-password"
                    style={{ marginBottom: 0, paddingRight: 44 }}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword(!showLoginPassword)}
                    aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    style={{
                      position: 'absolute',
                      right: 12,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: '#64748B',
                      cursor: 'pointer',
                      padding: 4,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {showLoginPassword ? (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                    ) : (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                    )}
                  </button>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 14 }}>
                  <button
                    type="button"
                    className="link"
                    style={{ fontSize: 12.5, color: '#BFDBFE', fontWeight: 600 }}
                    onClick={() => { setAuthTab('forgot'); setForgotStep('request'); }}
                  >
                    Forgot password?
                  </button>
                </div>
                <button type="submit" className="btn" disabled={authLoading}>
                  {authLoading ? 'Signing in...' : 'Sign in to Partner Portal'}
                </button>
                <div style={{ marginTop: 14, textAlign: 'center' }}>
                  <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.7)' }}>
                    Don't have an account?{' '}
                  </span>
                  <button
                    type="button"
                    className="link"
                    style={{ fontSize: 13, color: '#93C5FD', fontWeight: 700 }}
                    onClick={() => { setAuthTab('signup'); setSignupStep('form'); }}
                  >
                    Create account
                  </button>
                </div>
              </form>
            )}

            {/* TAB 2: CREATE ACCOUNT (EMAIL OTP VERIFICATION — NO AADHAAR ASKED) */}
            {authTab === 'signup' && (
              <div style={{ width: '100%' }}>
                {signupStep === 'form' ? (
                  <form onSubmit={handleSendSignupOtp} style={{ width: '100%', display: 'flex', flexDirection: 'column' }}>
                    <div style={{ fontSize: 12, color: '#DCEAFB', marginBottom: 10, textAlign: 'center' }}>
                      Register with mobile, email &amp; password. Aadhaar &amp; IDs will be collected in the application form after login.
                    </div>
                    <input
                      type="text"
                      placeholder="Full Name (e.g. Ramesh Kumar)"
                      value={signupName}
                      onChange={(e) => setSignupName(e.target.value)}
                      required
                    />
                    <input
                      type="tel"
                      placeholder="10-digit mobile number"
                      maxLength={10}
                      value={signupPhone}
                      onChange={(e) => setSignupPhone(e.target.value.replace(/\D/g, ''))}
                      required
                    />
                    <input
                      type="email"
                      placeholder="Email ID (e.g. ramesh@gmail.com)"
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      required
                    />
                    <div style={{ position: 'relative', width: '100%', marginBottom: 12 }}>
                      <input
                        type={showSignupPassword ? 'text' : 'password'}
                        placeholder="Create password (min 6 chars)"
                        value={signupPassword}
                        onChange={(e) => setSignupPassword(e.target.value)}
                        style={{ marginBottom: 0, paddingRight: 44 }}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowSignupPassword(!showSignupPassword)}
                        aria-label={showSignupPassword ? 'Hide password' : 'Show password'}
                        style={{
                          position: 'absolute',
                          right: 12,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          background: 'none',
                          border: 'none',
                          color: '#64748B',
                          cursor: 'pointer',
                          padding: 4,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {showSignupPassword ? (
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                        ) : (
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                        )}
                      </button>
                    </div>
                    <div style={{ position: 'relative', width: '100%', marginBottom: 12 }}>
                      <input
                        type={showSignupConfirmPassword ? 'text' : 'password'}
                        placeholder="Confirm password"
                        value={signupConfirmPassword}
                        onChange={(e) => setSignupConfirmPassword(e.target.value)}
                        style={{ marginBottom: 0, paddingRight: 44 }}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowSignupConfirmPassword(!showSignupConfirmPassword)}
                        aria-label={showSignupConfirmPassword ? 'Hide password' : 'Show password'}
                        style={{
                          position: 'absolute',
                          right: 12,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          background: 'none',
                          border: 'none',
                          color: '#64748B',
                          cursor: 'pointer',
                          padding: 4,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {showSignupConfirmPassword ? (
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                        ) : (
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                        )}
                      </button>
                    </div>
                    <button type="submit" className="btn" disabled={authLoading}>
                      {authLoading ? 'Sending Email OTP...' : 'Send Email Verification Code'}
                    </button>
                    <div style={{ marginTop: 10, textAlign: 'center' }}>
                      <button
                        type="button"
                        className="link"
                        style={{ fontSize: 13 }}
                        onClick={() => setAuthTab('signin')}
                      >
                        Already registered? Sign in
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleVerifySignupOtp} style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <div style={{ fontSize: 13, color: '#fff', marginBottom: 18, textAlign: 'center' }}>
                      Enter the 6-digit verification code sent to<br />
                      <b>{signupEmail}</b>
                    </div>

                    <div className={`otp ${otpShake ? 'shake' : ''}`} style={{ marginBottom: 16 }}>
                      {signupOtpDigits.map((d, i) => (
                        <input
                          key={i}
                          ref={(el) => { otpRefs.current[i] = el; }}
                          className="otpb"
                          inputMode="numeric"
                          maxLength={1}
                          value={d}
                          onChange={(e) => {
                            const val = e.target.value.replace(/\D/g, '');
                            const copy = [...signupOtpDigits];
                            copy[i] = val.slice(-1);
                            setSignupOtpDigits(copy);
                            if (val && i < 5) otpRefs.current[i + 1]?.focus();
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Backspace' && !signupOtpDigits[i] && i > 0) {
                              otpRefs.current[i - 1]?.focus();
                            }
                          }}
                        />
                      ))}
                    </div>

                    <button type="submit" className="btn" disabled={authLoading}>
                      {authLoading ? 'Verifying...' : 'Verify Email & Create Account'}
                    </button>

                    <div style={{ marginTop: 12, textAlign: 'center' }}>
                      <button
                        type="button"
                        className="link"
                        onClick={() => setSignupStep('form')}
                      >
                        ← Change email / details
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* TAB 3: FORGOT PASSWORD FOR EMAIL ACCOUNT */}
            {authTab === 'forgot' && (
              <div style={{ width: '100%' }}>
                {forgotStep === 'request' ? (
                  <form onSubmit={handleRequestForgotOtp} style={{ width: '100%', display: 'flex', flexDirection: 'column' }}>
                    <div style={{ fontSize: 13, color: '#DCEAFB', marginBottom: 12, textAlign: 'center' }}>
                      Enter your registered email ID. We will send you a 6-digit password reset code.
                    </div>
                    <input
                      type="email"
                      placeholder="Registered email address"
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      required
                    />
                    <button type="submit" className="btn" disabled={authLoading}>
                      {authLoading ? 'Sending Reset Code...' : 'Send Reset Code'}
                    </button>
                    <div style={{ marginTop: 12, textAlign: 'center' }}>
                      <button
                        type="button"
                        className="link"
                        style={{ fontSize: 13 }}
                        onClick={() => setAuthTab('signin')}
                      >
                        ← Back to Sign in
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleResetPassword} style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <div style={{ fontSize: 13, color: '#fff', marginBottom: 10, textAlign: 'center' }}>
                      Reset code sent to <b>{forgotEmail}</b>
                    </div>

                    <div style={{ fontSize: 12, color: '#DCEAFB', marginBottom: 14, textAlign: 'center' }}>
                      Please enter the 6-digit verification code sent to your email address.
                    </div>

                    <div className={`otp ${otpShake ? 'shake' : ''}`} style={{ marginBottom: 14 }}>
                      {forgotOtpDigits.map((d, i) => (
                        <input
                          key={i}
                          ref={(el) => { otpRefs.current[i] = el; }}
                          className="otpb"
                          inputMode="numeric"
                          maxLength={1}
                          value={d}
                          onChange={(e) => {
                            const val = e.target.value.replace(/\D/g, '');
                            const copy = [...forgotOtpDigits];
                            copy[i] = val.slice(-1);
                            setForgotOtpDigits(copy);
                            if (val && i < 5) otpRefs.current[i + 1]?.focus();
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Backspace' && !forgotOtpDigits[i] && i > 0) {
                              otpRefs.current[i - 1]?.focus();
                            }
                          }}
                        />
                      ))}
                    </div>

                    <div style={{ position: 'relative', width: '100%', marginBottom: 12 }}>
                      <input
                        type={showForgotNewPassword ? 'text' : 'password'}
                        placeholder="New password (min 6 chars)"
                        value={forgotNewPassword}
                        onChange={(e) => setForgotNewPassword(e.target.value)}
                        style={{ marginBottom: 0, paddingRight: 44 }}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowForgotNewPassword(!showForgotNewPassword)}
                        aria-label={showForgotNewPassword ? 'Hide password' : 'Show password'}
                        style={{
                          position: 'absolute',
                          right: 12,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          background: 'none',
                          border: 'none',
                          color: '#64748B',
                          cursor: 'pointer',
                          padding: 4,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {showForgotNewPassword ? (
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                        ) : (
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                        )}
                      </button>
                    </div>
                    <div style={{ position: 'relative', width: '100%', marginBottom: 12 }}>
                      <input
                        type={showForgotConfirmPassword ? 'text' : 'password'}
                        placeholder="Confirm new password"
                        value={forgotConfirmPassword}
                        onChange={(e) => setForgotConfirmPassword(e.target.value)}
                        style={{ marginBottom: 0, paddingRight: 44 }}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowForgotConfirmPassword(!showForgotConfirmPassword)}
                        aria-label={showForgotConfirmPassword ? 'Hide password' : 'Show password'}
                        style={{
                          position: 'absolute',
                          right: 12,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          background: 'none',
                          border: 'none',
                          color: '#64748B',
                          cursor: 'pointer',
                          padding: 4,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {showForgotConfirmPassword ? (
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                        ) : (
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                        )}
                      </button>
                    </div>

                    <button type="submit" className="btn" disabled={authLoading}>
                      {authLoading ? 'Updating Password...' : 'Set New Password'}
                    </button>

                    <div style={{ marginTop: 12, textAlign: 'center' }}>
                      <button
                        type="button"
                        className="link"
                        onClick={() => setForgotStep('request')}
                      >
                        ← Resend code / Change email
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* Legal Notice */}
            <div style={{ marginTop: 20, paddingTop: 14, borderTop: '1px solid rgba(255,255,255,0.15)', textAlign: 'center', fontSize: 11.5, color: 'rgba(255,255,255,0.7)', lineHeight: 1.5 }}>
              By signing in or registering, you agree to Visasra&apos;s{' '}
              <a href="/worker-terms" target="_blank" rel="noreferrer" style={{ color: '#93C5FD', textDecoration: 'underline' }}>
                Worker Terms &amp; Agreement
              </a>{' '}
              and{' '}
              <a href="/privacy" target="_blank" rel="noreferrer" style={{ color: '#93C5FD', textDecoration: 'underline' }}>
                Privacy Policy
              </a>.
            </div>
          </div>
        )}

        {/* ============================================================= */}
        {/* SCREEN 3: POST-LOGIN APPLICATION FORM (GATED ACCESS)           */}
        {/* ============================================================= */}
        {screen === 'kycform' && (
          <div className="screen active">
            {/* Dedicated Top Bar for Application */}
            <div style={{ background: '#123A69', color: '#fff', padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <b style={{ fontSize: 16 }}>Visasra Partner Application</b>
                <div style={{ fontSize: 12, color: '#DCEAFB' }}>KYC &amp; Verification Form</div>
              </div>
              <button
                type="button"
                className="link"
                style={{ color: '#fff', fontSize: 13, textDecoration: 'underline' }}
                onClick={handleSignOut}
              >
                Sign out
              </button>
            </div>

            <div className="body has-bar" style={{ padding: '14px 16px' }}>
              {worker?.kycStatus === 'rejected' && worker?.kycReason && (
                <div style={{ background: '#FEF2F2', border: '1px solid #FCA5A5', borderRadius: 10, padding: '12px', marginBottom: 14 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', color: '#991B1B', marginBottom: 3 }}>
                    Admin Verification Note
                  </div>
                  <div style={{ fontSize: 13, color: '#7F1D1D', lineHeight: 1.45 }}>
                    {worker.kycReason}
                  </div>
                </div>
              )}
              <div className="note" style={{ background: '#EAF2FC', border: '1px solid #CFE0F3', borderRadius: 10, padding: '12px', marginBottom: 16 }}>
                <b>Verification Required for Portal Access</b><br />
                <span style={{ fontSize: 13, color: '#4C6180' }}>
                  Please complete this application form with your Aadhaar, PAN, Driving License, residential addresses, and current photo. Once submitted, our Admin team will review and verify your documents.
                </span>
              </div>

              {/* 1. Contact & Identity Information */}
              <div className="sec"><h3>1 · Contact &amp; Personal Details</h3></div>

              <label className="fl">Full Name (as per government records)</label>
              <input
                className="kin"
                placeholder="Full Legal Name"
                value={appFullName}
                onChange={(e) => setAppFullName(e.target.value)}
              />

              <label className="fl">Primary Mobile Number</label>
              <input
                className="kin"
                placeholder="Primary Mobile Number"
                value={appPhone}
                disabled
                style={{ background: '#F1F5F9', color: '#64748B' }}
              />

              <label className="fl">Alternate Mobile Number <b style={{ color: '#E51D2A' }}>*</b></label>
              <input
                className="kin"
                placeholder="10-digit alternate mobile number"
                maxLength={10}
                value={appAltPhone}
                onChange={(e) => setAppAltPhone(e.target.value.replace(/\D/g, ''))}
              />

              <label className="fl">Email ID</label>
              <input
                className="kin"
                placeholder="Email Address"
                value={appEmail}
                disabled
                style={{ background: '#F1F5F9', color: '#64748B' }}
              />

              {/* 2. Addresses */}
              <div className="sec" style={{ marginTop: 18 }}><h3>2 · Residential Addresses</h3></div>

              <label className="fl">Current / Present Address <b style={{ color: '#E51D2A' }}>*</b></label>
              <textarea
                className="kin"
                placeholder="Door/Flat No, Street, Landmark, City, State, Pincode"
                rows={3}
                value={appCurrentAddress}
                onChange={(e) => setAppCurrentAddress(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', padding: '10px', borderRadius: 8, border: '1px solid #CFE0F3', fontSize: 13 }}
              />

              <label className="consent" style={{ margin: '8px 0 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="checkbox"
                  checked={sameAsCurrent}
                  onChange={(e) => {
                    setSameAsCurrent(e.target.checked);
                    if (e.target.checked) setAppPermanentAddress(appCurrentAddress);
                  }}
                />
                <span style={{ fontSize: 13, fontWeight: 600 }}>Permanent address is same as current address</span>
              </label>

              {!sameAsCurrent && (
                <>
                  <label className="fl">Permanent Address <b style={{ color: '#E51D2A' }}>*</b></label>
                  <textarea
                    className="kin"
                    placeholder="Permanent Address: Street, City, State, Pincode"
                    rows={3}
                    value={appPermanentAddress}
                    onChange={(e) => setAppPermanentAddress(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '10px', borderRadius: 8, border: '1px solid #CFE0F3', fontSize: 13 }}
                  />
                </>
              )}

              {/* 3. Identity Documents (Aadhaar, PAN, DL) */}
              <div className="sec" style={{ marginTop: 18 }}><h3>3 · Government Identity Documents</h3></div>

              {/* Aadhaar Card */}
              <label className="fl">Aadhaar Card Number (12 digits) <b style={{ color: '#E51D2A' }}>*</b></label>
              <input
                className="kin"
                placeholder="XXXX XXXX XXXX"
                maxLength={14}
                value={appAadhaarNumber}
                onChange={(e) => {
                  const raw = e.target.value.replace(/\D/g, '').slice(0, 12);
                  setAppAadhaarNumber(raw.replace(/(\d{4})(?=\d)/g, '$1 '));
                }}
              />

              {/* Aadhaar Front & Back Uploads */}
              <div className="kdoc">
                <div className="row" style={{ marginBottom: 6 }}>
                  <div className="grow b sm">Aadhaar Card — Front</div>
                  <span className={`pill ${appAadhaarFront ? 'g' : 'o'}`}>{appAadhaarFront ? 'Uploaded' : 'Required'}</span>
                </div>
                <label className="upload kd">
                  {uploadingDoc === 'aadhaarFront' ? (
                    <div style={{ padding: 14, textAlign: 'center', color: 'var(--brand)', fontWeight: 600 }}>
                      Uploading Aadhaar Front...
                    </div>
                  ) : appAadhaarFront ? (
                    <>
                      <img src={appAadhaarFront} alt="Aadhaar Front" />
                      <span className="chg">Change</span>
                    </>
                  ) : (
                    <>
                      {svg(ICONS.cam)}
                      <span>Upload clear photo of Aadhaar Front</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    disabled={uploadingDoc === 'aadhaarFront'}
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const url = await handleWorkerFileUpload(f, 'aadhaarFront');
                        if (url) setAppAadhaarFront(url);
                      }
                    }}
                  />
                </label>
              </div>

              <div className="kdoc">
                <div className="row" style={{ marginBottom: 6 }}>
                  <div className="grow b sm">Aadhaar Card — Back (with Address)</div>
                  <span className={`pill ${appAadhaarBack ? 'g' : 'o'}`}>{appAadhaarBack ? 'Uploaded' : 'Required'}</span>
                </div>
                <label className="upload kd">
                  {uploadingDoc === 'aadhaarBack' ? (
                    <div style={{ padding: 14, textAlign: 'center', color: 'var(--brand)', fontWeight: 600 }}>
                      Uploading Aadhaar Back...
                    </div>
                  ) : appAadhaarBack ? (
                    <>
                      <img src={appAadhaarBack} alt="Aadhaar Back" />
                      <span className="chg">Change</span>
                    </>
                  ) : (
                    <>
                      {svg(ICONS.cam)}
                      <span>Upload clear photo of Aadhaar Back</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    disabled={uploadingDoc === 'aadhaarBack'}
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const url = await handleWorkerFileUpload(f, 'aadhaarBack');
                        if (url) setAppAadhaarBack(url);
                      }
                    }}
                  />
                </label>
              </div>

              {/* PAN Card */}
              <label className="fl" style={{ marginTop: 12 }}>PAN Card Number <b style={{ color: '#E51D2A' }}>*</b></label>
              <input
                className="kin"
                placeholder="ABCDE1234F"
                maxLength={10}
                style={{ textTransform: 'uppercase' }}
                value={appPanNumber}
                onChange={(e) => setAppPanNumber(e.target.value.toUpperCase().slice(0, 10))}
              />

              <div className="kdoc">
                <div className="row" style={{ marginBottom: 6 }}>
                  <div className="grow b sm">PAN Card Photo</div>
                  <span className={`pill ${appPanDoc ? 'g' : 'o'}`}>{appPanDoc ? 'Uploaded' : 'Required'}</span>
                </div>
                <label className="upload kd">
                  {uploadingDoc === 'panDoc' ? (
                    <div style={{ padding: 14, textAlign: 'center', color: 'var(--brand)', fontWeight: 600 }}>
                      Uploading PAN Card...
                    </div>
                  ) : appPanDoc ? (
                    <>
                      <img src={appPanDoc} alt="PAN Card" />
                      <span className="chg">Change</span>
                    </>
                  ) : (
                    <>
                      {svg(ICONS.cam)}
                      <span>Upload photo of complete PAN Card</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    disabled={uploadingDoc === 'panDoc'}
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const url = await handleWorkerFileUpload(f, 'panDoc');
                        if (url) setAppPanDoc(url);
                      }
                    }}
                  />
                </label>
              </div>

              {/* Driving License */}
              <label className="fl" style={{ marginTop: 12 }}>Driving License Number <b style={{ color: '#E51D2A' }}>*</b></label>
              <input
                className="kin"
                placeholder="e.g. TN01 20220001234"
                maxLength={20}
                style={{ textTransform: 'uppercase' }}
                value={appDlNumber}
                onChange={(e) => setAppDlNumber(e.target.value.toUpperCase())}
              />

              <div className="kdoc">
                <div className="row" style={{ marginBottom: 6 }}>
                  <div className="grow b sm">Driving License Document</div>
                  <span className={`pill ${appDlDoc ? 'g' : 'o'}`}>{appDlDoc ? 'Uploaded' : 'Required'}</span>
                </div>
                <label className="upload kd">
                  {uploadingDoc === 'dlDoc' ? (
                    <div style={{ padding: 14, textAlign: 'center', color: 'var(--brand)', fontWeight: 600 }}>
                      Uploading Driving License...
                    </div>
                  ) : appDlDoc ? (
                    <>
                      <img src={appDlDoc} alt="Driving License" />
                      <span className="chg">Change</span>
                    </>
                  ) : (
                    <>
                      {svg(ICONS.cam)}
                      <span>Upload photo of Driving License front</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    disabled={uploadingDoc === 'dlDoc'}
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const url = await handleWorkerFileUpload(f, 'dlDoc');
                        if (url) setAppDlDoc(url);
                      }
                    }}
                  />
                </label>
              </div>

              {/* Current Photo / Selfie */}
              <div className="sec" style={{ marginTop: 18 }}><h3>4 · Current Photo</h3></div>
              <div className="kdoc">
                <div className="row" style={{ marginBottom: 6 }}>
                  <div className="grow b sm">Live Selfie / Face Photo</div>
                  <span className={`pill ${appSelfie ? 'g' : 'o'}`}>{appSelfie ? 'Uploaded' : 'Required'}</span>
                </div>
                <label className="upload kd">
                  {uploadingDoc === 'selfie' ? (
                    <div style={{ padding: 14, textAlign: 'center', color: 'var(--brand)', fontWeight: 600 }}>
                      Uploading Live Selfie...
                    </div>
                  ) : appSelfie ? (
                    <>
                      <img src={appSelfie} alt="Selfie" />
                      <span className="chg">Change</span>
                    </>
                  ) : (
                    <>
                      {svg(ICONS.cam)}
                      <span>Upload clear face photo (no cap or glasses)</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    disabled={uploadingDoc === 'selfie'}
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const url = await handleWorkerFileUpload(f, 'selfie');
                        if (url) setAppSelfie(url);
                      }
                    }}
                  />
                </label>
              </div>

              {/* Bank Account for Direct Payouts */}
              <div className="sec" style={{ marginTop: 18 }}><h3>5 · Bank Account for Direct Payouts</h3></div>

              <label className="fl">Bank Name</label>
              <input
                className="kin"
                placeholder="e.g. HDFC Bank / State Bank of India"
                value={appBankName}
                onChange={(e) => setAppBankName(e.target.value)}
              />

              <label className="fl" style={{ marginTop: 10 }}>Branch Name</label>
              <input
                className="kin"
                placeholder="e.g. T. Nagar Branch, Chennai"
                value={appBankBranch}
                onChange={(e) => setAppBankBranch(e.target.value)}
              />

              <label className="fl" style={{ marginTop: 10 }}>Bank Account Number <b style={{ color: '#E51D2A' }}>*</b></label>
              <input
                className="kin"
                placeholder="Enter bank account number"
                type="password"
                value={appBankAccountNumber}
                onChange={(e) => setAppBankAccountNumber(e.target.value)}
              />

              <label className="fl" style={{ marginTop: 10 }}>Confirm Bank Account Number <b style={{ color: '#E51D2A' }}>*</b></label>
              <input
                className="kin"
                placeholder="Re-enter bank account number"
                value={appBankConfirmAccountNumber}
                onChange={(e) => setAppBankConfirmAccountNumber(e.target.value)}
              />

              <label className="fl" style={{ marginTop: 10 }}>IFSC Code <b style={{ color: '#E51D2A' }}>*</b></label>
              <input
                className="kin"
                placeholder="e.g. HDFC0000124"
                maxLength={11}
                style={{ textTransform: 'uppercase' }}
                value={appBankIfscCode}
                onChange={(e) => setAppBankIfscCode(e.target.value.toUpperCase())}
              />

              <label className="fl" style={{ marginTop: 10 }}>Payout UPI ID (Optional)</label>
              <input
                className="kin"
                placeholder="e.g. name@okaxis / mobile@upi"
                value={appPayoutUpi}
                onChange={(e) => setAppPayoutUpi(e.target.value)}
              />

              {/* Consent & Confirmation */}
              <label className="consent" style={{ margin: '18px 0 12px' }}>
                <input
                  type="checkbox"
                  checked={appConsent}
                  onChange={(e) => setAppConsent(e.target.checked)}
                />
                <span>I confirm that all provided documents, address details, and identification numbers belong to me. I agree to the <a href="/worker-terms" target="_blank" rel="noreferrer" style={{ color: '#1B5AA6', textDecoration: 'underline' }}>Visasra Worker Terms &amp; Agreement</a> and authorize Visasra Admin to verify these details for partner onboarding.</span>
              </label>
            </div>

            {/* Application Submit Bar */}
            <div className="bar" style={{ flexDirection: 'column', padding: '12px 16px' }}>
              <button
                type="button"
                className="btn"
                disabled={appSubmitting}
                onClick={handleSubmitApplicationForm}
              >
                {appSubmitting ? 'Submitting to Admin...' : 'Submit Application for Verification'}
              </button>
            </div>
          </div>
        )}

        {/* ============================================================= */}
        {/* SCREEN 4: KYC PENDING WAITING FOR ADMIN APPROVAL               */}
        {/* ============================================================= */}
        {/* ============================================================= */}
        {/* SCREEN 4: KYC PENDING WAITING FOR ADMIN APPROVAL               */}
        {/* ============================================================= */}
        {screen === 'kycwait' && (
          <div className="screen active">
            {/* Header */}
            <header className="kyc-header">
              <div className="kyc-header-brand">
                <div className="kyc-logo-wrap">
                  <img src="/logo.png" alt="Visasra" className="kyc-logo" />
                </div>
                <div>
                  <div className="kyc-brand-title">
                    Visasra <span>Partner Portal</span>
                  </div>
                  <div className="kyc-brand-subtitle">
                    <span className="live-dot" /> Onboarding &amp; Verification
                  </div>
                </div>
              </div>

              <div className="kyc-header-actions">
                <div className="secure-badge">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                  <span>256-Bit Encrypted</span>
                </div>
                <button
                  type="button"
                  className="kyc-signout-btn"
                  onClick={handleSignOut}
                  title="Sign out of Partner Portal"
                >
                  Sign out
                </button>
              </div>
            </header>

            {/* Scrollable Verification Body */}
            <div className="kyc-body">
              {/* Hero Status Card */}
              <div className="kyc-hero-card">
                <div className="kyc-hero-icon-wrap">
                  <div className="kyc-icon-badge">
                    <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M6 2h12M6 22h12M7 2v3.5c0 2 2.2 3.5 5 6.5-2.8 3-5 4.5-5 6.5V22M17 2v3.5c0 2-2.2 3.5-5 6.5 2.8 3 5 4.5 5 6.5V22" />
                    </svg>
                  </div>
                </div>

                <div className="kyc-status-pill">
                  <span className="pulse-beacon" />
                  Admin Review in Progress
                </div>

                <h2 className="kyc-hero-title">Application Under Verification</h2>
                <p className="kyc-hero-desc">
                  Thank you, <b>{worker?.name ? worker.name.split(' ')[0] : 'Partner'}</b>! Your onboarding details, government identity cards, and verification photos are securely lodged with the Visasra Admin Operations team.
                </p>

                <div className="kyc-estimate-banner">
                  <div className="kyc-estimate-item">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" />
                    </svg>
                    <span>Expected turnaround: <b>30–90 mins</b> during operations (9 AM – 9 PM IST)</span>
                  </div>
                  <div className="kyc-estimate-item">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><path d="M22 4L12 14.01l-3-3" />
                    </svg>
                    <span>Instant automatic activation upon admin document approval</span>
                  </div>
                </div>
              </div>

              {/* 3-Step Verification Stepper */}
              <div className="kyc-stepper-card">
                <div className="kyc-stepper-title">Verification Journey</div>
                <div className="kyc-stepper">
                  <div className="kyc-step completed">
                    <div className="kyc-step-marker">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                        <path d="M20 6L9 17l-5-5" />
                      </svg>
                    </div>
                    <div className="kyc-step-heading">Submitted</div>
                    <div className="kyc-step-sub">Profile &amp; 5 documents</div>
                  </div>

                  <div className="kyc-step-line active" />

                  <div className="kyc-step current">
                    <div className="kyc-step-marker">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" />
                      </svg>
                    </div>
                    <div className="kyc-step-heading">
                      Review <span className="step-active-tag">Active</span>
                    </div>
                    <div className="kyc-step-sub">Admin ID checks</div>
                  </div>

                  <div className="kyc-step-line" />

                  <div className="kyc-step">
                    <div className="kyc-step-marker">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                      </svg>
                    </div>
                    <div className="kyc-step-heading">Activation</div>
                    <div className="kyc-step-sub">Slots &amp; payouts</div>
                  </div>
                </div>
              </div>

              {/* Submitted Details Card */}
              <div className="kyc-dossier-card">
                <div className="kyc-dossier-header">
                  <div className="kyc-dossier-title-wrap">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                      <line x1="16" y1="13" x2="8" y2="13" />
                      <line x1="16" y1="17" x2="8" y2="17" />
                      <polyline points="10 9 9 9 8 9" />
                    </svg>
                    <div>
                      <div className="kyc-dossier-title">Submitted Application Dossier</div>
                      <div className="kyc-dossier-sub">Identity &amp; credentials on secure file</div>
                    </div>
                  </div>
                  <span className="kyc-dossier-status-badge">Locked for Review</span>
                </div>

                <div className="kyc-dossier-grid">
                  <div className="dossier-item">
                    <div className="dossier-label">Partner Name</div>
                    <div className="dossier-val bold">{worker?.name || 'On file'}</div>
                  </div>

                  <div className="dossier-item">
                    <div className="dossier-label">Primary Mobile</div>
                    <div className="dossier-val">{worker?.phone || 'On file'}</div>
                  </div>

                  <div className="dossier-item">
                    <div className="dossier-label">Alternate Mobile</div>
                    <div className="dossier-val">{worker?.altPhone || 'None specified'}</div>
                  </div>

                  <div className="dossier-item">
                    <div className="dossier-label">Aadhaar Card</div>
                    <div className="dossier-val mono">
                      {worker?.aadhaarNumber ? `XXXX XXXX ${worker.aadhaarNumber.slice(-4)}` : 'Submitted'}
                      <span className="dossier-chip secure">Encrypted</span>
                    </div>
                  </div>

                  <div className="dossier-item">
                    <div className="dossier-label">PAN Card</div>
                    <div className="dossier-val mono">
                      {worker?.panNumber ? `${worker.panNumber.slice(0, 3)}••••${worker.panNumber.slice(-1)}` : 'Submitted'}
                      <span className="dossier-chip verified">Tax ID</span>
                    </div>
                  </div>

                  <div className="dossier-item">
                    <div className="dossier-label">Driving License</div>
                    <div className="dossier-val mono">
                      {worker?.drivingLicenseNumber ? `${worker.drivingLicenseNumber.slice(0, 4)}••••` : 'Submitted'}
                      <span className="dossier-chip verified">Active</span>
                    </div>
                  </div>

                  <div className="dossier-item full-width">
                    <div className="dossier-label">Current Residential Address</div>
                    <div className="dossier-val address-text">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" />
                        <circle cx="12" cy="9.5" r="2.5" />
                      </svg>
                      <span>{worker?.currentAddress || 'On file with application'}</span>
                    </div>
                  </div>
                </div>

                {/* Uploaded Documents List */}
                <div className="kyc-docs-strip">
                  <div className="kyc-docs-strip-label">Verified Attachments Uploaded:</div>
                  <div className="kyc-docs-tags">
                    <span className="doc-tag">✓ Aadhaar Front</span>
                    <span className="doc-tag">✓ Aadhaar Back</span>
                    <span className="doc-tag">✓ PAN Card</span>
                    <span className="doc-tag">✓ Driving License</span>
                    <span className="doc-tag">✓ Partner Photo</span>
                  </div>
                </div>
              </div>

              {/* Action Area */}
              <div className="kyc-action-card">
                <button
                  type="button"
                  className="kyc-refresh-btn"
                  disabled={checkingKyc}
                  onClick={() => checkKycStatus(false)}
                >
                  <svg
                    className={checkingKyc ? 'spin' : ''}
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                  >
                    <path d="M23 4v6h-6" />
                    <path d="M1 20v-6h6" />
                    <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                  </svg>
                  <span>{checkingKyc ? 'Checking Approval Status...' : 'Check Approval Status'}</span>
                </button>

                <div className="kyc-refresh-meta">
                  <span>Refreshes automatically every 25s</span>
                  {lastKycCheck && (
                    <span> · Checked at {lastKycCheck.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                  )}
                </div>

                <div className="kyc-support-box">
                  <div className="kyc-support-text">
                    <b>Need quick approval or have questions?</b>
                    <span>Connect directly with the Visasra Partner Onboarding Desk.</span>
                  </div>
                  <a
                    href={`mailto:visasratechnologies@gmail.com?subject=${encodeURIComponent(`Partner Application Status Inquiry - ${worker?.name || 'Partner'}`)}`}
                    className="kyc-support-btn"
                  >
                    Email Support Desk
                  </a>
                </div>

                <button
                  type="button"
                  className="kyc-signout-bottom-btn"
                  onClick={handleSignOut}
                >
                  Sign out of this session
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================= */}
        {/* SCREEN 5: KYC REJECTED                                        */}
        {/* ============================================================= */}
        {screen === 'kycrej' && (
          <div className="screen active">
            {/* Header */}
            <header className="kyc-header">
              <div className="kyc-header-brand">
                <div className="kyc-logo-wrap">
                  <img src="/logo.png" alt="Visasra" className="kyc-logo" />
                </div>
                <div>
                  <div className="kyc-brand-title">
                    Visasra <span>Partner Portal</span>
                  </div>
                  <div className="kyc-brand-subtitle">
                    Verification Feedback
                  </div>
                </div>
              </div>

              <div className="kyc-header-actions">
                <button
                  type="button"
                  className="kyc-signout-btn"
                  onClick={handleSignOut}
                >
                  Sign out
                </button>
              </div>
            </header>

            <div className="kyc-body">
              <div className="kyc-rej-card">
                <div className="kyc-rej-icon-badge">
                  <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5v.5" />
                  </svg>
                </div>

                <h2 className="kyc-hero-title" style={{ color: '#991B1B' }}>Documents Require Correction</h2>
                <p className="kyc-hero-desc">
                  Our admin team reviewed your submitted documents and noticed some items that need correction before account activation.
                </p>

                <div className="kyc-rej-reason-box">
                  <div className="kyc-rej-reason-label">Admin Verification Note:</div>
                  <div className="kyc-rej-reason-text">
                    {worker?.kycReason?.trim()
                      ? worker.kycReason
                      : 'Your application requires updated verification details before activation. Please review your details and resubmit below, or tap Refresh Status to check for an updated note.'}
                  </div>
                </div>

                <button
                  type="button"
                  className="kyc-refresh-btn"
                  style={{ width: '100%' }}
                  onClick={() => setScreen('kycform')}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                  </svg>
                  <span>Update Application &amp; Resubmit</span>
                </button>
              </div>

              <div className="kyc-support-box">
                <div className="kyc-support-text">
                  <b>Need help understanding the feedback?</b>
                  <span>Contact our onboarding support team via email.</span>
                </div>
                <a
                  href={`mailto:visasratechnologies@gmail.com?subject=${encodeURIComponent(`Partner Application Resubmission Help - ${worker?.name || 'Partner'}`)}`}
                  className="kyc-support-btn"
                >
                  Email Support Team
                </a>
              </div>

              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  className="kyc-signout-bottom-btn"
                  style={{ flex: 1, color: '#0B4F9C', borderColor: '#BFDBFE', background: '#EFF6FF' }}
                  disabled={checkingKyc}
                  onClick={() => checkKycStatus(false)}
                >
                  {checkingKyc ? 'Checking...' : 'Refresh Status & Note'}
                </button>
                <button
                  type="button"
                  className="kyc-signout-bottom-btn"
                  style={{ flex: 1 }}
                  onClick={handleSignOut}
                >
                  Sign out
                </button>
              </div>
            </div>
          </div>
        )}

          </div>
        </div>
      )}

        {/* ============================================================= */}
        {/* FULLSCREEN IMAGE ZOOM MODAL                                   */}
        {/* ============================================================= */}
        {zoomImg && (
          <div className="zoom" onClick={() => setZoomImg(null)}>
            <img src={zoomImg} alt="" />
            <span>Tap anywhere to close</span>
          </div>
        )}

        {/* ============================================================= */}
        {/* TOAST NOTIFICATION                                            */}
        {/* ============================================================= */}
        <div
          id="toast"
          className={`${toastMsg ? 'show' : ''} ${toastMsg && /error|failed|incorrect|invalid|not found|no account|warning/i.test(toastMsg)
            ? 'toast-error'
            : toastMsg && /success|congratulations|welcome|approved|verified|credited|complete|filled/i.test(toastMsg)
              ? 'toast-success'
              : ''
            }`}
          role="status"
        >
          {toastMsg && (
            <span className="toast-ico">
              {/error|failed|incorrect|invalid|not found|no account|warning/i.test(toastMsg)
                ? '✕'
                : /success|congratulations|welcome|approved|verified|credited|complete|filled/i.test(toastMsg)
                  ? '✓'
                  : 'ℹ'}
            </span>
          )}
          <span>{toastMsg}</span>
        </div>
    </>
  );
}
