import User from '../models/User.js';
import Content from '../models/Content.js';
import Video from '../models/Video.js';
import { filterContentForStudentAssignments } from '../utils/studentAssignedContent.js';
import { normalizeStoredUploadPath } from '../utils/mediaUrl.js';
import { resolveStudentSubjectIdsForLibrary } from '../utils/studentLibraryContents.js';

/** Check current assignments before issuing playback/download URLs or proxying a file. */
export async function requireStudentAssignedContent(req, res, next) {
  if (req.user?.role !== 'student') return next();
  const path = req.path || '';
  const isProxy = path === '/content-preview' || path === '/content-download';
  const contentId = req.body?.contentId || (path.startsWith('/ott/downloads/serve/') ? path.split('/').pop() : null);
  if (!isProxy && !contentId) return next();
  try {
    const student = await User.findById(req.userId).populate('assignedClass', 'classNumber').lean();
    if (!student || student.isActive === false) return res.status(403).json({ success: false, message: 'Student access is unavailable.' });
    let query;
    let variants = [];
    if (isProxy) {
      if (typeof req.query.url !== 'string') return res.status(400).json({ success: false, message: 'A content URL is required.' });
      const url = req.query.url;
      const stored = normalizeStoredUploadPath(url);
      variants = [...new Set([url, stored])];
      const match = stored.startsWith('/uploads/')
        ? { $regex: `${stored.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$` }
        : { $in: variants };
      query = { $or: [{ fileUrl: match }, { fileUrls: match }] };
    } else {
      query = { _id: contentId };
    }
    const rows = await Content.find({ ...query, isActive: { $ne: false } }).populate('subject', 'name productCode classNumber').lean();
    const allowed = await filterContentForStudentAssignments(rows, student, student.assignedClass);
    if (allowed.length) return next();
    // Teacher-uploaded videos use a separate collection and a licensed subject id.
    if (isProxy) {
      const ids = await resolveStudentSubjectIdsForLibrary(student, student.assignedClass);
      const teacherVideo = ids.length ? await Video.findOne({
        adminId: student.assignedAdmin,
        subjectId: { $in: ids },
        isActive: true,
        isPublished: true,
        $or: [{ videoUrl: { $in: variants } }, { youtubeUrl: { $in: variants } }],
      }).lean() : null;
      if (teacherVideo) return next();
    }
    return res.status(403).json({ success: false, message: 'This content is not assigned to you.' });
  } catch (error) {
    if (error.name === 'CastError') return res.status(400).json({ success: false, message: 'Invalid content id.' });
    next(error);
  }
}
