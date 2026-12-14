import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { API_BASE_URL } from '@/src/lib/api';
import { saFetch } from '@/src/lib/super-admin/fetch';
import {
  aiStudioApi,
  type AiGenerationRecord,
  type AiStudioTool,
  type BookKnowledgeBase,
} from '@/src/lib/ai-content-studio-api';
import { exportAiContentRecordPdf } from '@/src/lib/ai-content-studio-pdf';
import { GroundingBadge } from '@/src/components/super-admin/ai-content-studio/GroundingBadge';
import { ToolPreview } from '@/src/components/super-admin/ai-content-studio/ToolPreview';
import { resolvePdfCatalogDisplay, type PdfCatalogRow } from '@/src/lib/ai-studio-catalog-meta';
import { filterActiveTools, TOOL_OUTPUT_LINES, toolSelectColors } from '@/src/lib/ai-studio-active-tools';
import { SaButton, SaField, SaMessage, SectionTitle } from '@/src/components/super-admin/form-ui';
import { SaPanel } from '@/src/components/super-admin/premium-ui';
import { DsText } from '@/src/design-system';
import { layout, spacing } from '@/src/design-system/tokens/spacing';
import { Colors } from '@/constants/Colors';

type StudioTab = 'import' | 'generate';

const PDF_TYPES = new Set(['TextBook', 'Workbook', 'Material']);

function isPdfLike(row: PdfCatalogRow) {
  if (!row.fileUrl) return false;
  if (row.type && PDF_TYPES.has(row.type)) return true;
  return /\.pdf($|\?)/i.test(row.fileUrl);
}

function groupBy<T>(items: T[], keyFn: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = keyFn(item).trim() || '-';
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(item);
  }
  return map;
}

