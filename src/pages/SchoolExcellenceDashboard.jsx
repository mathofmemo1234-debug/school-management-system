import React, { useState, useEffect, useMemo } from 'react';
import { excellenceData, SCHOOL_NAME, PAGE_TITLE } from '../data/excellenceData';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../firebase';
import {
  collection,
  query,
  where,
  onSnapshot,
  setDoc,
  doc,
  deleteDoc
} from 'firebase/firestore';
import {
  uploadFileToFirestore,
  downloadFile,
  readFileAsDataUrl,
  createImageThumbnail
} from '../utils/fileStorageService';

import {
  Award,
  Search,
  ChevronDown,
  ChevronLeft,
  CheckCircle2,
  Clock,
  FileText,
  Upload,
  Save,
  Trash2,
  Printer,
  Shield,
  Lock,
  Sparkles,
  ExternalLink,
  Layers,
  X,
  FileCheck,
  Plus,
  Edit3,
  Image as ImageIcon,
  FolderPlus
} from 'lucide-react';

import ExcellencePermissionsModal from '../components/ExcellencePermissionsModal';
import PrintExcellenceModal from '../components/PrintExcellenceModal';

const emptyDraft = (indicator) => ({
  id: null,
  isLegacy: false,
  title: '',
  description: indicator?.defaultEvidence || '',
  targetGroup: indicator?.defaultTargetGroup || '',
  linkUrl: '',
  docDate: new Date().toISOString().split('T')[0],
  files: []
});

