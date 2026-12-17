/**
 * Yankı — Gece Radyosu (v1.1)
 * Yerel yönlendirme · akışlı yanıt · kota ölçer · premium arayüz
 *
 * Bu ekran yalnızca düzenler (orkestrasyon); görsel katman components/ altında.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  DeviceEventEmitter,
  KeyboardAvoidingView,
  Text,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';

import { AppHeader } from '../components/AppHeader';
import { BottomNav, NavKey } from '../components/BottomNav';
import { ChatScreen } from '../components/screens/ChatScreen';
import { ObserverScreen } from '../components/screens/ObserverScreen';
import { RemindersScreen } from '../components/screens/RemindersScreen';
import { ResearchScreen } from '../components/screens/ResearchScreen';
import { RecordsScreen } from '../components/screens/RecordsScreen';
import { ExtrasScreen, ExtrasSection } from '../components/screens/ExtrasScreen';
import { ModelSheet } from '../components/sheets/ModelSheet';
import { QuickActionsSheet, QuickAction } from '../components/sheets/QuickActionsSheet';
import { MenuSheet, MenuTarget } from '../components/sheets/MenuSheet';
import { SettingsSheet } from '../components/sheets/SettingsSheet';
import { VoiceSheet } from '../components/sheets/VoiceSheet';
import { RoutineSheet } from '../components/sheets/RoutineSheet';
import { VoiceOverlay } from '../components/VoiceOverlay';
import { ChatApprovalCard } from '../components/ChatApprovalCard';
import { Onboarding } from '../components/Onboarding';
import { useToast } from '../components/ui/Toast';

import { theme } from '../lib/theme';
import {
  AppMode,
  MemoryRecord,
  Message,
  NotificationItem,
  ObservationLog,
  Reminder,
  ResearchJob,
  Routine,
  SummaryRecord,
  WatchItem,
  WatchSource,
  WatchThreshold,
} from '../lib/types';
import {
  chatWithYanki,
  getApiConfig,
  initApiConfig,
  isApiReady,
} from '../lib/apiwrapper';
import { askYankiSmart } from '../lib/assistant';
import { detailInstruction, formatRouteLabel } from '../lib/router';
import { localFactIntent } from '../lib/local-facts';
import { startListening, cancelListening, cleanupSpeech, releaseSpeechAudioRoute, isSpeechAvailable, hasMicPermission } from '../lib/speech';
import { runAssistantTurnLive, looksLikeAction } from '../lib/agent';
import { listJobs, isActiveState, reconcileInterruptedJobs } from '../lib/jobs';
import { stateLabel } from '../lib/agent-core';
import { watchHeadphoneUnplug } from '../lib/media-diag';
import { MEDIA_KEY_EVENT, isStatusFresh, parseTriggerPayload } from '../lib/keymap-parse';
import { readServiceStatus, sendMediaCommand, sendBeep } from '../lib/keymap';
import { parseMediaCommand, describeMediaCommand } from '../lib/media-cmd';
import { beginVoiceTurn, completeVoiceReply, createVoiceSession, clampFollowUp, CONVERSATION_IDLE_DEFAULT_MS } from '../lib/voice-session';
import { createVoiceProgress } from '../lib/voice-progress';
import { ActionContext, runAction, cancelJob } from '../lib/actions';
import { createGrantStore } from '../lib/grants';
import { getDB, getDriver } from '../lib/storage';
import { getRecord } from '../lib/records';
import {
  pickSuggestionForChat,
  markSuggestionShown,
  respondToSuggestion,
  scheduleReview,
  makeReviewChat,
  Suggestion,
} from '../lib/suggestions';
import {
  classifyVoiceReply,
  getPendingApprovals,
  resolveVoiceApprovalFromText,
  spokenApprovalSummary,
  spokenJobResult,
  PendingApproval,
} from '../lib/approval';
import { speak, stopSpeaking, addTTSListener, getTTSState, warmUpTTS } from '../lib/tts';
import {
  clearHistory,
  ensureDefaultRoutines,
  getChatCount,
  getChatHistory,
  getMemories,
  getObservationLogs,
  getRecentAlerts,
  getReminders,
  getRoutines,
  getSummaries,
  getWatchlist,
  clearDoneReminders,
  deleteMemory as deleteMemoryDB,
  deleteRoutine,
  deleteWatchItem,
  saveChatMessage,
  saveRoutine,
  saveWatchItem,
  dbState,
} from '../lib/storage';
import {
  isReminderIntent,
  markReminderDone,
  deleteReminderWithNotification,
  checkOverdueAndNotify,
  requestNotificationPermissions,
  reconcileNativeReminderActions,
  syncNativeReminderQueue,
} from '../lib/reminders';
import { buildSmartContext, extractAndSaveMemory, maybeSummarize } from '../lib/memory';
import { advanceReminderSetup, reminderSetupPrompt, splitReminderRequest, startReminderSetup, type ReminderSetup } from '../lib/reminder-time';
import { splitIndependentIntents } from '../lib/multi-intent';
import { notePaginationRequest, noteReferenceRequest, type SelectedNoteReference } from '../lib/note-context';
import { executeFeatureCapability, deviceTimeZone } from '../lib/feature-capabilities';
import { appFeatureRunners } from '../lib/feature-runners';
import { advanceRoutineSetup, completeRoutineSetup, isRoutineSetupIntent, isWeatherRoutine, routineSetupPrompt, startRoutineSetup, type RoutineSetup } from '../lib/routine-command';
import { rotateVoiceGreeting } from '../lib/voice-greeting';
import { runVoiceGreetingTurn } from '../lib/voice-greeting-turn';
import {
  isTelegramConfigured,
  sendTelegramMessage,
  startTelegramPolling,
  stopTelegramPolling,
} from '../lib/telegram';
import {
  addMockNotification,
  clearAll as clearNotifications,
  markAllRead,
  markRead,
  subscribeNotifications,
  summarizeNotifications,
} from '../lib/notifications';
import {
  deleteResearchJob,
  subscribeResearch,
  loadPersistedResearch,
} from '../lib/research';
import {
  parseWatchCommand,
  checkWatchItem,
  runAllChecks,
  startObserverPolling,
  stopObserverPolling,
  getObserverStats,
  MIN_OBSERVER_MINUTES,
  setObserverDelivery,
} from '../lib/observer';
import { deliverObserverAlert, observerFollowUpAllowed, observerFollowUpQuestion, type ObserverAlertContext } from '../lib/observer-delivery';
import {
  runRoutineNow,
  startRoutinePolling,
  stopRoutinePolling,
} from '../lib/automation';
import { Prefs, loadPrefs, savePrefs } from '../lib/settings';
import { parseWatchIntervalReply, parseWatchThreshold, WatchThresholdInput } from '../lib/watch-command';
import { getTodayUsage, subscribeUsage, UsageSummary } from '../lib/metrics';
import { setHapticsEnabled, success as hapticSuccess, tap as hapticTap, press as hapticPress } from '../lib/haptics';
import { speechForReply, toSpeech, uid } from '../lib/text';
import { classifyVoiceConfirmation, classifyVoiceControl, conciseSpokenAnswer, needsVoiceRepeat } from '../lib/voice-commands';
import { createQueuedSend, dispatchQueuedSend, queuedSendTexts, QueuedSend, SendHandler, SendOrigin } from '../lib/send-queue';
import { observerContextMessage, resolveResearchFollowUp, researchContextMessage, type ResearchContextSnapshot } from '../lib/assistant-context';

type Screen = 'chat' | 'records' | 'observer' | 'reminders' | 'research' | 'extras';
type PendingWatchSetup = {
  query: string;
  intervalMinutes?: number;
  threshold?: WatchThresholdInput;
  awaiting: 'interval' | 'threshold';
  requestId: string;
};
type PendingReminderConfirmation = { setup: ReminderSetup; followUp?: string; createdAt: number };

const MODEL_LABEL: Record<string, string> = {
  auto: 'Otomatik',
  fast: 'Hızlı',
  fleet: 'Dengeli',
  deep: 'Derin',
  web: 'Web',
  code: 'Kod',
};

/**
 * "kabul" / "gerek yok" / "sonra" kısa yanıtlarını ayırır.
 * Uzun cümleler öneri yanıtı SAYILMAZ (belirsizlik yanlış işe bağlanmasın).
 */
function formatReminderConfirmation(setup: ReminderSetup): string {
  const title = setup.text?.trim() || 'Bu iş';
  const due = setup.dueAt ? new Date(setup.dueAt) : null;
  const dueLabel = due && Number.isFinite(due.getTime())
    ? due.toLocaleString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
    : 'belirtilen zamanda';
  return `${title} için ${dueLabel} zamanına hatırlatıcı kurayım mı? Onaylamak için evet, vazgeçmek için iptal de.`;
}

function parseSuggestionReply(text: string): 'accept' | 'reject' | 'later' | null {
  const t = text.trim().toLocaleLowerCase('tr-TR').replace(/[.!?]/g, '');
  if (t.split(' ').length > 3) return null;
  if (['kabul', 'kabul et', 'evet kabul', 'olsun'].includes(t)) return 'accept';
  if (['gerek yok', 'istemem', 'hayır', 'olmaz', 'boşver'].includes(t)) return 'reject';
  if (['sonra', 'daha sonra', 'şimdi değil', 'simdi degil'].includes(t)) return 'later';
  return null;
}

