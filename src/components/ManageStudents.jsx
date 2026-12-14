import React, { useState, useEffect, useMemo } from 'react';
import { db, createSecondaryAuthUser } from '../firebase';
import { collection, addDoc, onSnapshot, doc, updateDoc, deleteDoc, getDocs, query, where } from 'firebase/firestore';
import { X, Edit, Trash2, Award, Search, UserPlus, Upload, ClipboardCheck } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import PrintPortfolioModal from './PrintPortfolioModal';
import NationalitySelect from './NationalitySelect';

export default function ManageStudents({ schoolId, onOpenStudentExcellence, onOpenRemedialPlan }) {
  const { t } = useLanguage();
  const [students, setStudents] = useState([]);
  const [classesList, setClassesList] = useState([]);
  const [isAdding, setIsAdding] = useState(false);
  const [isBulkAdding, setIsBulkAdding] = useState(false);
  const [editingStudent, setEditingStudent] = useState(null);
  const [printingPortfolioStudent, setPrintingPortfolioStudent] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterClass, setFilterClass] = useState('');

  // Single Add
  const [name, setName] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [studentClass, setStudentClass] = useState('');
  const [nationality, setNationality] = useState('سعودي');
  const [isSaving, setIsSaving] = useState(false);

  // Bulk Add
  const [bulkData, setBulkData] = useState('');

  useEffect(() => {
    if (!schoolId) return;
    const qStudents =
      !schoolId || schoolId === 'ALL'
        ? collection(db, 'students')
        : query(collection(db, 'students'), where('schoolId', '==', schoolId));
    const qClasses =
      !schoolId || schoolId === 'ALL'
        ? collection(db, 'classes')
        : query(collection(db, 'classes'), where('schoolId', '==', schoolId));

    const unsubStudents = onSnapshot(qStudents, (snap) => {
      const raw = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

      let deletedList = [];
      try {
        deletedList = JSON.parse(localStorage.getItem('msc_deleted_students') || '[]');
      } catch {}
      const deletedSet = new Set(deletedList.map((x) => String(x).trim()));

      let localCustom = [];
      try {
        localCustom = JSON.parse(localStorage.getItem('msc_custom_students') || '[]');
      } catch {}

      const combined = [...raw];
      for (const loc of localCustom) {
        if (!loc.schoolId || loc.schoolId === schoolId || schoolId === 'ALL') {
          const locNid = loc.nationalId ? String(loc.nationalId).trim() : '';
          const exists = combined.some(
            (item) => item.nationalId && String(item.nationalId).trim() === locNid
          );
          if (!exists && !deletedSet.has(locNid)) {
            combined.push({ id: `local_${loc.nationalId}`, ...loc });
          }
        }
      }

      const unique = [];
      const seen = new Map();
      for (const s of combined) {
        const nid = (s.nationalId || s.id || '').trim();
        const sId = (s.id || '').trim();
        if (deletedSet.has(nid) || deletedSet.has(sId)) continue;
        if (!seen.has(nid)) {
          seen.set(nid, s);
          unique.push({ ...s, class: s.class || s.className || '' });
        }
      }
      unique.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar'));
      setStudents(unique);
    });

    const unsubClasses = onSnapshot(qClasses, (snap) => {
      setClassesList(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    return () => {
      unsubStudents();
      unsubClasses();
    };
  }, [schoolId]);

  const classOptions = useMemo(() => {
    const set = new Set();
    classesList.forEach((c) => c?.name && set.add(c.name));
    students.forEach((s) => (s.class || s.className) && set.add(s.class || s.className));
    return Array.from(set);
  }, [classesList, students]);

  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      const cls = s.class || s.className || '';
      if (filterClass && cls !== filterClass) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        return (
          String(s.name || '').toLowerCase().includes(q) ||
          String(s.nationalId || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [students, filterClass, searchTerm]);

  const handleSaveSingle = async (e) => {
    e.preventDefault();
    const nid = nationalId.trim();
    const sName = name.trim();
    const sClass = studentClass.trim();
    const sNat = nationality.trim() || 'سعودي';
    if (!sName || !nid || !sClass) return;

    setIsSaving(true);
    try {
      const sCheck = await getDocs(query(collection(db, 'students'), where('nationalId', '==', nid)));
      if (!sCheck.empty) {
        alert('عذراً: يوجد طالب مسجل مسبقاً بهذا الرقم في النظام!');
        setIsSaving(false);
        return;
      }

      const tCheck = await getDocs(query(collection(db, 'teachers'), where('nationalId', '==', nid)));
      if (!tCheck.empty) {
        alert('عذراً: رقم الهوية هذا مسجل مسبقاً لمعلم في النظام!');
        setIsSaving(false);
        return;
      }

      const uCheck = await getDocs(query(collection(db, 'users'), where('nationalId', '==', nid)));
      if (!uCheck.empty) {
        await Promise.all(uCheck.docs.map((d) => deleteDoc(doc(db, 'users', d.id))));
      }

      const fakeEmail = `${nid}@school.local`;
      const studentData = {
        name: sName,
        nationalId: nid,
        email: fakeEmail,
        class: sClass,
        className: sClass,
        nationality: sNat,
        role: 'student',
        schoolId,
        password: nid,
        createdAt: new Date()
      };

      try {
        const passToSet = nid.length >= 6 ? nid : `${nid}00`;
        await createSecondaryAuthUser(fakeEmail, passToSet, studentData);
      } catch {}

      await addDoc(collection(db, 'students'), studentData);
      await addDoc(collection(db, 'users'), {
        nationalId: nid,
        email: fakeEmail,
        role: 'student',
        name: sName,
        class: sClass,
        className: sClass,
        nationality: sNat,
        password: nid,
        schoolId
      });

      try {
        const saved = JSON.parse(localStorage.getItem('msc_custom_students') || '[]');
        localStorage.setItem(
          'msc_custom_students',
          JSON.stringify([studentData, ...saved.filter((s) => String(s.nationalId).trim() !== nid)])
        );
        const deletedList = JSON.parse(localStorage.getItem('msc_deleted_students') || '[]');
        localStorage.setItem(
          'msc_deleted_students',
          JSON.stringify(deletedList.filter((x) => String(x).trim() !== nid))
        );
      } catch {}

      setIsAdding(false);
      setName('');
      setNationalId('');
      setStudentClass('');
      setNationality('سعودي');
      alert('✅ تمت إضافة الطالب بنجاح.');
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
      const skippedIds = [];
      const newStudents = [];

      for (const line of lines) {
        const parts = line.split(/[\t,]/).map((s) => s.trim());
        if (parts.length >= 2) {
          const sId = parts[0];
          const sName = parts[1];
          const sClass = parts[2] || '';
          if (sId && sName) {
            const [uCheck, sCheck, tCheck] = await Promise.all([
              getDocs(query(collection(db, 'users'), where('nationalId', '==', sId))),
              getDocs(query(collection(db, 'students'), where('nationalId', '==', sId))),
              getDocs(query(collection(db, 'teachers'), where('nationalId', '==', sId)))
            ]);
            if (!uCheck.empty || !sCheck.empty || !tCheck.empty) {
              skippedIds.push(sId);
              continue;
            }
            const fakeEmail = `${sId}@school.local`;
            const studentData = {
              name: sName,
              nationalId: sId,
              email: fakeEmail,
              class: sClass,
              className: sClass,
              role: 'student',
              schoolId,
              password: sId,
              createdAt: new Date()
            };
            try {
              const passToSet = sId.length >= 6 ? sId : `${sId}00`;
              await createSecondaryAuthUser(fakeEmail, passToSet, studentData);
            } catch {}

            await addDoc(collection(db, 'students'), studentData);
            await addDoc(collection(db, 'users'), {
              nationalId: sId,
              email: fakeEmail,
              role: 'student',
              name: sName,
              class: sClass,
              className: sClass,
              password: sId,
              schoolId
            });
            newStudents.push(studentData);
            addedCount++;
          }
        }
      }

      if (newStudents.length > 0) {
        try {
          const saved = JSON.parse(localStorage.getItem('msc_custom_students') || '[]');
          localStorage.setItem('msc_custom_students', JSON.stringify([...newStudents, ...saved]));
        } catch {}
      }

      setIsBulkAdding(false);
      setBulkData('');
      let msg = `تمت إضافة ${addedCount} طالب بنجاح.`;
      if (skippedIds.length > 0) {
        msg += `\n⚠️ تم تخطي الأرقام المسجلة مسبقاً:\n${skippedIds.join(', ')}`;
      }
      alert(msg);
    } catch (err) {
      console.error(err);
      alert(t('adminDashboard.bulkUploadError'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!editingStudent) return;
    setIsSaving(true);
    try {
      const updatedName = editingStudent.name?.trim() || '';
      const oldNid = String(editingStudent.originalNationalId || editingStudent.nationalId || '').trim();
      const newNid = String(editingStudent.nationalId || '').trim();
      const updatedClass = (editingStudent.class || editingStudent.className || '').trim();
      const updatedNat = (editingStudent.nationality || 'سعودي').trim();

      if (!updatedName || !newNid || !updatedClass) {
        alert('يرجى إدخال اسم الطالب ورقم الهوية والصف.');
        setIsSaving(false);
        return;
      }

      if (newNid !== oldNid) {
        const sCheck = await getDocs(query(collection(db, 'students'), where('nationalId', '==', newNid)));
        const tCheck = await getDocs(query(collection(db, 'teachers'), where('nationalId', '==', newNid)));
        const other = sCheck.docs.find((d) => d.id !== editingStudent.id);
        if (other || !tCheck.empty) {
          alert('عذراً: رقم الهوية الجديد مسجل مسبقاً لمستخدم آخر!');
          setIsSaving(false);
          return;
        }
      }

      const updatedData = {
        name: updatedName,
        nationalId: newNid,
        email: `${newNid}@school.local`,
        class: updatedClass,
        className: updatedClass,
        nationality: updatedNat
      };

      if (editingStudent.id && !editingStudent.id.startsWith('local_')) {
        await updateDoc(doc(db, 'students', editingStudent.id), updatedData);
      }

      if (oldNid) {
        const uSnap = await getDocs(query(collection(db, 'users'), where('nationalId', '==', oldNid)));
        await Promise.all(uSnap.docs.map((d) => updateDoc(doc(db, 'users', d.id), updatedData)));
      }

      setEditingStudent(null);
      alert('✅ تم تحديث بيانات الطالب بنجاح.');
    } catch (err) {
      console.error(err);
      alert(t('adminDashboard.updateError'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id, sNationalId, studentName) => {
    if (!window.confirm(`هل أنت متأكد من حذف الطالب (${studentName || ''})؟`)) return;
    const cleanNid = sNationalId ? String(sNationalId).trim() : '';

    setStudents((prev) =>
      prev.filter((s) => s.id !== id && (!cleanNid || String(s.nationalId).trim() !== cleanNid))
    );

    try {
      const deletedList = JSON.parse(localStorage.getItem('msc_deleted_students') || '[]');
      if (cleanNid && !deletedList.includes(cleanNid)) deletedList.push(cleanNid);
      if (id && !deletedList.includes(id)) deletedList.push(id);
      localStorage.setItem('msc_deleted_students', JSON.stringify(deletedList));
    } catch {}

    try {
      if (id && !id.startsWith('local_')) {
        await deleteDoc(doc(db, 'students', id)).catch(() => {});
      }
      if (cleanNid) {
        const sSnap = await getDocs(query(collection(db, 'students'), where('nationalId', '==', cleanNid)));
        await Promise.all(sSnap.docs.map((d) => deleteDoc(doc(db, 'students', d.id))));
        const uSnap = await getDocs(query(collection(db, 'users'), where('nationalId', '==', cleanNid)));
        await Promise.all(uSnap.docs.map((d) => deleteDoc(doc(db, 'users', d.id))));
      }
      alert('✅ تم حذف الطالب بنجاح.');
    } catch (err) {
      console.error(err);
      alert(t('adminDashboard.deleteError'));
    }
  };

  return (
    <div className="glass-panel" style={{ padding: '24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0 }}>إدارة الطلاب ({filteredStudents.length})</h2>
          <p style={{ margin: '2px 0 0 0', fontSize: '0.84rem', color: '#64748b' }}>
            إضافة وتعديل وحذف الطلاب ومتابعة ملفات تميزهم وإنجازهم
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn"
            style={{ background: '#fff', color: 'var(--color-primary-dark)', border: '1px solid #cbd5e1' }}
            onClick={() => setIsBulkAdding(true)}
          >
            <Upload size={16} />
            <span>رفع جماعي للطلاب</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setIsAdding(true)}>
            <UserPlus size={16} />
            <span>إضافة طالب جديد</span>
          </button>
        </div>
      </div>

      {/* Search & Class Filter */}
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '16px' }}>
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="بحث باسم الطالب أو رقم الهوية..."
            style={{ padding: '10px 38px 10px 12px', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#fff' }}
          />
          <Search size={17} color="#64748b" style={{ position: 'absolute', right: '11px', top: '12px' }} />
        </div>

        {classOptions.length > 0 && (
          <select
            value={filterClass}
            onChange={(e) => setFilterClass(e.target.value)}
            style={{ padding: '10px 14px', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#fff', fontFamily: 'inherit' }}
          >
            <option value="">كافة الفصول</option>
            {classOptions.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        )}
      </div>

      {/* Students List */}
      <div style={{ display: 'grid', gap: '12px' }}>
        {filteredStudents.length === 0 ? (
          <p style={{ color: 'var(--color-text-muted)', textAlign: 'center', padding: '24px' }}>
            لا يوجد طلاب مضافون حالياً.
          </p>
        ) : (
          filteredStudents.map((sData) => (
            <div
              key={sData.id}
              style={{
                padding: '15px 18px',
                background: 'white',
                borderRadius: '12px',
                border: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px'
              }}
            >
              <div>
                <h3 style={{ margin: '0 0 6px 0', color: 'var(--color-primary-dark)', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '1.05rem' }}>
                  <span>{sData.name}</span>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--color-primary-dark)', background: 'rgba(99, 178, 198, 0.14)', padding: '2px 10px', borderRadius: '10px' }}>
                    {sData.class || sData.className || 'بدون فصل'}
                  </span>
                  <span style={{ fontSize: '12px', fontWeight: 600, color: '#0e7490', background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '2px 8px', borderRadius: '10px' }}>
                    {sData.nationality || 'سعودي'}
                  </span>
                </h3>
                <p style={{ margin: 0, fontSize: '13px', color: 'var(--color-text-muted)' }}>
                  رقم الهوية: <span dir="ltr">{sData.nationalId}</span>
                </p>
              </div>

              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                {onOpenStudentExcellence && (
                  <button
                    type="button"
                    onClick={() => onOpenStudentExcellence(sData)}
                    className="btn"
                    style={{ background: '#ecfdf5', color: '#15803d', border: '1px solid #86efac', padding: '6px 12px', fontSize: '12px', fontWeight: 'bold', borderRadius: '8px' }}
                  >
                    <Award size={15} /> ملف التميز
                  </button>
                )}

                {onOpenRemedialPlan && (
                  <button
                    type="button"
                    onClick={() => onOpenRemedialPlan(sData)}
                    className="btn"
                    style={{ background: '#f0f9ff', color: '#0369a1', border: '1px solid #bae6fd', padding: '6px 12px', fontSize: '12px', fontWeight: 'bold', borderRadius: '8px' }}
                  >
                    <ClipboardCheck size={15} /> الخطة العلاجية
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setPrintingPortfolioStudent(sData)}
                  className="btn"
                  style={{ background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', padding: '6px 12px', fontSize: '12px', fontWeight: 'bold', borderRadius: '8px' }}
                >
                  <Award size={15} /> ملف الإنجاز
                </button>

                <button
                  type="button"
                  onClick={() => setEditingStudent({ ...sData, originalNationalId: sData.nationalId })}
                  style={{ background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '8px', cursor: 'pointer', color: 'var(--color-primary)', padding: '6px' }}
                  title="تعديل بيانات الطالب"
                >
                  <Edit size={16} />
                </button>

                <button
                  type="button"
                  onClick={() => handleDelete(sData.id, sData.nationalId, sData.name)}
                  style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', cursor: 'pointer', color: '#dc2626', padding: '6px' }}
                  title="حذف الطالب"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {isAdding && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div className="glass-panel" style={{ width: '460px', maxWidth: '94vw', padding: '24px', position: 'relative', background: '#fff' }}>
            <button type="button" onClick={() => setIsAdding(false)} style={{ position: 'absolute', top: '15px', left: '15px', background: 'none', border: 'none', cursor: 'pointer' }}><X size={20} color="#64748b" /></button>
            <h3 style={{ marginTop: 0, marginBottom: '18px', color: 'var(--color-primary-dark)' }}>إضافة طالب جديد</h3>
            <form onSubmit={handleSaveSingle} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600 }}>اسم الطالب</label>
                <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="الاسم الكامل" required />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600 }}>رقم الهوية / الإقامة</label>
                <input type="text" value={nationalId} onChange={(e) => setNationalId(e.target.value)} placeholder="10xxxxxxxx" required />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600 }}>الصف / الفصل</label>
                <input
                  type="text"
                  list="excellence-student-classes"
                  value={studentClass}
                  onChange={(e) => setStudentClass(e.target.value)}
                  placeholder="مثال: الأول الثانوي - أ"
                  required
                />
                <datalist id="excellence-student-classes">
                  {classOptions.map((c) => <option key={c} value={c} />)}
                </datalist>
              </div>
              <NationalitySelect value={nationality} onChange={setNationality} required />
              <button type="submit" className="btn btn-primary" disabled={isSaving}>{isSaving ? 'جاري الحفظ...' : 'حفظ الطالب'}</button>
            </form>
          </div>
        </div>
      )}

      {editingStudent && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div className="glass-panel" style={{ width: '460px', maxWidth: '94vw', padding: '24px', position: 'relative', background: '#fff' }}>
            <button type="button" onClick={() => setEditingStudent(null)} style={{ position: 'absolute', top: '15px', left: '15px', background: 'none', border: 'none', cursor: 'pointer' }}><X size={20} color="#64748b" /></button>
            <h3 style={{ marginTop: 0, marginBottom: '18px', color: 'var(--color-primary-dark)' }}>تعديل بيانات الطالب</h3>
            <form onSubmit={handleUpdate} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600 }}>اسم الطالب</label>
                <input type="text" value={editingStudent.name || ''} onChange={(e) => setEditingStudent({ ...editingStudent, name: e.target.value })} required />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600 }}>رقم الهوية / الإقامة</label>
                <input type="text" value={editingStudent.nationalId || ''} onChange={(e) => setEditingStudent({ ...editingStudent, nationalId: e.target.value })} required />
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '6px', fontWeight: 600 }}>الصف / الفصل</label>
                <input type="text" value={editingStudent.class || editingStudent.className || ''} onChange={(e) => setEditingStudent({ ...editingStudent, class: e.target.value, className: e.target.value })} required />
              </div>
              <NationalitySelect value={editingStudent.nationality || 'سعودي'} onChange={(val) => setEditingStudent({ ...editingStudent, nationality: val })} />
              <button type="submit" className="btn btn-primary" disabled={isSaving}>{isSaving ? 'جاري الحفظ...' : 'حفظ التعديلات'}</button>
            </form>
          </div>
        </div>
      )}

      {isBulkAdding && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div className="glass-panel" style={{ width: '500px', maxWidth: '94vw', padding: '24px', position: 'relative', background: '#fff' }}>
            <button type="button" onClick={() => setIsBulkAdding(false)} style={{ position: 'absolute', top: '15px', left: '15px', background: 'none', border: 'none', cursor: 'pointer' }}><X size={20} color="#64748b" /></button>
            <h3 style={{ marginTop: 0, marginBottom: '8px', color: 'var(--color-primary-dark)' }}>رفع جماعي للطلاب</h3>
            <p style={{ fontSize: '13px', color: '#64748b', marginBottom: '12px' }}>
              أدخل كل طالب في سطر بالترتيب: <strong>رقم الهوية, الاسم, الصف</strong>
            </p>
            <form onSubmit={handleSaveBulk} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <textarea
                rows={8}
                value={bulkData}
                onChange={(e) => setBulkData(e.target.value)}
                placeholder={'1010101010, محمد أحمد, الأول الثانوي\n1020202020, عبدالله خالد, الثاني الثانوي'}
                required
                style={{ width: '100%', padding: '10px', borderRadius: '10px', border: '1px solid #cbd5e1', fontFamily: 'inherit' }}
              />
              <button type="submit" className="btn btn-primary" disabled={isSaving}>{isSaving ? 'جاري الرفع...' : 'رفع البيانات'}</button>
            </form>
          </div>
        </div>
      )}

      {printingPortfolioStudent && (
        <PrintPortfolioModal
          role="student"
          userData={printingPortfolioStudent}
          schoolName={printingPortfolioStudent?.schoolName}
          onClose={() => setPrintingPortfolioStudent(null)}
        />
      )}
    </div>
  );
}
