import { getAbacusSchoolReport } from '../services/abacusUsageReportService.js';

/** GET /api/super-admin/analytics/abacus?schoolId=&from=&to= */
export async function superAdminAbacusUsageHandler(req, res) {
  try {
    const data = await getAbacusSchoolReport({
      schoolId: req.query?.schoolId,
      from: req.query?.from,
      to: req.query?.to,
    });
    res.json({ success: true, data });
  } catch (err) {
    res.status(err.status || 500).json({
      success: false,
      message: err.message || 'Could not load the Abacus report',
    });
  }
}