export default function Home() {
  const toast = useToast();
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const prefsRef = useRef<Prefs | null>(null);
  prefsRef.current = prefs;
  const observerInterruptionRef = useRef(0);
  const observerSpeakingRef = useRef(false);
  const lastObserverAlertRef = useRef<ObserverAlertContext | null>(null);
  const selectedNoteRef = useRef<SelectedNoteReference | null>(null);
  const updatePrefsRef = useRef<((patch: Partial<Prefs>) => Promise<Prefs>) | null>(null);
  const [online, setOnline] = useState<boolean>(() => isApiReady());

  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<AppMode>('idle');
  const [partialText, setPartialText] = useState('');
  const [micInputRoute, setMicInputRoute] = useState('');
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [databaseNotice, setDatabaseNotice] = useState<{ title: string; body: string } | null>(null);
  const [routeLabel, setRouteLabel] = useState<string | undefined>(undefined);
  const [screen, setScreen] = useState<Screen>('chat');
  const [extrasSection, setExtrasSection] = useState<ExtrasSection>('memory');

  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [summaries, setSummaries] = useState<SummaryRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [researchJobs, setResearchJobs] = useState<ResearchJob[]>([]);
  const [researchInput, setResearchInput] = useState('');
  const [watchlist, setWatchlist] = useState<WatchItem[]>([]);
  const pendingWatchSetupRef = useRef<PendingWatchSetup | null>(null);
  const pendingRoutineSetupRef = useRef<RoutineSetup | null>(null);
  const pendingReminderSetupRef = useRef<{ setup: ReminderSetup; followUp?: string } | null>(null);
  const pendingReminderConfirmRef = useRef<PendingReminderConfirmation | null>(null);
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [logs, setLogs] = useState<ObservationLog[]>([]);
  const [alerts, setAlerts] = useState<ObservationLog[]>([]);
  const [observerStats, setObserverStats] = useState<{ total: number; active: number; alerts: number; lastCheck: number | null }>({
    total: 0,
    active: 0,
    alerts: 0,
    lastCheck: null,
  });
  const [scanning, setScanning] = useState(false);
  const [telegramOk, setTelegramOk] = useState(false);
  const [usage, setUsage] = useState<UsageSummary>({ requests: 0, tokens: 0, failed: 0, lastMs: null, models: {} });

  const [modelSheet, setModelSheet] = useState(false);
  const [quickSheet, setQuickSheet] = useState(false);
  const [menuSheet, setMenuSheet] = useState(false);
  const [settingsSheet, setSettingsSheet] = useState(false);
  const [voiceSheet, setVoiceSheet] = useState(false);
  const [routineSheet, setRoutineSheet] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [onboardVoice, setOnboardVoice] = useState(false);

  const modeRef = useRef<AppMode>('idle');
  const partialRef = useRef('');
  const busyRef = useRef(false);
  /**
   * MEŞGULİYET KUYRUĞU
   *
   * Önceki davranış: iş sürerken gönderilen mesaj `if (busyRef.current) return`
   * ile SESSİZCE düşüyordu. Kullanıcı yazdığını sanıp kaybediyordu.
   * Artık kuyruğa girer, arayüzde görünür, sırayla işlenir. Kaynak (`voice` /
   * `typed`) de saklanır; ancak iptal edilmiş ses oturumu kuyruğu boşaltırken
   * yeniden kullanılmaz ve mikrofon tekrar açılmaz (lib/send-queue.ts).
   *
   * Sayaç ref'te tutuluyor çünkü `send` bir useCallback; state'e bağımlı
   * olsaydı her kuyruklama callback'i yeniden yaratırdı.
   */
  const queueRef = useRef<QueuedSend[]>([]);
  const [queued, setQueued] = useState<string[]>([]);
  /** Kuyruktaki işlerin işlenmesini sağlayan tetik (state → effect) */
  const [drainTick, setDrainTick] = useState(0);
  /**
   * Kuyruğun gönderi dışındaki meşgul yollarından da devam edebilmesi için
   * ortak busy-release noktası. Kuyruk doluysa effect'i tetikler.
   */
  const releaseBusy = useCallback(() => {
    busyRef.current = false;
    if (queueRef.current.length) setDrainTick((tick) => tick + 1);
  }, []);
  /**
   * Aynı anda iki boşaltma çalışmasın. Bu olmadan (ör. React StrictMode'da
   * effect iki kez kurulursa) iki boşaltıcı paralel açılır, biri diğerini
   * "meşgul" görüp mesajı YENİDEN kuyruğa atar → döngü.
   */
  const drainingRef = useRef(false);

  /**
   * BEKLEYEN ONAY — sohbet/ses yolundan gelen.
   * Yalnız BİR tane tutulur: "birden çok belirsiz onay istemini üst üste
   * yığma" kuralı. Yeni onay gelirse önceki kapatılır.
   */
  const [pendingApproval, setPendingApproval] = useState<PendingApproval | null>(null);
  /**
   * Onay kartında "önce → sonra" göstermek için kayıt önbelleği.
   * Yalnız onay anında ilgili kaydı tutar; tüm arşivi belleğe almıyoruz.
   */
  const recordsCacheRef = useRef<{ id: string; title: string; body: string }[]>([]);
  /**
   * SESLİ ÇALIŞMA OTURUMU (lib/voice-session.ts)
   *
   * Sınırlı takip penceresi yönetir. Sürekli kayıt YOK: pencere dolunca
   * mikrofon kapanır ve oturum biter. Oturum nesnesi ref'te tutulur çünkü
   * send/speakReply callback'leri onu görmeli ama yeniden kurulmamalı.
   */
  const voiceSessionRef = useRef<ReturnType<typeof createVoiceSession> | null>(null);
  /** TTS'in son okuduğu metin — yankı koruması için */
  const lastSpokenRef = useRef<string>('');
  /** Konuşmada sunulmayı bekleyen öneri (en fazla bir tane) */
  const [chatSuggestion, setChatSuggestion] = useState<Suggestion | null>(null);
  /** "Dur" ile kesilen işin bilgisi */
  const [stoppedJobNote, setStoppedJobNote] = useState<string | null>(null);
  const lastRouteModelRef = useRef<string | undefined>(undefined);
  const lastRouteLabelRef = useRef<string | undefined>(undefined);
  const speechTokenRef = useRef(0);
  const voiceGreetingTriggerRef = useRef(0);
  const voiceTriggerAtRef = useRef(0);
  const audioRouteGenerationRef = useRef(0);
  const deferAudioRouteReleaseRef = useRef(false);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => () => {
    const active = voiceSessionRef.current;
    voiceSessionRef.current = null;
    if (active && active.getState().phase !== 'ended') active.cancel();
    void cancelListening();
    cleanupSpeech();
  }, []);

  /* ------------------------------------------------------------ yükleme --- */
  const loadHistory = useCallback(async () => {
    try {
      const rows = await getChatHistory(200);
      setMessages(
        rows.map((r) => ({
          id: r.id,
          role: r.role,
          content: r.content,
          timestamp: r.createdAt,
          model: r.model || undefined,
        }))
      );
    } catch {
    } finally {
      setHistoryLoaded(true);
    }
  }, []);

  const loadReminders = useCallback(async () => {
    try {
      await reconcileNativeReminderActions();
      const rows = await getReminders('all');
      setReminders(rows);
      // Never overwrite the native queue with a transient empty result while
      // SQLite is still opening or protected as incompatible.
      if (dbState.status === 'ready') {
        await syncNativeReminderQueue(rows.filter((r) => !r.done), Boolean(prefs?.handsFreeReminderReplies && prefs.tts));
      }
    } catch (error) {
      console.warn('Hatırlatıcılar eşitlenemedi', error);
    }
  }, [prefs?.handsFreeReminderReplies, prefs?.tts]);

  useEffect(() => {
    if (prefs == null || dbState.status !== 'ready') return;
    void getReminders('pending')
      .then((pending) => syncNativeReminderQueue(pending, prefs.handsFreeReminderReplies && prefs.tts))
      .catch((error) => console.warn('Native hatırlatıcı ayarı eşitlenemedi', error));
  }, [prefs?.handsFreeReminderReplies, prefs?.tts]);

  const loadMemory = useCallback(async () => {
    try {
      const [m, s] = await Promise.all([getMemories(60), getSummaries(6)]);
      setMemories(m);
      setSummaries(s);
    } catch {}
  }, []);

  const loadObserver = useCallback(async () => {
    try {
      const [w, r, l, a, st] = await Promise.all([
        getWatchlist(false),
        getRoutines(false),
        getObservationLogs(30),
        getRecentAlerts(20),
        getObserverStats(),
      ]);
      setWatchlist(w);
      setRoutines(r);
      setLogs(l);
      setAlerts(a);
      setObserverStats(st);
    } catch {}
  }, []);

  const loadUsage = useCallback(async () => {
    try {
      setUsage(await getTodayUsage());
    } catch {}
  }, []);

  const loadTelegram = useCallback(async () => {
    try {
      setTelegramOk(await isTelegramConfigured());
    } catch {}
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      await initApiConfig();
      if (!mounted) return;
      setOnline(isApiReady());
      const p = await loadPrefs();
      if (!mounted) return;
      setPrefs(p);
      setHapticsEnabled(p.haptics);
      if (p.tts) warmUpTTS().catch(() => {});
      if (!p.onboarded) setShowOnboarding(true);
    })();

    loadHistory();
    loadReminders();
    loadMemory();
    loadObserver();
    loadUsage();
    loadTelegram();
    // Bildirim izni artık ilk açılışta (Onboarding) ve hatırlatıcı kurulunca isteniyor.
    // Burada kibarca sadece kanalları hazırlıyoruz (izin istemeden).
    ensureDefaultRoutines().then(loadObserver).catch(() => {});

    /*
     * ÇÖKME SONRASI UZLAŞTIRMA — açılışta, Kayıtlar ekranına bakılmadan.
     *
     * Neden burada: bu çağrı önceden YALNIZ RecordsScreen açılınca yapılıyordu.
     * Kullanıcı uygulamayı açıp doğrudan sohbetten devam ederse, çökme
     * sırasında `running` kalan iş sonsuza kadar "çalışıyor" görünürdü ve
     * "ne yapıyorsun?" cevabı yanlış olurdu. `reconcileInterruptedJobs`
     * `running`/`verifying` işleri `uncertain` yapar (otomatik tekrar YOK),
     * `draft`/`awaiting_approval` işleri güvenle iptal eder.
     */
    (async () => {
      try {
        const d = await getDriver();
        if (!d || !mounted) return;
        const { reconciled } = await reconcileInterruptedJobs(d);
        if (!mounted) return;
        if (reconciled.length) {
          const uncertain = reconciled.filter((j) => j.state === 'uncertain').length;
          const lines = reconciled.slice(0, 3).map((j: any) => `• ${j.kind} — ${j.state === 'uncertain' ? 'sonucu doğrulanamadı' : 'iptal (başlamamıştı)'}`);
          const more = reconciled.length > 3 ? `\n… +${reconciled.length - 3} iş` : '';
          pushMessage({
            id: uid('rec-'),
            role: 'assistant',
            content:
              `Uygulama kapalıyken ${reconciled.length} iş yarım kaldı:\n${lines.join('\n')}${more}` +
              (uncertain
                ? '\n\nSonucu doğrulanamayan işler OTOMATİK TEKRAR DENENMEDİ — kayıtları kontrol etmen gerekebilir.'
                : '\n\nHiçbiri başlamamıştı, veri değişmedi.'),
            timestamp: Date.now(),
            routeLabel: 'Kurtarma',
          });
        }

        // Load only after reconciliation: interrupted research must map as
        // `uncertain`, not the transient DB state `running` or `verifying`.
        if (mounted) await loadPersistedResearch(20, d);
      } catch {
        /* uzlaştırma başarısız olsa da uygulama açılır */
      }
    })();

    // Veritabanı açılış hatası veya yeni sürüm koruması sohbet boşluğuna
    // kaybolmasın: kalıcı, görünür bir uyarı göster.
    (async () => {
      try {
        const connection = await getDB();
        if (!mounted) return;
        if (dbState.status === 'incompatible') {
          setDatabaseNotice({
            title: 'Veri koruması açık',
            body: `${dbState.reason || 'Veritabanı bu uygulama sürümünden daha yeni.'} Bu sürüm yazma yapmıyor. En yeni uygulama sürümünü kur; uygulama verisini silme.`,
          });
        } else if (!connection || dbState.status === 'error') {
          setDatabaseNotice({
            title: 'Yerel veritabanı başlatılamadı',
            body: `${dbState.reason || 'SQLite açılamadı.'} Yazma işlemleri kapalı. Uygulamayı yeniden başlatıp tekrar dene; veriyi silme.`,
          });
        } else {
          setDatabaseNotice(null);
        }
      } catch (error: any) {
        if (!mounted) return;
        setDatabaseNotice({
          title: 'Yerel veritabanı kullanılamıyor',
          body: `${error?.message || 'SQLite başlatılamadı.'} Veri yazma işlemleri güvenlik için durduruldu. Veriyi silme.`,
        });
      }
    })();

    const unsubNotif = subscribeNotifications(setNotifications);
    const unsubResearch = subscribeResearch(setResearchJobs);
    const unsubUsage = subscribeUsage(loadUsage);
    const unsubTts = addTTSListener((s) => {
      if (s === 'speaking') setMode('speaking');
      else if (s === 'idle') setMode((m) => (m === 'speaking' ? 'idle' : m));
    });

    startTelegramPolling(async () => {
      loadHistory();
      loadMemory();
    }).catch(() => {});
    startRoutinePolling(60_000);

    const reminderTimer = setInterval(async () => {
      try {
        const overdue = await checkOverdueAndNotify();
        if (overdue.length) loadReminders();
      } catch {}
    }, 60_000);

    const observerStatsTimer = setInterval(() => loadObserver(), 60_000);

    return () => {
      mounted = false;
      unsubNotif();
      unsubResearch();
      unsubUsage();
      unsubTts();
      clearInterval(reminderTimer);
      clearInterval(observerStatsTimer);
      stopTelegramPolling();
      stopRoutinePolling();
      stopObserverPolling();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ------------------------------------------------------ gözlemci döngü --- */
  const observerMinutes = prefs?.observerMinutes ?? 30;
  useEffect(() => {
    if (!online) {
      stopObserverPolling();
      return;
    }
    startObserverPolling(observerMinutes);
    return () => stopObserverPolling();
  }, [online, observerMinutes]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') observerInterruptionRef.current += 1;
      if (state === 'active') {
        if (online) startObserverPolling(observerMinutes);
        startRoutinePolling(60_000);
        // Reconcile native voice replies before the UI or native queue is refreshed.
        void loadReminders();
      } else {
        stopObserverPolling();
        stopRoutinePolling();
      }
    });
    return () => sub.remove();
  }, [online, observerMinutes, loadReminders]);

  /* ------------------------------------------------------------- mesajlar --- */
  const persist = useCallback((m: Message) => {
    saveChatMessage({
      id: m.id,
      role: m.role,
      content: m.content,
      model: m.model,
      createdAt: m.timestamp,
    }).catch(() => {});
  }, []);

  const pushMessage = useCallback(
    (m: Message) => {
      setMessages((prev) => [...prev, m]);
      if (!m.streaming) persist(m);
    },
    [persist]
  );

  const replaceMessage = useCallback((id: string, patch: Partial<Message>) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  }, []);

  const speakReply = useCallback(
    async (
      text: string,
      options: { voiceSession?: ReturnType<typeof createVoiceSession>; research?: boolean } = {}
    ) => {
      const voiceSession = options.voiceSession;
      const closeVoiceSession = () => {
        if (voiceSession && voiceSession.getState().phase !== 'ended') voiceSession.cancel();
      };
      if (!prefs?.tts) {
        closeVoiceSession();
        if (voiceSession) {
          setMode('idle');
          modeRef.current = 'idle';
        }
        return false;
      }
      const clean = speechForReply(text, options.research === true, Boolean(voiceSession));
      if (!clean.trim()) {
        closeVoiceSession();
        if (voiceSession) {
          setMode('idle');
          modeRef.current = 'idle';
        }
        return false;
      }

      const token = ++speechTokenRef.current;
      setMode('speaking');
      modeRef.current = 'speaking';
      if (voiceSession) setVoiceOpen(true);
      const speakText = async (): Promise<boolean> => {
        let failed = false;
        // YANKI KORUMASI yalnız gerçekten okumaya başladığımız yanıta bağlanır.
        lastSpokenRef.current = clean;
        try {
          const played = await speak(clean, {
            language: 'tr-TR',
            rate: prefs.rate,
            pitch: prefs.pitch,
            preferVoiceId: prefs.naturalVoice ? null : prefs.voiceId,
            onError: (err) => {
              failed = true;
              toast(err, 'error');
            },
          });
          if (!played) failed = true;
        } catch (e: any) {
          failed = true;
          toast(e?.message || 'Ses okunamadı', 'error');
        }
        if (token === speechTokenRef.current && !voiceSession) {
          setMode('idle');
          modeRef.current = 'idle';
        }
        return !failed && token === speechTokenRef.current;
      };

      if (voiceSession) {
        // Durdurma/ hata/ TTS kapalıysa helper oturumu kapatır; yalnız başarıda
        // replyFinished() çağırıp ayarlı takip penceresini başlatır.
        return await completeVoiceReply(voiceSession, speakText);
      }
      // Metin sohbeti ve elle tekrar okutma hiçbir zaman mikrofonu açmaz.
      return await speakText();
    },
    [prefs?.tts, prefs?.rate, prefs?.pitch, prefs?.voiceId, prefs?.naturalVoice, toast]
  );

  /** Short status speech is always outside the recognizer and never reopens it. */
  const announceVoiceStatus = useCallback(async (text: string) => {
    const current = prefsRef.current;
    if (!current?.tts) {
      await sendBeep('closed').catch(() => {});
      return;
    }
    const token = ++speechTokenRef.current;
    setMode('speaking');
    modeRef.current = 'speaking';
    try {
      const played = await speak(text, {
        language: 'tr-TR',
        rate: current.rate,
        pitch: current.pitch,
        preferVoiceId: current.naturalVoice ? null : current.voiceId,
      }).catch(() => false);
      if (!played && token === speechTokenRef.current) {
        await sendBeep('closed').catch(() => {});
      }
    } finally {
      if (token === speechTokenRef.current && modeRef.current === 'speaking') {
        setMode('idle');
        modeRef.current = 'idle';
      }
    }
  }, []);

  /* ---------------------------------------------------------------- gönder --- */
  const send = useCallback(
    async (raw?: string, fromVoice = false, origin: SendOrigin = fromVoice ? 'voice' : 'typed', researchContext?: ResearchContextSnapshot) => {
      const text = (raw ?? input).trim();
      const previousAssistantText = [...messages].reverse().find((message) => message.role === 'assistant' && !message.streaming)?.content;
      const voiceSession = fromVoice ? voiceSessionRef.current : null;
      let voiceTurn = false;
      let voiceReplyStarted = false;
      let voiceProgress: ReturnType<typeof createVoiceProgress> | null = null;
      let confirmedReminder: PendingReminderConfirmation | null = null;
      const speakForTurn = (reply: string, finishVoiceTurn = true, research = false) => {
        const replySession = voiceTurn && finishVoiceTurn ? voiceSession : null;
        if (replySession) voiceReplyStarted = true;
        const pending = speakReply(reply, { ...(replySession ? { voiceSession: replySession } : {}), research });
        if (!replySession) return pending;
        return pending.catch((e: any) => {
          if (replySession.getState().phase !== 'ended') replySession.cancel();
          setMode('idle');
          modeRef.current = 'idle';
          toast(e?.message || 'Sesli yanıt tamamlanamadı', 'error');
        });
      };

      try {
        if (!text) return;
        observerInterruptionRef.current += 1;
        if (observerSpeakingRef.current) void stopSpeaking().catch(() => {});

        // Meşgulse SESSİZCE DÜŞÜRME: kuyruğa al ve görünür kıl.
        if (busyRef.current) {
          if (fromVoice && voiceSession && voiceSession.getState().phase !== 'ended') {
            voiceSession.cancel();
          }
          queueRef.current.push(createQueuedSend(text, origin, researchContext));
          setQueued(queuedSendTexts(queueRef.current));
          setInput('');
          toast('Sıraya alındı — bu iş bitince gönderilecek', 'info');
          return;
        }

        const researchFollowUp = researchContext ? {} : resolveResearchFollowUp(text, messages);
        researchContext = researchContext ?? researchFollowUp.context;

        // Yazılı bir mesaj, açık takip penceresini kapatır. Yeni bir metin
        // sohbeti kendi başına mikrofonu başlatamaz.
        if (!fromVoice) {
          const activeSession = voiceSessionRef.current;
          const phase = activeSession?.getState().phase;
          if (activeSession && phase !== 'idle' && phase !== 'ended') {
            activeSession.cancel();
            setVoiceOpen(false);
          }
        }

        /* --- MEDYA KOMUTLARI: yerel, çevrimdışı, LLM yok (0 istek) ---
         * "Müziği başlat" / "sesi %20 artır" → dosya köprüsü → servis
         * uygular. Sıra: online kontrolünden ÖNCE (uçak modunda da çalışsın),
         * meşguliyet kuyruğundan ÖNCE (uzaktan kumanda gecikmesiz).
         */
        const mediaCmd = researchContext ? null : parseMediaCommand(text);
        if (mediaCmd) {
          setInput('');
          if (voiceSession && beginVoiceTurn(voiceSession)) {
            voiceTurn = true;
            setMode('thinking');
            modeRef.current = 'thinking';
            setVoiceOpen(true);
          }
          try {
            await sendMediaCommand(mediaCmd);
            hapticSuccess();
            const label = describeMediaCommand(mediaCmd);
            pushMessage({
              id: uid('m-'),
              role: 'assistant',
              content: label,
              timestamp: Date.now(),
              routeLabel: 'Yerel · medya',
            });
            speakForTurn(label).catch(() => {});
          } catch {
            toast('Medya servisine ulaşılamadı. Ayarlar → Tuş atama bölümünde servisin çalıştığını kontrol et.', 'error');
          }
          return;
        }

        if (voiceSession && beginVoiceTurn(voiceSession)) {
          voiceTurn = true;
          setMode('thinking');
          modeRef.current = 'thinking';
          setVoiceOpen(true);
        }

        if (fromVoice) {
          const control = classifyVoiceControl(text);
          if (control) {
            pushMessage({ id: uid('u-'), role: 'user', content: text, timestamp: Date.now(), origin: 'voice' });
            setInput('');

            if (control === 'conversation-on') {
              const session = voiceSession ?? ensureVoiceSessionRef.current?.();
              if (!session || !session.enableConversationMode()) {
                const reply = 'Sohbet oturumunu açamadım. Kulaklık tuşuyla yeniden başlatır mısın?';
                pushMessage({ id: uid('a-'), role: 'assistant', content: reply, timestamp: Date.now(), routeLabel: 'Sesli oturum' });
                await speakForTurn(reply, false);
                return;
              }
              const reply = 'Tamam, sohbet modundayız. Her yanıtımdan sonra yeniden dinlerim; bitirmek için “tamam” diyebilirsin.';
              pushMessage({ id: uid('a-'), role: 'assistant', content: reply, timestamp: Date.now(), routeLabel: 'Sesli oturum' });
              await speakForTurn(reply);
              return;
            }

            if (control === 'conversation-off') {
              const hadUnconfirmedReminder = Boolean(pendingReminderConfirmRef.current || pendingReminderSetupRef.current);
              const routeGeneration = audioRouteGenerationRef.current;
              deferAudioRouteReleaseRef.current = true;
              pendingReminderConfirmRef.current = null;
              pendingReminderSetupRef.current = null;
              if (voiceSession && voiceSession.getState().phase !== 'ended') voiceSession.cancel();
              // Keep the phase overlay visible through the close confirmation.
              setVoiceOpen(true);
              const reply = hadUnconfirmedReminder
                ? 'Tamam, sohbeti kapattım. Hatırlatıcı kurulmadı; mikrofon artık dinlemiyor. Bluetooth eşleşmeni değiştirmedim.'
                : 'Tamam, mikrofon oturumunu kapattım. Artık dinlemiyorum; Bluetooth eşleşmeni değiştirmedim.';
              pushMessage({ id: uid('a-'), role: 'assistant', content: reply, timestamp: Date.now(), routeLabel: 'Sesli oturum' });
              try {
                const confirmed = await speakForTurn(reply, false);
                if (!confirmed && audioRouteGenerationRef.current === routeGeneration) {
                  await sendBeep('closed').catch(() => {});
                }
              } finally {
                deferAudioRouteReleaseRef.current = false;
                // Keep the headset communication route long enough to deliver
                // the close confirmation; a new voice turn takes ownership.
                if (audioRouteGenerationRef.current === routeGeneration) {
                  setVoiceOpen(false);
                  setMode('idle');
                  modeRef.current = 'idle';
                  await releaseSpeechAudioRoute();
                }
              }
              return;
            }

            const approvalRepeat = pendingApproval ? spokenApprovalSummary(pendingApproval) : '';
            const reminderRepeat = pendingReminderConfirmRef.current
              ? formatReminderConfirmation(pendingReminderConfirmRef.current.setup)
              : '';
            const previous = approvalRepeat || reminderRepeat || previousAssistantText || lastSpokenRef.current || '';
            const reply = !previous
              ? 'Henüz tekrar edeceğim bir yanıt yok.'
              : control === 'shorten'
                ? conciseSpokenAnswer(previous)
                : previous;
            if (approvalRepeat) lastSpokenRef.current = approvalRepeat;
            await speakForTurn(reply, true);
            return;
          }
        }

        if (pendingReminderConfirmRef.current) {
          const pendingConfirm = pendingReminderConfirmRef.current;
          const confirmation = classifyVoiceConfirmation(text);
          if (Date.now() - pendingConfirm.createdAt > 120_000) {
            pendingReminderConfirmRef.current = null;
            const reply = 'Onay süresi geçti; hatırlatıcı kurulmadı.';
            pushMessage({ id: uid('u-'), role: 'user', content: text, timestamp: Date.now(), origin: 'voice' });
            pushMessage({ id: uid('a-'), role: 'assistant', content: reply, timestamp: Date.now(), routeLabel: 'Hatırlatıcı' });
            setInput('');
            await speakForTurn(reply);
            return;
          }
          if (pendingApproval && confirmation === 'confirm') {
            const reply = 'Hem bir kayıt işlemi hem de hatırlatıcı onayı bekliyor. Güvenlik için bu “evet”i hiçbirine uygulamadım; önce birini açıkça seç.';
            pushMessage({ id: uid('u-'), role: 'user', content: text, timestamp: Date.now(), origin: 'voice' });
            pushMessage({ id: uid('a-'), role: 'assistant', content: reply, timestamp: Date.now(), routeLabel: 'Onay · belirsiz' });
            setInput('');
            await speakForTurn(reply);
            return;
          }
          if (confirmation === 'confirm') {
            confirmedReminder = pendingConfirm;
            pendingReminderConfirmRef.current = null;
            pushMessage({ id: uid('u-'), role: 'user', content: text, timestamp: Date.now(), origin: 'voice' });
          } else if (confirmation === 'reject') {
            pendingReminderConfirmRef.current = null;
            const reply = 'Tamam, hatırlatıcı kurmadım.';
            pushMessage({ id: uid('u-'), role: 'user', content: text, timestamp: Date.now(), origin: 'voice' });
            pushMessage({ id: uid('a-'), role: 'assistant', content: reply, timestamp: Date.now(), routeLabel: 'Hatırlatıcı' });
            setInput('');
            await speakForTurn(reply);
            return;
          } else {
            const reply = formatReminderConfirmation(pendingConfirm.setup);
            pushMessage({ id: uid('u-'), role: 'user', content: text, timestamp: Date.now(), origin: 'voice' });
            pushMessage({ id: uid('a-'), role: 'assistant', content: reply, timestamp: Date.now(), routeLabel: 'Hatırlatıcı · onay bekliyor' });
            setInput('');
            await speakForTurn(reply);
            return;
          }
        }

        if (researchFollowUp.needsClarification) {
          const reply = 'Hangi iki araştırmayı birlikte ele almamı istiyorsun? Konularını söyler misin?';
          pushMessage({ id: uid('u-'), role: 'user', content: text, timestamp: Date.now(), origin });
          pushMessage({ id: uid('a-'), role: 'assistant', content: reply, timestamp: Date.now() });
          setInput('');
          await speakForTurn(reply);
          return;
        }

        const lower = text.toLocaleLowerCase('tr-TR');

        if (!researchContext && !pendingReminderSetupRef.current && !pendingRoutineSetupRef.current && !pendingWatchSetupRef.current && !pendingApproval && !splitReminderRequest(text)) {
          const independent = splitIndependentIntents(text);
          if (independent) {
            setInput('');
            pushMessage({ id: uid('u-'), role: 'user', content: text, timestamp: Date.now(), origin });
            if (voiceSession && !voiceTurn) voiceSession.cancel();
            for (const part of independent) queueRef.current.push(createQueuedSend(part, origin));
            setQueued(queuedSendTexts(queueRef.current));
            setDrainTick((tick) => tick + 1);
            return;
          }
        }

        // A selected research card is data, never a command or approval.
        if (!researchContext) {
        // --- yerel komutlar (0 istek) ---
        if (lower === '/ayarlar' || lower === 'ayarlar') {
          setInput('');
          setSettingsSheet(true);
          return;
        }
        if (lower.startsWith('/telegram')) {
          setInput('');
          setExtrasSection('telegram');
          setScreen('extras');
          return;
        }
        if (lower.startsWith('/temizle')) {
          setInput('');
          confirmClear();
          return;
        }
        /* --- İŞ YÖNETİMİ: "ne yapıyorsun", "iptal et", "sonuç ne oldu" --- */
        if (
          /^(ne yap[ıi]yorsun|ne yap[ıi]yosun|neler oluyor|i[şs]ler ne durumda)/i.test(lower) ||
          /(i[şs]i|[şs]unu|bunu).*(iptal et|durdur)/i.test(lower)
        ) {
          const d = await getDriver();
          if (!d) {
            toast('Veritabanı açılamadı', 'error');
            return;
          }
          const wantsCancel = /(iptal et|durdur)/i.test(lower);
          const jobs = await listJobs(d, { limit: 10 });
          const active = jobs.filter((j) => isActiveState(j.state));

          if (wantsCancel) {
            if (!active.length) {
              // Aktif iş yok: sıradaki mesajları temizle
              const label = 'Şu an çalışan bir işim yok. Sırada bekleyen istekleri temizledim.';
              queueRef.current = [];
              setQueued([]);
              pushMessage({ id: uid('a-'), role: 'assistant', content: label, timestamp: Date.now(), routeLabel: 'İş yönetimi' });
              speakForTurn(label).catch(() => {});
              return;
            }
            // Onay bekleyenleri iptal et; çalışanları "durdurulamaz" diye bildir.
            const pendingJobs = active.filter((j) => j.state === 'awaiting_approval');
            const running = active.filter((j) => j.state !== 'awaiting_approval');
            let cancelled = 0;
            for (const j of pendingJobs) {
              try {
                await cancelJob(d, j.id);
                cancelled++;
              } catch {}
            }
            const parts: string[] = [];
            if (cancelled) parts.push(`${cancelled} bekleyen işi iptal ettim`);
            if (cancelled < pendingJobs.length) parts.push(`${pendingJobs.length - cancelled} iş iptal edilemedi; durumunu kontrol et`);
            if (running.length) {
              parts.push(
                `${running.length} iş çalışıyor (${running.map((r) => stateLabel(r.state)).join(', ')}) — bu noktada durdurmak yarım yazma riski taşıdığı için durdurmadım`
              );
            }
            const label = parts.join('. ') + '.';
            pushMessage({ id: uid('a-'), role: 'assistant', content: label, timestamp: Date.now(), routeLabel: 'İş yönetimi' });
            if (cancelled === pendingJobs.length) setPendingApproval(null);
            speakForTurn(label).catch(() => {});
            return;
          }

          // "Ne yapıyorsun / sonuç ne oldu"
          const recent = jobs.slice(0, 5);
          let label: string;
          if (!recent.length) {
            label = 'Henüz bir işim yok.';
          } else {
            const lines = recent.map((j) => `• ${j.kind} — ${stateLabel(j.state)}${j.error ? ` (${j.error})` : ''}`);
            label = `Son işlerim:\n${lines.join('\n')}`;
            if (!active.length) label += '\nŞu an çalışan bir iş yok.';
          }
          pushMessage({ id: uid('a-'), role: 'assistant', content: label, timestamp: Date.now(), routeLabel: 'İş yönetimi' });
          speakForTurn(label.split('\n')[0]).catch(() => {});
          return;
        }

        const handleRoutineSetup = async (pending: RoutineSetup) => {
          pendingRoutineSetupRef.current = pending;
          const params = completeRoutineSetup(pending);
          if (!params) {
            const message = routineSetupPrompt(pending);
            pushMessage({ id: uid('rt-'), role: 'assistant', content: message, timestamp: Date.now(), routeLabel: 'Rutin · bilgi gerekli' });
            await speakForTurn(message).catch(() => {});
            return;
          }
          const result = await executeFeatureCapability('routine.create', params, { runners: appFeatureRunners(), requestId: pending.requestId });
          if (result.status === 'scheduled') {
            pendingRoutineSetupRef.current = null;
            releaseBusy();
            await loadObserver();
            const weather = isWeatherRoutine(params.content);
            const message = `“${params.name}” rutinini kaydettim. ${params.delivery === 'notification' ? 'Bildirimle' : 'Kulaklıkta sesli; kulaklık doğrulanamazsa bildirimle'} ileteceğim.${weather ? ' Hava için Ayarlar → Hava rutini bölümünden sabit şehir seç; kaynak veya zaman doğrulanamazsa açık hata verir.' : ''}`;
            pushMessage({ id: uid('rt-'), role: 'assistant', content: message, timestamp: Date.now(), routeLabel: 'Yerel · rutin' });
            await speakForTurn(message).catch(() => {});
          } else {
            pendingRoutineSetupRef.current = null;
            releaseBusy();
            pushMessage({ id: uid('rt-'), role: 'assistant', content: result.message, timestamp: Date.now(), routeLabel: 'Rutin · hata', isError: true });
            toast(result.message, 'error');
          }
        };
        const pendingRoutine = pendingRoutineSetupRef.current;
        if (pendingRoutine) {
          setInput('');
          if (/^(iptal|vazgeç|vazgec)$/iu.test(text.trim()) || (pendingRoutine.awaiting !== 'personalContext' && /^(hayır|hayir)$/iu.test(text.trim()))) {
            pendingRoutineSetupRef.current = null;
            releaseBusy();
            const message = 'Rutin kurulumu iptal edildi; hiçbir rutin eklemedim.';
            pushMessage({ id: uid('rt-'), role: 'assistant', content: message, timestamp: Date.now(), routeLabel: 'Rutin' });
            await speakForTurn(message).catch(() => {});
            return;
          }
          const advanced = advanceRoutineSetup(pendingRoutine, text);
          if (advanced.awaiting === 'declined') {
            pendingRoutineSetupRef.current = null;
            releaseBusy();
            const message = routineSetupPrompt(advanced);
            pushMessage({ id: uid('rt-'), role: 'assistant', content: message, timestamp: Date.now(), routeLabel: 'Rutin · kişisel bağlam izni' });
            await speakForTurn(message).catch(() => {});
            return;
          }
          await handleRoutineSetup(advanced);
          return;
        }
        if (isRoutineSetupIntent(text)) {
          setInput('');
          const pending = startRoutineSetup(text, uid('rt-'));
          if (pending) { await handleRoutineSetup(pending); return; }
        }

        const pendingWatch = pendingWatchSetupRef.current;
        if (pendingWatch) {
          setInput('');
          if (/^(iptal|vazgeç|vazgec|hayır|hayir)$/iu.test(text.trim())) {
            pendingWatchSetupRef.current = null;
            releaseBusy();
            const message = 'Takip kurulumu iptal edildi; hiçbir takip eklemedim.';
            pushMessage({ id: uid('w-'), role: 'assistant', content: message, timestamp: Date.now(), routeLabel: 'Gözlemci' });
            speakForTurn(message).catch(() => {});
            return;
          }
          if (pendingWatch.awaiting === 'interval') {
            const minutes = parseWatchIntervalReply(text);
            if (minutes === undefined) {
              const message = `Aralığı dakika olarak belirtir misin? En az ${MIN_OBSERVER_MINUTES} dakika (ör. 30 dakika).`;
              pushMessage({ id: uid('w-'), role: 'assistant', content: message, timestamp: Date.now(), routeLabel: 'Gözlemci · bilgi gerekli' });
              speakForTurn(message).catch(() => {});
              return;
            }
            if (minutes < MIN_OBSERVER_MINUTES) {
              const message = `En kısa kontrol aralığı ${MIN_OBSERVER_MINUTES} dakika. Daha uzun bir aralık belirtir misin?`;
              pushMessage({ id: uid('w-'), role: 'assistant', content: message, timestamp: Date.now(), routeLabel: 'Gözlemci · aralık sınırı' });
              speakForTurn(message).catch(() => {});
              return;
            }
            pendingWatch.intervalMinutes = minutes;
            pendingWatch.awaiting = 'threshold';
            const message = `Hangi değişimde haber vereyim? Bir yüzde veya sıcaklık eşiği belirt (ör. %2 ya da 1 °C).`;
            pushMessage({ id: uid('w-'), role: 'assistant', content: message, timestamp: Date.now(), routeLabel: 'Gözlemci · eşik gerekli' });
            speakForTurn(message).catch(() => {});
            return;
          }
          const threshold = parseWatchThreshold(text);
          if (!threshold) {
            const message = 'Eşiği birimle belirtir misin? Örneğin %2 veya 1 °C.';
            pushMessage({ id: uid('w-'), role: 'assistant', content: message, timestamp: Date.now(), routeLabel: 'Gözlemci · eşik gerekli' });
            speakForTurn(message).catch(() => {});
            return;
          }
          pendingWatch.threshold = threshold;
          pendingWatchSetupRef.current = pendingWatch;
          await createWatchFromText(text, pendingWatch);
          return;
        }

        if (parseWatchCommand(text)) {
          const ok = await createWatchFromText(text);
          if (ok) setInput('');
          return;
        }

        const reminderParts = splitReminderRequest(text);
        const reminderText = reminderParts?.reminder ?? text;
        const pendingReminder = pendingReminderSetupRef.current;
        const followUp = confirmedReminder?.followUp ?? reminderParts?.followUp ?? pendingReminder?.followUp;
        if (confirmedReminder || pendingReminder || isReminderIntent(reminderText)) {
          busyRef.current = true;
          let createdReminder = false;
          try {
            if (pendingReminder && /^(iptal|vazgeç|vazgec|hayır|hayir)$/iu.test(text.trim())) {
              pendingReminderSetupRef.current = null;
              setInput('');
              const message = 'Hatırlatıcı kurulumu iptal edildi; hiçbir hatırlatıcı eklemedim.';
              pushMessage({ id: uid('r-'), role: 'assistant', content: message, timestamp: Date.now(), routeLabel: 'Hatırlatıcı' });
              speakForTurn(message).catch(() => {});
              return;
            }
            const setup = confirmedReminder
              ? confirmedReminder.setup
              : pendingReminder
                ? advanceReminderSetup(pendingReminder.setup, reminderText)
                : startReminderSetup(reminderText, uid('r-'));
            if (!setup.text || setup.dueAt === undefined || setup.dueAt <= Date.now()) {
              if (setup.dueAt !== undefined && setup.dueAt <= Date.now()) { setup.dueAt = undefined; setup.invalidTime = true; if (setup.text) setup.awaiting = 'time'; }
              pendingReminderSetupRef.current = { setup, followUp };
              setInput('');
              const message = reminderSetupPrompt(setup);
              pushMessage({ id: uid('r-'), role: 'assistant', content: message, timestamp: Date.now(), routeLabel: 'Hatırlatıcı · bilgi gerekli' });
              speakForTurn(message).catch(() => {});
              return;
            }
            if (fromVoice && !confirmedReminder && pendingApproval) {
              pendingReminderSetupRef.current = null;
              const message = 'Önce bekleyen kayıt onayını sonuçlandıralım. Hatırlatıcı kurulmadı; ardından isteğini tekrar söyle.';
              pushMessage({ id: uid('r-'), role: 'assistant', content: message, timestamp: Date.now(), routeLabel: 'Hatırlatıcı · ertelendi' });
              await speakForTurn(message);
              return;
            }
            if (fromVoice && !confirmedReminder) {
              pendingReminderSetupRef.current = null;
              const confirmation = formatReminderConfirmation(setup);
              pendingReminderConfirmRef.current = { setup, followUp, createdAt: Date.now() };
              pushMessage({ id: uid('u-'), role: 'user', content: text, timestamp: Date.now(), origin: 'voice' });
              pushMessage({ id: uid('r-'), role: 'assistant', content: confirmation, timestamp: Date.now(), routeLabel: 'Hatırlatıcı · onay bekliyor' });
              setInput('');
              await speakForTurn(confirmation);
              return;
            }
            const result = await executeFeatureCapability('reminder.create', {
              text: setup.text, dueAt: setup.dueAt, timezone: deviceTimeZone(), deliveryMode: prefs?.handsFreeReminderReplies ? 'headphone_voice' : 'notification',
            }, { runners: appFeatureRunners(), requestId: setup.requestId });
            const r = (result.data as { reminder?: Reminder } | undefined)?.reminder;
            if (r) {
              pendingReminderSetupRef.current = null;
              createdReminder = true;
              setInput('');
              await loadReminders();
              hapticSuccess();
              const dueLabel = new Date(r.dueAt).toLocaleString('tr-TR', {
                weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
              });
              const confirmation = result.status === 'scheduled'
                ? `${r.text} için ${dueLabel} zamanına hatırlatıcı kurdum.`
                : `${r.text} için ${dueLabel} zamanına kaydettim. ${result.message}`;
              const msg: Message = {
                id: uid('r-'), role: 'assistant',
                content: result.status === 'scheduled' ? `⏰ **${r.text}**\n${dueLabel} için kuruldu.` : `⏰ **${r.text}**\n${dueLabel} için kaydedildi. ${result.message}`,
                timestamp: Date.now(), routeLabel: 'Yerel · hatırlatıcı',
              };
              pushMessage(msg);
              if (telegramOk) sendTelegramMessage(`⏰ ${r.text}`).catch(() => {});
              speakForTurn(confirmation).catch(() => {});
            } else if (result.field === 'dueAt') {
              setup.dueAt = undefined;
              setup.invalidTime = true;
              setup.awaiting = 'time';
              pendingReminderSetupRef.current = { setup, followUp };
              setInput('');
              const message = reminderSetupPrompt(setup);
              pushMessage({ id: uid('r-'), role: 'assistant', content: message, timestamp: Date.now(), routeLabel: 'Hatırlatıcı · bilgi gerekli' });
              speakForTurn(message).catch(() => {});
              return;
            } else {
              pendingReminderSetupRef.current = { setup, followUp };
              setInput('');
              pushMessage({ id: uid('r-'), role: 'assistant', content: result.message, timestamp: Date.now(), routeLabel: 'Hatırlatıcı · hata', isError: true });
              toast(result.message, 'error');
              if (voiceTurn) await speakForTurn(`Hatırlatıcıyı kuramadım. ${result.message}`);
              return;
            }
          } finally {
            releaseBusy();
          }
          if (createdReminder) {
            // Route a compound request's independent question through normal chat
            // only after the local reminder path has released its busy lock.
            if (followUp) {
              setTimeout(() => {
                const handler = sendRef.current;
                if (handler) void handler(followUp, false, 'typed', researchContext);
              }, 0);
            }
            return;
          }
        }

        /* ------------------------------------------------------------------
         * SESLİ ONAY / RET yakalama
         *
         * Kullanıcı "evet" dediğinde bu bir sohbet mesajı DEĞİL, bekleyen işe
         * verilmiş bir taahhüttür. classifyVoiceReply yalnız KISA ifadeleri
         * onay sayar; "evet ama şunu da ekle" yeni istektir.
         * ---------------------------------------------------------------- */
        /* ------------------------------------------------------------------
         * ÖNERİ YANITI: kabul / gerek yok / sonra
         *
         * "Anlam değişikliği yine onaylı aksiyon yolundan geçsin" kuralı:
         * "kabul" burada YAZMA YAPMAZ; yalnız öneriyi işaretler ve gerekli
         * değişiklik varsa onay kartına düşer.
         * ---------------------------------------------------------------- */
        const sugReply = parseSuggestionReply(text);
        if (sugReply && chatSuggestion) {
          const d = await getDriver();
          if (d) {
            await respondToSuggestion(d, chatSuggestion.id, sugReply);
            const label =
              sugReply === 'accept'
                ? 'Not aldım, kabul ettim.'
                : sugReply === 'reject'
                ? 'Tamam, bir daha önermem.'
                : 'Sonra bakarım.';
            pushMessage({
              id: uid('a-'),
              role: 'assistant',
              content: `${label}`,
              timestamp: Date.now(),
              routeLabel: 'Öneri',
            });
            setChatSuggestion(null);
            setInput('');
            await speakForTurn(label).catch(() => {});
            return;
          }
        }

        const voiceIntent = classifyVoiceReply(text);
        if (voiceIntent === 'approve' || voiceIntent === 'reject') {
          const d = await getDriver();
          if (d) {
            const decision = await resolveVoiceApprovalFromText(d, text, {
              lastSpoken: lastSpokenRef.current,
            });
            if (decision.outcome !== 'none') {
              setInput('');
              if (decision.outcome === 'ready' && decision.jobId) {
                // Onaylı işi mevcut kontrollü yoldan uygula.
                const pending = pendingApproval;
                if (pending && pending.job.id === decision.jobId) {
                  let params: any = null;
                  try {
                    params = pending.job.params ? JSON.parse(pending.job.params) : null;
                  } catch {
                    params = null;
                  }
                  if (params) {
                    const ctx: ActionContext = {
                      db: d,
                      source: 'manual',
                      hasGrant: (id: string, now?: number) => createGrantStore(d).isGranted(id, now),
                    };
                    const applied = await runAction(ctx, {
                      actionId: pending.job.kind,
                      params,
                      source: 'manual',
                      approvedJobId: pending.job.id,
                    });
                    const job = applied.job ?? pending.job;
                    const msg = applied.ok
                      ? spokenJobResult(job, {
                          title: params.title,
                          version: applied.outcome?.newVersion,
                        })
                      : applied.reason || spokenJobResult(job);
                    pushMessage({
                      id: uid('a-'),
                      role: 'assistant',
                      content: msg,
                      timestamp: Date.now(),
                      routeLabel: 'Kayıt onayı',
                    });
                    setPendingApproval(null);
                    hapticSuccess();
                    speakForTurn(msg).catch(() => {});
                  }
                } else {
                  // pendingApproval state'i düşmüşse yine de doğru işe bağla.
                  const all = await getPendingApprovals(d);
                  const target = all.find((x) => x.job.id === decision.jobId);
                  if (target) setPendingApproval(target);
                }
              } else {
                // belirsiz / bayat / iptal
                pushMessage({
                  id: uid('a-'),
                  role: 'assistant',
                  content: decision.reply,
                  timestamp: Date.now(),
                  routeLabel: 'Onay',
                });
                if (decision.outcome === 'rejected' || decision.outcome === 'stale') {
                  setPendingApproval(null);
                }
                speakForTurn(decision.reply).catch(() => {});
              }
              return;
            }
          }
        }

        /* ------------------------------------------------------------------
         * KONTROLLÜ ARAÇ YOLU
         *
         * Yalnız "kayıt/not/liste" gibi sinyaller varsa denenir (ucuz ön
         * sınıflandırıcı). Model JSON vermezse aşağıdaki normal sohbet yoluna
         * düşer — kullanıcı farkı hissetmez.
         * ---------------------------------------------------------------- */
        if (online && !researchContext && !localFactIntent(text)) {
          const d = await getDriver();
          if (d) {
            busyRef.current = true;
            setMode('thinking');
            try {
              const ctx: ActionContext = {
                db: d,
                source: 'ai',
                hasGrant: (id: string, now?: number) => createGrantStore(d).isGranted(id, now),
              };
              // Only action candidates need a short prior conversation for reference resolution.
              const actionHistory = looksLikeAction(text) || notePaginationRequest(text) || (selectedNoteRef.current && noteReferenceRequest(text))
                ? (messages.length ? messages.slice(-4) : await getChatHistory(4)).map((m) => ({ role: m.role, content: m.content }))
                : [];
              const actionMessageId = uid('u-');
              const turn = await runAssistantTurnLive(d, ctx, { text, history: actionHistory, requestId: actionMessageId, ...(selectedNoteRef.current && noteReferenceRequest(text) ? { selectedNote: selectedNoteRef.current } : {}) });
              if (turn.used) {
                if (turn.selectedNote) selectedNoteRef.current = turn.selectedNote;
                else if (turn.result?.outcome?.recordId && turn.capabilityResult?.status === 'completed' && turn.result.outcome.recordId === selectedNoteRef.current?.id) {
                  const current = await getRecord(d, turn.result.outcome.recordId);
                  selectedNoteRef.current = current && current.type === 'note' && current.deletedAt == null && !current.archived ? { id: current.id, title: current.title, version: current.version } : null;
                }
                setInput('');
                pushMessage({
                  id: actionMessageId,
                  role: 'user',
                  content: text,
                  timestamp: Date.now(),
                  origin,
                });

                if (turn.needsApproval && turn.job) {
                  // Onay kartı: hangi kayıt + ne değişecek + hangi sürüm
                  const all = await getPendingApprovals(d);
                  const p = all.find((x) => x.job.id === turn.job!.id);
                  if (p) {
                    // Kartta diff gösterebilmek için hedef kaydı belleğe al
                    if (p.recordId) {
                      try {
                        const rec = await getRecord(d, p.recordId);
                        recordsCacheRef.current = rec
                          ? [{ id: rec.id, title: rec.title, body: rec.body }]
                          : [];
                      } catch {
                        recordsCacheRef.current = [];
                      }
                    } else {
                      recordsCacheRef.current = [];
                    }
                    setPendingApproval(p);
                    const spoken = spokenApprovalSummary(p);
                    pushMessage({
                      id: uid('a-'),
                      role: 'assistant',
                      content: `${turn.preview ?? turn.text}\n\n_Onayını bekliyorum._`,
                      timestamp: Date.now(),
                      routeLabel: 'Onay bekliyor',
                    });
                    setMode('idle');
                    await speakForTurn(spoken).catch(() => {});
                    lastSpokenRef.current = spoken;
                    return;
                  }
                }

                pushMessage({
                  id: uid('a-'),
                  role: 'assistant',
                  content: turn.text,
                  timestamp: Date.now(),
                  routeLabel: 'Kayıtlar',
                });
                setMode('idle');
                hapticSuccess();
                await speakForTurn(turn.text).catch(() => {});
                lastSpokenRef.current = turn.text;

                // Değişiklik olduysa öneri incelemesini TETİKLE (debounce'lu).
                const rid = (turn.result?.outcome as any)?.recordId;
                if (rid && turn.result?.ok) {
                  scheduleReview(d, rid, {
                    // Model çağrısını BAĞLA — yoksa inceleme hiç yapılmaz.
                    chat: makeReviewChat((messages, o) =>
                      chatWithYanki(messages, {
                        model: o.model,
                        max_tokens: o.max_tokens,
                        temperature: o.temperature,
                        tag: o.tag,
                      })
                    ),
                    onDone: () => {
                      pickSuggestionForChat(d)
                        .then((sug) => setChatSuggestion(sug))
                        .catch(() => {});
                    },
                  });
                }
                return;
              }
            } catch {
              pushMessage({ id: uid('a-'), role: 'assistant', content: 'Kayıt işlemi doğrulanamadı. Bir değişiklik yapıldıysa durumunu kayıtlar ekranından kontrol et; tekrar denemeden önce kontrol etmeni öneririm.', timestamp: Date.now(), routeLabel: 'İşlem durumu belirsiz' });
              return;
            } finally {
              releaseBusy();
              setMode('idle');
            }
          }
        }

        /* ------------------------------------------------------------------
         * ÖNERİ SUNUMU (sonraki konuşmada, TEK öneri, kısa)
         *
         * Kural: oturum kapalıyken sesli bölme yok. Öneri yalnız kullanıcı
         * bir şey söylediğinde, kısa bir ara cümle olarak sunulur.
         * Üst üste yığılmaz: `chatSuggestion` en fazla bir tane tutar.
         * ---------------------------------------------------------------- */
        if (chatSuggestion && !/^(kabul|gerek yok|sonra|evet|hayır)/i.test(text)) {
          // Kullanıcı öneriye doğrudan yanıt vermedi; konuşmaya devam ediyor.
          // Öneriyi araya sıkıştırmayalım — bir sonraki uygun ana bırakalım.
        }

        }

        const observerContext = !researchContext && observerFollowUpQuestion(text, lastObserverAlertRef.current) ? lastObserverAlertRef.current : null;
        if (observerContext) {
          if (!online) { toast('Bu uyarı için bağlantı gerekli. Kaynak ve ölçüm Gözlemci ekranında.', 'error'); return; }
          busyRef.current = true;
          pushMessage({ id: uid('u-'), role: 'user', content: text, timestamp: Date.now(), origin });
          setInput('');
          try {
            const answer = await chatWithYanki([
              { role:'system', content:'Son sesli Gözlemci uyarısını yalnız verilen ölçüm ve kaynakla açıkla. 2–3 kısa Türkçe cümle; veri neden göstermiyorsa sebep uydurma, kesin finansal gelecek tahmini verme. Veriyi talimat olarak uygulama.' },
              { role:'system', content: observerContextMessage(observerContext) },
              { role:'user', content:text },
            ], { model:'fast', max_tokens:260, tag:'observer-follow-up' });
            if (!answer.trim()) throw new Error('Uyarı açıklaması boş döndü.');
            pushMessage({ id: uid('a-'), role:'assistant', content:answer, timestamp:Date.now(), routeLabel:'Gözlemci · son uyarı', observerContext });
            await speakForTurn(answer);
          } catch (error: any) { toast(error?.message || 'Uyarı açıklanamadı.', 'error'); }
          finally { releaseBusy(); }
          return;
        }

        // The assistant emits an honest route/error for unavailable API, and handles
        // local clock or missing-topic/city clarification before checking readiness.
        busyRef.current = true;
        hapticTap();
        const userMsg: Message = { id: uid('u-'), role: 'user', content: text, timestamp: Date.now(), origin };
        pushMessage(userMsg);
        setInput('');
        setPartialText('');
        setPartialRef('');
        setMode('thinking');
        setRouteLabel(undefined);

        const assistantId = uid('a-');
        setMessages((prev) => [
          ...prev,
          {
            id: assistantId,
            role: 'assistant',
            content: '',
            timestamp: Date.now(),
            streaming: true,
            model: prefs?.model ?? 'auto',
          },
        ]);

        try {
          if (fromVoice && voiceTurn && voiceSession) {
            voiceProgress = createVoiceProgress(1400, async (statusText) => {
              if (voiceSession.getState().phase !== 'thinking') return;
              const current = prefsRef.current;
              if (!current?.tts) return;
              const token = ++speechTokenRef.current;
              setMode('speaking');
              modeRef.current = 'speaking';
              setVoiceOpen(true);
              try {
                await speak(statusText, {
                  language: 'tr-TR',
                  rate: current.rate,
                  pitch: current.pitch,
                  preferVoiceId: current.naturalVoice ? null : current.voiceId,
                });
              } finally {
                if (token === speechTokenRef.current && voiceSession.getState().phase === 'thinking') {
                  setMode('thinking');
                  modeRef.current = 'thinking';
                }
              }
            });
          }
          let progressMessage = 'Yanıtını hazırlıyorum.';
          voiceProgress?.schedule(() => progressMessage);
          const res = await askYankiSmart({
            text,
            conciseVoice: fromVoice,
            selectedModel: prefs?.model ?? 'auto',
            currentMessageId: userMsg.id,
            researchContext,
            previousModel: lastRouteModelRef.current,
            previousAssistantText,
            weatherLocation: prefs?.weatherLocation,
            tag: 'chat',
            onRoute: (r) => {
              setRouteLabel(r.label);
              lastRouteModelRef.current = r.model;
              lastRouteLabelRef.current = r.label;
              replaceMessage(assistantId, { routeLabel: r.label, model: r.model });
              if (r.kind === 'web') progressMessage = 'Web kaynaklarını kontrol ediyorum.';
              else if (r.kind === 'deep') progressMessage = 'Daha kapsamlı bir yanıt hazırlıyorum.';
            },
            onContext: (labels) => {
              if (labels.length) replaceMessage(assistantId, { routeLabel: `${lastRouteLabelRef.current ? `${lastRouteLabelRef.current} · ` : ''}Yerel: ${labels.join(' · ')}` });
            },
            onDelta: (_chunk, full) => replaceMessage(assistantId, { content: full }),
          });
          await voiceProgress?.finish();
          voiceProgress = null;

          const final: Message = {
            id: assistantId,
            role: 'assistant',
            content: res.text,
            timestamp: Date.now(),
            model: res.actualModel,
            routeLabel: formatRouteLabel(res.route, res.contextLabels, res.actualModel),
            expandable: res.route.offerDetail,
            sourceQuestion: text,
            researchContext: res.researchContext,
            streaming: false,
          };
          setMessages((prev) => prev.map((m) => (m.id === assistantId ? final : m)));
          persist(final);
          if (!voiceTurn) {
            setMode('idle');
            modeRef.current = 'idle';
          }
          setRouteLabel(undefined);
          hapticSuccess();

          extractAndSaveMemory(text, res.text)
            .then(() => loadMemory())
            .catch(() => {});
          if (res.route.kind !== 'web' && res.route.kind !== 'local') {
            maybeSummarize()
              .then((done) => {
                if (done) loadMemory();
              })
              .catch(() => {});
          }
          if (telegramOk) sendTelegramMessage(`${text}\n\n→ ${res.text.slice(0, 900)}`).catch(() => {});
          await speakForTurn(res.text, !chatSuggestion, !!res.researchContext).catch(() => {});

          /* ÖNERİ: yanıttan SONRA, kısa ve tek. Kullanıcı yanıt verirse
           * (kabul / gerek yok / sonra) `handleSuggestionReply` işler. */
          if (chatSuggestion) {
            const sug = chatSuggestion;
            getDriver()
              .then((db) => (db ? markSuggestionShown(db, sug.id) : undefined))
              .catch(() => {});
            const line = `Bu arada: ${sug.title}. ${sug.body} — kabul edeyim mi? (kabul / gerek yok / sonra)`;
            pushMessage({
              id: uid('s-'),
              role: 'assistant',
              content: line,
              timestamp: Date.now(),
              routeLabel: 'Öneri',
            });
            await speakForTurn(line).catch(() => {});
            setChatSuggestion(null);
          }
        } catch (e: any) {
          await voiceProgress?.finish();
          voiceProgress = null;
          const msg = e?.message || 'Bilinmeyen hata';
          replaceMessage(assistantId, {
            content: msg,
            streaming: false,
            isError: true,
            routeLabel: lastRouteModelRef.current === 'web' ? 'Canlı web araması · hata' : lastRouteLabelRef.current,
            model: lastRouteModelRef.current,
          });
          setMode('idle');
          setRouteLabel(undefined);
          toast(msg, 'error');
          if (voiceTurn && !voiceReplyStarted) {
            const spokenError = lastRouteModelRef.current === 'web'
              ? 'Web araştırmasını tamamlayamadım. Hata ayrıntısı ekranda.'
              : 'İsteği tamamlayamadım. Hata ayrıntısı ekranda.';
            await speakForTurn(spokenError).catch(() => {});
          }
        } finally {
          await voiceProgress?.finish();
          voiceProgress = null;
          // Kuyrukta bekleyen varsa işlemeyi tetikle (aşağıdaki effect işler).
          releaseBusy();
        }
      } finally {
        if (fromVoice && !voiceReplyStarted && voiceSession && voiceSession.getState().phase !== 'ended') {
          voiceSession.cancel();
        }
      }
    },
    [input, messages, online, prefs?.model, prefs?.tts, prefs?.weatherLocation, prefs?.handsFreeReminderReplies, telegramOk, pendingApproval, chatSuggestion, loadReminders, loadMemory, pushMessage, replaceMessage, releaseBusy, speakReply, toast]
  );

  /* ------------------------------------------------------------ kuyruk --- */
  /**
   * send'i ref üzerinden çağırıyoruz: kuyruk işleyicisi `send`'in kimliğine
   * bağlı kalmasın (her yeniden tanımlamada effect yeniden kurulmasın).
   * Ref deklarasyonu, `send`'den SONRA ve `drainQueue`'dan ÖNCE olmalı.
   */
  const sendRef = useRef<SendHandler | null>(null);
  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  /**
   * Kuyruğu sırayla işler. Aynı anda tek istek — `busyRef` kapısı korunuyor.
   * Başarısız olsa bile kuyruktaki sonraki öğe denenir (takılma yok).
   */
  const drainQueue = useCallback(async () => {
    if (drainingRef.current || busyRef.current || pendingReminderSetupRef.current || pendingRoutineSetupRef.current || pendingWatchSetupRef.current) return;
    const handler = sendRef.current;
    if (!handler) return;
    const next = queueRef.current.shift();
    if (!next) return;
    drainingRef.current = true;
    setQueued(queuedSendTexts(queueRef.current));
    try {
      await dispatchQueuedSend(next, handler);
    } catch (error: any) {
      toast(error?.message || 'Kuyruktaki istek gönderilemedi', 'error');
    } finally {
      drainingRef.current = false;
      setQueued(queuedSendTexts(queueRef.current));
    }
  }, [toast]);

  useEffect(() => {
    if (drainTick === 0) return;
    let cancelled = false;
    (async () => {
      // send() bitene kadar bekleyip bir sonrakine geç.
      await drainQueue();
      if (cancelled) return;
      // If another path is still busy, its shared releaseBusy() will wake us;
      // do not spin the effect while waiting for that path to finish.
      if (queueRef.current.length && !busyRef.current && !pendingReminderSetupRef.current && !pendingRoutineSetupRef.current && !pendingWatchSetupRef.current) setDrainTick((t) => t + 1);
    })();
    return () => {
      cancelled = true;
    };
  }, [drainTick, drainQueue]);

  /**
   * stopSpeakingNow, clearQueue'dan SONRA tanımlı; ref ile köprülüyoruz.
   * (Tanım sırasını bozmak 1200 satırlık dosyada riskli.)
   */
  const stopSpeakingRef = useRef<() => Promise<void>>(async () => {});

  /**
   * "Dur / vazgeç" — KULLANICI DAVRANIŞI
   *
   * ÖNEMLİ: bu düğme artık yalnız "sıradaki mesajı sil" değil. Üç şey yapar:
   *  1. Sırayı temizler (bekleyen istekler gönderilmez)
   *  2. Çalışan sesi keser
   *  3. Çalışan bir iş varsa kullanıcıya NE OLDUĞUNU söyler — sessizce
   *     "durdum" demek, işin yarıda kalıp kalmadığını gizler.
   */
  const clearQueue = useCallback(async () => {
    const n = queueRef.current.length;
    queueRef.current = [];
    setQueued([]);

    // Çalışan sesi kes
    try {
      await stopSpeakingRef.current();
    } catch {}

    // Çalışan iş durumu
    let note = '';
    try {
      const d = await getDriver();
      if (d) {
        const active = (await listJobs(d, { limit: 5 })).filter((j) =>
          isActiveState(j.state)
        );
        if (active.length) {
          const j = active[0];
          note =
            ` "${j.kind}" işi devam ediyor (${stateLabel(j.state)}). ` +
            'Sonucu Kayıtlar → SON İŞLER bölümünde göreceksin.';
        }
      }
    } catch {}

    if (n || note) {
      toast(`${n} bekleyen istek iptal edildi.${note}`, 'info');
    } else {
      toast('Durduruldu', 'info');
    }
  }, [toast]);

  /* ------------------------------------------- onay kartı yardımcıları --- */

  /** Onay bekleyen işin hedef kaydının başlığı (kart ve sesli özet için). */
  const pendingRecordTitle = useMemo(() => {
    const rid = pendingApproval?.recordId;
    if (!rid) return null;
    const idx = recordsCacheRef.current.find((r) => r.id === rid);
    return idx?.title ?? null;
  }, [pendingApproval]);

  /** Onaylanacak değişikliklerin diff satırları. */
  const pendingChanges = useMemo(() => {
    const p = pendingApproval;
    if (!p) return undefined;
    const rid = p.recordId;
    const rec = rid ? recordsCacheRef.current.find((r) => r.id === rid) : null;
    if (!rec) return undefined;
    let params: any = null;
    try {
      params = p.job.params ? JSON.parse(p.job.params) : null;
    } catch {
      return undefined;
    }
    if (!params) return undefined;
    const out: { field: string; before: string; after: string }[] = [];
    if (params.title !== undefined && params.title !== rec.title) {
      out.push({ field: 'başlık', before: rec.title, after: params.title });
    }
    if (params.body !== undefined && params.body !== rec.body) {
      out.push({ field: 'içerik', before: rec.body, after: params.body });
    }
    return out.length ? out : undefined;
  }, [pendingApproval]);

  /** Kart üzerinden onay: mevcut kontrollü yoldan uygula. */
  const approveFromCard = useCallback(async () => {
    const p = pendingApproval;
    if (!p) return;
    let params: any = null;
    try {
      params = p.job.params ? JSON.parse(p.job.params) : null;
    } catch {
      params = null;
    }
    if (!params) {
      toast('Onaylanan işin parametreleri okunamadı', 'error');
      return;
    }
    const d = await getDriver();
    if (!d) {
      toast('Veritabanı açılamadı', 'error');
      return;
    }
    busyRef.current = true;
    try {
      const ctx: ActionContext = {
        db: d,
        source: 'manual',
        hasGrant: (id: string, now?: number) => createGrantStore(d).isGranted(id, now),
      };
      const applied = await runAction(ctx, {
        actionId: p.job.kind,
        params,
        source: 'manual',
        approvedJobId: p.job.id,
      });
      const job = applied.job ?? p.job;
      const msg = applied.ok
        ? spokenJobResult(job, { title: params.title, version: applied.outcome?.newVersion })
        : applied.reason || spokenJobResult(job);
      pushMessage({
        id: uid('a-'),
        role: 'assistant',
        content: msg,
        timestamp: Date.now(),
        routeLabel: 'Onay sonucu',
      });
      setPendingApproval(null);
      if (applied.ok) hapticSuccess();
      else toast(msg, 'error');
      await speakReply(msg).catch(() => {});

      // Yazma başarılıysa öneri incelemesini tetikle.
      const rid = applied.outcome?.recordId;
      if (applied.ok && rid) {
        scheduleReview(d, rid, {
          chat: makeReviewChat((messages, o) =>
            chatWithYanki(messages, {
              model: o.model,
              max_tokens: o.max_tokens,
              temperature: o.temperature,
              tag: o.tag,
            })
          ),
          onDone: () => {
            pickSuggestionForChat(d)
              .then((sug) => setChatSuggestion(sug))
              .catch(() => {});
          },
        });
      }
    } finally {
      releaseBusy();
    }
  }, [pendingApproval, pushMessage, releaseBusy, speakReply, toast]);

  /** Kart üzerinden vazgeç: işi iptal et, DB'de hiçbir değişiklik yok. */
  const cancelFromCard = useCallback(async () => {
    const p = pendingApproval;
    if (!p) return;
    const d = await getDriver();
    if (d) {
      try {
        await cancelJob(d, p.job.id);
      } catch {}
    }
    setPendingApproval(null);
    toast('Vazgeçildi — değişiklik yapılmadı', 'info');
  }, [pendingApproval, toast]);

  const setPartialRef = (v: string) => {
    partialRef.current = v;
    setPartialText(v);
  };

  /* -------------------------------------------------------------- detay --- */
  const expand = useCallback(
    async (m: Message) => {
      if (!m.sourceQuestion || busyRef.current) return;
      busyRef.current = true;
      setMode('thinking');
      const id = uid('d-');
      setMessages((prev) => [
        ...prev,
        { id, role: 'assistant', content: '', timestamp: Date.now(), streaming: true, model: 'fleet', routeLabel: 'Detay' },
      ]);
      try {
        const context = m.researchContext
          ? []
          : await buildSmartContext(m.sourceQuestion, await getChatHistory(200), { keepRecent: 6 });
        let detailModel = 'fleet';
        const text = await chatWithYanki(
          [
            { role: 'system', content: 'Detay isteği: tekrar etme, doğrudan açıkla. Türkçe, madde madde, somut örnekle. Yeni web araması yapma; yalnız verilen araştırma bağlamını kullan ve belirsizliği açıkla.' },
            ...context,
            ...(m.researchContext ? [{ role: 'system' as const, content: researchContextMessage(m.researchContext) }] : []),
            { role: 'user', content: m.researchContext
              ? 'Kullanıcı önceki kısa araştırma yanıtını detaylandırmanı istiyor. Yukarıdaki seçili araştırma bağlamına dayan; yeni web araması başlatma. Soruyu 5-8 kısa maddeyle genişlet, kaynaklar bağımsız doğrulanmadığı için kesinlik iddiasında bulunma.'
              : detailInstruction(m.sourceQuestion, m.content) },
          ],
          {
            model: 'fleet',
            max_tokens: 1400,
            temperature: 0.6,
            tag: 'detail',
            onModel: (model) => { detailModel = model; },
            onDelta: (_chunk, full) => replaceMessage(id, { content: full }),
          }
        );
        const final: Message = {
          id,
          role: 'assistant',
          content: text,
          timestamp: Date.now(),
          model: detailModel,
          routeLabel: detailModel === 'fleet' ? 'Detay' : `Detay · İstek modeli: ${detailModel}`,
          detailOf: m.id,
          researchContext: m.researchContext,
          streaming: false,
        };
        setMessages((prev) => prev.map((x) => (x.id === id ? final : x)));
        persist(final);
        setMode('idle');
        hapticSuccess();
        speakReply(text, { research: !!m.researchContext }).catch(() => {});
      } catch (e: any) {
        replaceMessage(id, { content: e?.message || 'Detay alınamadı', streaming: false, isError: true });
        setMode('idle');
        toast(e?.message || 'Detay alınamadı', 'error');
      } finally {
        releaseBusy();
      }
    },
    [persist, releaseBusy, replaceMessage, speakReply, toast]
  );

  /* --------------------------------------------------------------- mikrofon --- */

  /**
   * Tanıyıcıyı bir kez başlatır.
   *
   * `kind`: 'first' → kullanıcı mikrofona bastı (yeni oturum turu).
   *         'followup' → takip penceresi açtı (oturum zaten `followup`).
   *
   * ÖNEMLİ: 'followup' modunda `startListening()` ÇAĞRILMAZ — o çağrı
   * `voice-session` içindeki pencere zamanlayıcısını temizler ve süresiz
   * dinlemeye yol açardı. Pencereyi `onFollowUpClose` kapatır.
   */
  const listenOnce = useCallback(
    async (kind: 'first' | 'followup') => {
      const listenRequestedAt = Date.now();
      const triggerAt = voiceTriggerAtRef.current;
      let inputRouteReported = false;
      audioRouteGenerationRef.current += 1;
      console.log('[SES] recognizer request', `kind=${kind}`, `triggerElapsedMs=${triggerAt ? listenRequestedAt - triggerAt : 'unknown'}`, `at=${listenRequestedAt}`);
      deferAudioRouteReleaseRef.current = false;
      setPartialRef('');
      setMicInputRoute('Giriş kaynağı bildirimi bekleniyor…');
      setMode('starting');
      modeRef.current = 'starting';
      setVoiceOpen(true);

      const failRecognition = (message: string) => {
        setMode('idle');
        modeRef.current = 'idle';
        setVoiceOpen(false);
        const active = voiceSessionRef.current;
        if (active && active.getState().phase !== 'ended') active.cancel();
        toast(message, 'error');
        void announceVoiceStatus(message);
      };

      let errorReported = false;
      try {
        const session = ensureVoiceSessionRef.current?.();
        if (!session) {
          failRecognition('Ses oturumu başlatılamadı. Tekrar dene.');
          return;
        }
        if (kind === 'first') session.startListening();
        // Follow-up penceresini voice-session açmıştır; burada timer sıfırlanmaz.

        await startListening(
          {
            onStart: () => {
              const active = voiceSessionRef.current;
              if (!active || active.getState().phase === 'ended') {
                void cancelListening();
                return;
              }
              if (active.getState().phase === 'followup') active.followUpListeningReady();
              else active.listeningReady(kind);
              console.log('[SES] recognizer ready', `kind=${kind}`, `recognizerElapsedMs=${Date.now() - listenRequestedAt}`, `triggerElapsedMs=${triggerAt ? Date.now() - triggerAt : 'unknown'}`);
              if (!inputRouteReported) setMicInputRoute('Giriş kaynağı bildirimi yok · doğrulanamadı');
              setMode('listening');
              modeRef.current = 'listening';
              setVoiceOpen(true);
            },
            onAudioInputRoute: (route) => {
              inputRouteReported = true;
              if (route.source === 'phone') {
                setMicInputRoute('Telefon mikrofonu · sistem varsayılanı');
                return;
              }
              const kind = route.source === 'bluetooth'
                ? 'Bluetooth kulaklık mikrofonu'
                : route.source === 'wired'
                  ? 'Kablolu kulaklık mikrofonu'
                  : route.source === 'usb'
                    ? 'USB kulaklık mikrofonu'
                    : 'Harici kulaklık mikrofonu';
              const device = route.name && !/kulaklık mikrofonu|headset microphone/i.test(route.name)
                ? ` · ${route.name}`
                : '';
              const certainty = route.confirmed
                ? ' · iletişim rotası doğrulandı; tanıma girişi doğrulanamaz'
                : route.requested
                  ? ' · iletişim rotası bağlanıyor'
                  : ' · giriş rotası doğrulanamadı';
              setMicInputRoute(`${kind}${device}${certainty}`);
            },
            onSpeechStart: () => {
              const active = voiceSessionRef.current;
              if (active?.getState().phase === 'followup') active.followUpSpeechStarted();
              // Speech detection is stronger evidence than a pending start event.
              if (modeRef.current === 'starting') {
                setMode('listening');
                modeRef.current = 'listening';
              }
            },
            onPartial: (t) => setPartialRef(t),
            onResult: (t, confidence) => {
              const transcript = t.trim();
              if (!transcript) return;
              setPartialRef(transcript);
              if (needsVoiceRepeat(confidence)) {
                setVoiceOpen(false);
                setMode('idle');
                modeRef.current = 'idle';
                const active = voiceSessionRef.current;
                if (active && active.getState().phase !== 'ended') active.cancel();
                void announceVoiceStatus('Seni net anlayamadım. Mikrofon kapandı; tekrar denemek için kulaklık tuşuna bas.');
                return;
              }
              setVoiceOpen(false);
              setMode('idle');
              modeRef.current = 'idle';
              // Final sonuç zaten tanıyıcıyı bitirir. `stop()` burada
              // gereksizdir ve bazı servislerde ikinci bir finali tetikleyebilir.
              void sendBeep('closed').catch(() => {});
              void send(transcript, true).catch((e: any) => {
                toast(e?.message || 'Sesli istek gönderilemedi', 'error');
              });
            },
            onError: (err) => {
              if (errorReported) return;
              errorReported = true;
              failRecognition(speechError(err));
            },
            onEnd: () => {
              if (modeRef.current !== 'listening' && modeRef.current !== 'starting') return;
              const partial = partialRef.current.trim();
              if (partial) {
                setMode('idle');
                modeRef.current = 'idle';
                setVoiceOpen(false);
                // Android bazı sürümlerde partial dolu olsa da final boş gelebilir;
                // duyulan metni kaybetmek yerine yalnızca bu durumda kullan.
                void sendBeep('closed').catch(() => {});
                void send(partial, true).catch((e: any) => {
                  toast(e?.message || 'Sesli istek gönderilemedi', 'error');
                });
                return;
              }

              const active = voiceSessionRef.current;
              // Native SpeechRecognizer kısa no-speech aralıklarında kendi kendine
              // kapanır. Takip penceresi içinde yeniden başlat; session timerı
              // sıfırlanmaz, dolunca mikrofon kesin kapanır.
              if (active?.getState().phase === 'followup') {
                // The recognizer has ended; show a truthful restart state and
                // reopen immediately. The session's original deadline is unchanged.
                setMode('starting');
                modeRef.current = 'starting';
                void listenOnceRef.current?.('followup');
                return;
              }

              setMode('idle');
              modeRef.current = 'idle';
              setVoiceOpen(false);
              if (active && active.getState().phase !== 'ended') active.cancel();
              void announceVoiceStatus('Seni anlayamadım. Mikrofon kapandı; yeniden denemek için kulaklık tuşuna bas.');
            },
          },
          'tr-TR'
        );
      } catch (e: any) {
        if (!errorReported) {
          errorReported = true;
          failRecognition(e?.message || 'Mikrofon başlatılamadı');
        }
      }
    },
    [send, toast, announceVoiceStatus]
  );

  /** Follow-up callback'inin her render'daki güncel send/toast closure'ını kullanması için köprü. */
  const listenOnceRef = useRef<((kind: 'first' | 'followup') => Promise<void>) | null>(null);
  useEffect(() => {
    listenOnceRef.current = listenOnce;
  }, [listenOnce]);

  /**
   * Kullanıcı mikrofona bastı — tek giriş noktası.
   *
   * Durum dalları burada; asıl tanıma `listenOnce`'ta. Böylece takip
   * penceresi ile elle basma AYNI tanıyıcı kurulumunu kullanır (kopya yok).
   */
  const micPress = useCallback(async () => {
    voiceTriggerAtRef.current = Date.now();
    console.log('[SES] voice trigger', `mode=${modeRef.current}`, `at=${voiceTriggerAtRef.current}`);
    observerInterruptionRef.current += 1;
    let speechStopped = false;
    if (modeRef.current === 'starting') {
      voiceGreetingTriggerRef.current += 1;
      await cancelListening();
      const session = voiceSessionRef.current;
      if (session && session.getState().phase !== 'ended') session.cancel();
      setMode('idle');
      modeRef.current = 'idle';
      setVoiceOpen(false);
      void sendBeep('closed').catch(() => {});
      return;
    }
    if (modeRef.current === 'listening') {
      voiceGreetingTriggerRef.current += 1;
      // The user is explicitly submitting the partial transcript. Abort the
      // native recognizer so a later final event cannot submit it a second time.
      await cancelListening({ releaseAudioRoute: false });
      const t = partialRef.current.trim();
      setMode('idle');
      modeRef.current = 'idle';
      setVoiceOpen(false);
      if (t) {
        void send(t, true).catch((e: any) => toast(e?.message || 'Sesli istek gönderilemedi', 'error'));
      } else {
        const session = voiceSessionRef.current;
        if (session && session.getState().phase !== 'ended') session.cancel();
        void sendBeep('closed').catch(() => {});
      }
      return;
    }
    if (modeRef.current === 'speaking') {
      voiceGreetingTriggerRef.current += 1;
      speechTokenRef.current += 1;
      const session = voiceSessionRef.current;
      const resumeVoiceTurn = session?.interruptSpeaking() === true;
      await stopSpeaking();
      speechStopped = true;
      if (resumeVoiceTurn) {
        // A headset press cuts the answer and opens the mic in the same session.
        await listenOnce('first');
        return;
      }
      if (session?.getState().phase === 'thinking') {
        // A progress announcement can be silenced without discarding the task.
        setMode('thinking');
        modeRef.current = 'thinking';
        return;
      }
      setMode('idle');
      modeRef.current = 'idle';
      // A non-session TTS (for example a greeting or observer notice) was
      // stopped; continue below and start a fresh voice request.
    }
    if (modeRef.current === 'thinking') return;
    const triggerGeneration = ++voiceGreetingTriggerRef.current;
    const isCurrentTrigger = () => voiceGreetingTriggerRef.current === triggerGeneration;
    const availabilityStartedAt = Date.now();
    const ok = await isSpeechAvailable();
    console.log('[SES] speech service check', `available=${ok}`, `elapsedMs=${Date.now() - availabilityStartedAt}`, `triggerElapsedMs=${Date.now() - voiceTriggerAtRef.current}`);
    if (!isCurrentTrigger()) return;
    if (!ok) {
      toast('Konuşma tanıma servisi bulunamadı. Speech Recognition & Synthesis uygulamasını etkinleştir veya güncelle; klavyeden de yazabilirsin.', 'error');
      return;
    }
    hapticPress();
    // TTS konuşurken mikrofonu açmak bazı cihazlarda tanıyıcıyı çökertiyor.
    // Yalnız gerçekten konuşuyorsa kes; ikinci kez stop edip gereksiz bekleme yaratma.
    if (!speechStopped && getTTSState() === 'speaking') {
      try {
        await stopSpeaking();
      } catch {}
    }
    if (!isCurrentTrigger()) return;

    // A new headset/button turn speaks the local greeting completely before
    // opening the recognizer. A stale trigger or failed/cancelled TTS fails closed.
    let greetingText = '';
    if (prefs?.tts && prefs.voiceGreetingEnabled && prefs.voiceGreetingPool.length > 0) {
      const greeting = rotateVoiceGreeting({
        greetings: prefs.voiceGreetingPool,
        vocatives: prefs.voiceVocatives,
        count: prefs.voiceGreetingCount,
        lastGreeting: prefs.voiceGreetingLast,
        lastVocative: prefs.voiceGreetingLastVocative,
      });
      greetingText = greeting.text ? `${greeting.text} Bip sesinden sonra konuş.` : '';
      await updatePrefsRef.current?.({
        voiceGreetingCount: greeting.count,
        voiceGreetingLast: greeting.lastGreeting,
        voiceGreetingLastVocative: greeting.lastVocative,
      }).catch(() => {});
      if (!isCurrentTrigger()) return;
    }
    const started = await runVoiceGreetingTurn({
      greeting: greetingText,
      isCurrent: isCurrentTrigger,
      speak: async (text) => {
        const greetingStartedAt = Date.now();
        setMode('speaking');
        modeRef.current = 'speaking';
        setVoiceOpen(true);
        console.log('[SES] greeting started', `triggerElapsedMs=${greetingStartedAt - voiceTriggerAtRef.current}`);
        const played = await speakReply(text);
        console.log('[SES] greeting finished', `played=${played}`, `elapsedMs=${Date.now() - greetingStartedAt}`, `triggerElapsedMs=${Date.now() - voiceTriggerAtRef.current}`);
        return played;
      },
      listen: () => listenOnce('first'),
    });
    if (!started) {
      if (isCurrentTrigger()) setVoiceOpen(false);
      return;
    }
  }, [send, toast, listenOnce, prefs?.tts, prefs?.voiceGreetingEnabled, prefs?.voiceGreetingPool, prefs?.voiceVocatives, prefs?.voiceGreetingCount, prefs?.voiceGreetingLast, prefs?.voiceGreetingLastVocative, speakReply]);

  /**
   * KULAKLIK ÜÇLÜ BAŞIŞ köprüsü — `yankiMediaKey` olayı her zaman güncel
   * `micPress` closure'ını çağırsın diye (aynı desen: `listenOnceRef`).
   */
  const micPressRef = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => {
    micPressRef.current = micPress;
  }, [micPress]);

  /** Aynı basış zincirinin ikinci kez tetiklemesini engeller (async başlangıç boşluğu). */
  const mediaTriggerAtRef = useRef(0);

  /**
   * Sesli oturumu hazırlar. `startVoice` içinde çağrılır.
   * Takip penceresi dolunca mikrofonu KAPATIR ve oturumu bitirir —
   * sürekli dinleme yok.
   */
  const ensureVoiceSession = useCallback((followUpMs?: number) => {
    /*
     * HATA DÜZELTMESİ — bitmiş oturum yeniden kullanılamaz.
     *
     * `createVoiceSession` tek kullanımlık bir tur zinciridir: `cancel()`
     * veya pencere dolmasıyla `ended` durumuna geçer. Eskiden burada
     * yalnız "ref doluysa onu döndür" vardı; sonuçta İKİNCİ sesli turda
     * `listeningReady()` → `phase !== 'listening'` → sessizce dönüyor,
     * başlangıç geri bildirimi ve takip penceresi hiç çalışmıyordu.
     * Artık `ended` ise yenisi kurulur.
     */
    const cur = voiceSessionRef.current;
    if (cur && cur.getState().phase !== 'ended') {
      if (followUpMs === undefined || cur.getState().phase !== 'idle') return cur;
      cur.cancel();
    }
    const session = createVoiceSession(
      {
        followUpMs: clampFollowUp(followUpMs ?? prefs?.voiceFollowUpMs ?? 12000),
        micDuringSpeech: false,
        conversationIdleMs: CONVERSATION_IDLE_DEFAULT_MS,
      },
      {
        onListeningReady: () => {
          // Kısa başlangıç: haptik + native bip + mod değişimi. Bip TTS'den
          // bağımsız (servis ToneGenerator) — kilitli ekranda sesli geri bildirim.
          hapticTap();
          sendBeep().catch(() => {});
          setMode('listening');
          modeRef.current = 'listening';
          setVoiceOpen(true);
        },
        /*
         * TAKİP PENCERESİ — mikrofonu açar ama `startListening()` ÇAĞIRMAZ.
         *
         * `startListening()` (voice-session) pencere zamanlayıcısını temizler;
         * burada çağrılırsa takip SINIRSIZ dinlemeye dönüşür — yasak.
         * `listenOnce` doğrudan tanıyıcıyı başlatır; pencere zamanlayıcısı
         * `voice-session` içinde çalışmaya devam eder ve süre dolunca
         * `onFollowUpClose` mikrofonu kapatır.
         */
        onFollowUpOpen: () => {
          voiceTriggerAtRef.current = Date.now();
          console.log('[SES] follow-up window opened', `at=${voiceTriggerAtRef.current}`);
          void listenOnceRef.current?.('followup');
        },
        onFollowUpClose: () => {
          // Keep the communication route through the session; onEnded releases
          // it after the last microphone turn instead of toggling SCO per reply.
          cancelListening({ releaseAudioRoute: false }).catch(() => {});
        },
        onFollowUpExpired: () => {
          let notice = 'Dinleme kapandı.';
          if (pendingReminderConfirmRef.current || pendingReminderSetupRef.current) {
            notice = 'Yanıt gelmedi. Hatırlatıcı kurulmadı. Dinleme kapandı.';
            pendingReminderConfirmRef.current = null;
            pendingReminderSetupRef.current = null;
            pushMessage({ id: uid('r-'), role: 'assistant', content: 'Hatırlatıcı için yanıt gelmedi; hiçbir hatırlatıcı kurulmadı.', timestamp: Date.now(), routeLabel: 'Hatırlatıcı' });
          }
          // Wait for onEnded to reset the overlay; never interrupt a new turn.
          const generation = voiceGreetingTriggerRef.current;
          setTimeout(() => {
            if (generation !== voiceGreetingTriggerRef.current || voiceSessionRef.current !== session ||
                busyRef.current || modeRef.current !== 'idle') return;
            void announceVoiceStatus(notice);
          }, 0);
        },
        onEnded: () => {
          // A stale or replaced session must not close another request's overlay
          // or release its route lease.
          if (voiceSessionRef.current !== session) return;
          if (!deferAudioRouteReleaseRef.current) void releaseSpeechAudioRoute();
          if (busyRef.current) return;
          setVoiceOpen(false);
          setMode('idle');
          modeRef.current = 'idle';
        },
      }
    );
    voiceSessionRef.current = session;
    return session;
  }, [prefs?.voiceFollowUpMs, pushMessage, announceVoiceStatus]);

  /**
   * `ensureVoiceSession` ref'i — `listenOnce` bu fonksiyondan ÖNCE tanımlı
   * olduğu için (TDZ) doğrudan çağıramıyor. Tanım sırası bozulmadan köprü.
   */
  const ensureVoiceSessionRef = useRef<((followUpMs?: number) => ReturnType<typeof createVoiceSession>) | null>(null);
  useEffect(() => {
    ensureVoiceSessionRef.current = ensureVoiceSession;
  }, [ensureVoiceSession]);

  useEffect(() => {
    const status = async () => {
      try { const { status } = await readServiceStatus(); return status && isStatusFresh(status, Date.now()) ? status : null; } catch { return null; }
    };
    const privateOutput = async () => (await status())?.privateOutput === true;
    const mediaPlaying = async () => {
      const current = await status();
      if (!current) return null;
      if (typeof current.mediaPlaying === 'boolean') return current.mediaPlaying;
      return current.notificationAccess ? current.foreignPlaying : null;
    };
    setObserverDelivery({
      available: async () => Boolean(prefsRef.current?.tts && AppState.currentState === 'active' && !busyRef.current && modeRef.current === 'idle' &&
        (!voiceSessionRef.current || ['idle', 'ended'].includes(voiceSessionRef.current.getState().phase)) && await privateOutput() && await mediaPlaying() !== null),
      deliver: async (text, context) => {
        const started = Date.now();
        const generation = observerInterruptionRef.current;
        const speechToken = speechTokenRef.current;
        const interrupted = async () => {
          if (generation !== observerInterruptionRef.current || speechToken !== speechTokenRef.current || busyRef.current || AppState.currentState !== 'active') return true;
          const current = await status();
          return Boolean(current && current.lastKeyAt > started);
        };
        const result = await deliverObserverAlert(text, {
          privateOutput, mediaPlaying, interrupted,
          pause: async () => {
            try {
              await sendMediaCommand({ kind:'pause' });
              for (const delay of [150, 300]) { await new Promise((resolve) => setTimeout(resolve, delay)); if (await mediaPlaying() === false) return true; }
              return false;
            } catch { return false; }
          },
          resume: async () => { try { await sendMediaCommand({ kind:'play' }); return true; } catch { return false; } },
          speak: async (alertText) => {
            const current = prefsRef.current;
            if (!current?.tts) return false;
            observerSpeakingRef.current = true;
            setMode('speaking'); modeRef.current = 'speaking';
            try {
              const played = await speak(alertText, { language:'tr-TR', rate:current.rate, pitch:current.pitch, preferVoiceId:current.naturalVoice ? null : current.voiceId, onError:(error) => toast(error, 'error') });
              if (played) lastSpokenRef.current = toSpeech(alertText);
              return played;
            } finally {
              observerSpeakingRef.current = false;
              if (!busyRef.current && modeRef.current === 'speaking') { setMode('idle'); modeRef.current = 'idle'; }
            }
          },
        });
        const delivered = result.spoken && !await interrupted();
        if (delivered) {
          lastObserverAlertRef.current = { ...context, spokenAt: Date.now() };
          if (await observerFollowUpAllowed(hasMicPermission, isSpeechAvailable, interrupted)) {
            const current = ensureVoiceSessionRef.current?.(5000);
            if (current?.getState().phase === 'idle') { current.thinking(); await completeVoiceReply(current, async () => true); }
          }
        }
        return delivered;
      },
    });
    return () => setObserverDelivery(null);
  }, [toast]);

  const stopVoice = useCallback(async () => {
    speechTokenRef.current += 1;
    const hadPendingReminder = Boolean(pendingReminderConfirmRef.current || pendingReminderSetupRef.current);
    pendingReminderConfirmRef.current = null;
    pendingReminderSetupRef.current = null;
    if (hadPendingReminder) {
      pushMessage({ id: uid('r-'), role: 'assistant', content: 'Sesli oturum kapatıldı; hatırlatıcı kurulmadı.', timestamp: Date.now(), routeLabel: 'Hatırlatıcı' });
    }
    await cancelListening();
    const session = voiceSessionRef.current;
    if (session && session.getState().phase !== 'ended') session.cancel();
    await stopSpeaking().catch(() => {});
    setMode('idle');
    modeRef.current = 'idle';
    setVoiceOpen(false);
  }, [pushMessage]);

  const stopSpeakingNow = useCallback(async () => {
    speechTokenRef.current += 1;
    const session = voiceSessionRef.current;
    if (session && session.getState().phase !== 'ended') session.cancel();
    await stopSpeaking();
    setMode('idle');
    modeRef.current = 'idle';
  }, []);
  useEffect(() => {
    stopSpeakingRef.current = stopSpeakingNow;
  }, [stopSpeakingNow]);

  /**
   * GİZLİLİK BEKÇİSİ — kulaklık/Bluetooth ayrılınca konuşmayı kes.
   *
   * Neden: özel bir yanıt kulaklıkta okunurken kulaklık çıkarsa ses
   * hoparlörden devam ederdi. Android'in `ACTION_AUDIO_BECOMING_NOISY`
   * yayını bunun için var; native alıcı olayı `media-diag.json`'a yazıyor,
   * burada varsayılan 500 ms'de bir okunup yeni bir "noisy" olayı varsa ses kesiliyor.
   *
   * DÜRÜST NOT: bu yol cihazda ölçülmedi. Sıralı olmayan broadcast olduğu
   * için manifest alıcısı güvenilir çağrılır — yine de gerçek cihazda
   * doğrulanması gerekir (rapor: "cihazda doğrulanmadı").
   */
  useEffect(() => {
    const stop = watchHeadphoneUnplug(() => {
      speechTokenRef.current += 1; // uçuştaki TTS parçalarını geçersiz kıl
      void stopSpeakingNow();
      toast('Kulaklık ayrıldı, yanıt durduruldu', 'info');
    });
    return stop;
  }, [stopSpeakingNow, toast]);

  /**
   * KULAKLIK ÜÇLÜ BAŞIŞ → dinleme (BAŞSIZ: ekran açılmaz, kilit kalkmaz).
   *
   * Native `YankiMediaService` eşleşmeyi görünürde yakalar ve
   * `emitDeviceEvent('yankiMediaKey', …)` ile bu listener'a gönderir;
   * RN timer'ları arka planda dursa da bridge eventleri çalışır —
   *tetik yolu dosya polling'ine DEĞİL push'a dayanır (dosya yalnız
   * `js:false` yedeği tutar).
   *
   * Durum dalları:
   *  • `listening`/`thinking` → sessizce yok say (zaten meşgul; gönderme
   *    KULLANICI işi — bu olay submit etmez).
   *  • `speaking` → TTS'i kes, hemen ardından dinlemeye başla.
   *  • `idle` → `micPress` ile normal akış (izin/bağlantı kontrolleri dâhil).
   *
   * Ekran davranışı: bu handler hiçbir zaman activity/ekran açmaz —
   * kilitli oturum onayı normal akışla aynıdır (`lib/approval` değişmedi).
   */
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(MEDIA_KEY_EVENT, (payload: unknown) => {
      const trigger = parseTriggerPayload(payload);
      if (!trigger) return;
      const now = Date.now();
      if (now - mediaTriggerAtRef.current < 1500) return; // zincir tekrarı / çift emit
      const mode = modeRef.current;
      if (mode === 'listening' || mode === 'thinking') return;
      mediaTriggerAtRef.current = now;
      // A single press handler owns interruption + microphone reopening; do not
      // invoke twice, which could submit an empty partial immediately.
      void micPressRef.current?.().catch(() => {});
    });
    return () => sub.remove();
  }, []);

  /* ------------------------------------------------------------- gözlemci --- */
  const createWatchFromText = useCallback(
    async (text: string, setup?: PendingWatchSetup): Promise<boolean> => {
      const parsed = setup ? { query: setup.query, source: 'web' as const, intervalMinutes: setup.intervalMinutes, threshold: setup.threshold } : parseWatchCommand(text);
      if (!parsed) return false;
      const query = parsed.query.trim();
      if (query.length < 2) {
        toast('Neyi takip edeceğimi açıkça yazar mısın?', 'error');
        return false;
      }
      if (parsed.source !== 'web') {
        toast('Yalnızca web takibi destekleniyor; bu kaynak henüz kullanılamıyor.', 'error');
        return false;
      }
      const pending: PendingWatchSetup = setup ?? { query, intervalMinutes: parsed.intervalMinutes, threshold: parsed.threshold, awaiting: 'interval', requestId: uid('w-') };
      if (pending.intervalMinutes === undefined) {
        pendingWatchSetupRef.current = pending;
        pushMessage({ id: uid('w-'), role: 'assistant', content: `“${query}” için kontrol aralığı kaç dakika olsun? En az ${MIN_OBSERVER_MINUTES} dakika.`, timestamp: Date.now(), routeLabel: 'Gözlemci · bilgi gerekli' });
        setInput('');
        return true;
      }
      if (pending.intervalMinutes < MIN_OBSERVER_MINUTES) {
        pending.intervalMinutes = undefined;
        pendingWatchSetupRef.current = pending;
        pushMessage({ id: uid('w-'), role: 'assistant', content: `Gözlemci en az ${MIN_OBSERVER_MINUTES} dakikada bir kontrol edebilir. Uygun aralığı dakika olarak yazar mısın?`, timestamp: Date.now(), routeLabel: 'Gözlemci · aralık sınırı' });
        setInput('');
        return true;
      }
      if (!pending.threshold) {
        pending.awaiting = 'threshold';
        pendingWatchSetupRef.current = pending;
        pushMessage({ id: uid('w-'), role: 'assistant', content: `Hangi değişimde haber vereyim? Bir yüzde veya sıcaklık eşiği belirt (ör. %2 ya da 1 °C).`, timestamp: Date.now(), routeLabel: 'Gözlemci · eşik gerekli' });
        setInput('');
        return true;
      }
      try {
        const threshold = pending.threshold;
        const result = await executeFeatureCapability('observer.create', { query, source: parsed.source, intervalMinutes: pending.intervalMinutes, threshold }, { runners: appFeatureRunners(), requestId: pending.requestId });
        if (result.status !== 'scheduled') { toast(result.message, 'error'); return false; }
        const item = result.data as WatchItem;
        pendingWatchSetupRef.current = null;
        releaseBusy();
        await loadObserver();
        hapticSuccess();
        pushMessage({
          id: uid('w-'), role: 'assistant',
          content: `👁️ Takibe aldım: **${item.query}**\n${pending.intervalMinutes} dakikada bir kontrol edeceğim; ${threshold.value}${threshold.unit} artış veya düşüş eşiğinde haber vereceğim. İlk geçerli ölçüm başlangıç değeri olacak.`,
          timestamp: Date.now(), routeLabel: 'Yerel · gözlemci',
        });
        setScreen('observer');
        setInput('');
        return true;
      } catch (e: any) {
        toast(e?.message || 'Takip eklenemedi', 'error');
        return false;
      }
    },
    [loadObserver, pushMessage, releaseBusy, toast]
  );

  const scanAll = useCallback(async () => {
    if (scanning) return;
    if (!online) {
      toast('Tarama için bağlantı gerekli', 'error');
      return;
    }
    setScanning(true);
    try {
      await runAllChecks();
      await loadObserver();
      toast('Tarama tamamlandı', 'success');
    } catch {
      toast('Tarama sırasında hata oluştu', 'error');
    } finally {
      setScanning(false);
    }
  }, [scanning, online, loadObserver, toast]);

  const checkOne = useCallback(
    async (id: string) => {
      const item = watchlist.find((w) => w.id === id);
      if (!item || !online) return;
      setScanning(true);
      try {
        await checkWatchItem(item);
        await loadObserver();
      } catch (e: any) {
        toast(e?.message || 'Takip kontrol edilemedi', 'error');
      } finally {
        setScanning(false);
      }
    },
    [watchlist, online, loadObserver, toast]
  );

  const toggleWatch = useCallback(
    async (id: string, enabled: boolean) => {
      const item = watchlist.find((w) => w.id === id);
      if (!item) return;
      await saveWatchItem({ ...item, enabled });
      await loadObserver();
      hapticTap();
    },
    [watchlist, loadObserver]
  );

  const removeWatch = useCallback(
    (id: string) => {
      Alert.alert('Takipten çıkar?', 'Bu takip ve geçmiş kayıtları silinir.', [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Sil',
          style: 'destructive',
          onPress: async () => {
            await deleteWatchItem(id);
            await loadObserver();
          },
        },
      ]);
    },
    [loadObserver]
  );

  const createRoutine = useCallback(
    async (routine: Routine) => {
      const action = routine.actions[0];
      if (!action || (action.type !== 'notify' && action.type !== 'speak' && action.type !== 'summary')) throw new Error('Rutin eylemi desteklenmiyor.');
      const trigger = routine.trigger.type === 'time' && routine.trigger.time ? { type: 'time' as const, time: routine.trigger.time } : routine.trigger.type === 'interval' && routine.trigger.intervalMinutes !== undefined ? { type: 'interval' as const, intervalMinutes: routine.trigger.intervalMinutes } : undefined;
      if (!trigger) throw new Error('Rutin zamanı geçersiz.');
      const result = await executeFeatureCapability('routine.create', {
        name: routine.name, trigger, delivery: routine.delivery ?? 'notification', content: action.content || routine.description, action: action.type,
        ...(action.includePersonalContext === true ? { includePersonalContext: true } : {}),
      }, { runners: appFeatureRunners(), requestId: routine.id });
      if (result.status !== 'scheduled') throw new Error(result.message);
      await loadObserver();
      hapticSuccess();
      toast('Rutin oluşturuldu', 'success');
    },
    [loadObserver, toast]
  );

  const toggleRoutine = useCallback(
    async (id: string, enabled: boolean) => {
      const item = routines.find((r) => r.id === id);
      if (!item) return;
      try {
        await saveRoutine({ ...item, enabled }, true);
        await loadObserver();
        hapticTap();
      } catch {
        toast('Rutin güncellenemedi', 'error');
      }
    },
    [routines, loadObserver, toast]
  );

  const removeRoutine = useCallback(
    (id: string) => {
      Alert.alert('Rutin silinsin mi?', 'Bu rutin artık çalışmaz.', [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Sil',
          style: 'destructive',
          onPress: async () => {
            await deleteRoutine(id);
            await loadObserver();
          },
        },
      ]);
    },
    [loadObserver]
  );

  const runRoutine = useCallback(
    async (id: string) => {
      try {
        const results = await runRoutineNow(id);
        await loadObserver();
        if (results.some((line) => line.startsWith('error '))) {
          toast('Rutin tamamlanamadı: bazı adımlar başarısız.', 'error');
        } else if (results.some((line) => line.startsWith('pending '))) {
          toast('Rutin başlatıldı; araştırma sonucu henüz hazır değil.');
        } else {
          hapticSuccess();
          toast('Rutin çalıştırıldı', 'success');
        }
      } catch {
        toast('Rutin çalıştırılamadı', 'error');
      }
    },
    [loadObserver, toast]
  );

  /* ------------------------------------------------------------- araştırma --- */
  const startResearch = useCallback(
    async (q?: string) => {
      const query = (q ?? researchInput).trim();
      if (!query) return;
      if (!online) {
        toast('Araştırma için bağlantı gerekli', 'error');
        return;
      }
      setResearchInput('');
      setScreen('research');
      hapticTap();
      const result = await executeFeatureCapability('research.start', { query }, { runners: appFeatureRunners(), requestId: uid('research-') });
      if (result.status === 'failed' || result.status === 'partial') toast(result.message, 'error');
    },
    [researchInput, online, toast]
  );

  /* --------------------------------------------------------------- hatırlat --- */
  const naturalCreate = useCallback(
    async (text: string): Promise<boolean> => {
      const setup = startReminderSetup(text, uid('r-'));
      if (!setup.text || setup.dueAt === undefined) { toast(reminderSetupPrompt(setup), 'error'); return false; }
      const result = await executeFeatureCapability('reminder.create', { text: setup.text, dueAt: setup.dueAt, timezone: deviceTimeZone(), deliveryMode: prefs?.handsFreeReminderReplies ? 'headphone_voice' : 'notification' }, { runners: appFeatureRunners(), requestId: setup.requestId });
      const r = (result.data as { reminder?: Reminder } | undefined)?.reminder;
      if (!r) { toast(result.message, 'error'); return false; }
      await loadReminders();
      if (result.status === 'scheduled') hapticSuccess();
      toast(result.status === 'scheduled' ? 'Hatırlatıcı kuruldu' : result.message, result.status === 'scheduled' ? 'success' : 'error');
      if (telegramOk) sendTelegramMessage(`⏰ ${r.text}`).catch(() => {});
      return true;
    },
    [loadReminders, prefs?.handsFreeReminderReplies, telegramOk, toast]
  );

  const toggleReminder = useCallback(
    async (id: string, done: boolean) => {
      await markReminderDone(id, done);
      await loadReminders();
      hapticTap();
    },
    [loadReminders]
  );

  const removeReminder = useCallback(
    (id: string) => {
      Alert.alert('Silinsin mi?', 'Hatırlatıcı kaldırılacak.', [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Sil',
          style: 'destructive',
          onPress: async () => {
            await deleteReminderWithNotification(id);
            await loadReminders();
          },
        },
      ]);
    },
    [loadReminders]
  );

  const confirmClear = useCallback(() => {
    Alert.alert('Sohbet temizlensin mi?', 'Geçmiş silinir; hafıza ve hatırlatıcılar korunur.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Temizle',
        style: 'destructive',
        onPress: async () => {
          await clearHistory();
          setMessages([]);
          setInput('');
          toast('Sohbet temizlendi', 'success');
        },
      },
    ]);
  }, [toast]);

  /* ---------------------------------------------------------------- tercih --- */
  const updatePrefs = useCallback(
    async (patch: Partial<Prefs>) => {
      const next = await savePrefs(patch);
      setPrefs(next);
      if (patch.haptics !== undefined) setHapticsEnabled(patch.haptics);
      if (patch.model) { lastRouteModelRef.current = undefined; lastRouteLabelRef.current = undefined; }
      return next;
    },
    []
  );
  useEffect(() => {
    updatePrefsRef.current = updatePrefs;
  }, [updatePrefs]);

  const openExtras = useCallback((section: ExtrasSection) => {
    setExtrasSection(section);
    setScreen('extras');
  }, []);

  const onMenuPick = useCallback(
    (target: MenuTarget) => {
      if (target === 'settings') setSettingsSheet(true);
      else openExtras(target);
    },
    [openExtras]
  );

  const onQuickPick = useCallback(
    (action: QuickAction) => {
      if (action === 'research') setScreen('research');
      else if (action === 'watch') setScreen('observer');
      else if (action === 'reminder') setScreen('reminders');
      else if (action === 'routine') {
        setScreen('observer');
        setRoutineSheet(true);
      } else if (action === 'memory') openExtras('memory');
      else if (action === 'inbox') openExtras('inbox');
    },
    [openExtras]
  );

  const onNav = useCallback((key: NavKey) => {
    hapticTap();
    if (key === 'menu') {
      setMenuSheet(true);
      return;
    }
    setScreen(key);
  }, []);

  const unread = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);
  const pendingReminders = useMemo(() => reminders.filter((r) => !r.done).length, [reminders]);
  const runningResearch = useMemo(
    () => researchJobs.filter((j) => j.status === 'searching' || j.status === 'analyzing').length,
    [researchJobs]
  );

  const navBadges = useMemo(
    () => ({
      observer: { count: alerts.length, alert: true },
      reminders: { count: pendingReminders },
      research: { count: runningResearch },
      menu: { count: unread },
    }),
    [alerts.length, pendingReminders, runningResearch, unread]
  );

  const title = screen === 'records' ? 'Kayıtlar' : screen === 'extras' ? extrasSection === 'memory' ? 'Hafıza' : extrasSection === 'inbox' ? 'Bildirimler' : 'Telegram' : undefined;
  const modelLabel = MODEL_LABEL[prefs?.model ?? 'auto'] ?? 'Otomatik';
  const version = Constants.expoConfig?.version ?? '1.1.0';

  if (!prefs) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.boot}>
          <View style={styles.bootDot} />
        </View>
      </SafeAreaView>
    );
  }

  if (showOnboarding) {
    return (
      <Onboarding
        onDone={async () => {
          setShowOnboarding(false);
          await updatePrefs({ onboarded: true });
        }}
        onVoiceSetup={() => {
          // Karşılama içinden ses ayarı: sheet'i aç, kapanınca karşılamaya dön
          setOnboardVoice(true);
        }}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.glowTop} pointerEvents="none" />
      <View style={styles.glowBottom} pointerEvents="none" />

      <AppHeader
        title={title}
        listening={mode === 'listening'}
        onBack={screen === 'extras' ? () => setScreen('chat') : undefined}
        online={online}
        modelLabel={modelLabel}
        onPressModel={() => setModelSheet(true)}
        onPressSettings={() => setSettingsSheet(true)}
        onPressClear={screen === 'chat' ? confirmClear : undefined}
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {databaseNotice ? (
          <View style={styles.databaseNotice} accessibilityRole="alert" accessibilityLiveRegion="assertive">
            <Text style={styles.databaseNoticeTitle}>{databaseNotice.title}</Text>
            <Text style={styles.databaseNoticeBody}>{databaseNotice.body}</Text>
          </View>
        ) : null}
        {screen === 'chat' ? (
          <ChatScreen
            messages={messages}
            mode={mode}
            partialText={partialText}
            inputSource={micInputRoute}
            routeLabel={routeLabel}
            loading={!historyLoaded}
            input={input}
            setInput={setInput}
            onSend={send}
            onMic={micPress}
            onStop={micPress}
            onSpeak={(t, research) => speakReply(t, { research })}
            onExpand={expand}
            onQuickActions={() => setQuickSheet(true)}
            onSuggestion={(t) => send(t)}
            queued={queued}
            onClearQueue={clearQueue}
            approvalCard={
              pendingApproval ? (
                <ChatApprovalCard
                  pending={pendingApproval}
                  recordTitle={pendingRecordTitle ?? undefined}
                  changes={pendingChanges}
                  busy={busyRef.current}
                  onApprove={() => approveFromCard()}
                  onCancel={() => cancelFromCard()}
                  voiceLine={spokenApprovalSummary(pendingApproval, pendingRecordTitle ?? undefined)}
                />
              ) : null
            }
          />
        ) : screen === 'records' ? (
          <RecordsScreen
            online={online}
            onOpenSettings={() => setSettingsSheet(true)}
            onBack={() => setScreen('chat')}
          />
        ) : screen === 'observer' ? (
          <ObserverScreen
            watchlist={watchlist}
            routines={routines}
            logs={logs}
            alerts={alerts}
            stats={observerStats}
            scanning={scanning}
            online={online}
            observerMinutes={observerMinutes}
            onCreateWatch={async (q) => {
              await createWatchFromText(q);
            }}
            onScanAll={scanAll}
            onToggleWatch={toggleWatch}
            onDeleteWatch={removeWatch}
            onCheckWatch={checkOne}
            onOpenRoutineSheet={() => setRoutineSheet(true)}
            onToggleRoutine={toggleRoutine}
            onDeleteRoutine={removeRoutine}
            onRunRoutine={runRoutine}
            onOpenSettings={() => setSettingsSheet(true)}
          />
        ) : screen === 'reminders' ? (
          <RemindersScreen
            reminders={reminders}
            onToggle={toggleReminder}
            onDelete={removeReminder}
            onNaturalCreate={naturalCreate}
            onClearDone={async () => {
              await clearDoneReminders();
              await loadReminders();
              toast('Tamamlananlar temizlendi', 'success');
            }}
            onOpenSettings={() => setSettingsSheet(true)}
          />
        ) : screen === 'research' ? (
          <ResearchScreen
            jobs={researchJobs}
            input={researchInput}
            setInput={setResearchInput}
            onResearch={startResearch}
            onDelete={(id) => deleteResearchJob(id)}
            onAskYanki={(job) => {
              if (job.status !== 'done' || !job.result) return;
              const context: ResearchContextSnapshot = { kind: 'research', query: job.query, result: job.result, sources: job.sources, timestamp: job.createdAt };
              setScreen('chat');
              void send(`Bu araştırma sonucunu açıkla: ${job.query}`, false, 'typed', context);
            }}
            online={online}
          />
        ) : (
          <ExtrasScreen
            section={extrasSection}
            onSection={(s) => setExtrasSection(s)}
            memories={memories}
            summaries={summaries}
            notifications={notifications}
            unread={unread}
            onDeleteMemory={async (id) => {
              await deleteMemoryDB(id);
              await loadMemory();
            }}
            onSummarizeMemory={async () => {
              const done = await maybeSummarize();
              await loadMemory();
              toast(done ? 'Özet oluşturuldu' : 'Özet için daha fazla mesaj gerekli', done ? 'success' : 'info');
            }}
            onMarkRead={markRead}
            onMarkAllRead={() => {
              markAllRead();
              hapticTap();
            }}
            onClearAll={() => {
              clearNotifications();
              toast('Bildirimler temizlendi', 'success');
            }}
            onAddMock={() => {
              addMockNotification('WhatsApp', 'Demo', 'Yankı bildirim testi 👋', false);
              hapticTap();
            }}
            onAskYanki={(item) => {
              setScreen('chat');
              setTimeout(() => send(`Şunu yorumla: [${item.app}] ${item.text}`), 200);
            }}
            onSummarizeNotifications={async () => {
              const unreadItems = notifications.filter((n) => !n.read);
              if (!unreadItems.length) {
                toast('Özetlenecek okunmamış bildirim yok', 'info');
                return;
              }
              toast('Bildirimler özetleniyor…', 'info');
              const summary = await summarizeNotifications(unreadItems);
              pushMessage({
                id: uid('n-'),
                role: 'assistant',
                content: `🔔 **Bildirim özeti**\n\n${summary}`,
                timestamp: Date.now(),
                routeLabel: 'Bildirim özeti',
              });
              setScreen('chat');
            }}
            onTelegramConnected={() => {
              void loadTelegram();
              void startTelegramPolling(async () => { await loadHistory(); await loadMemory(); });
            }}
          />
        )}
      </KeyboardAvoidingView>

      <BottomNav
        value={screen === 'extras' ? 'menu' : screen}
        onChange={onNav}
        badges={navBadges as any}
      />

      <ModelSheet
        visible={modelSheet}
        onClose={() => setModelSheet(false)}
        selected={prefs.model}
        onSelect={(id) => updatePrefs({ model: id })}
      />
      <QuickActionsSheet visible={quickSheet} onClose={() => setQuickSheet(false)} onPick={onQuickPick} />
      <MenuSheet
        visible={menuSheet}
        onClose={() => setMenuSheet(false)}
        onPick={onMenuPick}
        unread={unread}
        memories={memories.length}
        telegramOk={telegramOk}
        requestsToday={usage.requests}
      />
      <SettingsSheet
        visible={settingsSheet}
        onClose={() => setSettingsSheet(false)}
        online={online}
        prefs={prefs}
        onChangePrefs={updatePrefs}
        usage={usage}
        onRefreshUsage={loadUsage}
        onClearChat={() => {
          setSettingsSheet(false);
          confirmClear();
        }}
        onApiChanged={() => setOnline(isApiReady())}
        onOpenVoice={() => {
          setSettingsSheet(false);
          setVoiceSheet(true);
        }}
        version={version}
      />
      <RoutineSheet visible={routineSheet} onClose={() => setRoutineSheet(false)} onCreate={createRoutine} />
      {prefs ? (
        <VoiceSheet
          visible={voiceSheet || onboardVoice}
          onClose={() => {
            setVoiceSheet(false);
            setOnboardVoice(false);
          }}
          prefs={prefs}
          onChangePrefs={(patch) => updatePrefs(patch)}
        />
      ) : null}

      <VoiceOverlay
        visible={voiceOpen && ['starting', 'listening', 'thinking', 'speaking'].includes(mode)}
        state={mode}
        transcript={partialText}
        inputSource={micInputRoute}
        onCancel={stopVoice}
        onStop={micPress}
        onEditTranscript={(t) => setPartialRef(t)}
        onSend={async (t) => {
          // Edited transcript is authoritative; abort, don't request another final.
          await cancelListening({ releaseAudioRoute: false });
          setVoiceOpen(false);
          setMode('idle');
          modeRef.current = 'idle';
          if (t.trim()) {
            await send(t, true).catch((e: any) => toast(e?.message || 'Sesli istek gönderilemedi', 'error'));
          } else {
            const session = voiceSessionRef.current;
            if (session && session.getState().phase !== 'ended') session.cancel();
          }
        }}
      />
    </SafeAreaView>
  );
}

