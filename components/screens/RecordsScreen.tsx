import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../lib/theme';
import { AppHeader } from '../AppHeader';
import { Card, Pill } from '../ui/kit';
import { useToast } from '../ui/Toast';
import {
  YankiRecord,
  RecordType,
  TaskStatus,
  taskStatusLabel,
  listRecords,
  searchRecords,
  getRecord,
  diffRecord,
  describeChanges,
  listVersions,
  RecordVersion,
} from '../../lib/records';
import { listJobs, Job, reconcileInterruptedJobs } from '../../lib/jobs';
import { runAction, ActionContext } from '../../lib/actions';
import { createGrantStore } from '../../lib/grants';
import { dbState, getDriver } from '../../lib/storage';

/**
 * UI için aksiyon bağlamı. Grant deposu gerçek SecureStore/kv üzerinden
 * okunur; UI yolu grant kullanmaz (her yazma onay ister) ama bağlam aynı
 * olsun diye aynı nesne kuruluyor.
 */
function uiContext(d: any): ActionContext {
  const store = createGrantStore(d);
  return { db: d, source: 'manual', hasGrant: (id, now) => store.isGranted(id, now) };
}

/**
 * Hatanın özünü öne çıkar. expo-sqlite hataları iki satırlı gelir:
 *   "Call to function 'NativeDatabase.prepareAsync' has been rejected.\n→ Caused by: [Error: no such table: kv]"
 * Toast3 satırda klibiğini için asıl SQLite sebebini ilk satıra alıyoruz.
 */
function dbErrDetail(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e ?? 'bilinmeyen hata');
  const idx = msg.indexOf('Caused by');
  if (idx >= 0) {
    const tail = msg
      .slice(idx)
      .replace(/^.*Caused by:\s*/i, '')
      .replace(/^\[Error:\s*/i, '')
      .replace(/\]$/, '')
      .trim();
    if (tail) return tail;
  }
  return msg.split('\n')[0];
}

/**
 * Kayıtlar ekranı — ilk paketin GÖRÜNÜR yüzü.
 *
 * Neler yapılabilir:
 *  - kayıt oluştur / listele / ara
 *  - düzenle (önizleme → onay → uygula → doğrula)
 *  - sürüm geçmişini gör, sürüme geri dön
 *  - iş kaydını gör (done / failed / uncertain)
 *
 * Onay ve sürüm mantığı `lib/records.ts` içinde; bu ekran yalnız sunum yapar.
 * Böylece aynı akış AI'dan da (ikinci paket) aynı kurallarla çağrılabilir.
 */
