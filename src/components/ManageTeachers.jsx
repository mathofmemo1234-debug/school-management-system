import React, { useState, useEffect } from 'react';
import { db, createSecondaryAuthUser } from '../firebase';
import { collection, addDoc, onSnapshot, doc, updateDoc, deleteDoc, getDocs, query, where } from 'firebase/firestore';
import { X, Edit, Trash2, FileText, Award, Shield } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import CertificateLetterModal from './CertificateLetterModal';
import PrintPortfolioModal from './PrintPortfolioModal';
import NationalitySelect from './NationalitySelect';
import GamificationBadge from './GamificationBadge';
import TeacherSubjectSelector from './TeacherSubjectSelector';
import ExcellencePermissionsModal from './ExcellencePermissionsModal';
import { calculateTeacherActivity } from '../utils/gamificationEngine';

export default function ManageTeachers({ schoolId, showExcellencePermissions = false, excellenceOnly = false }) {
  const { t } = useLanguage();
  const [teachers, setTeachers] = useState([]);
  const [isAdding, setIsAdding] = useState(false);
  const [isBulkAdding, setIsBulkAdding] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState(null);
  const [printingLetterTeacher, setPrintingLetterTeacher] = useState(null);
  const [printingPortfolioTeacher, setPrintingPortfolioTeacher] = useState(null);
  const [showPermissionsModal, setShowPermissionsModal] = useState(false);

  // Single Add
  const [name, setName] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [subject, setSubject] = useState('');
  const [selectedSubjects, setSelectedSubjects] = useState([]);
  const [availableSubjects, setAvailableSubjects] = useState([]);
  const [nationality, setNationality] = useState('سعودي');
  const [isSaving, setIsSaving] = useState(false);
  const [teacherActivityMap, setTeacherActivityMap] = useState({});

  // Bulk Add
  const [bulkData, setBulkData] = useState('');

  // Load school subjects for dropdown selection
  useEffect(() => {
    if (!schoolId) return;
    const qSub = schoolId === 'ALL' ? collection(db, 'subjects') : query(collection(db, 'subjects'), where('schoolId', '==', schoolId));
    const unsubSub = onSnapshot(qSub, (snap) => {
      const dbSubs = snap.docs.map(d => d.data()?.name?.trim()).filter(Boolean);
      setAvailableSubjects(dbSubs);
    });
    return () => unsubSub();
  }, [schoolId]);

  useEffect(() => {
    if (!schoolId) return;
    const q = query(collection(db, 'teachers'), where('schoolId', '==', schoolId));
    const unsub = onSnapshot(q, async (snap) => {
      const raw = snap.docs.map(d => ({ id: d.id, ...d.data() }));

      let localCustom = [];
      try {
        localCustom = JSON.parse(localStorage.getItem('msc_custom_teachers') || '[]');
      } catch (e) {}

      const combined = [...raw];
      for (const loc of localCustom) {
        if (!loc.schoolId || loc.schoolId === schoolId) {
          const exists = combined.some(item => (item.nationalId && String(item.nationalId).trim() === String(loc.nationalId).trim()));
          if (!exists) combined.push({ id: `local_${loc.nationalId}`, ...loc });
        }
      }

      const unique = [];
      const seen = new Map();
      const duplicatesToDelete = [];

      for (const tItem of combined) {
        const nid = (tItem.nationalId || tItem.id || '').trim();
        if (!seen.has(nid)) {
          seen.set(nid, tItem);
          unique.push(tItem);
        } else {
          if (tItem.id && !tItem.id.startsWith('local_')) duplicatesToDelete.push(tItem.id);
        }
      }

      if (duplicatesToDelete.length > 0) {
        for (const dupId of duplicatesToDelete) {
          try {
            await deleteDoc(doc(db, 'teachers', dupId));
          } catch (e) {
            console.warn('Auto cleanup duplicate teacher error:', e);
          }
        }
      }

      setTeachers(unique);
    });
    return () => unsub();
  }, [schoolId]);

  // Compute Gamification Points for Teachers (skipped in standalone Excellence mode)
  useEffect(() => {
    if (excellenceOnly || !schoolId || teachers.length === 0) return;

    const qPrep = schoolId === 'ALL' ? collection(db, 'preparations') : query(collection(db, 'preparations'), where('schoolId', '==', schoolId));
    const qPrepOld = schoolId === 'ALL' ? collection(db, 'lesson_preparations') : query(collection(db, 'lesson_preparations'), where('schoolId', '==', schoolId));
    const qPlans = schoolId === 'ALL' ? collection(db, 'weekly_plans') : query(collection(db, 'weekly_plans'), where('schoolId', '==', schoolId));
    const qAssign = schoolId === 'ALL' ? collection(db, 'assignments') : query(collection(db, 'assignments'), where('schoolId', '==', schoolId));
    const qExams = schoolId === 'ALL' ? collection(db, 'exams') : query(collection(db, 'exams'), where('schoolId', '==', schoolId));
    const qMat = schoolId === 'ALL' ? collection(db, 'materials') : query(collection(db, 'materials'), where('schoolId', '==', schoolId));
    const qAtt = schoolId === 'ALL' ? collection(db, 'attendance') : query(collection(db, 'attendance'), where('schoolId', '==', schoolId));

    Promise.all([
      getDocs(qPrep),
      getDocs(qPrepOld),
      getDocs(qPlans),
      getDocs(qAssign),
      getDocs(qExams),
      getDocs(qMat),
      getDocs(qAtt)
    ]).then(([snapPrep, snapPrepOld, snapPlans, snapAssign, snapExams, snapMat, snapAtt]) => {
      const preps = [...snapPrep.docs.map(d => d.data()), ...snapPrepOld.docs.map(d => d.data())];
      const plans = snapPlans.docs.map(d => d.data());
      const assigns = snapAssign.docs.map(d => d.data());
      const exams = snapExams.docs.map(d => d.data());
      const mats = snapMat.docs.map(d => d.data());
      const atts = snapAtt.docs.map(d => d.data());

      const map = {};
      teachers.forEach(tItem => {
        map[tItem.id] = calculateTeacherActivity({
          teacherId: tItem.id,
          teacherEmail: tItem.email || `${tItem.nationalId}@school.local`,
          preparations: preps,
          weeklyPlans: plans,
          assignments: assigns,
          exams: exams,
          materials: mats,
          attendanceLogs: atts
        });
      });
      setTeacherActivityMap(map);
    });
  }, [excellenceOnly, teachers, schoolId]);

  const handleSaveSingle = async (e) => {
    e.preventDefault();
    const nid = nationalId.trim();
    const tName = name.trim();
    const subjsList = selectedSubjects.length > 0 ? selectedSubjects : (subject.trim() ? [subject.trim()] : []);
    const tSubj = subjsList.join('، ');

    if (!tName || !nid) return;
    if (subjsList.length === 0) {
      alert('يرجى إسناد مادة واحدة على الأقل للمعلم (من القائمة أو كتابتها يدوياً).');
      return;
    }

    setIsSaving(true);
    try {
      const tCheck = await getDocs(query(collection(db, 'teachers'), where('nationalId', '==', nid)));
      if (!tCheck.empty) {
        alert('عذراً: يوجد معلم مسجل مسبقاً برقم الهوية هذا في النظام!');
        setIsSaving(false);
        return;
      }

      const sCheck = await getDocs(query(collection(db, 'students'), where('nationalId', '==', nid)));
      if (!sCheck.empty) {
        alert('عذراً: رقم الهوية هذا مسجل مسبقاً لطالب في النظام. لا يمكن استخدام نفس الرقم للمعلم!');
        setIsSaving(false);
        return;
      }

      const uCheck = await getDocs(query(collection(db, 'users'), where('nationalId', '==', nid)));
      if (!uCheck.empty) {
        await Promise.all(uCheck.docs.map(d => deleteDoc(doc(db, 'users', d.id))));
      }

      const fakeEmail = `${nid}@school.local`;
      const tNat = nationality.trim() || 'سعودي';
      const teacherData = {
        name: tName,
        nationalId: nid,
        email: fakeEmail,
        subject: tSubj,
        subjects: subjsList,
        nationality: tNat,
        role: 'teacher',
        schoolId,
        password: nid,
        createdAt: new Date()
      };

      try {
        const passToSet = nid.length >= 6 ? nid : `${nid}00`;
        await createSecondaryAuthUser(fakeEmail, passToSet, teacherData);
      } catch (authErr) {
        console.warn('Teacher secondary auth notice:', authErr);
      }

      await addDoc(collection(db, 'teachers'), teacherData);
      await addDoc(collection(db, 'users'), {
        nationalId: nid,
        email: fakeEmail,
        role: 'teacher',
        name: tName,
        subject: tSubj,
        subjects: subjsList,
        nationality: tNat,
        password: nid,
        schoolId
      });

      try {
        const saved = JSON.parse(localStorage.getItem('msc_custom_teachers') || '[]');
        const updated = [teacherData, ...saved.filter(tItem => String(tItem.nationalId).trim() !== nid)];
        localStorage.setItem('msc_custom_teachers', JSON.stringify(updated));
      } catch (lsErr) {
        console.warn('Could not save teacher to localStorage:', lsErr);
      }

      setIsAdding(false);
      setName(''); setNationalId(''); setSubject(''); setSelectedSubjects([]); setNationality('سعودي');
      alert('✅ تمت إضافة المعلم بنجاح.');
    } catch (err) {
      console.error(err);
      alert(t('adminDashboard.saveError'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveBulk = async (e) => {
    e.preventDefault();
    if (!bulkData.trim()) return;
    setIsSaving(true);

    try {
      const lines = bulkData.trim().split('\n');
      let addedCount = 0;
      let skippedIds = [];
      const newTeachers = [];

      for (let line of lines) {
        const parts = line.split(/[\t,]/).map(s => s.trim());
        if (parts.length >= 2) {
          const tId = parts[0];
          const tName = parts[1];
          const tSubj = parts[2] || '';

          if (tId && tName) {
            const uCheck = await getDocs(query(collection(db, 'users'), where('nationalId', '==', tId)));
            const tCheck = await getDocs(query(collection(db, 'teachers'), where('nationalId', '==', tId)));
            const sCheck = await getDocs(query(collection(db, 'students'), where('nationalId', '==', tId)));

            if (!uCheck.empty || !tCheck.empty || !sCheck.empty) {
              skippedIds.push(tId);
              continue;
            }

            const fakeEmail = `${tId}@school.local`;
            const teacherData = {
              name: tName,
              nationalId: tId,
              email: fakeEmail,
              subject: tSubj,
              role: 'teacher',
              schoolId,
              password: tId,
              createdAt: new Date()
            };

            try {
              const passToSet = tId.length >= 6 ? tId : `${tId}00`;
              await createSecondaryAuthUser(fakeEmail, passToSet, teacherData);
            } catch (authErr) {
              console.warn('Bulk teacher secondary auth notice:', authErr);
            }

            await addDoc(collection(db, 'teachers'), teacherData);
            await addDoc(collection(db, 'users'), {
              nationalId: tId,
              email: fakeEmail,
              role: 'teacher',
              name: tName,
              subject: tSubj,
              password: tId,
              schoolId
            });

            newTeachers.push(teacherData);
            addedCount++;
          }
        }
      }

      if (newTeachers.length > 0) {
        try {
          const saved = JSON.parse(localStorage.getItem('msc_custom_teachers') || '[]');
          const updated = [...newTeachers, ...saved];
          localStorage.setItem('msc_custom_teachers', JSON.stringify(updated));
        } catch (lsErr) {}
      }

      setIsBulkAdding(false);
      setBulkData('');

      let msg = `تمت إضافة ${addedCount} معلم بنجاح.`;
      if (skippedIds.length > 0) {
        msg += `\n⚠️ تم تخطي الأرقام التالية لأنها مسجلة مسبقاً ولا يسمح بتكرارها:\n${skippedIds.join(', ')}`;
      }
      alert(msg);
    } catch (err) {
      console.error(err);
      alert(t('adminDashboard.bulkUploadError'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id, tNationalId) => {
    if (!window.confirm(t('adminDashboard.confirmDeleteTeacher'))) return;
    const cleanNid = tNationalId ? String(tNationalId).trim() : '';
    setTeachers(prev => prev.filter(tItem => tItem.id !== id && (!cleanNid || String(tItem.nationalId).trim() !== cleanNid)));
    try {
      if (id && !id.startsWith('local_')) {
        await deleteDoc(doc(db, 'teachers', id)).catch(err => console.warn(err));
      }
      if (cleanNid) {
        const queries = [
          query(collection(db, 'teachers'), where('nationalId', '==', cleanNid))
        ];
        if (!isNaN(cleanNid)) queries.push(query(collection(db, 'teachers'), where('nationalId', '==', Number(cleanNid))));
        for (const q of queries) {
          try {
            const tSnap = await getDocs(q);
            await Promise.all(tSnap.docs.map(d => deleteDoc(doc(db, 'teachers', d.id))));
          } catch (e) {}
        }
        const uQueries = [
          query(collection(db, 'users'), where('nationalId', '==', cleanNid))
        ];
        if (!isNaN(cleanNid)) uQueries.push(query(collection(db, 'users'), where('nationalId', '==', Number(cleanNid))));
        for (const q of uQueries) {
          try {
            const uSnap = await getDocs(q);
            await Promise.all(uSnap.docs.map(d => deleteDoc(doc(db, 'users', d.id))));
          } catch (e) {}
        }
        try {
          const saved = JSON.parse(localStorage.getItem('msc_custom_teachers') || '[]');
          const updated = saved.filter(tItem => String(tItem.nationalId).trim() !== cleanNid);
          localStorage.setItem('msc_custom_teachers', JSON.stringify(updated));
        } catch (lsErr) {}
      }
      alert('✅ تم حذف المعلم بنجاح');
    } catch (err) {
      console.error(err);
      alert(t('adminDashboard.deleteError'));
    }
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!editingTeacher) return;
    setIsSaving(true);
    try {
      const updatedName = editingTeacher.name?.trim() || '';
      const oldNid = String(editingTeacher.originalNationalId || editingTeacher.nationalId || '').trim();
      const newNid = String(editingTeacher.nationalId || '').trim();
      const updatedSubjs = editingTeacher.selectedSubjects || (editingTeacher.subject ? editingTeacher.subject.split(/[,،]+/).map(s => s.trim()).filter(Boolean) : []);
      const updatedSubjStr = updatedSubjs.join('، ');
      const updatedWhatsapp = editingTeacher.whatsapp?.trim() || '';
      const updatedNat = editingTeacher.nationality?.trim() || 'سعودي';

      if (!updatedName || !newNid) {
        alert('يرجى إدخال اسم ورقم المعلم.');
        setIsSaving(false);
        return;
      }

      if (updatedSubjs.length === 0) {
        alert('يرجى إسناد مادة واحدة على الأقل للمعلم.');
        setIsSaving(false);
        return;
      }

      if (newNid !== oldNid) {
        const tCheck = await getDocs(query(collection(db, 'teachers'), where('nationalId', '==', newNid)));
        const sCheck = await getDocs(query(collection(db, 'students'), where('nationalId', '==', newNid)));
        const otherTeacher = tCheck.docs.find(d => d.id !== editingTeacher.id);
        if (otherTeacher || !sCheck.empty) {
          alert('عذراً: رقم المعلم / الهوية الجديد مسجل مسبقاً لمستخدم آخر في النظام!');
          setIsSaving(false);
          return;
        }
      }

      const updatedData = {
        name: updatedName,
        nationalId: newNid,
        email: `${newNid}@school.local`,
        subject: updatedSubjStr,
        subjects: updatedSubjs,
        whatsapp: updatedWhatsapp,
        nationality: updatedNat
      };

      await updateDoc(doc(db, 'teachers', editingTeacher.id), updatedData);

      if (oldNid) {
        const tSnap = await getDocs(query(collection(db, 'teachers'), where('nationalId', '==', oldNid)));
        await Promise.all(tSnap.docs.map(async (d) => {
          if (d.id !== editingTeacher.id) {
            await updateDoc(doc(db, 'teachers', d.id), updatedData);
          }
        }));

        const snap = await getDocs(query(collection(db, 'users'), where('nationalId', '==', oldNid)));
        await Promise.all(snap.docs.map(async (d) => await updateDoc(doc(db, 'users', d.id), {
          name: updatedName,
          nationalId: newNid,
          email: `${newNid}@school.local`,
          subject: updatedSubjStr,
          subjects: updatedSubjs,
          nationality: updatedNat,
          whatsapp: updatedWhatsapp
        })));

        try {
          const saved = JSON.parse(localStorage.getItem('msc_custom_teachers') || '[]');
          const updated = saved.map(tItem => {
            if (String(tItem.nationalId).trim() === oldNid || tItem.id === editingTeacher.id) {
              return { ...tItem, ...updatedData };
            }
            return tItem;
          });
          localStorage.setItem('msc_custom_teachers', JSON.stringify(updated));
        } catch (lsErr) {}
      }

      setEditingTeacher(null);
      alert('✅ تم حفظ كافة تعديلات المعلم بنجاح.');
    } catch (err) {
      console.error(err);
      alert(t('adminDashboard.updateError'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="glass-panel" style={{ padding: '24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
        <h2 style={{ margin: 0 }}>{t('adminDashboard.manageTeachersTitle')}</h2>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {showExcellencePermissions && (
            <button
              type="button"
              className="btn"
              style={{ background: 'rgba(245, 158, 11, 0.14)', color: '#b45309', border: '1px solid rgba(245, 158, 11, 0.35)' }}
              onClick={() => setShowPermissionsModal(true)}
            >
              <Shield size={17} />
              <span>صلاحيات التميز للمعلمين</span>
            </button>
          )}
          <button
            type="button"
            className="btn"
            style={{ background: 'var(--color-surface, #fff)', color: 'var(--color-primary-dark)', border: '1px solid var(--color-border, #cbd5e1)' }}
            onClick={() => setIsBulkAdding(true)}
          >
            {t('adminDashboard.bulkUpload')}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setIsAdding(true)}>
            {t('adminDashboard.addNewTeacher')}
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gap: '12px' }}>
        {teachers.length === 0 ? (
          <p style={{ color: 'var(--color-text-muted)' }}>{t('adminDashboard.noTeachersAdded')}</p>
        ) : (
          teachers.map(tData => (
            <div key={tData.id} style={{ padding: '16px', background: 'white', borderRadius: '12px', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <h3 style={{ margin: '0 0 8px 0', color: 'var(--color-primary-dark)', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  {tData.name}
                  <span style={{
                    fontSize: '13px',
                    fontWeight: '600',
                    color: 'var(--color-primary-dark)',
                    background: 'rgba(99, 178, 198, 0.15)',
                    padding: '2px 10px',
                    borderRadius: '12px'
                  }}>
                    {tData.subject || 'غير محدد'}
                  </span>
                  <span style={{
                    fontSize: '12px',
                    fontWeight: '600',
                    color: '#0e7490',
                    background: '#f0fdf4',
                    border: '1px solid #bbf7d0',
                    padding: '2px 8px',
                    borderRadius: '10px'
                  }}>
                    🌐 {tData.nationality || 'سعودي'}
                  </span>
                  {!excellenceOnly && (
                    <GamificationBadge
                      points={teacherActivityMap[tData.id]?.totalPoints || 0}
                      stars={teacherActivityMap[tData.id]?.stars || 1}
                      isTeacher={true}
                      size="xs"
                      breakdown={teacherActivityMap[tData.id]?.breakdown}
                    />
                  )}
                </h3>
                <p style={{ margin: 0, fontSize: '14px', color: 'var(--color-text-muted)' }}>
                  {t('adminDashboard.nationalIdLabel')}{tData.nationalId} {tData.whatsapp ? `• ${t('adminDashboard.whatsappLabel')}${tData.whatsapp}` : ''}
                </p>
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                {!excellenceOnly && (
                  <button
                    type="button"
                    onClick={() => setPrintingLetterTeacher(tData)}
                    className="btn"
                    style={{
                      background: '#f0fdf4',
                      color: '#166534',
                      border: '1px solid #bbf7d0',
                      padding: '6px 12px',
                      fontSize: '12px',
                      fontWeight: 'bold',
                      borderRadius: '8px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      cursor: 'pointer'
                    }}
                    title="طباعة مشهد تعريف معلم"
                  >
                    <FileText size={15} /> مشهد تعريف
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPrintingPortfolioTeacher(tData)}
                  className="btn"
                  style={{
                    background: '#eff6ff',
                    color: '#1d4ed8',
                    border: '1px solid #bfdbfe',
                    padding: '6px 12px',
                    fontSize: '12px',
                    fontWeight: 'bold',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    cursor: 'pointer'
                  }}
                  title="معاينة وطباعة ملف الإنجاز التربوي للمعلم"
                >
                  <Award size={15} /> ملف الإنجاز
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const curSubjs = (tData.subjects && Array.isArray(tData.subjects) && tData.subjects.length > 0)
                      ? tData.subjects
                      : (tData.subject ? tData.subject.split(/[,،]+/).map(s => s.trim()).filter(Boolean) : []);
                    setEditingTeacher({
                      ...tData,
                      originalNationalId: tData.nationalId,
                      selectedSubjects: curSubjs
                    });
                  }}
                  style={{ background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '8px', cursor: 'pointer', color: 'var(--color-primary)', padding: '6px', display: 'flex', alignItems: 'center' }}
                  title="تعديل بيانات المعلم"
                >
                  <Edit size={16} />
                </button>
                <button type="button" onClick={() => handleDelete(tData.id, tData.nationalId)} style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', cursor: 'pointer', color: '#ff4d4f', padding: '6px', display: 'flex', alignItems: 'center' }} title="حذف المعلم">
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {isAdding && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div className="glass-panel" style={{ width: '480px', maxWidth: '94vw', maxHeight: '90vh', overflowY: 'auto', padding: '24px', position: 'relative', background: '#fff' }}>
            <button type="button" onClick={() => setIsAdding(false)} style={{ position: 'absolute', top: '15px', left: '15px', background: 'none', border: 'none', cursor: 'pointer' }}><X size={20} color="var(--color-text-muted)" /></button>
            <h3 style={{ marginTop: 0, marginBottom: '20px', color: 'var(--color-primary-dark)' }}>{t('adminDashboard.addNewTeacher')}</h3>
            <form onSubmit={handleSaveSingle} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '8px', color: 'var(--color-text-muted)' }}>{t('adminDashboard.teacherName')}</label>
                <input type="text" className="input-field" value={name} onChange={e => setName(e.target.value)} placeholder={t('adminDashboard.fullNamePlaceholder')} required />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '8px', color: 'var(--color-text-muted)' }}>{t('adminDashboard.nationalId')} (رقم المعلم / الهوية)</label>
                <input type="text" className="input-field" value={nationalId} onChange={e => setNationalId(e.target.value)} placeholder="10xxxxxxxx" required />
              </div>
              <NationalitySelect value={nationality} onChange={setNationality} required />
              <TeacherSubjectSelector
                selectedSubjects={selectedSubjects}
                onChange={setSelectedSubjects}
                availableSubjects={availableSubjects}
              />
              <button type="submit" className="btn btn-primary" disabled={isSaving}>{isSaving ? t('adminDashboard.saving') : t('adminDashboard.saveData')}</button>
            </form>
          </div>
        </div>
      )}

      {editingTeacher && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div className="glass-panel" style={{ width: '480px', maxWidth: '94vw', maxHeight: '90vh', overflowY: 'auto', padding: '24px', position: 'relative', background: '#fff' }}>
            <button type="button" onClick={() => setEditingTeacher(null)} style={{ position: 'absolute', top: '15px', left: '15px', background: 'none', border: 'none', cursor: 'pointer' }}><X size={20} color="var(--color-text-muted)" /></button>
            <h3 style={{ marginTop: 0, marginBottom: '20px', color: 'var(--color-primary-dark)' }}>{t('adminDashboard.editTeacherTitle')}</h3>
            <form onSubmit={handleUpdate} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '8px', color: 'var(--color-text-muted)' }}>{t('adminDashboard.teacherName')}</label>
                <input type="text" className="input-field" value={editingTeacher.name} onChange={e => setEditingTeacher({ ...editingTeacher, name: e.target.value })} placeholder={t('adminDashboard.fullNamePlaceholder')} required />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '8px', color: 'var(--color-text-muted)' }}>رقم المعلم / الهوية الوطنية (قابل للتعديل)</label>
                <input
                  type="text"
                  className="input-field"
                  value={editingTeacher.nationalId || ''}
                  onChange={e => setEditingTeacher({ ...editingTeacher, nationalId: e.target.value })}
                  placeholder="10xxxxxxxx"
                  required
                />
              </div>
              <NationalitySelect
                value={editingTeacher.nationality || 'سعودي'}
                onChange={val => setEditingTeacher({ ...editingTeacher, nationality: val })}
              />
              <TeacherSubjectSelector
                selectedSubjects={editingTeacher.selectedSubjects || []}
                onChange={subs => setEditingTeacher({ ...editingTeacher, selectedSubjects: subs, subject: subs.join('، ') })}
                availableSubjects={availableSubjects}
              />
              <div>
                <label style={{ display: 'block', marginBottom: '8px', color: 'var(--color-text-muted)' }}>{t('adminDashboard.whatsappOptional')}</label>
                <input type="text" className="input-field" value={editingTeacher.whatsapp || ''} onChange={e => setEditingTeacher({ ...editingTeacher, whatsapp: e.target.value })} placeholder={t('adminDashboard.whatsappPlaceholder')} />
              </div>
              <button type="submit" className="btn btn-primary" disabled={isSaving}>{isSaving ? t('adminDashboard.saving') : t('adminDashboard.saveChanges')}</button>
            </form>
          </div>
        </div>
      )}

      {isBulkAdding && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div className="glass-panel" style={{ width: '500px', maxWidth: '94vw', padding: '24px', position: 'relative', background: '#fff' }}>
            <button type="button" onClick={() => setIsBulkAdding(false)} style={{ position: 'absolute', top: '15px', left: '15px', background: 'none', border: 'none', cursor: 'pointer' }}><X size={20} color="var(--color-text-muted)" /></button>
            <h3 style={{ marginTop: 0, marginBottom: '10px', color: 'var(--color-primary-dark)' }}>{t('adminDashboard.bulkUploadTeachersTitle')}</h3>
            <p style={{ fontSize: '14px', color: 'var(--color-text-muted)', marginBottom: '15px' }}>
              {t('adminDashboard.bulkUploadTeachersInstruction1')}<br />
              {t('adminDashboard.requiredOrder')}<strong>{t('adminDashboard.idNameSubject')}</strong>{t('adminDashboard.separatedByCommaOrTab')}
            </p>
            <form onSubmit={handleSaveBulk} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <textarea
                className="input-field"
                rows="10"
                value={bulkData}
                onChange={e => setBulkData(e.target.value)}
                placeholder="1010101010, أحمد محمد, رياضيات&#10;1020202020, خالد عبدالله, علوم"
                required
                style={{ resize: 'none' }}
              />
              <button type="submit" className="btn btn-primary" disabled={isSaving}>{isSaving ? t('adminDashboard.uploading') : t('adminDashboard.uploadData')}</button>
            </form>
          </div>
        </div>
      )}

      {printingLetterTeacher && (
        <CertificateLetterModal person={printingLetterTeacher} type="teacher" onClose={() => setPrintingLetterTeacher(null)} />
      )}

      {printingPortfolioTeacher && (
        <PrintPortfolioModal
          role="teacher"
          userData={printingPortfolioTeacher}
          schoolName={printingPortfolioTeacher?.schoolName}
          onClose={() => setPrintingPortfolioTeacher(null)}
        />
      )}

      {showPermissionsModal && (
        <ExcellencePermissionsModal
          schoolId={schoolId}
          onClose={() => setShowPermissionsModal(false)}
        />
      )}
    </div>
  );
}