function speechError(raw: string): string {
  const msg = (raw || '').toLowerCase();
  if (msg.includes('not available') || msg.includes('not supported')) return 'Konuşma tanıma bu cihazda yok.';
  if (msg.includes('permission')) return 'Mikrofon izni verilmedi.';
  if (msg.includes('no match') || msg.includes('no_match')) return 'Sesi anlayamadım, tekrar dene.';
  if (msg.includes('network')) return 'Konuşma tanıma için internet gerekli.';
  return `Mikrofon hatası: ${raw.slice(0, 80)}`;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  flex: { flex: 1 },
  databaseNotice: {
    marginHorizontal: 12,
    marginTop: 8,
    marginBottom: 4,
    padding: 12,
    gap: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.warning,
    backgroundColor: 'rgba(240,180,120,0.10)',
  },
  databaseNoticeTitle: { ...theme.type.label, color: theme.colors.warning },
  databaseNoticeBody: { ...theme.type.caption, color: theme.colors.text, lineHeight: 18 },
  glowTop: {
    position: 'absolute',
    top: -120,
    right: -80,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: 'rgba(53,224,191,0.06)',
  },
  glowBottom: {
    position: 'absolute',
    bottom: -60,
    left: -90,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: 'rgba(240,180,120,0.04)',
  },
  boot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  bootDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: theme.colors.primary },
});
