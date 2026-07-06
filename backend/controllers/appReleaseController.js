import {
  checkAppRelease,
  getAppReleaseConfig,
  updateAppReleaseConfig,
} from '../services/appReleaseService.js';

export async function getReleaseCheck(req, res) {
  try {
    const platform = String(req.query.platform || 'android').toLowerCase();
    const version = String(req.query.version || '0').trim();
    if (!version || version === '0') {
      return res.status(400).json({
        success: false,
        message: 'version query parameter is required',
      });
    }
    const data = await checkAppRelease(platform, version);
    return res.json({ success: true, data });
  } catch (error) {
    console.error('Release check error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to check app release',
    });
  }
}

export async function getAppReleaseSettings(req, res) {
  try {
    const data = await getAppReleaseConfig();
    return res.json({ success: true, data });
  } catch (error) {
    console.error('Get app release settings error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to load app release settings',
    });
  }
}

export async function putAppReleaseSettings(req, res) {
  try {
    const data = await updateAppReleaseConfig(req.body, req.user?._id);
    return res.json({ success: true, data });
  } catch (error) {
    console.error('Update app release settings error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to save app release settings',
    });
  }
}
