import mongoose from 'mongoose';
import SchoolPeriod from '../models/SchoolPeriod.js';
import Content from '../models/Content.js';
import User from '../models/User.js';
import Class from '../models/Class.js';
import {
  buildActiveSubjectIdSet,
  filterContentRowsForActiveCatalog,
} from '../utils/activeCatalog.js';
import { loadAdminAssignedLearningPathContents } from '../utils/adminLearningPathContent.js';
import { filterContentsForStudentClass } from '../utils/studentClassContent.js';
import { getProductAssignmentsForAdmin } from '../services/productLicenseService.js';
import { resolveLicensedClassSubjectIds } from '../utils/licensedCatalogSubjects.js';

function sortPeriodItems(items = []) {
  return [...items].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

async function hydratePeriodContents(periods, { studentClassNumber, librarySubjectIds, activeIdSet } = {}) {
  const allIds = new Set();
  for (const p of periods) {
    for (const it of p.items || []) {
      if (it.contentId) allIds.add(String(it.contentId));
    }
  }
  if (!allIds.size) {
    return periods.map((p) => ({ ...p, contents: [] }));
  }

  let rows = await Content.find({ _id: { $in: [...allIds] }, isActive: { $ne: false } })
    .populate('subject', 'name classNumber productCode board isActive')
    .lean();

  if (activeIdSet) {
    rows = filterContentRowsForActiveCatalog(rows, activeIdSet);
  }
  if (studentClassNumber && librarySubjectIds?.length) {
    rows = filterContentsForStudentClass(rows, studentClassNumber, librarySubjectIds);
  }

  const byId = new Map(rows.map((r) => [String(r._id), r]));

  return periods.map((p) => {
    const ordered = sortPeriodItems(p.items || []);
    const contents = ordered
      .map((it) => {
        const row = byId.get(String(it.contentId));
        if (!row) return null;
        return {
          id: String(row._id),
          title: row.title,
          description: row.description || '',
          type: row.type,
          contentChannel: row.contentChannel || 'curriculum',
          fileUrl: row.fileUrl,
          fileUrls: row.fileUrls,
          thumbnailUrl: row.thumbnailUrl,
          topic: row.topic,
          chapter: row.chapter,
          subjectId: String(row.subject?._id || row.subject || ''),
          subjectName: row.subject?.name || '',
          classNumber: row.classNumber || row.subject?.classNumber,
          sortOrder: it.sortOrder,
        };
      })
      .filter(Boolean);
    return {
      id: String(p._id),
      label: p.label,
      sortOrder: p.sortOrder ?? 0,
      description: p.description || '',
      classId: p.classId ? String(p.classId) : null,
      isActive: p.isActive !== false,
      contents,
      contentCount: contents.length,
    };
  });
}

export async function listPeriods(req, res) {
  const { listLicensedProductPeriods } = await import('./productPeriodController.js');
  return listLicensedProductPeriods(req, res);
}

export async function searchPeriodContentOptions(req, res) {
  try {
    const adminId = req.adminId;
    if (!adminId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const q = String(req.query.q || '')
      .trim()
      .toLowerCase();
    let rows = await loadAdminAssignedLearningPathContents(adminId);

    if (q) {
      rows = rows.filter((r) => {
        const hay = [r.title, r.description, r.topic, r.chapter, r.subject?.name]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      });
    }

    const data = rows.slice(0, 80).map((r) => ({
      id: String(r._id),
      title: r.title,
      type: r.type,
      contentChannel: r.contentChannel,
      subjectName: r.subject?.name,
      classNumber: r.classNumber || r.subject?.classNumber,
      topic: r.topic,
    }));

    res.json({ success: true, data });
  } catch (error) {
    console.error('searchPeriodContentOptions:', error);
    res.status(500).json({ success: false, message: 'Failed to search content' });
  }
}

export async function createPeriod(req, res) {
  try {
    const adminId = req.adminId;
    const { label, description, classId, sortOrder } = req.body;

    if (!label?.trim()) {
      return res.status(400).json({ success: false, message: 'Period label is required' });
    }

    if (classId) {
      const cls = await Class.findOne({ _id: classId, assignedAdmin: adminId }).lean();
      if (!cls) {
        return res.status(400).json({ success: false, message: 'Invalid class' });
      }
    }

    const count = await SchoolPeriod.countDocuments({ schoolAdminId: adminId });
    const period = await SchoolPeriod.create({
      schoolAdminId: adminId,
      label: label.trim(),
      description: String(description || '').trim(),
      classId: classId || null,
      sortOrder: Number.isFinite(Number(sortOrder)) ? Number(sortOrder) : count,
      items: [],
    });

    const [data] = await hydratePeriodContents([period.toObject()]);
    res.status(201).json({ success: true, data, message: 'Period created' });
  } catch (error) {
    console.error('createPeriod:', error);
    res.status(500).json({ success: false, message: 'Failed to create period' });
  }
}

export async function updatePeriod(req, res) {
  try {
    const adminId = req.adminId;
    const { id } = req.params;
    const { label, description, classId, sortOrder, isActive } = req.body;

    const period = await SchoolPeriod.findOne({ _id: id, schoolAdminId: adminId });
    if (!period) {
      return res.status(404).json({ success: false, message: 'Period not found' });
    }

    if (label !== undefined) period.label = String(label).trim();
    if (description !== undefined) period.description = String(description).trim();
    if (sortOrder !== undefined) period.sortOrder = Number(sortOrder);
    if (isActive !== undefined) period.isActive = Boolean(isActive);
    if (classId !== undefined) {
      if (classId) {
        const cls = await Class.findOne({ _id: classId, assignedAdmin: adminId }).lean();
        if (!cls) {
          return res.status(400).json({ success: false, message: 'Invalid class' });
        }
        period.classId = classId;
      } else {
        period.classId = null;
      }
    }

    await period.save();
    const [data] = await hydratePeriodContents([period.toObject()]);
    res.json({ success: true, data, message: 'Period updated' });
  } catch (error) {
    console.error('updatePeriod:', error);
    res.status(500).json({ success: false, message: 'Failed to update period' });
  }
}

export async function deletePeriod(req, res) {
  try {
    const adminId = req.adminId;
    const deleted = await SchoolPeriod.findOneAndDelete({ _id: req.params.id, schoolAdminId: adminId });
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Period not found' });
    }
    res.json({ success: true, message: 'Period deleted' });
  } catch (error) {
    console.error('deletePeriod:', error);
    res.status(500).json({ success: false, message: 'Failed to delete period' });
  }
}

export async function setPeriodContents(req, res) {
  try {
    const adminId = req.adminId;
    const { contentIds = [] } = req.body;

    if (!Array.isArray(contentIds)) {
      return res.status(400).json({ success: false, message: 'contentIds must be an array' });
    }

    const period = await SchoolPeriod.findOne({ _id: req.params.id, schoolAdminId: adminId });
    if (!period) {
      return res.status(404).json({ success: false, message: 'Period not found' });
    }

    const allowed = await loadAdminAssignedLearningPathContents(adminId);
    const allowedSet = new Set(allowed.map((r) => String(r._id)));

    const items = contentIds
      .map((id, index) => String(id))
      .filter((id) => mongoose.Types.ObjectId.isValid(id) && allowedSet.has(id))
      .map((contentId, index) => ({ contentId, sortOrder: index }));

    period.items = items;
    await period.save();

    const [data] = await hydratePeriodContents([period.toObject()]);
    res.json({ success: true, data, message: 'Period content updated' });
  } catch (error) {
    console.error('setPeriodContents:', error);
    res.status(500).json({ success: false, message: 'Failed to assign content' });
  }
}

export async function listStudentPeriods(req, res) {
  try {
    const student = await User.findById(req.userId)
      .select('role assignedAdmin assignedClass classNumber')
      .populate('assignedClass', 'classNumber')
      .lean();

    if (!student || student.role !== 'student' || !student.assignedAdmin) {
      return res.json({ success: true, data: [] });
    }

    const { hydrateProductPeriodContents } = await import('../services/productPeriodService.js');
    const ProductPeriod = (await import('../models/ProductPeriod.js')).default;

    const assignments = await getProductAssignmentsForAdmin(student.assignedAdmin);
    const { normalizeProductCode } = await import('../constants/products.js');
    const productCodes = [
      ...new Set(assignments.map((a) => normalizeProductCode(a.productCode)).filter(Boolean)),
    ];

    if (!productCodes.length) {
      return res.json({ success: true, data: [] });
    }

    const periods = await ProductPeriod.find({
      productCode: { $in: productCodes },
      isActive: { $ne: false },
    })
      .sort({ productCode: 1, sortOrder: 1, createdAt: 1 })
      .lean();

    const classId = student.assignedClass?._id || student.assignedClass;
    const classNum =
      student.assignedClass?.classNumber != null
        ? String(student.assignedClass.classNumber).replace(/\D/g, '') || String(student.assignedClass.classNumber)
        : student.classNumber
          ? String(student.classNumber).replace(/\D/g, '') || String(student.classNumber)
          : null;

    let librarySubjectIds = [];
    let activeIdSet = null;
    if (classId && classNum) {
      const classDoc = await Class.findById(classId).select('assignedSubjects productCode classNumber').lean();
      librarySubjectIds = await resolveLicensedClassSubjectIds(classDoc, assignments);
      activeIdSet = buildActiveSubjectIdSet(librarySubjectIds);
    }

    let data = await hydrateProductPeriodContents(periods, { activeIdSet });

    if (classNum && librarySubjectIds?.length) {
      data = data.map((p) => {
        const contents = filterContentsForStudentClass(
          p.contents.map((c) => ({
            _id: c.id,
            title: c.title,
            description: c.description,
            type: c.type,
            contentChannel: c.contentChannel,
            fileUrl: c.fileUrl,
            fileUrls: c.fileUrls,
            thumbnailUrl: c.thumbnailUrl,
            topic: c.topic,
            chapter: c.chapter,
            classNumber: c.classNumber,
            subject: { classNumber: c.classNumber, name: c.subjectName },
          })),
          classNum,
          librarySubjectIds,
        ).map((c) => ({
          id: String(c._id || c.id),
          title: c.title,
          description: c.description || '',
          type: c.type,
          contentChannel: c.contentChannel,
          fileUrl: c.fileUrl,
          fileUrls: c.fileUrls,
          thumbnailUrl: c.thumbnailUrl,
          topic: c.topic,
          chapter: c.chapter,
          subjectId: c.subjectId,
          subjectName: c.subjectName,
          classNumber: c.classNumber,
          sortOrder: c.sortOrder,
        }));
        return { ...p, contents, contentCount: contents.length };
      });
    }

    const { filterProductPeriodsForSchoolAdmin } = await import(
      '../utils/schoolProductPeriods.js'
    );
    data = await filterProductPeriodsForSchoolAdmin(student.assignedAdmin, data);

    res.json({ success: true, data });
  } catch (error) {
    console.error('listStudentPeriods:', error);
    res.status(500).json({ success: false, message: 'Failed to load periods' });
  }
}
