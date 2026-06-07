import mongoose from 'mongoose';
import Class from '../models/Class.js';
import User from '../models/User.js';
import { productCodeToLegacyBoard, resolvePrimaryProductCode } from '../constants/products.js';
import { classNumberInAssignmentRange } from './productLicenseService.js';
import { classDisplayName } from '../utils/classDisplayName.js';

function classNumbersInRange(classesFrom, classesTo) {
  const from = parseInt(String(classesFrom), 10);
  const to = parseInt(String(classesTo), 10);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const nums = [];
  for (let i = lo; i <= hi; i++) nums.push(String(i));
  return nums;
}

/**
 * Ensure class sections exist for every class number in licensed product ranges.
 * One class row per licensed grade (section kept as internal default only).
 */
export async function provisionClassesForSchoolAdmin(adminId, school, productAssignments = []) {
  if (!adminId || !mongoose.Types.ObjectId.isValid(String(adminId))) return { created: 0 };

  const admin = await User.findById(adminId).select('board schoolName primaryProductCode').lean();
  if (!admin) return { created: 0 };

  const assignments = Array.isArray(productAssignments) ? productAssignments : [];
  const legacyBoard =
    admin.board || productCodeToLegacyBoard(resolvePrimaryProductCode(school || admin));
  const schoolName = school?.name || admin.schoolName || '';
  const validAdminId = new mongoose.Types.ObjectId(String(adminId));

  const classNumbers = new Set();
  for (const a of assignments) {
    if (Array.isArray(a.classLicenses) && a.classLicenses.length) {
      a.classLicenses.forEach((l) => {
        const n = String(l.classNumber || '').replace(/\D/g, '') || String(l.classNumber || '').trim();
        if (n) classNumbers.add(n);
      });
    } else {
      for (const n of classNumbersInRange(a.classesFrom, a.classesTo)) {
        classNumbers.add(n);
      }
    }
  }

  let created = 0;
  const sections = ['A'];

  for (const classNum of classNumbers) {
    const productCode =
      assignments.find((a) => {
        if (Array.isArray(a.classLicenses) && a.classLicenses.length) {
          return a.classLicenses.some(
            (l) =>
              String(l.classNumber) === classNum ||
              String(l.classNumber).replace(/\D/g, '') === String(classNum).replace(/\D/g, ''),
          );
        }
        return classNumberInAssignmentRange(classNum, a.classesFrom, a.classesTo);
      })?.productCode || resolvePrimaryProductCode(school || admin);

    for (const section of sections) {
      const exists = await Class.findOne({
        assignedAdmin: validAdminId,
        classNumber: classNum,
        section,
      });
      if (exists) {
        if (productCode && exists.productCode !== productCode) {
          exists.productCode = productCode;
          await exists.save();
        } else if (productCode && !exists.productCode) {
          exists.productCode = productCode;
          await exists.save();
        }
        continue;
      }

      await Class.create({
        classNumber: classNum,
        section,
        name: classDisplayName(classNum, section, schoolName),
        description: 'Auto-created from licensed product range',
        school: schoolName,
        board: legacyBoard,
        productCode: productCode || '',
        assignedAdmin: validAdminId,
        isActive: true,
        assignedSubjects: [],
      });
      created += 1;
    }
  }

  if (assignments.length > 0) {
    const { syncLicensedCatalogSubjectsToAdminClasses } = await import(
      '../utils/licensedCatalogSubjects.js'
    );
    await syncLicensedCatalogSubjectsToAdminClasses(adminId, assignments);
  }

  return { created };
}