export default function SchoolExcellenceDashboard({
  overrideSchoolId = null,
  overrideSchoolName = null,
  isStandalone = false
}) {
  const { userData, userRole } = useAuth();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState('all'); // 'all', 'official', 'reserve', 'completed', 'pending'

  // Start tidy: expand only the first domain and its first criterion by default
  const [expandedDomains, setExpandedDomains] = useState(() => {
    const map = {};
    excellenceData.forEach((d, idx) => {
      map[d.id] = idx === 0;
    });
    return map;
  });

  const [expandedCriteria, setExpandedCriteria] = useState(() => {
    const map = {};
    excellenceData.forEach((d, dIdx) => {
      d.criteria.forEach((c, cIdx) => {
        map[c.id] = dIdx === 0 && cIdx === 0;
      });
    });
    return map;
  });

  const [selectedIndicator, setSelectedIndicator] = useState(
    excellenceData[0].criteria[0].indicators[0]
  );

  const [showPermissionsModal, setShowPermissionsModal] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);

  // Legacy / summary docs per indicator: { [indicatorId]: docData }
  const [evidences, setEvidences] = useState({});
  // Unlimited evidence items per indicator: { [indicatorId]: [item1, item2, ...] }
  const [evidenceItemsByIndicator, setEvidenceItemsByIndicator] = useState({});

  // Draft form for adding/editing an evidence entry
  const [showAddForm, setShowAddForm] = useState(false);
  const [isDraftDirty, setIsDraftDirty] = useState(false);
  const [formData, setFormData] = useState(() =>
    emptyDraft(excellenceData[0].criteria[0].indicators[0])
  );

  const [saveSuccessMsg, setSaveSuccessMsg] = useState('');
  const [isSavingFirestore, setIsSavingFirestore] = useState(false);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const schoolId = overrideSchoolId || userData?.schoolId || 'default_school_1';
  const effectiveSchoolName =
    overrideSchoolName ||
    (userData?.schoolName && userData.schoolId !== 'ALL' ? userData.schoolName : SCHOOL_NAME);
  const isAdmin = userRole === 'admin' || userRole === 'superadmin';

  const allowedDomains = userData?.excellenceAllowedDomains || [];
  const allowedCriteria = userData?.excellenceAllowedCriteria || [];

  const canEditSelectedIndicator = useMemo(() => {
    if (isAdmin) return true;
    if (!selectedIndicator) return false;
    if (allowedDomains.length === 0 && allowedCriteria.length === 0) return true;

    for (const domain of excellenceData) {
      for (const criteria of domain.criteria) {
        for (const ind of criteria.indicators) {
          if (ind.id === selectedIndicator.id) {
            if (allowedDomains.includes(domain.id) || allowedCriteria.includes(criteria.id)) {
              return true;
            }
            return false;
          }
        }
      }
    }
    return true;
  }, [isAdmin, selectedIndicator, allowedDomains, allowedCriteria]);

  // 1. Sync summary/legacy collection 'excellence_evidences'
  useEffect(() => {
    if (!schoolId || schoolId === 'ALL') {
      setEvidences({});
      return;
    }

    const q = query(collection(db, 'excellence_evidences'), where('schoolId', '==', schoolId));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const remoteData = {};
        snap.forEach((docSnap) => {
          const data = docSnap.data();
          if (data.indicatorId) {
            remoteData[data.indicatorId] = data;
          }
        });
        setEvidences(remoteData);
      },
      (err) => {
        console.warn('Firestore onSnapshot error (excellence_evidences):', err);
      }
    );

    return () => unsub();
  }, [schoolId]);

  // 2. Sync unlimited evidence items collection 'excellence_evidence_items'
  useEffect(() => {
    if (!schoolId || schoolId === 'ALL') {
      setEvidenceItemsByIndicator({});
      return;
    }

    const q = query(
      collection(db, 'excellence_evidence_items'),
      where('schoolId', '==', schoolId)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const grouped = {};
        snap.forEach((docSnap) => {
          const data = { id: docSnap.id, ...docSnap.data() };
          if (data.indicatorId !== undefined && data.indicatorId !== null) {
            if (!grouped[data.indicatorId]) grouped[data.indicatorId] = [];
            grouped[data.indicatorId].push(data);
          }
        });
        Object.keys(grouped).forEach((k) => {
          grouped[k].sort((a, b) =>
            String(a.createdAt || a.updatedAt || '').localeCompare(
              String(b.createdAt || b.updatedAt || '')
            )
          );
        });
        setEvidenceItemsByIndicator(grouped);
      },
      (err) => {
        console.warn('Firestore onSnapshot error (excellence_evidence_items):', err);
      }
    );

    return () => unsub();
  }, [schoolId]);

  // Combine legacy single-doc evidence (if any un-migrated content exists) + unlimited items
  const mergedEvidenceItemsMap = useMemo(() => {
    const result = {};
    const allIds = new Set([
      ...Object.keys(evidences),
      ...Object.keys(evidenceItemsByIndicator)
    ]);

    allIds.forEach((key) => {
      const indId = Number(key) || key;
      const list = [];
      const legacy = evidences[key];
      const items = evidenceItemsByIndicator[key] || [];

      if (
        legacy &&
        !legacy.migratedToItems &&
        (legacy.description?.trim() || legacy.fileName || legacy.linkUrl || legacy.fileUrl)
      ) {
        const legacyFiles = [];
        if (legacy.fileName || legacy.fileUrl || legacy.fileData) {
          legacyFiles.push({
            id: 'legacy_file_1',
            fileName: legacy.fileName || 'مرفق الشاهد',
            fileUrl: legacy.fileUrl || '',
            fileData: legacy.fileData || '',
            fileType: legacy.fileType || 'document'
          });
        }
        list.push({
          id: '__legacy__',
          isLegacy: true,
          indicatorId: indId,
          title: 'الشاهد الرئيسي',
          description: legacy.description || '',
          targetGroup: legacy.targetGroup || '',
          linkUrl: legacy.linkUrl || '',
          docDate: legacy.docDate || '',
          teacherName: legacy.teacherName || '',
          teacherId: legacy.teacherId || '',
          files: legacyFiles,
          updatedAt: legacy.updatedAt || ''
        });
      }

      items.forEach((it) => list.push(it));
      result[key] = list;
    });

    return result;
  }, [evidences, evidenceItemsByIndicator]);

  const currentIndicatorItems = useMemo(() => {
    if (!selectedIndicator) return [];
    return mergedEvidenceItemsMap[selectedIndicator.id] || [];
  }, [mergedEvidenceItemsMap, selectedIndicator]);

  // Reset form when indicator switches
  useEffect(() => {
    if (!selectedIndicator) return;
    setIsDraftDirty(false);
    const existingItems = mergedEvidenceItemsMap[selectedIndicator.id] || [];
    if (existingItems.length === 0) {
      setFormData(emptyDraft(selectedIndicator));
      setShowAddForm(true);
    } else {
      setShowAddForm(false);
      setFormData({
        id: null,
        isLegacy: false,
        title: '',
        description: '',
        targetGroup: selectedIndicator.defaultTargetGroup || '',
        linkUrl: '',
        docDate: new Date().toISOString().split('T')[0],
        files: []
      });
    }
    setSaveSuccessMsg('');
  }, [selectedIndicator]);

  // Collapse default template form once Firestore snapshot loads existing items (unless user is actively editing)
  useEffect(() => {
    if (!isDraftDirty && currentIndicatorItems.length > 0 && showAddForm && !formData.id) {
      setShowAddForm(false);
    }
  }, [currentIndicatorItems.length, isDraftDirty, showAddForm, formData.id]);

  const toggleDomain = (domainId) => {
    setExpandedDomains((prev) => ({
      ...prev,
      [domainId]: !prev[domainId]
    }));
  };

  const toggleCriteria = (criteriaId) => {
    setExpandedCriteria((prev) => ({
      ...prev,
      [criteriaId]: !prev[criteriaId]
    }));
  };

  const toggleAllExpand = (expand) => {
    const dMap = {};
    const cMap = {};
    excellenceData.forEach((d) => {
      dMap[d.id] = expand;
      d.criteria.forEach((c) => {
        cMap[c.id] = expand;
      });
    });
    setExpandedDomains(dMap);
    setExpandedCriteria(cMap);
  };

  const totalIndicatorsCount = useMemo(
    () =>
      excellenceData.reduce(
        (acc, d) => acc + d.criteria.reduce((cAcc, c) => cAcc + c.indicators.length, 0),
        0
      ),
    []
  );

  const officialCount = useMemo(() => {
    let cnt = 0;
    excellenceData.forEach((d) =>
      d.criteria.forEach((c) =>
        c.indicators.forEach((i) => {
          if (i.isOfficial) cnt++;
        })
      )
    );
    return cnt;
  }, []);

  const reserveCount = useMemo(() => {
    let cnt = 0;
    excellenceData.forEach((d) =>
      d.criteria.forEach((c) =>
        c.indicators.forEach((i) => {
          if (i.isReserve) cnt++;
        })
      )
    );
    return cnt;
  }, []);

  const isIndicatorCompleted = (indId) => {
    const items = mergedEvidenceItemsMap[indId] || [];
    if (items.length > 0) return true;
    return Boolean(evidences[indId]?.isCompleted);
  };

  const completedCount = useMemo(() => {
    let cnt = 0;
    excellenceData.forEach((d) =>
      d.criteria.forEach((c) =>
        c.indicators.forEach((i) => {
          if (isIndicatorCompleted(i.id)) cnt++;
        })
      )
    );
    return cnt;
  }, [mergedEvidenceItemsMap, evidences]);

  const completionPercentage =
    totalIndicatorsCount > 0 ? Math.round((completedCount / totalIndicatorsCount) * 100) : 0;

  // Auto-expand matching branches during search
  useEffect(() => {
    if (searchQuery.trim() === '') return;
    const queryStr = searchQuery.toLowerCase();
    const newExpandedDomains = { ...expandedDomains };
    const newExpandedCriteria = { ...expandedCriteria };

    excellenceData.forEach((domain) => {
      let domainMatches = false;
      domain.criteria.forEach((criteria) => {
        let criteriaMatches = false;
        criteria.indicators.forEach((ind) => {
          if (
            ind.title.toLowerCase().includes(queryStr) ||
            ind.description.toLowerCase().includes(queryStr) ||
            (ind.code && ind.code.toLowerCase().includes(queryStr)) ||
            `مؤشر ${ind.id}`.includes(queryStr)
          ) {
            criteriaMatches = true;
            domainMatches = true;
          }
        });
        if (criteriaMatches) {
          newExpandedCriteria[criteria.id] = true;
        }
      });
      if (domainMatches) {
        newExpandedDomains[domain.id] = true;
      }
    });

    setExpandedDomains(newExpandedDomains);
    setExpandedCriteria(newExpandedCriteria);
  }, [searchQuery]);

  const getIndicatorContext = (indicatorId) => {
    for (const domain of excellenceData) {
      for (const criteria of domain.criteria) {
        for (const ind of criteria.indicators) {
          if (ind.id === indicatorId) {
            return { domain, criteria, indicator: ind };
          }
        }
      }
    }
    return null;
  };

  // Multi-file upload handler (images, PDFs, Office docs — unlimited per evidence)
  const handleFilesChange = async (e) => {
    const selectedFiles = Array.from(e.target.files || []);
    if (selectedFiles.length === 0) return;

    for (const f of selectedFiles) {
      if (f.size > 25 * 1024 * 1024) {
        alert(`الملف "${f.name}" أكبر من 25 ميجابايت.`);
        e.target.value = '';
        return;
      }
    }

    setIsUploadingFile(true);
    setUploadProgress(5);

    try {
      const uploadedBatch = [];
      for (let idx = 0; idx < selectedFiles.length; idx++) {
        const file = selectedFiles[idx];
        const isImg = file.type.startsWith('image/');
        const basePct = Math.round((idx / selectedFiles.length) * 100);

        const result = await uploadFileToFirestore(file, {
          category: 'excellence',
          onProgress: (p) => {
            const overall = Math.min(99, basePct + Math.round(p / selectedFiles.length));
            setUploadProgress(overall);
          },
          metadata: {
            indicatorId: selectedIndicator?.id,
            schoolId
          }
        });

        let previewData = '';
        if (isImg) {
          if (result.dataUrl && result.dataUrl.length < 180000) {
            previewData = result.dataUrl;
          } else {
            const rawUrl = result.dataUrl || (await readFileAsDataUrl(file));
            previewData = await createImageThumbnail(rawUrl, 960, 0.78);
          }
        }

        uploadedBatch.push({
          id: result.fileId || `f_${Date.now()}_${idx}`,
          fileName: file.name,
          fileUrl: result.url,
          fileData: previewData,
          fileType: isImg
            ? 'image'
            : file.name.toLowerCase().endsWith('.pdf')
              ? 'pdf'
              : 'document'
        });
      }

      setFormData((prev) => ({
        ...prev,
        files: [...(prev.files || []), ...uploadedBatch]
      }));
    } catch (err) {
      console.error('Evidence file upload error:', err);
      alert('حدث خطأ أثناء رفع المرفقات: ' + (err.message || ''));
    } finally {
      setIsUploadingFile(false);
      setUploadProgress(0);
      e.target.value = '';
    }
  };

  const removeDraftFile = (fileId) => {
    setFormData((prev) => ({
      ...prev,
      files: (prev.files || []).filter((f) => f.id !== fileId)
    }));
  };

  const syncSummaryDoc = async (indId, itemsCountAfter, latestData = {}) => {
    await setDoc(
      doc(db, 'excellence_evidences', `${schoolId}_ind_${indId}`),
      {
        indicatorId: indId,
        schoolId,
        teacherId: userData?.nationalId || 'admin',
        teacherName: userData?.name || 'المدير',
        isCompleted: itemsCountAfter > 0,
        itemsCount: itemsCountAfter,
        migratedToItems: latestData.migratedToItems ?? evidences[indId]?.migratedToItems ?? false,
        updatedAt: new Date().toISOString()
      },
      { merge: true }
    );
  };

  const handleSaveEvidenceItem = async (e) => {
    e.preventDefault();
    if (!selectedIndicator || !canEditSelectedIndicator) return;

    const hasContent = Boolean(
      formData.title?.trim() ||
        formData.description?.trim() ||
        formData.linkUrl?.trim() ||
        (formData.files && formData.files.length > 0)
    );
    if (!hasContent) {
      alert('يرجى إدخال وصف الشاهد أو رابط أو إرفاق ملف واحد على الأقل.');
      return;
    }

    setIsSavingFirestore(true);
    const nowIso = new Date().toISOString();

    try {
      // Editing legacy doc in place
      if (formData.isLegacy) {
        const firstFile = formData.files?.[0];
        const remainingFiles = (formData.files || []).slice(1);

        // If user added extra files to the legacy item, migrate cleanly into an item doc so unlimited files work
        if (remainingFiles.length > 0 || formData.title?.trim()) {
          const itemId = `item_${Date.now()}`;
          await setDoc(
            doc(db, 'excellence_evidence_items', `${schoolId}_ind_${selectedIndicator.id}_${itemId}`),
            {
              indicatorId: selectedIndicator.id,
              schoolId,
              teacherId: userData?.nationalId || 'admin',
              teacherName: userData?.name || 'المدير',
              title: formData.title?.trim() || 'شاهد توثيق المؤشر',
              description: formData.description,
              targetGroup: formData.targetGroup,
              linkUrl: formData.linkUrl,
              docDate: formData.docDate,
              files: formData.files || [],
              createdAt: nowIso,
              updatedAt: nowIso
            }
          );
          await setDoc(
            doc(db, 'excellence_evidences', `${schoolId}_ind_${selectedIndicator.id}`),
            {
              indicatorId: selectedIndicator.id,
              schoolId,
              migratedToItems: true,
              isCompleted: true,
              itemsCount: (evidenceItemsByIndicator[selectedIndicator.id]?.length || 0) + 1,
              updatedAt: nowIso
            },
            { merge: true }
          );
        } else {
          await setDoc(
            doc(db, 'excellence_evidences', `${schoolId}_ind_${selectedIndicator.id}`),
            {
              indicatorId: selectedIndicator.id,
              schoolId,
              teacherId: userData?.nationalId || 'admin',
              teacherName: userData?.name || 'المدير',
              description: formData.description,
              targetGroup: formData.targetGroup,
              linkUrl: formData.linkUrl,
              fileName: firstFile?.fileName || '',
              fileUrl: firstFile?.fileUrl || '',
              fileData: firstFile?.fileData || '',
              fileType: firstFile?.fileType || '',
              docDate: formData.docDate,
              isCompleted: true,
              updatedAt: nowIso
            },
            { merge: true }
          );
        }
      } else {
        // Creating new or updating existing item in excellence_evidence_items
        const isEditing = Boolean(formData.id);
        const docId = isEditing
          ? formData.id
          : `${schoolId}_ind_${selectedIndicator.id}_item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

        await setDoc(
          doc(db, 'excellence_evidence_items', docId),
          {
            indicatorId: selectedIndicator.id,
            schoolId,
            teacherId: userData?.nationalId || 'admin',
            teacherName: userData?.name || 'المدير',
            title: formData.title?.trim() || '',
            description: formData.description,
            targetGroup: formData.targetGroup,
            linkUrl: formData.linkUrl,
            docDate: formData.docDate,
            files: formData.files || [],
            createdAt: formData.createdAt || nowIso,
            updatedAt: nowIso
          },
          { merge: true }
        );

        const nextCount = isEditing
          ? currentIndicatorItems.length
          : currentIndicatorItems.length + 1;
        await syncSummaryDoc(selectedIndicator.id, nextCount);
      }

      setShowAddForm(false);
      setIsDraftDirty(false);
      setFormData({
        id: null,
        isLegacy: false,
        title: '',
        description: '',
        targetGroup: selectedIndicator.defaultTargetGroup || '',
        linkUrl: '',
        docDate: new Date().toISOString().split('T')[0],
        files: []
      });
      setSaveSuccessMsg('تم حفظ ومزامنة الشاهد بنجاح!');
      setTimeout(() => setSaveSuccessMsg(''), 4000);
    } catch (err) {
      console.error('Error saving excellence evidence:', err);
      alert('تعذر حفظ الشاهد في قاعدة البيانات: ' + (err.message || ''));
    } finally {
      setIsSavingFirestore(false);
    }
  };

  const handleStartAddNew = () => {
    setIsDraftDirty(true);
    setFormData({
      id: null,
      isLegacy: false,
      title: `شاهد إضافي #${currentIndicatorItems.length + 1}`,
      description: currentIndicatorItems.length === 0 ? selectedIndicator?.defaultEvidence || '' : '',
      targetGroup: selectedIndicator?.defaultTargetGroup || '',
      linkUrl: '',
      docDate: new Date().toISOString().split('T')[0],
      files: []
    });
    setShowAddForm(true);
    setSaveSuccessMsg('');
  };

  const handleEditItem = (item) => {
    setIsDraftDirty(true);
    setFormData({
      id: item.id,
      isLegacy: Boolean(item.isLegacy),
      title: item.title || '',
      description: item.description || '',
      targetGroup: item.targetGroup || '',
      linkUrl: item.linkUrl || '',
      docDate: item.docDate || new Date().toISOString().split('T')[0],
      files: item.files || [],
      createdAt: item.createdAt
    });
    setShowAddForm(true);
    setSaveSuccessMsg('');
  };

  const handleDeleteItem = async (item) => {
    if (!selectedIndicator || !canEditSelectedIndicator) return;
    if (!window.confirm('هل أنت متأكد من حذف هذا الشاهد؟')) return;

    try {
      const remainingCount = Math.max(0, currentIndicatorItems.length - 1);
      if (item.isLegacy) {
        await setDoc(
          doc(db, 'excellence_evidences', `${schoolId}_ind_${selectedIndicator.id}`),
          {
            indicatorId: selectedIndicator.id,
            schoolId,
            description: '',
            targetGroup: '',
            linkUrl: '',
            fileName: '',
            fileUrl: '',
            fileData: '',
            fileType: '',
            migratedToItems: true,
            isCompleted: remainingCount > 0,
            itemsCount: remainingCount,
            updatedAt: new Date().toISOString()
          },
          { merge: true }
        );
      } else {
        await deleteDoc(doc(db, 'excellence_evidence_items', item.id));
        await syncSummaryDoc(selectedIndicator.id, remainingCount);
      }
      setSaveSuccessMsg('تم حذف الشاهد بنجاح.');
      setTimeout(() => setSaveSuccessMsg(''), 3000);
    } catch (err) {
      console.error('Could not delete evidence item:', err);
      alert('حدث خطأ أثناء حذف الشاهد.');
    }
  };

  const currentContext = getIndicatorContext(selectedIndicator?.id);

  return (
    <div dir="rtl" className="space-y-6" style={{ fontFamily: "'Cairo', sans-serif" }}>
      {/* Clean Executive Summary Header (2 well-spaced rows instead of cramped bar) */}
      <div className="glass-panel" style={{ padding: isStandalone ? '24px 28px' : '22px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div style={{ width: '52px', height: '52px', borderRadius: '16px', background: 'linear-gradient(135deg, var(--color-primary), var(--color-primary-dark))', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', boxShadow: '0 8px 20px rgba(99, 178, 198, 0.3)', flexShrink: 0 }}>
              <Award size={28} />
            </div>
            <div>
              <h1 style={{ margin: 0, color: 'var(--color-primary-dark)', fontSize: '1.4rem', fontWeight: '800' }}>
                {PAGE_TITLE}
              </h1>
              <p style={{ margin: '3px 0 0 0', color: 'var(--color-text-muted)', fontSize: '0.9rem' }}>
                {effectiveSchoolName} • دعم إضافة عدد غير محدود من الشواهد والصور لكل مؤشر
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowPermissionsModal(true)}
                className="btn btn-secondary btn-sm"
                style={{ borderRadius: '12px' }}
              >
                <Shield size={17} />
                <span>صلاحيات المعلمين</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowPrintModal(true)}
              className="btn btn-primary btn-sm"
              style={{ borderRadius: '12px' }}
            >
              <Printer size={17} />
              <span>معاينة وطباعة التقرير</span>
            </button>
          </div>
        </div>

        {/* Spacious 4-card KPI grid */}
        <div className="excellence-stats-grid">
          <div style={{ background: 'rgba(99, 178, 198, 0.1)', border: '1px solid rgba(99, 178, 198, 0.25)', borderRadius: '14px', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <Layers size={22} color="var(--color-primary-dark)" />
            <div>
              <span style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block' }}>إجمالي المؤشرات</span>
              <strong style={{ fontSize: '1.2rem', color: 'var(--color-primary-dark)' }}>{totalIndicatorsCount}</strong>
            </div>
          </div>

          <div style={{ background: 'rgba(59, 130, 246, 0.08)', border: '1px solid rgba(59, 130, 246, 0.22)', borderRadius: '14px', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <Award size={22} color="#2563eb" />
            <div>
              <span style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block' }}>المعتمدة الرسمية</span>
              <strong style={{ fontSize: '1.2rem', color: '#2563eb' }}>{officialCount}</strong>
            </div>
          </div>

          <div style={{ background: 'rgba(245, 158, 11, 0.09)', border: '1px solid rgba(245, 158, 11, 0.25)', borderRadius: '14px', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <Sparkles size={22} color="#d97706" />
            <div>
              <span style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block' }}>المساندة الاحتياطية</span>
              <strong style={{ fontSize: '1.2rem', color: '#d97706' }}>{reserveCount}</strong>
            </div>
          </div>

          <div style={{ background: 'rgba(56, 161, 105, 0.1)', border: '1px solid rgba(56, 161, 105, 0.28)', borderRadius: '14px', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
            <CheckCircle2 size={22} color="#15803d" />
            <div>
              <span style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block' }}>المكتملة</span>
              <strong style={{ fontSize: '1.2rem', color: '#15803d' }}>{completedCount} ({completionPercentage}%)</strong>
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div style={{ width: '100%', background: 'rgba(0,0,0,0.06)', height: '8px', borderRadius: '999px', overflow: 'hidden' }}>
          <div
            style={{
              width: `${completionPercentage}%`,
              height: '100%',
              background: 'linear-gradient(90deg, var(--color-primary), var(--color-secondary-dark))',
              transition: 'width 0.5s ease'
            }}
          />
        </div>
      </div>

      {/* Main Responsive Workspace Grid */}
      <div className="excellence-workspace-grid">
        {/* Sidebar Tree Panel */}
        <div className="glass-panel excellence-sidebar-panel custom-sidebar-scrollbar" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px', background: 'rgba(255,255,255,0.85)' }}>
          {/* Search */}
          <div style={{ position: 'relative' }}>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث عن مؤشر أو معيار..."
              style={{
                width: '100%',
                padding: '10px 38px 10px 14px',
                border: '1px solid rgba(99, 178, 198, 0.4)',
                borderRadius: '12px',
                background: '#fff',
                fontSize: '0.9rem'
              }}
            />
            <Search size={17} color="var(--color-text-muted)" style={{ position: 'absolute', right: '12px', top: '12px' }} />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                style={{ position: 'absolute', left: '10px', top: '10px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }}
              >
                <X size={16} />
              </button>
            )}
          </div>

          {/* Filter Tabs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '4px', background: 'rgba(0,0,0,0.04)', padding: '4px', borderRadius: '12px', fontSize: '0.75rem' }}>
            <button
              type="button"
              onClick={() => setFilterStatus('all')}
              style={{
                padding: '6px 4px',
                borderRadius: '8px',
                border: 'none',
                background: filterStatus === 'all' ? 'var(--color-primary)' : 'transparent',
                color: filterStatus === 'all' ? '#fff' : 'var(--color-text-muted)',
                fontWeight: 'bold',
                cursor: 'pointer'
              }}
            >
              الكل ({totalIndicatorsCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('official')}
              style={{
                padding: '6px 4px',
                borderRadius: '8px',
                border: 'none',
                background: filterStatus === 'official' ? '#2563eb' : 'transparent',
                color: filterStatus === 'official' ? '#fff' : 'var(--color-text-muted)',
                fontWeight: 'bold',
                cursor: 'pointer'
              }}
            >
              المعتمدة ({officialCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('reserve')}
              style={{
                padding: '6px 4px',
                borderRadius: '8px',
                border: 'none',
                background: filterStatus === 'reserve' ? '#d97706' : 'transparent',
                color: filterStatus === 'reserve' ? '#fff' : 'var(--color-text-muted)',
                fontWeight: 'bold',
                cursor: 'pointer'
              }}
            >
              الاحتياطية ({reserveCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('completed')}
              style={{
                padding: '6px 4px',
                borderRadius: '8px',
                border: 'none',
                background: filterStatus === 'completed' ? '#16a34a' : 'transparent',
                color: filterStatus === 'completed' ? '#fff' : 'var(--color-text-muted)',
                fontWeight: 'bold',
                cursor: 'pointer'
              }}
            >
              المكتملة ({completedCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('pending')}
              style={{
                padding: '6px 4px',
                gridColumn: 'span 2',
                borderRadius: '8px',
                border: 'none',
                background: filterStatus === 'pending' ? 'rgba(99, 178, 198, 0.2)' : 'transparent',
                color: filterStatus === 'pending' ? 'var(--color-primary-dark)' : 'var(--color-text-muted)',
                fontWeight: 'bold',
                cursor: 'pointer'
              }}
            >
              المتبقية ({totalIndicatorsCount - completedCount})
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px', fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>
            <span>المجالات والمعايير:</span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={() => toggleAllExpand(true)}
                style={{ background: 'none', border: 'none', color: 'var(--color-primary-dark)', cursor: 'pointer', fontWeight: 'bold', textDecoration: 'underline' }}
              >
                توسيع الكل
              </button>
              <span>|</span>
              <button
                type="button"
                onClick={() => toggleAllExpand(false)}
                style={{ background: 'none', border: 'none', color: 'var(--color-text-muted)', cursor: 'pointer', textDecoration: 'underline' }}
              >
                طي الكل
              </button>
            </div>
          </div>

          {/* Domains Accordion */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {excellenceData.map((domain) => {
              const isDomainExpanded = expandedDomains[domain.id];
              const isDomainAllowed =
                isAdmin || allowedDomains.length === 0 || allowedDomains.includes(domain.id);

              let domainCompleted = 0;
              let domainTotal = 0;
              domain.criteria.forEach((c) => {
                c.indicators.forEach((ind) => {
                  domainTotal++;
                  if (isIndicatorCompleted(ind.id)) domainCompleted++;
                });
              });

              return (
                <div key={domain.id} style={{ background: '#fff', border: '1px solid rgba(99, 178, 198, 0.25)', borderRadius: '14px', overflow: 'hidden' }}>
                  <button
                    type="button"
                    onClick={() => toggleDomain(domain.id)}
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      background: 'rgba(99, 178, 198, 0.08)',
                      border: 'none',
                      borderBottom: isDomainExpanded ? '1px solid rgba(99, 178, 198, 0.15)' : 'none',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                      textAlign: 'right',
                      gap: '8px'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: 0 }}>
                      <span style={{ width: '8px', height: '8px', borderRadius: '50%', flexShrink: 0, background: isDomainAllowed ? 'var(--color-primary)' : '#cbd5e1' }} />
                      <span style={{ fontSize: '0.86rem', fontWeight: 'bold', color: 'var(--color-primary-dark)' }}>
                        {domain.title}
                      </span>
                      {!isDomainAllowed && <Lock size={14} color="#94a3b8" title="عرض فقط" />}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                      <span style={{ fontSize: '0.75rem', background: '#fff', padding: '2px 8px', borderRadius: '10px', color: 'var(--color-text-muted)', border: '1px solid rgba(0,0,0,0.06)' }}>
                        {domainCompleted}/{domainTotal}
                      </span>
                      <ChevronDown size={16} color="var(--color-primary-dark)" style={{ transform: isDomainExpanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                    </div>
                  </button>

                  {isDomainExpanded && (
                    <div style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '8px', background: 'rgba(244, 248, 249, 0.5)' }}>
                      {domain.criteria.map((criteria) => {
                        const isCriteriaExpanded = expandedCriteria[criteria.id];
                        const critCompleted = criteria.indicators.filter((ind) =>
                          isIndicatorCompleted(ind.id)
                        ).length;

                        return (
                          <div key={criteria.id} style={{ background: '#fff', border: '1px solid rgba(0,0,0,0.06)', borderRadius: '10px', overflow: 'hidden' }}>
                            <button
                              type="button"
                              onClick={() => toggleCriteria(criteria.id)}
                              style={{
                                width: '100%',
                                padding: '9px 10px',
                                background: 'transparent',
                                border: 'none',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                cursor: 'pointer',
                                fontSize: '0.81rem',
                                fontWeight: 'bold',
                                color: 'var(--color-text-main)',
                                textAlign: 'right',
                                gap: '6px'
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <ChevronLeft size={14} color="var(--color-primary)" style={{ transform: isCriteriaExpanded ? 'rotate(-90deg)' : 'none', transition: 'transform 0.2s', flexShrink: 0 }} />
                                <span>{criteria.title}</span>
                              </div>
                              <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', flexShrink: 0 }}>
                                {critCompleted}/{criteria.indicators.length}
                              </span>
                            </button>

                            {isCriteriaExpanded && (
                              <div style={{ padding: '4px 8px 8px 8px', display: 'flex', flexDirection: 'column', gap: '4px', borderTop: '1px solid rgba(0,0,0,0.04)' }}>
                                {criteria.indicators
                                  .filter((ind) => {
                                    const isDone = isIndicatorCompleted(ind.id);
                                    if (filterStatus === 'completed' && !isDone) return false;
                                    if (filterStatus === 'pending' && isDone) return false;
                                    if (filterStatus === 'official' && !ind.isOfficial) return false;
                                    if (filterStatus === 'reserve' && !ind.isReserve) return false;
                                    if (searchQuery.trim()) {
                                      const q = searchQuery.toLowerCase();
                                      return (
                                        ind.title.toLowerCase().includes(q) ||
                                        ind.description.toLowerCase().includes(q) ||
                                        (ind.code && ind.code.toLowerCase().includes(q)) ||
                                        `مؤشر ${ind.id}`.includes(q)
                                      );
                                    }
                                    return true;
                                  })
                                  .map((ind) => {
                                    const isSelected = selectedIndicator?.id === ind.id;
                                    const isDone = isIndicatorCompleted(ind.id);
                                    const itemCount = (mergedEvidenceItemsMap[ind.id] || []).length;

                                    return (
                                      <button
                                        type="button"
                                        key={ind.id}
                                        onClick={() => setSelectedIndicator(ind)}
                                        style={{
                                          width: '100%',
                                          textAlign: 'right',
                                          padding: '8px 10px',
                                          borderRadius: '8px',
                                          border: isSelected ? '1px solid var(--color-primary)' : '1px solid transparent',
                                          background: isSelected ? 'rgba(99, 178, 198, 0.14)' : 'transparent',
                                          color: isSelected ? 'var(--color-primary-dark)' : 'var(--color-text-main)',
                                          fontWeight: isSelected ? 'bold' : 'normal',
                                          fontSize: '0.8rem',
                                          cursor: 'pointer',
                                          display: 'flex',
                                          alignItems: 'flex-start',
                                          gap: '6px'
                                        }}
                                      >
                                        <div style={{ marginTop: '2px', flexShrink: 0 }}>
                                          {isDone ? (
                                            <CheckCircle2 size={14} color="#16a34a" />
                                          ) : (
                                            <Clock size={14} color="#94a3b8" />
                                          )}
                                        </div>
                                        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                          <span style={{ lineHeight: '1.45' }}>{ind.title}</span>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                            {ind.isReserve && (
                                              <span style={{ fontSize: '0.66rem', background: 'rgba(245, 158, 11, 0.15)', color: '#d97706', padding: '1px 6px', borderRadius: '4px', fontWeight: 'bold' }}>
                                                احتياطي مساند
                                              </span>
                                            )}
                                            {itemCount > 0 && (
                                              <span style={{ fontSize: '0.66rem', background: 'rgba(22, 163, 74, 0.12)', color: '#15803d', padding: '1px 6px', borderRadius: '4px', fontWeight: 'bold' }}>
                                                {itemCount} {itemCount === 1 ? 'شاهد' : 'شواهد'}
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      </button>
                                    );
                                  })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Main Workspace Panel */}
        <div className="glass-panel" style={{ padding: '26px 28px', display: 'flex', flexDirection: 'column', gap: '20px', background: 'rgba(255,255,255,0.92)' }}>
          {selectedIndicator && currentContext ? (
            <>
              {/* Indicator Header */}
              <div style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', color: 'var(--color-primary-dark)', fontWeight: 'bold', flexWrap: 'wrap' }}>
                  <span style={{ background: 'rgba(99, 178, 198, 0.14)', padding: '4px 12px', borderRadius: '8px' }}>
                    {currentContext.domain.title}
                  </span>
                  <span>/</span>
                  <span style={{ color: 'var(--color-text-muted)' }}>{currentContext.criteria.title}</span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                  <h2 style={{ margin: 0, fontSize: '1.25rem', color: 'var(--color-primary-dark)' }}>
                    {selectedIndicator.title}
                  </h2>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {selectedIndicator.isReserve ? (
                      <span style={{ fontSize: '0.76rem', background: 'rgba(245, 158, 11, 0.15)', color: '#d97706', border: '1px solid rgba(245, 158, 11, 0.4)', padding: '3px 10px', borderRadius: '12px', fontWeight: 'bold' }}>
                        مؤشر مساند احتياطي ⭐
                      </span>
                    ) : (
                      <span style={{ fontSize: '0.76rem', background: 'rgba(99, 178, 198, 0.15)', color: 'var(--color-primary-dark)', border: '1px solid rgba(99, 178, 198, 0.4)', padding: '3px 10px', borderRadius: '12px', fontWeight: 'bold' }}>
                        مؤشر رسمي معتمد (56) 🎖️
                      </span>
                    )}

                    {canEditSelectedIndicator ? (
                      <span style={{ fontSize: '0.76rem', background: 'rgba(59, 130, 246, 0.1)', color: '#2563eb', border: '1px solid rgba(59, 130, 246, 0.3)', padding: '3px 10px', borderRadius: '12px', fontWeight: 'bold' }}>
                        مسموح بالتحرير ✍️
                      </span>
                    ) : (
                      <span style={{ fontSize: '0.76rem', background: 'rgba(100, 116, 139, 0.1)', color: '#475569', border: '1px solid rgba(100, 116, 139, 0.3)', padding: '3px 10px', borderRadius: '12px', fontWeight: 'bold' }}>
                        عرض فقط 🔒
                      </span>
                    )}

                    <span style={{
                      fontSize: '0.76rem',
                      background: currentIndicatorItems.length > 0 ? 'rgba(56, 161, 105, 0.14)' : 'rgba(245, 158, 11, 0.12)',
                      color: currentIndicatorItems.length > 0 ? '#15803d' : '#d97706',
                      border: currentIndicatorItems.length > 0 ? '1px solid rgba(56, 161, 105, 0.4)' : '1px solid rgba(245, 158, 11, 0.3)',
                      padding: '3px 10px',
                      borderRadius: '12px',
                      fontWeight: 'bold'
                    }}>
                      {currentIndicatorItems.length > 0
                        ? `تم توثيق ${currentIndicatorItems.length} ${currentIndicatorItems.length === 1 ? 'شاهد' : 'شواهد'}`
                        : 'في انتظار الإرفاق'}
                    </span>
                  </div>
                </div>

                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', padding: '12px 16px', borderRadius: '12px' }}>
                  <p style={{ margin: 0, color: 'var(--color-text-main)', fontSize: '0.94rem' }}>
                    {selectedIndicator.description}
                  </p>
                </div>
              </div>

              {!canEditSelectedIndicator && (
                <div style={{ background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.3)', color: '#b45309', padding: '12px 16px', borderRadius: '12px', fontSize: '0.86rem', display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <Lock size={20} color="#d97706" />
                  <span>عفواً، تحرير هذا المجال/المعيار مخصص للمعلمين المصرح لهم فقط من قِبل إدارة المدرسة. يمكنك الاطلاع على البيانات دون تعديل.</span>
                </div>
              )}

              {saveSuccessMsg && (
                <div style={{ background: 'rgba(56, 161, 105, 0.14)', border: '1px solid #16a34a', color: '#15803d', padding: '12px 16px', borderRadius: '12px', fontSize: '0.9rem', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <CheckCircle2 size={20} />
                    <span>{saveSuccessMsg}</span>
                  </div>
                  <button type="button" onClick={() => setSaveSuccessMsg('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}>
                    <X size={16} />
                  </button>
                </div>
              )}

              {/* Saved Evidences List (Unlimited per Indicator) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1rem', fontWeight: 'bold', color: 'var(--color-primary-dark)' }}>
                    <FolderPlus size={20} />
                    <span>الشواهد والأدلة المرفقة ({currentIndicatorItems.length})</span>
                  </div>

                  {canEditSelectedIndicator && !showAddForm && (
                    <button
                      type="button"
                      onClick={handleStartAddNew}
                      className="btn btn-primary btn-sm"
                      style={{ borderRadius: '10px' }}
                    >
                      <Plus size={16} />
                      <span>إضافة شاهد جديد لهذا المؤشر</span>
                    </button>
                  )}
                </div>

                {currentIndicatorItems.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {currentIndicatorItems.map((item, idx) => {
                      const files = item.files || [];
                      const imageFiles = files.filter((f) => f.fileType === 'image' && (f.fileData || f.fileUrl));
                      const docFiles = files.filter((f) => f.fileType !== 'image');

                      return (
                        <div
                          key={item.id || idx}
                          style={{
                            background: '#ffffff',
                            border: '1px solid #cbd5e1',
                            borderRadius: '16px',
                            padding: '16px 18px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '12px',
                            boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <span style={{ background: 'var(--color-primary-dark)', color: '#fff', fontSize: '0.74rem', fontWeight: 800, padding: '2px 10px', borderRadius: '8px' }}>
                                  شاهد #{idx + 1}
                                </span>
                                <strong style={{ color: '#0f172a', fontSize: '1rem' }}>
                                  {item.title || `توثيق المؤشر ${selectedIndicator.code}`}
                                </strong>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', fontSize: '0.78rem', color: '#64748b', marginTop: '6px' }}>
                                {item.targetGroup && <span>الفئة: <strong>{item.targetGroup}</strong></span>}
                                {item.docDate && <span>التاريخ: <strong>{item.docDate}</strong></span>}
                                {item.teacherName && <span>الموثق: <strong>{item.teacherName}</strong></span>}
                              </div>
                            </div>

                            {canEditSelectedIndicator && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <button
                                  type="button"
                                  onClick={() => handleEditItem(item)}
                                  style={{ background: '#eff6ff', color: '#2563eb', border: '1px solid #bfdbfe', padding: '6px 12px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px' }}
                                >
                                  <Edit3 size={14} />
                                  <span>تعديل</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteItem(item)}
                                  style={{ background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca', padding: '6px 10px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                                >
                                  <Trash2 size={14} />
                                  <span>حذف</span>
                                </button>
                              </div>
                            )}
                          </div>

                          {item.description && (
                            <p style={{ margin: 0, fontSize: '0.9rem', color: '#334155', lineHeight: '1.7', whiteSpace: 'pre-line', background: '#f8fafc', padding: '10px 14px', borderRadius: '10px' }}>
                              {item.description}
                            </p>
                          )}

                          {item.linkUrl && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem' }}>
                              <ExternalLink size={15} color="#0284c7" />
                              <a href={item.linkUrl} target="_blank" rel="noreferrer" style={{ color: '#0284c7', textDecoration: 'underline', wordBreak: 'break-all' }}>
                                {item.linkUrl}
                              </a>
                            </div>
                          )}

                          {/* Images Grid Preview */}
                          {imageFiles.length > 0 && (
                            <div
                              className="excellence-evidence-images-grid"
                              style={{
                                gridTemplateColumns:
                                  imageFiles.length === 1
                                    ? 'minmax(0, 320px)'
                                    : imageFiles.length === 2
                                      ? 'repeat(2, minmax(0, 1fr))'
                                      : 'repeat(auto-fill, minmax(160px, 1fr))'
                              }}
                            >
                              {imageFiles.map((f, fIdx) => (
                                <div key={f.id || fIdx} style={{ border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden', background: '#f8fafc', display: 'flex', flexDirection: 'column' }}>
                                  {f.fileData ? (
                                    <img
                                      src={f.fileData}
                                      alt={f.fileName}
                                      style={{ width: '100%', height: '140px', objectFit: 'cover', display: 'block' }}
                                    />
                                  ) : (
                                    <div style={{ height: '110px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b' }}>
                                      <ImageIcon size={28} />
                                    </div>
                                  )}
                                  <div style={{ padding: '6px 8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', fontSize: '0.75rem', borderTop: '1px solid #e2e8f0' }}>
                                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#334155', fontWeight: 600 }}>{f.fileName}</span>
                                    {f.fileUrl && (
                                      <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                                        <a href={f.fileUrl} target="_blank" rel="noreferrer" style={{ color: '#0284c7', fontWeight: 700, textDecoration: 'none' }}>معاينة</a>
                                        <span>•</span>
                                        <button type="button" onClick={() => downloadFile(f.fileUrl, f.fileName)} style={{ background: 'none', border: 'none', color: '#0f766e', fontWeight: 700, cursor: 'pointer', padding: 0, fontSize: '0.75rem' }}>تحميل</button>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Non-Image Documents List */}
                          {docFiles.length > 0 && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                              {docFiles.map((f, fIdx) => (
                                <div key={f.id || fIdx} style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(99, 178, 198, 0.1)', border: '1px solid rgba(99, 178, 198, 0.3)', padding: '6px 12px', borderRadius: '10px', fontSize: '0.82rem' }}>
                                  <FileText size={15} color="var(--color-primary-dark)" />
                                  <span style={{ fontWeight: 700, color: '#0f172a' }}>{f.fileName}</span>
                                  {f.fileUrl && (
                                    <>
                                      <a href={f.fileUrl} target="_blank" rel="noreferrer" style={{ color: '#0284c7', fontWeight: 700, textDecoration: 'none' }}>معاينة</a>
                                      <button type="button" onClick={() => downloadFile(f.fileUrl, f.fileName)} style={{ background: '#0f766e', color: '#fff', border: 'none', padding: '2px 8px', borderRadius: '6px', cursor: 'pointer', fontSize: '0.74rem', fontWeight: 700 }}>تحميل</button>
                                    </>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Add / Edit Evidence Form */}
              {canEditSelectedIndicator && showAddForm && (
                <form
                  onSubmit={handleSaveEvidenceItem}
                  style={{
                    background: '#f8fafc',
                    border: '1.5px solid rgba(99, 178, 198, 0.45)',
                    borderRadius: '18px',
                    padding: '20px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '16px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.98rem', fontWeight: 'bold', color: 'var(--color-primary-dark)' }}>
                      <FileCheck size={20} />
                      <span>{formData.id ? 'تعديل الشاهد' : 'إضافة شاهد جديد للمؤشر'}</span>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => {
                          setFormData((prev) => ({
                            ...prev,
                            description: selectedIndicator.defaultEvidence || '',
                            targetGroup: selectedIndicator.defaultTargetGroup || ''
                          }));
                        }}
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: '0.78rem', padding: '5px 12px' }}
                      >
                        <Sparkles size={14} />
                        <span>استيراد النموذج الإرشادي</span>
                      </button>

                      {currentIndicatorItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowAddForm(false)}
                          style={{ background: '#e2e8f0', color: '#334155', border: 'none', padding: '5px 12px', borderRadius: '8px', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 700 }}
                        >
                          إلغاء
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ display: 'block', marginBottom: '6px', fontWeight: 'bold' }}>
                      عنوان الشاهد / النشاط
                    </label>
                    <input
                      type="text"
                      value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      placeholder="مثال: تقرير مبادرة الانضباط المدرسي - الفصل الأول"
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ display: 'block', marginBottom: '6px', fontWeight: 'bold' }}>
                      تفاصيل ووصف الشاهد والإنجاز *
                    </label>
                    <textarea
                      rows={5}
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      placeholder="أدخل تفاصيل الشواهد والإنجازات المنفذة..."
                      style={{
                        width: '100%',
                        padding: '12px 14px',
                        border: '1px solid rgba(99, 178, 198, 0.4)',
                        borderRadius: '12px',
                        background: '#fff',
                        fontFamily: "'Cairo', sans-serif",
                        fontSize: '0.94rem',
                        lineHeight: '1.6',
                        resize: 'vertical'
                      }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label>الفئة المستهدفة / الجهة</label>
                      <input
                        type="text"
                        value={formData.targetGroup}
                        onChange={(e) => setFormData({ ...formData, targetGroup: e.target.value })}
                        placeholder="مثال: المعلمون، الطلاب، أولياء الأمور"
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label>تاريخ التوثيق</label>
                      <input
                        type="date"
                        value={formData.docDate}
                        onChange={(e) => setFormData({ ...formData, docDate: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>رابط خارجي للشاهد (Google Drive / رابط سحابي)</label>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <input
                        type="url"
                        value={formData.linkUrl}
                        onChange={(e) => setFormData({ ...formData, linkUrl: e.target.value })}
                        placeholder="https://drive.google.com/..."
                        style={{ direction: 'ltr', textAlign: 'left' }}
                      />
                      {formData.linkUrl && (
                        <a
                          href={formData.linkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-secondary btn-sm"
                          style={{ whiteSpace: 'nowrap', textDecoration: 'none' }}
                        >
                          <ExternalLink size={15} />
                          <span>فتح</span>
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Multi-File Upload Box */}
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>إرفاق صور ومستندات الشاهد (يمكنك اختيار أكثر من صورة أو ملف دفعة واحدة)</label>
                    <div style={{ background: '#fff', border: '2px dashed rgba(99, 178, 198, 0.45)', padding: '16px', borderRadius: '14px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                        <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', margin: 0 }}>
                          <Upload size={16} />
                          <span>اختيار صور أو ملفات (متعدد)</span>
                          <input
                            type="file"
                            multiple
                            onChange={handleFilesChange}
                            accept="image/*,application/pdf,.doc,.docx,.ppt,.pptx"
                            style={{ display: 'none' }}
                          />
                        </label>

                        {isUploadingFile ? (
                          <span style={{ color: 'var(--color-primary-dark)', fontWeight: 'bold', fontSize: '0.86rem' }}>
                            جاري رفع المرفقات ومزامنتها... {uploadProgress}%
                          </span>
                        ) : (
                          <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
                            متاح رفع عدد غير محدود من الصور وملفات PDF والمستندات (حتى 25 ميجابايت للملف)
                          </span>
                        )}
                      </div>

                      {formData.files && formData.files.length > 0 && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '10px' }}>
                          {formData.files.map((f, fIdx) => (
                            <div key={f.id || fIdx} style={{ border: '1px solid #cbd5e1', borderRadius: '10px', padding: '8px', background: '#f8fafc', position: 'relative', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                              <button
                                type="button"
                                onClick={() => removeDraftFile(f.id)}
                                title="إزالة المرفق"
                                style={{ position: 'absolute', top: '4px', left: '4px', background: 'rgba(220, 38, 38, 0.9)', color: '#fff', border: 'none', borderRadius: '50%', width: '22px', height: '22px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                              >
                                <X size={13} />
                              </button>
                              {f.fileType === 'image' && f.fileData ? (
                                <img src={f.fileData} alt={f.fileName} style={{ width: '100%', height: '90px', objectFit: 'cover', borderRadius: '6px' }} />
                              ) : (
                                <div style={{ height: '70px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-primary-dark)' }}>
                                  <FileText size={28} />
                                </div>
                              )}
                              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#334155', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {f.fileName}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px', paddingTop: '10px', borderTop: '1px solid #e2e8f0' }}>
                    <button
                      type="submit"
                      disabled={isSavingFirestore || isUploadingFile}
                      className="btn btn-primary"
                    >
                      <Save size={18} />
                      <span>{isSavingFirestore ? 'جاري الحفظ...' : formData.id ? 'حفظ التعديلات' : 'حفظ ومصادقة الشاهد'}</span>
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : (
            <div style={{ textAlign: 'center', padding: '50px', color: 'var(--color-text-muted)' }}>
              <Award size={48} color="var(--color-primary)" style={{ marginBottom: '12px' }} />
              <p>اختر مؤشراً من القائمة الجانبية لإدارة وتعبئة الشواهد والأدلة.</p>
            </div>
          )}
        </div>
      </div>

      {/* Permissions Modal (Preserved 100%) */}
      {showPermissionsModal && (
        <ExcellencePermissionsModal
          schoolId={schoolId}
          onClose={() => setShowPermissionsModal(false)}
        />
      )}

      {/* Print & Preview Modal (Updated with Unlimited Evidences & Smart Multi-Image Grid) */}
      {showPrintModal && (
        <PrintExcellenceModal
          excellenceData={excellenceData}
          evidences={evidences}
          evidenceItemsByIndicator={mergedEvidenceItemsMap}
          schoolName={effectiveSchoolName}
          userData={userData}
          onClose={() => setShowPrintModal(false)}
        />
      )}
    </div>
  );
}