export function RecordsScreen({
  onOpenSettings,
  online,
  onBack,
}: {
  onOpenSettings: () => void;
  online: boolean;
  onBack: () => void;
}) {
  const toast = useToast();
  const [records, setRecords] = useState<YankiRecord[] | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<RecordType | 'all'>('all');
  const [taskStatusFilter, setTaskStatusFilter] = useState<TaskStatus | 'all'>('open');
  const [newType, setNewType] = useState<RecordType>('note');
  const [selected, setSelected] = useState<YankiRecord | null>(null);
  const [versions, setVersions] = useState<RecordVersion[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [busy, setBusy] = useState(false);

  // düzenleme durumu
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [pendingApproval, setPendingApproval] = useState<null | {
    title: string;
    body: string;
    expectedVersion: number;
  }>(null);

  const [newTitle, setNewTitle] = useState('');
  const [showNew, setShowNew] = useState(false);

  const load = useCallback(async () => {
    const d = await getDriver();
    if (!d) {
      // DB açılamadıysa boş liste göstermek YANILTICI olur: kullanıcı
      // "kayıtlarım silindi" sanır. Sebebi açıkça söyle.
      setRecords([]);
      setJobs([]);
      toast('Veritabanı açılamadı — kayıtlar okunamıyor', 'error');
      return;
    }
    setBusy(true);
    try {
      const options = {
        ...(filter === 'all' ? {} : { type: filter }),
        ...(filter === 'task' && taskStatusFilter !== 'all' ? { taskStatus: taskStatusFilter } : {}),
      };
      const list = query.trim()
        ? await searchRecords(d, query, 50, options)
        : await listRecords(d, { ...options, limit: 50 });
      setRecords(list);
      const j = await listJobs(d, { limit: 12 });
      setJobs(j);
    } catch (e: any) {
      const detail = dbErrDetail(e);
      console.log('[DBERR] load:', detail);
      toast(detail || 'Kayıtlar okunamadı', 'error');
      setRecords([]);
    } finally {
      setBusy(false);
    }
  }, [query, filter, taskStatusFilter, toast]);

  useEffect(() => {
    load();
  }, [load]);

  // Açılışta yarım kalan işleri uzlaştır — sessizce gizlemek YOK.
  useEffect(() => {
    (async () => {
      const d = await getDriver();
      if (!d) return;
      const { reconciled } = await reconcileInterruptedJobs(d);
      if (reconciled.length) {
        toast(`${reconciled.length} yarım kalan iş "sonucu doğrulanamadı" olarak işaretlendi`, 'info');
        load();
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openRecord = useCallback(async (rec: YankiRecord) => {
    setSelected(rec);
    setEditing(false);
    setDraftTitle(rec.title);
    setDraftBody(rec.body);
    const d = await getDriver();
    if (d) setVersions(await listVersions(d, rec.id, 10));
  }, []);

  /** Önizleme → onay penceresi. Gerçek yazma yapılmaz. */
  const requestSave = useCallback(async () => {
    if (!selected) return;
    if (draftTitle === selected.title && draftBody === selected.body) {
      toast('Değişiklik yok', 'info');
      setEditing(false);
      return;
    }
    setPendingApproval({
      title: draftTitle,
      body: draftBody,
      expectedVersion: selected.version,
    });
  }, [selected, draftTitle, draftBody, toast]);

  /** Onaylandı → koşullu yazma → sürüm artışını doğrula. */
  const applySave = useCallback(async () => {
    if (!selected || !pendingApproval) return;
    const d = await getDriver();
    if (!d) return;
    setBusy(true);
    try {
      // ONAY YOLU: kullanıcı karttaki "Uygula"ya bastı. runAction'a
      // onaylı iş kimliği geçiyoruz; parametreler onaylanan parametrelerle
      // BİREBİR aynı olmalı (aksi halde TOCTOU kapısı reddeder).
      const ctx = uiContext(d);
      const params = {
        recordId: selected.id,
        expectedVersion: pendingApproval.expectedVersion,
        title: pendingApproval.title,
        body: pendingApproval.body,
      };

      const first = await runAction(ctx, {
        actionId: 'record.applyUpdate',
        params,
        source: 'manual',
        requestedApproval: 'required',
      });

      let applied = first;
      if (!first.ok && first.job?.state === 'awaiting_approval') {
        applied = await runAction(ctx, {
          actionId: 'record.applyUpdate',
          params,
          source: 'manual',
          approvedJobId: first.job.id,
        });
      }

      setPendingApproval(null);

      if (!applied.ok) {
        const stale = String(applied.reason ?? '').includes('değişmiş');
        toast(
          stale
            ? 'Kayıt bu arada değişti — değişiklik uygulanmadı'
            : `Uygulanamadı: ${applied.reason ?? 'bilinmeyen sebep'}`,
          'error'
        );
        if (stale) {
          const fresh = await getRecord(d, selected.id);
          const list = await listRecords(d, { limit: 50 });
          setRecords(list);
          if (fresh) {
            setSelected(fresh);
            setDraftTitle(fresh.title);
            setDraftBody(fresh.body);
          }
        }
        return;
      }

      // DOĞRULAMA: aksiyonun kendi verify'ı + sürümün gerçekten artması.
      const fresh = await getRecord(d, selected.id);
      const okVersion = !!fresh && fresh.version === pendingApproval.expectedVersion + 1;
      if (!applied.verify?.ok || !okVersion) {
        toast(
          `Sonucu doğrulanamadı: ${applied.verify?.detail ?? 'sürüm artmadı'}`,
          'error'
        );
      } else {
        toast(`Kaydedildi · v${fresh!.version}`, 'success');
      }
      setEditing(false);
      setSelected(fresh ?? null);
      if (fresh) setVersions(await listVersions(d, fresh.id, 10));
      await load();
    } catch (e: any) {
      toast(e?.message || 'Yazma hatası', 'error');
    } finally {
      setBusy(false);
    }
  }, [selected, pendingApproval, toast, load]);

  /** Sürüme geri dön — yeni sürüm olarak. */
  const restore = useCallback(
    async (targetVersion: number) => {
      if (!selected) return;
      const d = await getDriver();
      if (!d) return;
      setBusy(true);
      try {
        // GERİ ALMA = YENİ SÜRÜM. Doğrudan yazmak yerine aksiyon katmanından
        // geçiyoruz; böylece iş kaydı, doğrulama ve onay aynı yerden yürür.
        const ctx = uiContext(d);
        const params = {
          recordId: selected.id,
          expectedVersion: selected.version,
          targetVersion,
        };

        const first = await runAction(ctx, {
          actionId: 'record.restore',
          params,
          source: 'manual',
          requestedApproval: 'required',
        });
        let applied = first;
        if (!first.ok && first.job?.state === 'awaiting_approval') {
          applied = await runAction(ctx, {
            actionId: 'record.restore',
            params,
            source: 'manual',
            approvedJobId: first.job.id,
          });
        }

        if (!applied.ok) {
          const stale = String(applied.reason ?? '').includes('değişmiş');
          toast(
            stale
              ? 'Kayıt değişmiş — geri alınmadı'
              : `Geri alınamadı: ${applied.reason ?? 'bilinmeyen sebep'}`,
            'error'
          );
        } else if (!applied.verify?.ok) {
          toast(`Geri alma doğrulanamadı: ${applied.verify?.detail ?? ''}`, 'error');
          await load();
        } else {
          const fresh = await getRecord(d, selected.id);
          toast(
            `v${targetVersion} içeriği YENİ sürüm olarak yazıldı · v${fresh?.version ?? '?'}`,
            'success'
          );
          setSelected(fresh ?? null);
          if (fresh) {
            setDraftTitle(fresh.title);
            setDraftBody(fresh.body);
            setVersions(await listVersions(d, fresh.id, 10));
          }
          await load();
        }
      } finally {
        setBusy(false);
      }
    },
    [selected, toast, load]
  );

  const addRecord = useCallback(async () => {
    if (busy) return;
    const t = newTitle.trim();
    if (!t) {
      toast('Önce kayıt başlığını yaz', 'info');
      return;
    }
    setBusy(true);
    try {
      const d = await getDriver();
      if (!d) {
        toast(dbState.reason || 'Veritabanı kullanılamıyor; kayıt oluşturulmadı', 'error');
        return;
      }
      // YENİ KAYIT DA ONAY YOLUNDAN GEÇER: doğrudan createRecord çağırmak
      // onay/iş katmanını atlamak olurdu. runAction, iş kaydını ve sürüm
      // izini kendi içinde atomik olarak kurar.
      const ctx = uiContext(d);
      const first = await runAction(ctx, {
        actionId: 'record.create',
        params: { type: newType, title: t, body: '' },
        source: 'manual',
        requestedApproval: 'required',
      });
      if (!first.ok && first.job?.state === 'awaiting_approval') {
        // Kullanıcı zaten "oluştur"a bastı: bu onayı iş kimliğiyle ver.
        const applied = await runAction(ctx, {
          actionId: 'record.create',
          params: { type: newType, title: t, body: '' },
          source: 'manual',
          approvedJobId: first.job.id,
        });
        if (!applied.ok) {
          toast(applied.reason || 'Kayıt oluşturulamadı', 'error');
          return;
        }
        if (!applied.verify?.ok) {
          toast(`Sonuç doğrulanamadı: ${applied.verify?.detail ?? ''}`, 'error');
          await load();
          return;
        }
      } else if (!first.ok) {
        toast(first.reason || 'Kayıt oluşturulamadı', 'error');
        return;
      }
      setNewTitle('');
      setShowNew(false);
      toast('Kayıt oluşturuldu · v1', 'success');
      await load();
    } catch (e: any) {
      const detail = dbErrDetail(e);
      console.log('[DBERR] create:', detail);
      toast(`Kayıt oluşturulamadı: ${detail}`, 'error');
    } finally {
      setBusy(false);
    }
  }, [busy, newTitle, newType, toast, load]);

  const toggleTaskStatus = useCallback(async (record: YankiRecord) => {
    if (busy) return;
    const d = await getDriver();
    if (!d) {
      toast(dbState.reason || 'Veritabanı kullanılamıyor; görev değiştirilmedi', 'error');
      return;
    }
    const status: TaskStatus = record.taskStatus === 'done' ? 'open' : 'done';
    const params = { recordId: record.id, expectedVersion: record.version, status };
    setBusy(true);
    try {
      const ctx = uiContext(d);
      const first = await runAction(ctx, { actionId: 'task.setStatus', params, source: 'manual', requestedApproval: 'required' });
      let applied = first;
      if (!first.ok && first.job?.state === 'awaiting_approval') {
        applied = await runAction(ctx, { actionId: 'task.setStatus', params, source: 'manual', approvedJobId: first.job.id });
      }
      if (!applied.ok || !applied.verify?.ok) {
        toast(applied.reason || `Görev durumu doğrulanamadı: ${applied.verify?.detail ?? ''}`, 'error');
        await load();
        return;
      }
      const fresh = await getRecord(d, record.id);
      if (selected?.id === record.id && fresh) setSelected(fresh);
      toast(`“${record.title}” ${taskStatusLabel(status)} olarak işaretlendi`, 'success');
      await load();
    } catch (error: any) {
      toast(error?.message || 'Görev durumu değiştirilemedi', 'error');
    } finally {
      setBusy(false);
    }
  }, [busy, load, selected?.id, toast]);

  return (
    <View style={styles.root}>
      <AppHeader
        title="KAYITLAR"
        subtitle="notlar · sürümler · işler"
        onBack={onBack}
        online={online}
        modelLabel="yerel"
        onPressSettings={onOpenSettings}
      />

      <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
        {/* ara */}
        <Card glow style={styles.searchCard}>
          <View style={styles.searchRow}>
            <Ionicons name="search" size={15} color={theme.colors.textDim} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Kayıt ara…"
              placeholderTextColor={theme.colors.textDim}
              style={styles.searchInput}
              returnKeyType="search"
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} hitSlop={8}>
                <Ionicons name="close-circle" size={16} color={theme.colors.textDim} />
              </Pressable>
            ) : null}
          </View>
          <View style={styles.filters}>
            {(['all', 'note', 'task', 'project', 'backlog'] as const).map((f) => (
              <Pressable
                key={f}
                onPress={() => setFilter(f)}
                style={[styles.chip, filter === f && styles.chipActive]}
              >
                <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>
                  {f === 'all' ? 'Tümü' : f}
                </Text>
              </Pressable>
            ))}
          </View>
          {filter === 'task' ? (
            <View style={styles.filters}>
              {(['open', 'done', 'all'] as const).map((status) => (
                <Pressable key={status} onPress={() => setTaskStatusFilter(status)} style={[styles.chip, taskStatusFilter === status && styles.chipActive]}>
                  <Text style={[styles.chipText, taskStatusFilter === status && styles.chipTextActive]}>
                    {status === 'open' ? 'Açık' : status === 'done' ? 'Tamamlandı' : 'Tümü'}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </Card>

        {/* yeni */}
        {showNew ? (
          <Card style={styles.newCard}>
            <TextInput
              value={newTitle}
              onChangeText={setNewTitle}
              placeholder={newType === 'task' ? 'Yeni görev başlığı' : newType === 'project' ? 'Yeni proje başlığı' : 'Yeni not başlığı'}
              placeholderTextColor={theme.colors.textDim}
              style={styles.newInput}
              autoFocus
              onSubmitEditing={addRecord}
              returnKeyType="done"
            />
            <View style={styles.filters}>
              {(['note', 'task', 'project'] as const).map((type) => (
                <Pressable key={type} onPress={() => setNewType(type)} style={[styles.chip, newType === type && styles.chipActive]}>
                  <Text style={[styles.chipText, newType === type && styles.chipTextActive]}>
                    {type === 'note' ? 'Not' : type === 'task' ? 'Görev' : 'Proje'}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.newActions}>
              <Pressable onPress={() => setShowNew(false)} style={styles.ghostBtn}>
                <Text style={styles.ghostText}>Vazgeç</Text>
              </Pressable>
              <Pressable
                onPress={addRecord}
                disabled={busy}
                style={[styles.primaryBtn, busy && { opacity: 0.65 }]}
              >
                <Text style={styles.primaryText}>{busy ? 'Kaydediliyor…' : 'Oluştur'}</Text>
              </Pressable>
            </View>
          </Card>
        ) : (
          <Pressable onPress={() => { setNewType(filter === 'all' || filter === 'backlog' ? 'note' : filter); setShowNew(true); }} style={styles.addRow}>
            <Ionicons name="add-circle-outline" size={17} color={theme.colors.primary} />
            <Text style={styles.addText}>Yeni kayıt</Text>
          </Pressable>
        )}

        {/* seçili kayıt detayı */}
        {selected ? (
          <Card glow style={styles.detail}>
            <View style={styles.detailHead}>
              <Text style={styles.detailTitle} numberOfLines={1}>
                {selected.title || '(başlıksız)'}
              </Text>
              <Pill label={`v${selected.version}`} tone="teal" />
              <Pressable onPress={() => setSelected(null)} hitSlop={8}>
                <Ionicons name="close" size={17} color={theme.colors.textDim} />
              </Pressable>
            </View>

            {editing ? (
              <>
                <TextInput
                  value={draftTitle}
                  onChangeText={setDraftTitle}
                  style={styles.editTitle}
                  placeholder="Başlık"
                  placeholderTextColor={theme.colors.textDim}
                />
                <TextInput
                  value={draftBody}
                  onChangeText={setDraftBody}
                  style={styles.editBody}
                  placeholder="İçerik"
                  placeholderTextColor={theme.colors.textDim}
                  multiline
                />
                <View style={styles.newActions}>
                  <Pressable onPress={() => setEditing(false)} style={styles.ghostBtn}>
                    <Text style={styles.ghostText}>Vazgeç</Text>
                  </Pressable>
                  <Pressable onPress={requestSave} style={styles.primaryBtn}>
                    <Text style={styles.primaryText}>Önizle</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.detailBody}>{selected.body || '(boş)'}</Text>
                <Pressable onPress={() => setEditing(true)} style={styles.editBtn}>
                  <Ionicons name="create-outline" size={15} color={theme.colors.primary} />
                  <Text style={styles.editBtnText}>Düzenle</Text>
                </Pressable>
              </>
            )}

            {/* sürümler */}
            {versions.length > 0 ? (
              <View style={styles.versions}>
                <Text style={styles.sectionLabel}>SÜRÜM GEÇMİŞİ</Text>
                {versions.map((v) => (
                  <View key={v.version} style={styles.versionRow}>
                    <Text style={styles.versionTag}>v{v.version}</Text>
                    <Text style={styles.versionMeta} numberOfLines={1}>
                      {v.source} · {new Date(v.at).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                    </Text>
                    <Pressable onPress={() => restore(v.version)} disabled={busy} hitSlop={6}>
                      <Text style={styles.restoreText}>geri dön</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}
          </Card>
        ) : null}

        {/* liste */}
        <Text style={styles.sectionLabel}>KAYITLAR</Text>
        {records === null ? (
          <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 20 }} />
        ) : records.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Ionicons name="document-outline" size={22} color={theme.colors.textDim} />
            <Text style={styles.emptyText}>
              {query ? 'Eşleşen kayıt yok' : 'Henüz kayıt yok'}
            </Text>
          </Card>
        ) : (
          records.map((r) => (
            <View key={r.id} style={styles.recordRow}>
              <Pressable onPress={() => openRecord(r)} style={styles.recordMain}>
                <View style={styles.recordIcon}>
                  <Ionicons
                    name={r.type === 'task' ? r.taskStatus === 'done' ? 'checkmark-circle-outline' : 'ellipse-outline' : r.type === 'project' ? 'folder-outline' : 'document-text-outline'}
                    size={15}
                    color={r.type === 'task' && r.taskStatus === 'done' ? theme.colors.textDim : theme.colors.primary}
                  />
                </View>
                <View style={styles.recordInfo}>
                  <Text style={[styles.recordTitle, r.type === 'task' && r.taskStatus === 'done' && styles.taskDoneTitle]} numberOfLines={1}>
                    {r.title || '(başlıksız)'}
                  </Text>
                  <Text style={styles.recordMeta} numberOfLines={1}>
                    {r.type === 'task' ? `Görev · ${taskStatusLabel(r.taskStatus)} · v${r.version}` : `${r.type} · v${r.version}`} · {new Date(r.updatedAt).toLocaleDateString('tr-TR')}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={15} color={theme.colors.textDim} />
              </Pressable>
              {r.type === 'task' ? (
                <Pressable
                  onPress={() => void toggleTaskStatus(r)}
                  disabled={busy}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: r.taskStatus === 'done', disabled: busy }}
                  accessibilityLabel={`${r.title} görevini ${r.taskStatus === 'done' ? 'yeniden aç' : 'tamamla'}`}
                  hitSlop={8}
                  style={styles.taskToggle}
                >
                  <Ionicons name={r.taskStatus === 'done' ? 'checkmark-circle' : 'ellipse-outline'} size={21} color={r.taskStatus === 'done' ? theme.colors.primary : theme.colors.textDim} />
                </Pressable>
              ) : null}
            </View>
          ))
        )}

        {/* işler */}
        {jobs.length > 0 ? (
          <>
            <Text style={styles.sectionLabel}>SON İŞLER</Text>
            {jobs.map((j) => (
              <View key={j.id} style={styles.jobRow}>
                <Ionicons
                  name={
                    j.state === 'done'
                      ? 'checkmark-circle'
                      : j.state === 'uncertain'
                      ? 'help-circle'
                      : j.state === 'cancelled'
                      ? 'close-circle-outline'
                      : j.state === 'failed'
                      ? 'alert-circle'
                      : 'time-outline'
                  }
                  size={15}
                  color={
                    j.state === 'done'
                      ? theme.colors.primary
                      : j.state === 'uncertain'
                      ? theme.colors.accent
                      : theme.colors.textDim
                  }
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.jobKind} numberOfLines={1}>
                    {j.kind}
                  </Text>
                  <Text style={styles.jobMeta} numberOfLines={2}>
                    {j.state}
                    {j.error ? ` · ${j.error}` : ''}
                  </Text>
                </View>
              </View>
            ))}
          </>
        ) : null}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ONAY KARTI — ayrı bileşen, akışın kritik parçası */}
      <ApprovalInline
        visible={!!pendingApproval}
        selected={selected}
        pending={pendingApproval}
        busy={busy}
        onApprove={applySave}
        onCancel={() => setPendingApproval(null)}
      />
    </View>
  );
}

/* ---------------------------------------------------------------------- */

function ApprovalInline({
  visible,
  selected,
  pending,
  busy,
  onApprove,
  onCancel,
}: {
  visible: boolean;
  selected: YankiRecord | null;
  pending: { title: string; body: string; expectedVersion: number } | null;
  busy: boolean;
  onApprove: () => void;
  onCancel: () => void;
}) {
  if (!visible || !selected || !pending) return null;
  const changes = [
    pending.title !== selected.title
      ? { field: 'başlık', before: selected.title, after: pending.title }
      : null,
    pending.body !== selected.body
      ? { field: 'içerik', before: selected.body, after: pending.body }
      : null,
  ].filter(Boolean) as { field: string; before: string; after: string }[];

  return (
    <View style={styles.approvalOverlay}>
      <View style={styles.approvalCard}>
        <View style={styles.approvalHead}>
          <Ionicons name="shield-checkmark-outline" size={16} color={theme.colors.primary} />
          <Text style={styles.approvalTitle}>Değişikliği onayla</Text>
        </View>
        <Text style={styles.approvalSub} numberOfLines={1}>
          {selected.title || '(başlıksız)'} · v{selected.version}
        </Text>

        <ScrollView style={{ maxHeight: 190 }}>
          {changes.map((c) => (
            <View key={c.field} style={styles.changeBlock}>
              <Text style={styles.changeField}>{c.field}</Text>
              <Text style={styles.changeBefore} numberOfLines={3}>
                − {c.before || '—'}
              </Text>
              <Text style={styles.changeAfter} numberOfLines={3}>
                + {c.after || '—'}
              </Text>
            </View>
          ))}
        </ScrollView>

        <Text style={styles.approvalNote}>
          v{pending.expectedVersion} sürümüne bağlı. Kayıt bu arada değişirse uygulanmaz.
        </Text>

        <View style={styles.newActions}>
          <Pressable onPress={onCancel} disabled={busy} style={styles.ghostBtn}>
            <Text style={styles.ghostText}>Vazgeç</Text>
          </Pressable>
          <Pressable onPress={onApprove} disabled={busy} style={styles.primaryBtn}>
            {busy ? (
              <ActivityIndicator size="small" color={theme.colors.background} />
            ) : (
              <Text style={styles.primaryText}>Onayla</Text>
            )}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background },
  flex: { flex: 1 },
  content: { padding: 16, gap: 10 },
  searchCard: { paddingVertical: 10 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  searchInput: { flex: 1, ...theme.type.bodySm, color: theme.colors.text, paddingVertical: 4 },
  filters: { flexDirection: 'row', gap: 6, marginTop: 9, flexWrap: 'wrap' },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  chipActive: { backgroundColor: 'rgba(53,224,191,0.13)', borderColor: 'rgba(53,224,191,0.45)' },
  chipText: { ...theme.type.caption, color: theme.colors.textDim },
  chipTextActive: { color: theme.colors.primary },
  newCard: { gap: 9 },
  newInput: { ...theme.type.body, color: theme.colors.text, paddingVertical: 6 },
  newActions: { flexDirection: 'row', gap: 9, marginTop: 8, justifyContent: 'flex-end' },
  ghostBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 11 },
  ghostText: { ...theme.type.label, color: theme.colors.textDim },
  primaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 11,
    backgroundColor: theme.colors.primary,
    minWidth: 92,
    alignItems: 'center',
  },
  primaryText: { ...theme.type.label, color: theme.colors.background },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 6, paddingLeft: 2 },
  addText: { ...theme.type.bodySm, color: theme.colors.primary },
  detail: { gap: 9 },
  detailHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  detailTitle: { flex: 1, ...theme.type.h3, color: theme.colors.text },
  detailBody: { ...theme.type.bodySm, color: theme.colors.textWarm, lineHeight: 21 },
  editBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingVertical: 4 },
  editBtnText: { ...theme.type.caption, color: theme.colors.primary },
  editTitle: {
    ...theme.type.body,
    color: theme.colors.text,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
    paddingVertical: 6,
  },
  editBody: { ...theme.type.bodySm, color: theme.colors.text, minHeight: 90, textAlignVertical: 'top' },
  versions: { marginTop: 8, gap: 5 },
  sectionLabel: { ...theme.type.label, fontSize: 10.5, color: theme.colors.textDim, letterSpacing: 1, marginTop: 8 },
  versionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  versionTag: { ...theme.type.mono, fontSize: 11, color: theme.colors.primary, width: 34 },
  versionMeta: { flex: 1, ...theme.type.caption, color: theme.colors.textDim },
  restoreText: { ...theme.type.caption, color: theme.colors.accent },
  emptyCard: { alignItems: 'center', gap: 7, paddingVertical: 22 },
  emptyText: { ...theme.type.bodySm, color: theme.colors.textDim },
  recordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 13,
    backgroundColor: theme.colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
  },
  recordMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 9 },
  taskToggle: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  recordIcon: {
    width: 27,
    height: 27,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(53,224,191,0.1)',
  },
  recordInfo: { flex: 1, gap: 1 },
  recordTitle: { ...theme.type.bodySm, color: theme.colors.text },
  taskDoneTitle: { textDecorationLine: 'line-through', color: theme.colors.textDim },
  recordMeta: { ...theme.type.caption, color: theme.colors.textDim },
  jobRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.022)',
  },
  jobKind: { ...theme.type.caption, color: theme.colors.textWarm },
  jobMeta: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textDim, lineHeight: 14 },
  approvalOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: 14,
    backgroundColor: 'rgba(4,7,6,0.72)',
  },
  approvalCard: {
    borderRadius: 18,
    padding: 16,
    backgroundColor: '#16201D',
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.28)',
    gap: 7,
  },
  approvalHead: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  approvalTitle: { ...theme.type.h3, color: theme.colors.text },
  approvalSub: { ...theme.type.caption, color: theme.colors.textDim },
  changeBlock: { gap: 2, marginTop: 7 },
  changeField: { ...theme.type.label, fontSize: 10.5, color: theme.colors.textDim, letterSpacing: 0.7 },
  changeBefore: { ...theme.type.caption, color: theme.colors.textMuted, textDecorationLine: 'line-through' },
  changeAfter: { ...theme.type.caption, color: theme.colors.text },
  approvalNote: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textDim, marginTop: 6 },
});