function sortKeys(keys: string[]) {
  return [...keys].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

type TreeProps = {
  records: AiGenerationRecord[];
  expanded: Set<string>;
  onToggle: (key: string) => void;
  onView: (record: AiGenerationRecord) => void;
  onDelete: (id: string) => void;
};

function SavedRecordsTree({ records, expanded, onToggle, onView, onDelete }: TreeProps) {
  const byTool = groupBy(records, (r) => r.toolName || r.tool || '-');

  if (!records.length) {
    return (
      <SaPanel>
        <DsText variant="body" color="muted" style={{ textAlign: 'center' }}>
          No saved content yet. Generate above - results appear here grouped by tool, class, subject, and topic.
        </DsText>
      </SaPanel>
    );
  }

  const renderRecords = (items: AiGenerationRecord[]) =>
    items.map((r) => (
      <View key={r._id} style={styles.recordRow}>
        <View style={{ flex: 1 }}>
          <DsText variant="label">{r.title}</DsText>
          {r.variant > 1 ? (
            <DsText variant="caption" color="muted">
              Variant {r.variant}
            </DsText>
          ) : null}
        </View>
        <Pressable style={styles.viewBtn} onPress={() => onView(r)}>
          <DsText variant="caption" style={{ color: Colors.primary, fontWeight: '700' }}>
            View
          </DsText>
        </Pressable>
        <Pressable onPress={() => onDelete(r._id)} hitSlop={8}>
          <Ionicons name="trash-outline" size={18} color="#dc2626" />
        </Pressable>
      </View>
    ));

  const renderBranch = (key: string, label: string, children: ReactNode, depth = 0) => {
    const open = expanded.has(key);
    return (
      <View key={key} style={{ marginLeft: depth * 8 }}>
        <Pressable style={styles.branchRow} onPress={() => onToggle(key)}>
          <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={16} color={Colors.textSecondary} />
          <DsText variant="label" style={{ flex: 1 }}>
            {label}
          </DsText>
        </Pressable>
        {open ? <View style={styles.branchChildren}>{children}</View> : null}
      </View>
    );
  };

  return (
    <SaPanel>
      {sortKeys([...byTool.keys()]).map((toolName) => {
        const toolRecords = byTool.get(toolName)!;
        const byClass = groupBy(toolRecords, (r) => r.classNumber || '-');
        const toolKey = `tool:${toolName}`;
        return renderBranch(
          toolKey,
          toolName,
          sortKeys([...byClass.keys()]).map((cls) => {
            const classRecords = byClass.get(cls)!;
            const classKey = `${toolKey}:class:${cls}`;
            const bySubject = groupBy(classRecords, (r) => r.subject || '-');
            const classLabel = cls === '-' ? 'Class -' : `Class ${cls}`;
            return renderBranch(
              classKey,
              classLabel,
              sortKeys([...bySubject.keys()]).map((subj) => {
                const subjectRecords = bySubject.get(subj)!;
                const subjectKey = `${classKey}:sub:${subj}`;
                const byTopic = groupBy(subjectRecords, (r) => r.topic || '-');
                return renderBranch(
                  subjectKey,
                  subj,
                  sortKeys([...byTopic.keys()]).map((topicName) => {
                    const topicRecords = byTopic.get(topicName)!;
                    const topicKey = `${subjectKey}:topic:${topicName}`;
                    const withSub = topicRecords.filter((r) => r.subtopic?.trim());
                    const withoutSub = topicRecords.filter((r) => !r.subtopic?.trim());
                    const bySub = groupBy(withSub, (r) => r.subtopic || '-');
                    return renderBranch(
                      topicKey,
                      topicName,
                      <>
                        {renderRecords(withoutSub)}
                        {sortKeys([...bySub.keys()]).map((sub) => {
                          const subKey = `${topicKey}:subtopic:${sub}`;
                          return renderBranch(subKey, sub, renderRecords(bySub.get(sub)!), 1);
                        })}
                      </>,
                      1,
                    );
                  }),
                  1,
                );
              }),
              1,
            );
          }),
        );
      })}
    </SaPanel>
  );
}

export function SuperAdminAiContentStudioManager() {
  const [tab, setTab] = useState<StudioTab>('import');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [catalog, setCatalog] = useState<PdfCatalogRow[]>([]);
  const [books, setBooks] = useState<BookKnowledgeBase[]>([]);
  const [tools, setTools] = useState<AiStudioTool[]>([]);
  const [savedRecords, setSavedRecords] = useState<AiGenerationRecord[]>([]);
  // the API returns at most 50 records a page; track the real total so the list never looks complete when it is not (HUI-094)
  const [savedTotal, setSavedTotal] = useState(0);
  const [savedPage, setSavedPage] = useState(1);
  const [savedHasMore, setSavedHasMore] = useState(false);
  const [loadingMoreSaved, setLoadingMoreSaved] = useState(false);
  const applySavedPage = useCallback(
    (rows: { items: AiGenerationRecord[]; total: number; hasMore: boolean }, page: number) => {
      setSavedRecords((prev) => (page === 1 ? rows.items || [] : [...prev, ...(rows.items || [])]));
      setSavedTotal(Number(rows.total) || 0);
      setSavedHasMore(Boolean(rows.hasMore));
      setSavedPage(page);
    },
    [],
  );
  const reloadSaved = useCallback(async () => {
    applySavedPage(await aiStudioApi.listRecords({ status: 'ready', limit: '50', page: '1' }), 1);
  }, [applySavedPage]);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [importingId, setImportingId] = useState<string | null>(null);

  const [selectedBook, setSelectedBook] = useState<BookKnowledgeBase | null>(null);
  const [tool, setTool] = useState('');
  const [classNumber, setClassNumber] = useState('');
  const [subject, setSubject] = useState('');
  const [topic, setTopic] = useState('');
  const [subtopic, setSubtopic] = useState('');
  const [variants, setVariants] = useState('1');
  const [generating, setGenerating] = useState(false);
  const [batchJobId, setBatchJobId] = useState<string | null>(null);
  const batchToastRef = useRef<string | null>(null);

  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadClass, setUploadClass] = useState('');
  const [uploadSubject, setUploadSubject] = useState('');
  const [uploadTopic, setUploadTopic] = useState('');
  const [uploadFile, setUploadFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [uploading, setUploading] = useState(false);

  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [preview, setPreview] = useState<AiGenerationRecord | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [pdfDownloading, setPdfDownloading] = useState(false);

  const importedByContentId = useMemo(() => {
    const map = new Map<string, BookKnowledgeBase>();
    for (const book of books) {
      if (book.contentId) map.set(String(book.contentId), book);
    }
    return map;
  }, [books]);

  const activeTools = useMemo(() => filterActiveTools(tools), [tools]);
  const readyBooks = books.filter((b) => b.status === 'ready');

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter((row) => {
      const display = resolvePdfCatalogDisplay(row);
      return (
        display.title.toLowerCase().includes(q) ||
        display.subjectName.toLowerCase().includes(q) ||
        display.classNumber.includes(q)
      );
    });
  }, [catalog, catalogSearch]);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setMsg('');
    try {
      const [meta, bookRows, recordRows, catalogRes] = await Promise.all([
        aiStudioApi.meta(),
        aiStudioApi.listBooks(),
        aiStudioApi.listRecords({ status: 'ready', limit: '50', page: '1' }),
        saFetch<PdfCatalogRow[]>('/api/super-admin/content?includeInactive=true'),
      ]);
      setTools(meta.tools || []);
      setBooks(bookRows);
      applySavedPage(recordRows, 1);
      if (catalogRes.ok) {
        const rows = Array.isArray(catalogRes.data) ? catalogRes.data : [];
        setCatalog(rows.filter(isPdfLike));
      }
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Failed to load AI studio');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (selectedBook) {
      setClassNumber(selectedBook.classNumber || '');
      setSubject(selectedBook.subject || '');
    }
  }, [selectedBook]);

  useEffect(() => {
    const needsPoll = books.some((b) => b.status === 'processing' || b.status === 'pending');
    if (!needsPoll) return;
    const timer = setInterval(() => {
      void aiStudioApi
        .listBooks()
        .then(setBooks)
        .catch(() => {});
    }, 3000);
    return () => clearInterval(timer);
  }, [books]);

  useEffect(() => {
    if (!batchJobId) return;
    const timer = setInterval(async () => {
      try {
        const job = await aiStudioApi.getBatchJob(batchJobId);
        if (!job.done) return;
        clearInterval(timer);
        if (batchToastRef.current === batchJobId) return;
        batchToastRef.current = batchJobId;
        const saved = job.result?.savedCount ?? 0;
        if (saved > 0) {
          setMsg(`Saved ${saved} record(s) to database.`);
          await reloadSaved();
        } else {
          setMsg(job.error || job.result?.lastError || 'No content saved');
        }
        setGenerating(false);
        setBatchJobId(null);
      } catch {
        /* keep polling */
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [batchJobId]);

  const toggleExpanded = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleImport = async (contentId: string) => {
    setImportingId(contentId);
    setMsg('');
    try {
      await aiStudioApi.ingestBook(contentId);
      setMsg('Import started - PDF is being indexed.');
      await refreshAll();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Import failed');
    } finally {
      setImportingId(null);
    }
  };

  const handleUpload = async () => {
    if (!uploadTitle.trim() || !uploadClass.trim() || !uploadSubject.trim() || !uploadFile?.uri) {
      setMsg('Title, class, subject, and file are required.');
      return;
    }
    setUploading(true);
    setMsg('');
    try {
      const fd = new FormData();
      const name = uploadFile.name || 'textbook.pdf';
      const fieldName = /\.(docx|txt)$/i.test(name) ? 'file' : 'pdf';
      fd.append(fieldName, {
        uri: uploadFile.uri,
        name,
        type: uploadFile.mimeType || 'application/pdf',
      } as unknown as Blob);
      fd.append('title', uploadTitle.trim());
      fd.append('classNumber', uploadClass.trim());
      fd.append('subject', uploadSubject.trim());
      if (uploadTopic.trim()) fd.append('topic', uploadTopic.trim());
      await aiStudioApi.uploadTextbook(fd);
      setUploadTitle('');
      setUploadClass('');
      setUploadSubject('');
      setUploadTopic('');
      setUploadFile(null);
      setMsg('Upload started - indexing in progress.');
      await refreshAll();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleGenerate = async () => {
    if (!selectedBook || !tool || !classNumber.trim() || !subject.trim() || !topic.trim()) {
      setMsg('Select a ready book, tool, class, subject, and topic.');
      return;
    }
    setGenerating(true);
    setMsg('');
    batchToastRef.current = null;
    try {
      const job = await aiStudioApi.generateBatch({
        toolSlug: tool,
        bookId: selectedBook._id,
        board: 'CBSE',
        className: classNumber,
        classNumber,
        subjectName: subject,
        subject,
        topicName: topic,
        topic,
        subtopicName: subtopic,
        subtopic,
        batchSize: Math.min(5, Math.max(1, Number(variants) || 1)),
        qualityTier: 'premium',
        useBookKnowledge: true,
        async: true,
      });
      setBatchJobId(job.jobId);
      setMsg('Generating book-grounded content…');
    } catch (e) {
      setGenerating(false);
      setMsg(e instanceof Error ? e.message : 'Generation failed');
    }
  };

  const openPreview = async (record: AiGenerationRecord) => {
    setPreviewLoading(true);
    try {
      const hasContent =
        record.structuredContent && Object.keys(record.structuredContent).length > 0;
      const full = hasContent ? record : await aiStudioApi.getRecord(record._id);
      setPreview(full);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Could not load record');
    } finally {
      setPreviewLoading(false);
    }
  };

  const downloadPreviewPdf = async () => {
    if (!preview || pdfDownloading) return;
    setPdfDownloading(true);
    try {
      let record = preview;
      if (!record.markdown?.trim()) {
        const hasContent =
          record.structuredContent && Object.keys(record.structuredContent).length > 0;
        if (!hasContent) {
          record = await aiStudioApi.getRecord(record._id);
        }
      }
      await exportAiContentRecordPdf(record);
    } catch (e) {
      Alert.alert(
        'Download failed',
        e instanceof Error ? e.message : 'Could not save the PDF.',
      );
    } finally {
      setPdfDownloading(false);
    }
  };

  const pickBook = (book: BookKnowledgeBase) => {
    if (book.status !== 'ready') return;
    setSelectedBook(book);
    setBatchJobId(null);
    batchToastRef.current = null;
  };

  const selectBook = (book: BookKnowledgeBase) => {
    pickBook(book);
    setTab('generate');
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Colors.primary} />
        <DsText variant="body" color="muted" style={{ marginTop: 12 }}>
          Loading AI Content Studio…
        </DsText>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <LinearGradient colors={['#f5f3ff', '#ffffff', '#eff6ff']} style={styles.hero}>
        <DsText variant="caption" style={styles.heroBadge}>
          SUPER ADMIN
        </DsText>
        <DsText variant="h2" style={styles.heroTitle}>
          AI Content Studio
        </DsText>
        <DsText variant="body" color="muted">
          Upload & import textbooks, then generate book-grounded learning content.
        </DsText>
      </LinearGradient>

      <View style={styles.tabRow}>
        {(['import', 'generate'] as StudioTab[]).map((t) => (
          <Pressable
            key={t}
            style={[styles.tabBtn, tab === t && styles.tabBtnActive]}
            onPress={() => setTab(t)}
          >
            <Ionicons
              name={t === 'import' ? 'cloud-upload-outline' : 'sparkles-outline'}
              size={16}
              color={tab === t ? '#fff' : Colors.primary}
            />
            <DsText variant="label" style={{ color: tab === t ? '#fff' : Colors.text }}>
              {t === 'import' ? 'PDF upload & import' : 'Content generator'}
            </DsText>
          </Pressable>
        ))}
      </View>

      {msg ? (
        <SaMessage
          type={msg.includes('fail') || msg.includes('No content') ? 'error' : 'info'}
          text={msg}
        />
      ) : null}

      {tab === 'import' ? (
        <ScrollView contentContainerStyle={styles.sectionGap} showsVerticalScrollIndicator={false}>
          <SectionTitle>Upload new PDF</SectionTitle>
          <DsText variant="caption" color="muted" style={{ marginBottom: 8 }}>
            PDF, DOCX, or TXT - indexed automatically
          </DsText>
          <SaPanel>
            <SaField label="Book title" value={uploadTitle} onChangeText={setUploadTitle} placeholder="e.g. Science Class 8" />
            <SaField label="Class" value={uploadClass} onChangeText={setUploadClass} placeholder="e.g. 8" />
            <SaField label="Subject" value={uploadSubject} onChangeText={setUploadSubject} placeholder="e.g. Maths" />
            <SaField label="Topic (optional)" value={uploadTopic} onChangeText={setUploadTopic} placeholder="e.g. Algebra" />
            <SaButton
              label={uploadFile?.name || 'Pick PDF / DOCX / TXT'}
              variant="outline"
              onPress={async () => {
                const picked = await DocumentPicker.getDocumentAsync({
                  type: [
                    'application/pdf',
                    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                    'text/plain',
                  ],
                  copyToCacheDirectory: true,
                });
                if (!picked.canceled && picked.assets[0]) setUploadFile(picked.assets[0]);
              }}
            />
            <View style={{ height: 10 }} />
            <SaButton
              label={uploading ? 'Uploading…' : 'Upload & index'}
              onPress={() => void handleUpload()}
              disabled={uploading}
            />
          </SaPanel>

          <SectionTitle>Import from curriculum</SectionTitle>
          <DsText variant="caption" color="muted" style={{ marginBottom: 8 }}>
            Pull PDFs from the content catalog
          </DsText>
          <SaField
            label="Search"
            value={catalogSearch}
            onChangeText={setCatalogSearch}
            placeholder="Title, subject, class…"
          />
          {filteredCatalog.map((row) => {
            const display = resolvePdfCatalogDisplay(row);
            const existing = importedByContentId.get(row._id);
            const busy = importingId === row._id;
            return (
              <SaPanel key={row._id}>
                <DsText variant="label">{display.title}</DsText>
                <DsText variant="caption" color="muted">
                  {display.subtitle}
                </DsText>
                {existing ? (
                  <DsText variant="caption" style={{ color: Colors.success, marginTop: 4 }}>
                    Indexed - {existing.chunkCount ?? 0} chunks · {existing.status}
                  </DsText>
                ) : null}
                <View style={styles.rowActions}>
                  {row.fileUrl ? (
                    <SaButton
                      label="View PDF"
                      variant="outline"
                      onPress={() => {
                        const url = row.fileUrl!.startsWith('http')
                          ? row.fileUrl!
                          : `${API_BASE_URL}${row.fileUrl}`;
                        void Linking.openURL(url);
                      }}
                    />
                  ) : null}
                  <SaButton
                    label={busy ? 'Importing…' : existing ? 'Re-import' : 'Import'}
                    onPress={() => void handleImport(row._id)}
                    disabled={busy || existing?.status === 'processing'}
                  />
                </View>
              </SaPanel>
            );
          })}

          <SectionTitle>Indexed knowledge base</SectionTitle>
          <DsText variant="caption" color="muted" style={{ marginBottom: 8 }}>
            Tap a ready book to open the generator
          </DsText>
          {readyBooks.map((book) => (
            <Pressable key={book._id} style={styles.bookRow} onPress={() => selectBook(book)}>
              <View style={styles.bookIcon}>
                <Ionicons name="document-text-outline" size={22} color="#7c3aed" />
              </View>
              <View style={{ flex: 1 }}>
                <DsText variant="label">{book.title}</DsText>
                <DsText variant="caption" color="muted">
                  Class {book.classNumber} · {book.subject} · {book.chunkCount ?? 0} chunks
                </DsText>
              </View>
              <View style={styles.readyBadge}>
                <DsText variant="caption" style={{ color: '#15803d', fontWeight: '700' }}>
                  Ready
                </DsText>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.sectionGap} showsVerticalScrollIndicator={false}>
          <SectionTitle>1. Select textbook</SectionTitle>
          <DsText variant="caption" color="muted" style={{ marginBottom: 8 }}>
            Choose an indexed ready book
          </DsText>
          {readyBooks.length === 0 ? (
            <SaPanel>
              <DsText variant="body" color="muted">
                No ready books. Upload or import a PDF first.
              </DsText>
            </SaPanel>
          ) : (
            readyBooks.map((book) => {
              const selected = selectedBook?._id === book._id;
              return (
                <Pressable
                  key={book._id}
                  style={[styles.bookRow, selected && styles.bookRowSelected]}
                  onPress={() => pickBook(book)}
                >
                  <View style={styles.bookIcon}>
                    <Ionicons name="document-text-outline" size={22} color="#7c3aed" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <DsText variant="label">{book.title}</DsText>
                    <DsText variant="caption" color="muted">
                      Class {book.classNumber} · {book.subject} · {book.chunkCount ?? 0} chunks
                    </DsText>
                  </View>
                  {selected ? (
                    <View style={styles.selectedBadge}>
                      <DsText variant="caption" style={{ color: '#fff', fontWeight: '700' }}>
                        Selected
                      </DsText>
                    </View>
                  ) : null}
                </Pressable>
              );
            })
          )}

          <SectionTitle>2. Select tool</SectionTitle>
          <DsText variant="caption" color="muted" style={{ marginBottom: 8 }}>
            Book-grounded generation tool
          </DsText>
          {activeTools.map((t) => {
            const selected = tool === t.id;
            const colors = toolSelectColors(t.id);
            return (
              <Pressable
                key={t.id}
                style={[
                  styles.toolRow,
                  selected && {
                    borderColor: colors.border,
                    backgroundColor: colors.bg,
                    borderWidth: 2,
                  },
                ]}
                onPress={() => selectedBook && setTool(t.id)}
                disabled={!selectedBook}
              >
                <View style={styles.toolRowInner}>
                  <View style={[styles.toolIcon, { backgroundColor: colors.iconBg }]}>
                    <Ionicons
                      name={
                        t.id === 'smart-qa-practice-generator'
                          ? 'help-circle-outline'
                          : t.id === 'chapter-summary-creator'
                            ? 'book-outline'
                            : t.id === 'key-points-extractor'
                              ? 'star-outline'
                              : 'bulb-outline'
                      }
                      size={22}
                      color={colors.icon}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <DsText variant="label">{t.name}</DsText>
                    <DsText variant="caption" color="muted">
                      {TOOL_OUTPUT_LINES[t.id as keyof typeof TOOL_OUTPUT_LINES] || t.description}
                    </DsText>
                  </View>
                  {selected ? (
                    <View style={[styles.selectedBadge, { backgroundColor: colors.badge }]}>
                      <Ionicons name="checkmark-circle" size={14} color="#fff" />
                      <DsText variant="caption" style={{ color: '#fff', fontWeight: '700', marginLeft: 4 }}>
                        Selected
                      </DsText>
                    </View>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
          {tool ? (
            <View
              style={[
                styles.activeToolBanner,
                {
                  borderColor: toolSelectColors(tool).border,
                  backgroundColor: toolSelectColors(tool).bg,
                },
              ]}
            >
              <Ionicons name="checkmark-circle" size={18} color={toolSelectColors(tool).icon} />
              <DsText variant="body" style={{ flex: 1, marginLeft: 8, fontWeight: '600' }}>
                Active tool: {activeTools.find((t) => t.id === tool)?.name || tool}
              </DsText>
            </View>
          ) : null}

          <SectionTitle>3. Curriculum inputs</SectionTitle>
          <DsText variant="caption" color="muted" style={{ marginBottom: 8 }}>
            Set class, subject, topic - then generate
          </DsText>
          <SaPanel>
            <SaField label="Class *" value={classNumber} onChangeText={setClassNumber} placeholder="e.g. 6" />
            <SaField label="Subject *" value={subject} onChangeText={setSubject} placeholder="e.g. Maths" />
            <SaField label="Topic *" value={topic} onChangeText={setTopic} placeholder="e.g. Large Numbers" />
            <SaField label="Subtopic" value={subtopic} onChangeText={setSubtopic} placeholder="Optional" />
            <SaField label="Batch size (1–5)" value={variants} onChangeText={setVariants} keyboardType="numeric" />
            <SaButton
              label={generating ? 'Generating…' : 'Generate'}
              onPress={() => void handleGenerate()}
              disabled={generating || !selectedBook || !tool}
            />
            <View style={{ height: 8 }} />
            <SaButton
              label="Release lock"
              variant="outline"
              onPress={() => {
                if (!selectedBook || !tool) return;
                void aiStudioApi
                  .releaseLock({
                    toolSlug: tool,
                    bookId: selectedBook._id,
                    board: 'CBSE',
                    className: classNumber,
                    subjectName: subject,
                    topicName: topic,
                    subtopicName: subtopic,
                  })
                  .then(() => setMsg('Lock released'))
                  .catch((e) => setMsg(e instanceof Error ? e.message : 'Release failed'));
              }}
              disabled={!selectedBook || !tool}
            />
          </SaPanel>

          <SectionTitle>4. Generated content</SectionTitle>
          <DsText variant="caption" color="muted" style={{ marginBottom: 8 }}>
            {savedTotal > savedRecords.length
              ? `Showing ${savedRecords.length} of ${savedTotal} saved items - expand by tool, class, subject, topic`
              : 'All saved content - expand by tool, class, subject, topic'}
          </DsText>
          <SavedRecordsTree
            records={savedRecords}
            expanded={expanded}
            onToggle={toggleExpanded}
            onView={(r) => void openPreview(r)}
            onDelete={(id) => {
              Alert.alert('Delete record?', 'This cannot be undone.', [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: () => {
                    void aiStudioApi
                      .deleteRecord(id)
                      .then(reloadSaved)
                      .catch((e) => setMsg(e instanceof Error ? e.message : 'Delete failed'));
                  },
                },
              ]);
            }}
          />
          {savedHasMore ? (
            <SaButton
              label={loadingMoreSaved ? 'Loading…' : 'Load more'}
              variant="outline"
              disabled={loadingMoreSaved}
              onPress={() => {
                setLoadingMoreSaved(true);
                const next = savedPage + 1;
                void aiStudioApi
                  .listRecords({ status: 'ready', limit: '50', page: String(next) })
                  .then((rows) => applySavedPage(rows, next))
                  .catch((e) => setMsg(e instanceof Error ? e.message : 'Could not load more'))
                  .finally(() => setLoadingMoreSaved(false));
              }}
            />
          ) : null}
        </ScrollView>
      )}

      <Modal visible={Boolean(preview)} animationType="slide" onRequestClose={() => setPreview(null)}>
        <View style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <Pressable onPress={() => setPreview(null)} hitSlop={12}>
              <Ionicons name="close" size={24} color={Colors.text} />
            </Pressable>
            <DsText variant="h3" style={{ flex: 1, marginHorizontal: 8 }} numberOfLines={2}>
              {preview?.title}
            </DsText>
            {preview && !previewLoading ? (
              <Pressable
                onPress={() => void downloadPreviewPdf()}
                hitSlop={12}
                disabled={pdfDownloading}
                style={styles.pdfBtn}
              >
                {pdfDownloading ? (
                  <ActivityIndicator size="small" color={Colors.primary} />
                ) : (
                  <>
                    <Ionicons name="download-outline" size={18} color={Colors.primary} />
                    <DsText variant="caption" style={styles.pdfBtnText}>
                      PDF
                    </DsText>
                  </>
                )}
              </Pressable>
            ) : null}
          </View>
          {previewLoading ? (
            <ActivityIndicator style={{ marginTop: 24 }} color={Colors.primary} />
          ) : (
            <ScrollView contentContainerStyle={styles.modalBody}>
              {preview ? (
                <>
                  <DsText variant="caption" color="muted" style={{ marginBottom: 8 }}>
                    {preview.toolName}
                    {preview.classNumber ? ` · Class ${preview.classNumber}` : ''}
                    {preview.subject ? ` · ${preview.subject}` : ''}
                    {preview.topic ? ` · ${preview.topic}` : ''}
                    {preview.subtopic ? ` · ${preview.subtopic}` : ''}
                  </DsText>
                  <GroundingBadge
                    bookTextUsed={preview.bookTextUsed}
                    ragChunkCount={preview.ragChunkCount}
                  />
                  <View style={{ marginTop: 16 }}>
                    <ToolPreview record={preview} />
                  </View>
                </>
              ) : null}
            </ScrollView>
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: layout.screenPadding, paddingBottom: spacing['8'] },
  center: { padding: spacing['8'], alignItems: 'center' },
  hero: {
    borderRadius: 20,
    padding: spacing['5'],
    marginBottom: spacing['4'],
    borderWidth: 1,
    borderColor: '#ddd6fe',
  },
  heroBadge: { color: '#7c3aed', fontWeight: '800', letterSpacing: 1 },
  heroTitle: { marginTop: 4, fontWeight: '800' },
  tabRow: { flexDirection: 'row', gap: 8, marginBottom: spacing['4'] },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  tabBtnActive: { backgroundColor: '#7c3aed', borderColor: '#7c3aed' },
  sectionGap: { gap: spacing['3'], paddingBottom: spacing['8'] },
  bookRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  bookRowSelected: { borderColor: '#7c3aed', backgroundColor: '#f5f3ff' },
  bookIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#ede9fe',
    alignItems: 'center',
    justifyContent: 'center',
  },
  readyBadge: {
    backgroundColor: '#dcfce7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  selectedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#7c3aed',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  toolRow: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    marginBottom: 8,
  },
  toolRowInner: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  toolIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeToolBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginBottom: spacing['4'],
  },
  rowActions: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  branchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    minHeight: 44,
  },
  branchChildren: {
    marginLeft: 8,
    borderLeftWidth: 1,
    borderLeftColor: Colors.border,
    paddingLeft: 8,
  },
  recordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
  },
  viewBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  modalRoot: { flex: 1, backgroundColor: Colors.background, paddingTop: 48 },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layout.screenPadding,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  pdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceSubtle,
    minWidth: 64,
    justifyContent: 'center',
  },
  pdfBtnText: { color: Colors.primary, fontWeight: '800' },
  modalBody: { padding: layout.screenPadding, paddingBottom: 40 },
});
