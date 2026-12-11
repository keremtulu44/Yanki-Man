import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Font from 'expo-font';
import { theme } from '../../lib/theme';
import { Sheet } from '../ui/Sheet';
import { Card, Pill, SectionTitle, Segmented, Toggle } from '../ui/kit';
import { Prefs } from '../../lib/settings';
import { getApiConfig, setApiConfig, probeApiCapabilities, ApiCapabilities } from '../../lib/apiwrapper';
import { UsageSummary, DAILY_BUDGET_TOKENS } from '../../lib/metrics';
import { openAppSettings, openExactAlarmSettings, openTtsInstallScreen, requestNotifications, openNotificationListenerSettings, openSamsungBatterySettings } from '../../lib/permissions';
import { FOLLOWUP_MAX_MS, FOLLOWUP_MIN_MS } from '../../lib/voice-session';
import { clearAzureTtsKey, getAzureTtsConfig, saveAzureTtsConfig } from '../../lib/azure-tts';
import { buildDiagnosticReport } from '../../lib/media-diag';
import * as Device from 'expo-device';
import * as Clipboard from 'expo-clipboard';
import {
  DEFAULT_KEYMAP,
  Keymap,
  KeymapEventRecord,
  ServiceStatus,
  isMiddleKey,
  isStatusFresh,
  readKeymap,
  readKeymapEvents,
  readServiceStatus,
  simulateMediaTrigger,
  writeKeymap,
} from '../../lib/keymap';

