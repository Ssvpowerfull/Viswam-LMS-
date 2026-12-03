import { getDailyLoginReport } from '../services/loginEventService.js';

/** GET /api/super-admin/analytics/logins?date=YYYY-MM-DD */
export async function superAdminDailyLoginsHandler(req, res) {
  try {
    const data = await getDailyLoginReport(req.query?.date);
    res.json({ success: true, data });
  } catch (err) {
    res.status(err.status || 500).json({
      success: false,
      message: err.message || 'Could not load the login report',
    });
  }
}