export function SettingsSheet({
  visible,
  onClose,
  online,
  prefs,
  onChangePrefs,
  usage,
  onRefreshUsage,
  onClearChat,
  onApiChanged,
  onOpenVoice,
  version,
}: {
  visible: boolean;
  onClose: () => void;
  online: boolean;
  prefs: Prefs;
  onChangePrefs: (patch: Partial<Prefs>) => void;
  usage: UsageSummary;
  onRefreshUsage: () => void;
  onClearChat: () => void;
  onApiChanged: () => void;
  onOpenVoice: () => void;
  version: string;
}) {
  const cfg = getApiConfig();
  const [editing, setEditing] = useState(false);
  const [url, setUrl] = useState(cfg.url);
  const [key, setKey] = useState(cfg.key);
  const [saving, setSaving] = useState(false);
  const [probing, setProbing] = useState(false);
  const [caps, setCaps] = useState<ApiCapabilities | null>(null);
  const [diag, setDiag] = useState<string | null>(null);
  const [diagBusy, setDiagBusy] = useState(false);
  const [azureKeyInput, setAzureKeyInput] = useState('');
  const [azureRegion, setAzureRegion] = useState('');
  const [azureConfigured, setAzureConfigured] = useState(false);
  const [azureSaving, setAzureSaving] = useState(false);
  const [azureMessage, setAzureMessage] = useState<string | null>(null);

  /* --- tuş atama (dosya köprüsü) --- */
  const [keymap, setKeymap] = useState<Keymap>(DEFAULT_KEYMAP);
  const [svc, setSvc] = useState<ServiceStatus | null>(null);
  const [keyEvents, setKeyEvents] = useState<KeymapEventRecord[]>([]);
  const [keymapMsg, setKeymapMsg] = useState<string | null>(null);
  const [adbCopied, setAdbCopied] = useState(false);

  const refreshKeymap = async () => {
    try {
      const [{ keymap: km }, { status }] = await Promise.all([readKeymap(), readServiceStatus()]);
      setKeymap(km);
      setSvc(status);
    } catch {
      /* okuma hatası sessiz; durum satırı bayatlıkla gösterir */
    }
  };

  const saveKeymap = async (patch: Parameters<typeof writeKeymap>[0], okMsg = 'kaydedildi ✓') => {
    try {
      await writeKeymap(patch);
      await refreshKeymap();
      setKeymapMsg(okMsg);
      setTimeout(() => setKeymapMsg(null), 2500);
    } catch (e) {
      setKeymapMsg(`kayıt hatası: ${e instanceof Error ? e.message : 'bilinmeyen'}`);
    }
  };

  const svcFresh = isStatusFresh(svc, Date.now());

  const adbCommand = 'adb shell pm grant com.yanki.app android.permission.SET_MEDIA_KEY_LISTENER';

  const copyAdbCommand = async () => {
    try {
      await Clipboard.setStringAsync(adbCommand);
      setAdbCopied(true);
      setTimeout(() => setAdbCopied(false), 2500);
    } catch {
      setKeymapMsg('kopyalanamadı — komutu elle seç');
      setTimeout(() => setKeymapMsg(null), 2500);
    }
  };

  /** Yakalama listesindeki EN YENİ tuş olayını tetik olarak yazar. */
  const saveTriggerFromCapture = async () => {
    const last = keyEvents.find((e) => e.type === 'key' && typeof e.keyCode === 'number');
    if (!last || typeof last.keyCode !== 'number') {
      setKeymapMsg('önce kulaklık tuşuna bas');
      setTimeout(() => setKeymapMsg(null), 2500);
      return;
    }
    setKeyEvents([]);
    await saveKeymap(
      { trigger: { keyCode: last.keyCode }, capture: false },
      `${last.keyName ?? last.keyCode} tetik olarak kaydedildi ✓`,
    );
  };

  /**
   * JS yolunu ayırma testi — kulaklık/native gerekmez. Dinleme
   * başlarsa bridge+izin+tanıyıcı tamam (sorun native/firmware'de);
   * başlamazsa sorun JS tarafında (çevrimdışı, tanıyıcı yok, mod meşgul).
   */
  const testJsTrigger = () => {
    simulateMediaTrigger();
    setKeymapMsg('simüle olay gönderildi — dinleme başlamalı');
    setTimeout(() => setKeymapMsg(null), 4000);
  };

  const runDiag = async () => {
    setDiagBusy(true);
    try {
      setDiag(await buildDiagnosticReport());
    } catch (e) {
      setDiag(`teşhis alınamadı: ${e instanceof Error ? e.message : 'bilinmeyen hata'}`);
    } finally {
      setDiagBusy(false);
    }
  };

  useEffect(() => {
    if (visible) {
      const c = getApiConfig();
      setUrl(c.url);
      setKey(c.key);
      setAzureKeyInput('');
      getAzureTtsConfig()
        .then((azure) => {
          setAzureRegion(azure.region);
          setAzureConfigured(!!azure.key && !!azure.region);
        })
        .catch(() => {
          setAzureRegion('');
          setAzureConfigured(false);
        });
      onRefreshUsage();
    }
  }, [visible]);

  /* Tuş atama: görünürken servis kalp atışını tazele (2 sn). */
  useEffect(() => {
    if (!visible) return;
    void refreshKeymap();
    const id = setInterval(() => void refreshKeymap(), 2000);
    return () => clearInterval(id);
  }, [visible]);

  /* Yakalama modu açıkken olayları canlı çek (800 ms — yalnız önde). */
  useEffect(() => {
    if (!visible || !keymap.capture) return;
    const pull = () =>
      void readKeymapEvents().then(({ events }) => setKeyEvents(events.slice(0, 8)));
    pull();
    const id = setInterval(pull, 800);
    return () => clearInterval(id);
  }, [visible, keymap.capture]);

  const saveApi = async () => {
    setSaving(true);
    try {
      await setApiConfig(url, key);
      onApiChanged();
      setCaps(null);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const saveAzure = async () => {
    setAzureSaving(true);
    setAzureMessage(null);
    try {
      const patch: { key?: string; region: string } = { region: azureRegion.trim() };
      if (azureKeyInput.trim()) patch.key = azureKeyInput.trim();
      const saved = await saveAzureTtsConfig(patch);
      setAzureKeyInput('');
      setAzureConfigured(!!saved.key && !!saved.region);
      setAzureMessage(saved.key && saved.region
        ? prefs.naturalVoice
          ? 'Azure Speech kaydedildi; Neural ses kullanıma hazır.'
          : 'Azure Speech kaydedildi. Kullanmak için Ayarlar → Ses bölümünde Azure seçeneğini aç.'
        : 'Bölge kaydedildi. Anahtarı ekleyince Azure sesi etkinleşir.');
    } catch {
      setAzureMessage('Kaydedilemedi. Anahtarı ve bölgeyi yeniden kontrol et.');
    } finally {
      setAzureSaving(false);
    }
  };

  const removeAzureKey = async () => {
    setAzureSaving(true);
    try {
      await clearAzureTtsKey();
      setAzureKeyInput('');
      setAzureConfigured(false);
      setAzureMessage('Azure anahtarı cihazdan silindi; yerel ses kullanılacak.');
    } catch {
      setAzureMessage('Anahtar silinemedi. Tekrar dene.');
    } finally {
      setAzureSaving(false);
    }
  };

  const probe = async () => {
    setProbing(true);
    setCaps(null);
    try {
      const res = await probeApiCapabilities();
      setCaps(res);
    } finally {
      setProbing(false);
    }
  };

  const host = (() => {
    try {
      return new URL(cfg.url).host;
    } catch {
      return cfg.url || 'ayarlanmadı';
    }
  })();

  const ratio = Math.min(1, usage.tokens / DAILY_BUDGET_TOKENS);
  let iconFont = false;
  try {
    iconFont = Font.isLoaded('ionicons');
  } catch {}

  return (
    <Sheet visible={visible} onClose={onClose} title="Ayarlar" subtitle="Bağlantı, ses, kota ve veriler">
      {/* Bağlantı */}
      <Card style={{ gap: 10 }}>
        <SectionTitle title="Bağlantı" icon="cloud-outline" />
        <View style={styles.rowBetween}>
          <View style={styles.row}>
            <View style={[styles.statusDot, { backgroundColor: online ? theme.colors.primary : theme.colors.error }]} />
            <Text style={styles.value}>{online ? 'ApiWrapper bağlı' : 'Bağlantı yok'}</Text>
          </View>
          <Pill label={cfg.source === 'runtime' ? 'cihaz ayarı' : 'kurulum varsayılanı'} size="sm" tone="ghost" />
        </View>
        <Text style={styles.mono}>{host}</Text>

        {editing ? (
          <View style={{ gap: 8 }}>
            <TextInput
              value={url}
              onChangeText={setUrl}
              placeholder="https://sunucu/v1/chat/completions"
              placeholderTextColor={theme.colors.textDim}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
            />
            <TextInput
              value={key}
              onChangeText={setKey}
              placeholder="ApiWrapper anahtarı"
              placeholderTextColor={theme.colors.textDim}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              style={styles.input}
            />
            <View style={styles.row}>
              <Pressable onPress={saveApi} disabled={saving} style={styles.primaryBtn}>
                <Text style={styles.primaryBtnText}>{saving ? 'Kaydediliyor…' : 'Kaydet'}</Text>
              </Pressable>
              <Pressable onPress={() => setEditing(false)} style={styles.ghostBtn}>
                <Text style={styles.ghostBtnText}>Vazgeç</Text>
              </Pressable>
            </View>
            <Text style={styles.hint}>
              Ayarlar’dan girilen anahtar cihazda şifreli saklanır. Build değişkenlerine yazılan public değerler APK’dan çıkarılabilir.
            </Text>
          </View>
        ) : (
          <View style={styles.row}>
            <Pressable onPress={() => setEditing(true)} style={styles.ghostBtn}>
              <Ionicons name="create-outline" size={13} color={theme.colors.textMuted} />
              <Text style={styles.ghostBtnText}>Adresi düzenle</Text>
            </Pressable>
            <Pressable onPress={probe} disabled={probing} style={styles.primaryBtn}>
              {probing ? (
                <ActivityIndicator size="small" color={theme.colors.textOnPrimary} />
              ) : (
                <Text style={styles.primaryBtnText}>Bağlantıyı test et</Text>
              )}
            </Pressable>
          </View>
        )}

        {caps ? (
          <View style={{ gap: 6 }}>
            <View style={styles.wrapRow}>
              <Pill size="sm" tone={caps.reachable ? 'teal' : 'danger'} label={caps.reachable ? 'sunucu açık' : 'erişilemiyor'} />
              {caps.latencyMs ? <Pill size="sm" tone="neutral" label={`${caps.latencyMs} ms`} /> : null}
              <Pill size="sm" tone={caps.streaming ? 'teal' : 'neutral'} label={caps.streaming ? 'streaming var' : 'streaming yok'} />
              <Pill size="sm" tone={caps.usage ? 'teal' : 'neutral'} label={caps.usage ? 'usage var' : 'token tahmini'} />
              {caps.models.length ? <Pill size="sm" tone="neutral" label={`${caps.models.length} model`} /> : null}
            </View>
            <Text style={styles.hint}>{caps.detail}</Text>
            {caps.models.length ? <Text style={styles.mono}>{caps.models.slice(0, 8).join(' · ')}</Text> : null}
          </View>
        ) : null}
      </Card>

      {/* Azure Speech TTS */}
      <Card style={{ gap: 10 }}>
        <SectionTitle title="Doğal Türkçe ses · Azure Speech" icon="volume-high-outline" />
        <View style={styles.row}>
          <Pill
            size="sm"
            tone={azureConfigured ? 'teal' : 'neutral'}
            label={
              !azureConfigured
                ? 'Yerel ses kullanılacak'
                : prefs.naturalVoice
                  ? 'Azure Neural hazır · çevrimiçi'
                  : 'Azure kayıtlı · cihaz sesi seçili'
            }
          />
        </View>
        <TextInput
          value={azureKeyInput}
          onChangeText={setAzureKeyInput}
          placeholder={azureConfigured ? 'Kayıtlı anahtar korunuyor · değiştirmek için yenisini gir' : 'Azure Speech resource key'}
          placeholderTextColor={theme.colors.textDim}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          style={styles.input}
          accessibilityLabel="Azure Speech resource key"
        />
        <TextInput
          value={azureRegion}
          onChangeText={setAzureRegion}
          placeholder="Azure bölgesi · ör. eastus, westeurope"
          placeholderTextColor={theme.colors.textDim}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
          accessibilityLabel="Azure Speech bölgesi"
        />
        <View style={styles.row}>
          <Pressable onPress={saveAzure} disabled={azureSaving} style={styles.primaryBtn}>
            {azureSaving ? <ActivityIndicator size="small" color={theme.colors.textOnPrimary} /> : <Text style={styles.primaryBtnText}>Azure ayarlarını kaydet</Text>}
          </Pressable>
          {azureConfigured ? (
            <Pressable onPress={removeAzureKey} disabled={azureSaving} style={styles.ghostBtn}>
              <Text style={styles.ghostBtnText}>Anahtarı sil</Text>
            </Pressable>
          ) : null}
        </View>
        {azureMessage ? <Text style={styles.hint}>{azureMessage}</Text> : null}
        <Text style={styles.hint}>
          Resource key ve bölgeyi Azure portalındaki Speech kaynağından al. Anahtar yalnızca cihazın SecureStore alanında saklanır; APK’ya veya veritabanına yazılmaz.
          {'\n'}Not: istek cihazdan Azure’a giderken anahtar ağ erişimi olan istemci ortamında kullanılır. Daha güçlü sır koruması için arka uç proxy gerekir.
          {'\n'}Azure kullanılamazsa Yankı otomatik olarak cihazın yerel konuşma motoruna döner. Çevrimiçi kullanım kota ve hizmet koşullarına tabidir.
        </Text>
      </Card>

      {/* İzinler */}
      <Card style={{ gap: 10 }}>
        <SectionTitle title="Sistem izinleri" icon="shield-checkmark-outline" />
        <Text style={styles.hint}>
          Bildirim, tam saat ve dil paketi ayrı sistem sayfalarındadır. Yankı burada durumlarını
          gösterir; değiştirmek için ilgili sayfayı açar.
        </Text>
        <Pressable
          onPress={async () => {
            const ok = await requestNotifications();
            setCaps((c) => c); // yeniden çizim
            if (!ok) openAppSettings();
          }}
          style={styles.permRow}
          accessibilityRole="button"
        >
          <Ionicons name="notifications-outline" size={16} color={theme.colors.primary} />
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={styles.value}>Bildirimler</Text>
            <Text style={styles.hint}>Hatırlatıcı ve uyarılar için</Text>
          </View>
          <Text style={styles.permAction}>İzin ver</Text>
        </Pressable>
        <Pressable onPress={() => openExactAlarmSettings()} style={styles.permRow} accessibilityRole="button">
          <Ionicons name="alarm-outline" size={16} color={theme.colors.primary} />
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={styles.value}>Tam saat izni</Text>
            <Text style={styles.hint}>Android 14+ · dakikası dakikasına hatırlatma</Text>
          </View>
          <Text style={styles.permAction}>Aç</Text>
        </Pressable>
        <Pressable onPress={() => openAppSettings()} style={styles.permRow} accessibilityRole="button">
          <Ionicons name="settings-outline" size={16} color={theme.colors.textMuted} />
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={styles.value}>Uygulama ayarları</Text>
            <Text style={styles.hint}>Mikrofon, pil, diğer izinler</Text>
          </View>
          <Ionicons name="chevron-forward" size={14} color={theme.colors.textDim} />
        </Pressable>
        <Pressable onPress={() => openTtsInstallScreen()} style={styles.permRow} accessibilityRole="button">
          <Ionicons name="volume-medium-outline" size={16} color={theme.colors.textMuted} />
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={styles.value}>Konuşma sentezi</Text>
            <Text style={styles.hint}>Türkçe ses verisini indir / motoru seç</Text>
          </View>
          <Ionicons name="chevron-forward" size={14} color={theme.colors.textDim} />
        </Pressable>
      </Card>

      {/* Kullanım */}
      <Card style={{ gap: 10 }}>
        <SectionTitle title="Bugünkü kullanım" icon="speedometer-outline" />
        <View style={styles.usageRow}>
          <View>
            <Text style={styles.big}>{usage.requests}</Text>
            <Text style={styles.hint}>istek</Text>
          </View>
          <View>
            <Text style={styles.big}>{Math.round(usage.tokens / 100) / 10}k</Text>
            <Text style={styles.hint}>tahmini token</Text>
          </View>
          <View>
            <Text style={[styles.big, usage.failed > 0 && { color: theme.colors.error }]}>{usage.failed}</Text>
            <Text style={styles.hint}>hata</Text>
          </View>
          <View>
            <Text style={styles.big}>{usage.lastMs ? `${(usage.lastMs / 1000).toFixed(1)}s` : '—'}</Text>
            <Text style={styles.hint}>son yanıt</Text>
          </View>
        </View>
        <View style={styles.budgetTrack}>
          <View style={[styles.budgetFill, { width: `${Math.max(2, ratio * 100)}%` }, ratio > 0.85 && { backgroundColor: theme.colors.error }]} />
        </View>
        <Text style={styles.hint}>
          Günlük tahmini bütçe {Math.round(DAILY_BUDGET_TOKENS / 1000)}k token (2 Groq hesabı varsayımı). Sağlayıcı kotaları farklı birimlerde ölçülür.
        </Text>
      </Card>

      {/* Tercihler */}
      <Card style={{ gap: 4 }}>
        <SectionTitle title="Tercihler" icon="options-outline" />
        <Toggle
          value={prefs.tts}
          onChange={(v) => onChangePrefs({ tts: v })}
          label="Sesli yanıt"
          hint="Yanıtları kulaklığa okur"
        />
        <Toggle
          value={prefs.haptics}
          onChange={(v) => onChangePrefs({ haptics: v })}
          label="Dokunsal geri bildirim"
          hint="Dokunuşlarda hafif titreşim"
        />
        <Pressable onPress={onOpenVoice} style={styles.voiceRow} accessibilityRole="button">
          <Ionicons name="volume-medium-outline" size={16} color={theme.colors.primary} />
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={styles.value}>Ses ve ton</Text>
            <Text style={styles.hint}>
              {prefs.naturalVoice || !prefs.voiceId ? 'Otomatik · en doğal ses' : 'Seçili ses'} · perde{' '}
              {prefs.pitch.toFixed(2)} · hız {prefs.rate.toFixed(2)}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={15} color={theme.colors.textDim} />
        </Pressable>
        <View style={styles.field}>
          <Text style={styles.label}>Konuşma sonrası dinleme penceresi</Text>
          <Segmented
            options={[
              { id: '0', label: 'Kapalı' },
              { id: '4000', label: '4 sn' },
              { id: '6000', label: '6 sn' },
              { id: '10000', label: '10 sn' },
            ]}
            value={String(prefs.voiceFollowUpMs)}
            onChange={(v) => onChangePrefs({ voiceFollowUpMs: Number(v) })}
          />
          <Text style={styles.hint}>
            Yankı yanıtı bitince bu kadar süre dinler; sonra kendiliğinden kapanır. Sürekli dinleme yok
            ({FOLLOWUP_MIN_MS / 1000}–{FOLLOWUP_MAX_MS / 1000} sn aralığı).
          </Text>
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>Gözlemci tarama aralığı</Text>
          <Segmented
            options={[
              { id: '30', label: '30 dk' },
              { id: '60', label: '60 dk' },
              { id: '120', label: '2 saat' },
            ]}
            value={String(prefs.observerMinutes)}
            onChange={(v) => onChangePrefs({ observerMinutes: Number(v) })}
          />
          <Text style={styles.hint}>
            Tarama Yankı ekrandayken çalışır; uygulama arka plana geçince Android kısıtları nedeniyle durur. 30 dk’nın altı kota dostu değil: her tarama 1-2 istek harcar.
          </Text>
        </View>
        <View style={styles.infoRow}>
          <Ionicons name="git-branch-outline" size={14} color={theme.colors.primary} />
          <Text style={styles.infoText}>
            Yönlendirme yerel çalışır: her mesaj için tek API isteği. “Otomatik” mod seçiliyken modeli Yankı seçer.
          </Text>
        </View>
      </Card>

      {/* Tuş Atama */}
      <Card style={{ gap: 10 }}>
        <SectionTitle title="Tuş Atama" icon="key-outline" />
        <View style={styles.row}>
          <Pill
            size="sm"
            tone={svcFresh && svc && svc.path !== 'none' ? 'teal' : 'danger'}
            label={
              !svcFresh
                ? 'servis kapalı'
                : svc?.path === 'listener'
                  ? 'aktif · gelişmiş'
                  : svc?.path === 'session'
                    ? 'aktif · temel'
                    : 'kapalı'
            }
          />
          {svcFresh && svc?.slotOwned === false ? (
            <Pill size="sm" tone="amber" label="slot başkasında" />
          ) : null}
        </View>
        {svcFresh && svc?.path === 'session' && svc.foreignPlaying ? (
          <Text style={styles.hint}>
            Müzik çalıyor — temel yolda tuşlar şu an müzik uygulamasına gider, üçlü basış o an
            yakalanmaz. Müzik durunca servis sessiz chirp ile tuşu geri alır. Gelişmiş yol (izin)
            müzik çalarken de yakalar.
          </Text>
        ) : null}
        <Text style={styles.hint}>
          Kulaklık üçlü basışı → Yankı dinlemeye başlar. Ekran açılmaz, kilit kalkmaz; kilitli
          onay Normal onay akışıyla aynıdır.
        </Text>

        {!svcFresh ? (
          <Text style={styles.hint}>
            Servis çalışmıyor (kalp atışı yok ya da bayat). Uygulamayı aç — açılışta
            kendiliğinden başlar.
          </Text>
        ) : svc?.path === 'none' ? (
          <>
            {!svc.granted ? (
              <Pressable onPress={copyAdbCommand} style={styles.permRow} accessibilityRole="button">
                <Ionicons name="terminal-outline" size={16} color={theme.colors.primary} />
                <View style={{ flex: 1, gap: 1 }}>
                  <Text style={styles.value}>Gelişmiş yakalama izni</Text>
                  <Text style={styles.mono} selectable>
                    {adbCommand}
                  </Text>
                </View>
                <Text style={styles.permAction}>{adbCopied ? 'kopyalandı' : 'Kopyala'}</Text>
              </Pressable>
            ) : null}
            {!svc.notificationAccess ? (
              <Pressable
                onPress={() => openNotificationListenerSettings()}
                style={styles.permRow}
                accessibilityRole="button"
              >
                <Ionicons name="notifications-outline" size={16} color={theme.colors.primary} />
                <View style={{ flex: 1, gap: 1 }}>
                  <Text style={styles.value}>Bildirim erişimi</Text>
                  <Text style={styles.hint}>
                    Temel yakalama yolu + eşleşmeyen tuşun müziğe iletilmesi için. Yankı
                    bildirimleri okumaz.
                  </Text>
                </View>
                <Text style={styles.permAction}>Aç</Text>
              </Pressable>
            ) : null}
            {svc.slotOwned === false ? (
              <Text style={styles.hint}>
                Başka bir uygulama medya tuşu dinleyicisini tutuyor (Tasker vb.) — 30 sn'de bir
                yeniden denenir.
              </Text>
            ) : null}
            {svc.error ? <Text style={styles.hint}>Son hata: {svc.error}</Text> : null}
          </>
        ) : svc?.error ? (
          <Text style={styles.hint}>Not: {svc.error}</Text>
        ) : null}

        <Toggle
          value={keymap.enabled}
          onChange={(v) => void saveKeymap({ enabled: v })}
          label="Tetik etkin (ana şalter)"
          hint="Kapalıyken TÜM jestler (tek/çift/üçlü/basılı tut) tetiklenmez; tuşlar normal akışta iletilir. Yakalama modu bu şalterden bağımsızdır."
        />
        <Toggle
          value={keymap.capture}
          onChange={(v) => void saveKeymap({ capture: v })}
          label="Yakalama modu"
          hint="Gelen tuşları kaydeder. Tuş atamak için aç → tuşa bas → kaydet."
        />
        {keymap.capture ? (
          <>
            <Text style={styles.hint}>
              Yakalama modunda üçlü basış TETİKLENMEZ — yalnız kaydedilir ve sayılır
              (capture 1/3 → 2/3 → capture match 3/3). Tetik testi için bu modu kapat.
            </Text>
            <Text style={styles.hint}>
              Kalibrasyon (sırayla, aralarında ~2 sn, sonra Teşhis çalıştır):
              {'\n'}1) Orta tuş (MFB) tek basış ×2 → PLAY/PAUSE gelmeli.
              {'\n'}2) MFB çift basış ×2 → kılavuza göre SESLİ ASİSTAN; kayıt
              gelmeyebilir (firmware çift basışı telefon'a yollamaz).
              {'\n'}3) MFB üçlü ×2 → bu kulaklıkta tanımsız; kayıt gelmiyorsa
              firmware çevirmiştir — üçlü tetik bu cihazda çalışmaz.
              {'\n'}4) Ses + tuşunu1 sn bas → NEXT; Ses − tuşunu1 sn bas →
              PREVIOUS — bu gesture'lar güvenle telefona ulaşır (tetik için
              ideal: Jest=Tek + NEXT/PREVIOUS tetik).
              {'\n'}Not: ses tuşu KISA basışları kayıtta görünmez (medya tuşu değil).
            </Text>
            <View style={styles.diagBox}>
              {keyEvents.length === 0 ? (
                <Text style={styles.diagText}>kulaklık tuşuna bas — kayıtlar burada belirir…</Text>
              ) : (
                keyEvents.map((e) => (
                  <Text
                    key={`${e.at}-${e.eventTime ?? 0}-${e.action ?? ''}`}
                    style={styles.diagText}
                  >
                    {e.clock ?? ''} {e.keyName ?? e.keyCode ?? '?'} {e.action ?? ''}
                    {e.state ? ` · ${e.state}` : ''}
                  </Text>
                ))
              )}
            </View>
          </>
        ) : null}
        <Pressable
          onPress={saveTriggerFromCapture}
          style={styles.diagBtn}
          accessibilityRole="button"
          disabled={!keymap.capture}
        >
          <Text style={styles.diagBtnText}>Son gelen tuşu tetik olarak kaydet</Text>
        </Pressable>
        <Pressable
          onPress={testJsTrigger}
          style={styles.diagBtn}
          accessibilityRole="button"
        >
          <Text style={styles.diagBtnText}>
            JS yolunu test et (kulaklık gerekmez — dinleme başlamalı)
          </Text>
        </Pressable>

        {/* Jest seçimi (oyun kurulumu gibi): tuş + basış biçimi */}
        <Text style={styles.label}>Jest</Text>
        <Segmented
          options={[
            { id: '1', label: 'Tek' },
            { id: '2', label: 'Çift' },
            { id: '3', label: 'Üçlü' },
            { id: 'hold', label: 'Basılı tut' },
          ]}
          value={
            keymap.trigger.holdMs > 0
              ? 'hold'
              : keymap.trigger.taps === 1
                ? '1'
                : keymap.trigger.taps === 2
                  ? '2'
                  : '3'
          }
          onChange={(v) => {
            if (v === 'hold') {
              void saveKeymap({ trigger: { holdMs: 650 } }, 'jest: basılı tut (650 ms)');
            } else {
              void saveKeymap({ trigger: { taps: Number(v), holdMs: 0 } }, `jest: ${v} basış`);
            }
          }}
        />
        {keymap.trigger.holdMs > 0 ? (
          <Text style={styles.hint}>
            Not: Basılı tutma, tuşun DOWN→UP süresini ölçer. Kulaklık NEXT/PREVIOUS'u
            anında çift olarak yolluyorsa (teşhiste “capture hold 0ms” görürsen) eşik
            hiç dolmaz — Jest=Tek kullan.
          </Text>
        ) : null}

        <Toggle
          value={keymap.trigger.comboMs > 0}
          onChange={(v) =>
            void saveKeymap(
              { trigger: { comboMs: v ? 500 : 0 } },
              v ? 'ses kombosu: açık ✓' : 'ses kombosu: kapalı',
            )
          }
          label="Ses kombosu (yukarı→aşağı)"
          hint="Kısa ses tuşuna hızlıca YUKARI, hemen ardından AŞAĞI bas (500 ms içinde) → tetikler. İzin gerekmez, medya tuşundan bağımsız çalışır; komboda ses net 0 basamak oynar. Kolla ikinci yukarı gelmez (tutma rampası korunur)."
        />

        <View style={styles.infoRow}>
          <Ionicons name="key-outline" size={14} color={theme.colors.primary} />
          <Text style={styles.infoText}>
            Tetik: {keymap.trigger.name}{' '}
            {keymap.trigger.holdMs > 0
              ? `· basılı tut ${keymap.trigger.holdMs} ms`
              : `×${keymap.trigger.taps} · ${keymap.trigger.windowMs} ms pencere`}
            {isMiddleKey(keymap.trigger.keyCode) ? ' · orta tuş ailesi' : ''}
            {keymap.trigger.comboMs > 0 ? ' · kombosu açık' : ''}
            {keymapMsg ? ` · ${keymapMsg}` : ''}
          </Text>
        </View>

        {Device.brand === 'Samsung' ? (
          <Pressable
            onPress={() => openSamsungBatterySettings()}
            style={styles.permRow}
            accessibilityRole="button"
          >
            <Ionicons name="battery-charging-outline" size={16} color={theme.colors.primary} />
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.value}>Arka plan pil muafiyeti</Text>
                  <Text style={styles.hint}>
                    Samsung (One UI): “Asla uyutulmayacak” listesine ekle; ayrıca Uygulama
                    bilgisi → Pil → “Sınırsız” ve “Kullanılmayan uygulamaları uykuya al”
                    kapalı olsun — Device Care arka planda servisi öldürebilir.
                  </Text>
            </View>
            <Text style={styles.permAction}>Aç</Text>
          </Pressable>
        ) : null}
      </Card>

      {/* Cihaz teşhisi */}
      <Card style={{ gap: 10 }}>
        <SectionTitle title="Cihaz teşhisi" icon="pulse-outline" />
        <Text style={styles.hint}>
          Kulaklık tuşlarının gerçekten olay üretip üretmediğini görmek için. Yalnız olay türü ve zaman
          kaydedilir; konuşma içeriği kaydedilmez.
        </Text>
        <Pressable onPress={runDiag} style={styles.diagBtn} accessibilityRole="button" disabled={diagBusy}>
          {diagBusy ? (
            <ActivityIndicator color={theme.colors.primary} />
          ) : (
            <Text style={styles.diagBtnText}>{diag ? 'Yenile' : 'Teşhis çalıştır'}</Text>
          )}
        </Pressable>
        {diag ? (
          <View style={styles.diagBox}>
            <Text style={styles.diagText} selectable>
              {diag}
            </Text>
          </View>
        ) : null}
        <Text style={styles.hint}>
          Not: çıktının boş olması “üçlü basış atanamaz” kanıtı değildir. Android medya tuşlarını öncelikli
          MediaSession’a yollar; Bluetooth tuşları hiç görünmeyebilir. Bu yüzden cihazda ölçüm gerekir.
        </Text>
      </Card>

      {/* Veri */}
      <Card style={{ gap: 10 }}>
        <SectionTitle title="Veriler" icon="server-outline" />
        <Pressable onPress={onClearChat} style={styles.dangerBtn}>
          <Ionicons name="trash-outline" size={14} color={theme.colors.error} />
          <Text style={styles.dangerText}>Sohbet geçmişini temizle</Text>
        </Pressable>
        <Text style={styles.hint}>Hafıza, hatırlatıcılar ve takipler korunur.</Text>
      </Card>

      <View style={styles.about}>
        <Text style={styles.aboutBrand}>YANKI · gece radyosu</Text>
        <Text style={styles.aboutText}>v{version} · yerel yönlendirme · akışlı yanıt · kota ölçer</Text>
        <Text style={styles.aboutText}>ikon fontu: {iconFont ? 'yüklü ✓' : 'yüklenemedi'}</Text>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  value: { ...theme.type.bodySm, color: theme.colors.text },
  mono: { ...theme.type.mono, fontFamily: 'monospace', color: theme.colors.textDim, fontSize: 11 },
  input: {
    ...theme.type.bodySm,
    color: theme.colors.text,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.sm,
    paddingHorizontal: 11,
    paddingVertical: 9,
    minHeight: 42,
  },
  primaryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.primary,
    minHeight: 34,
    justifyContent: 'center',
  },
  primaryBtnText: { ...theme.type.label, fontSize: 11.5, color: theme.colors.textOnPrimary },
  ghostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  ghostBtnText: { ...theme.type.label, fontSize: 11.5, color: theme.colors.textMuted },
  hint: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textDim, lineHeight: 15 },
  usageRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  big: { ...theme.type.h2, fontSize: 20, color: theme.colors.text, fontVariant: ['tabular-nums'] },
  budgetTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.colors.surfaceElevated,
    overflow: 'hidden',
  },
  budgetFill: { height: 6, borderRadius: 3, backgroundColor: theme.colors.primary },
  field: { gap: 7, paddingTop: 8 },
  diagBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: theme.colors.primary + '22',
    borderWidth: 1,
    borderColor: theme.colors.primary + '55',
  },
  diagBtnText: { color: theme.colors.primary, fontWeight: '700', fontSize: 13 },
  diagBox: {
    backgroundColor: theme.colors.background,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  diagText: {
    color: theme.colors.textDim,
    fontSize: 11,
    lineHeight: 16,
    fontFamily: Platform.select({ android: 'monospace', ios: 'Menlo', default: 'monospace' }),
  },
  voiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
    paddingHorizontal: 10,
    marginTop: 4,
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.18)',
    minHeight: 48,
  },
  label: { ...theme.type.label, fontSize: 11.5, color: theme.colors.textMuted },
  permRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: theme.radii.md,
    backgroundColor: 'rgba(255,255,255,0.025)',
    borderWidth: 1,
    borderColor: theme.colors.border,
    minHeight: 48,
  },
  permAction: { ...theme.type.label, fontSize: 11, color: theme.colors.primary },
  infoRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
    padding: 10,
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.18)',
    marginTop: 6,
  },
  infoText: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.primaryLight, flex: 1, lineHeight: 15 },
  dangerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 11,
    borderRadius: theme.radii.md,
    borderWidth: 1,
    borderColor: 'rgba(242,109,109,0.35)',
    backgroundColor: theme.colors.dangerSoft,
  },
  dangerText: { ...theme.type.label, fontSize: 12, color: theme.colors.error },
  about: { alignItems: 'center', gap: 3, paddingVertical: 12 },
  aboutBrand: { ...theme.type.overline, fontSize: 10, color: theme.colors.textDim, letterSpacing: 2 },
  aboutText: { ...theme.type.caption, fontSize: 10, color: theme.colors.textDim, textAlign: 'center' },
});
