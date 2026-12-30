const crypto = require('crypto');
const {
  supabaseAdmin,
  hashApiKey,
  getTodayISO,
  isValidUUID,
  logActivity
} = require('../config/supabase');

// Owner: list registered fingerprint devices (never returns api_key_hash)
async function listDevices(_req, res, next) {
  try {
    const [devicesRes, enrollRes] = await Promise.all([
      supabaseAdmin
        .from('fingerprint_devices')
        .select('id, device_name, device_code, manufacturer, model, location, status, last_seen_at, created_at')
        .order('created_at', { ascending: false }),
      supabaseAdmin
        .from('fingerprint_enrollments')
        .select('id, member_id, device_id, device_user_id, status, enrolled_at, notes, profiles(full_name, member_code), fingerprint_devices(device_name, device_code)')
        .order('created_at', { ascending: false })
    ]);

    if (devicesRes.error) throw devicesRes.error;
    if (enrollRes.error) throw enrollRes.error;

    res.json({
      devices: devicesRes.data || [],
      enrollments: enrollRes.data || []
    });
  } catch (err) {
    next(err);
  }
}

// Owner: register a new fingerprint device & return a ONE-TIME raw API key
async function createDevice(req, res, next) {
  try {
    const deviceName = String(req.body.device_name || '').trim();
    const deviceCode = String(req.body.device_code || '').trim().toUpperCase();
    const manufacturer = String(req.body.manufacturer || '').trim();
    const model = String(req.body.model || '').trim();
    const location = String(req.body.location || 'Front Desk').trim();
    const status = ['active', 'inactive', 'not_configured'].includes(req.body.status) ? req.body.status : 'not_configured';

    if (!deviceName) return res.status(400).json({ error: 'Device name is required.' });
    if (!deviceCode || deviceCode.length < 2) return res.status(400).json({ error: 'Device code is required (e.g., GATE-01).' });

    const rawApiKey = `dev_${crypto.randomBytes(24).toString('hex')}`;
    const apiKeyHash = hashApiKey(rawApiKey);

    const { data, error } = await supabaseAdmin
      .from('fingerprint_devices')
      .insert({
        device_name: deviceName,
        device_code: deviceCode,
        manufacturer,
        model,
        location,
        api_key_hash: apiKeyHash,
        status
      })
      .select('id, device_name, device_code, manufacturer, model, location, status, created_at')
      .single();

    if (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'A device with that device code already exists.' });
      throw error;
    }

    await logActivity(req.user.id, 'DEVICE_REGISTERED', 'fingerprint_device', data.id, { device_code: deviceCode });
    res.status(201).json({
      message: 'Device registered! Copy the API key below — it will NOT be shown again.',
      device: data,
      apiKey: rawApiKey
    });
  } catch (err) {
    next(err);
  }
}

async function updateDeviceStatus(req, res, next) {
  try {
    const id = req.params.id;
    if (!isValidUUID(id)) return res.status(400).json({ error: 'Invalid device ID.' });
    const status = String(req.body.status || '');
    if (!['active', 'inactive', 'not_configured'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status.' });
    }

    const { data, error } = await supabaseAdmin
      .from('fingerprint_devices')
      .update({ status })
      .eq('id', id)
      .select('id, device_name, device_code, status, last_seen_at')
      .single();
    if (error || !data) return res.status(404).json({ error: 'Device not found.' });

    await logActivity(req.user.id, 'DEVICE_STATUS_UPDATED', 'fingerprint_device', id, { status });
    res.json({ message: 'Device status updated.', device: data });
  } catch (err) {
    next(err);
  }
}

// Owner: map a gym member to their ID on the physical fingerprint scanner
async function createEnrollment(req, res, next) {
  try {
    const memberId = String(req.body.member_id || '').trim();
    const deviceId = String(req.body.device_id || '').trim();
    const deviceUserId = String(req.body.device_user_id || '').trim();
    const status = ['enrolled', 'pending', 'revoked'].includes(req.body.status) ? req.body.status : 'enrolled';
    const notes = String(req.body.notes || '').trim();

    if (!isValidUUID(memberId)) return res.status(400).json({ error: 'Please select a valid member.' });
    if (!isValidUUID(deviceId)) return res.status(400).json({ error: 'Please select a valid device.' });
    if (!deviceUserId) return res.status(400).json({ error: 'Device user ID is required.' });

    const { data, error } = await supabaseAdmin
      .from('fingerprint_enrollments')
      .insert({
        member_id: memberId,
        device_id: deviceId,
        device_user_id: deviceUserId,
        status,
        enrolled_at: status === 'enrolled' ? new Date().toISOString() : null,
        notes
      })
      .select('*, profiles(full_name, member_code), fingerprint_devices(device_name, device_code)')
      .single();

    if (error) {
      if (error.code === '23505') {
        return res.status(409).json({
          error: 'Either this member is already enrolled on that device, or that device user ID is already assigned to another member.'
        });
      }
      throw error;
    }

    await logActivity(req.user.id, 'FINGERPRINT_ENROLLED', 'fingerprint_enrollment', data.id, {
      member_id: memberId,
      device_id: deviceId,
      device_user_id: deviceUserId
    });
    res.status(201).json({ message: 'Fingerprint enrollment mapping saved.', enrollment: data });
  } catch (err) {
    next(err);
  }
}

async function deleteEnrollment(req, res, next) {
  try {
    const id = req.params.id;
    if (!isValidUUID(id)) return res.status(400).json({ error: 'Invalid enrollment ID.' });
    const { error } = await supabaseAdmin.from('fingerprint_enrollments').delete().eq('id', id);
    if (error) throw error;
    await logActivity(req.user.id, 'FINGERPRINT_REMOVED', 'fingerprint_enrollment', id, {});
    res.json({ message: 'Enrollment mapping removed.' });
  } catch (err) {
    next(err);
  }
}

// Device API endpoint: called by a compatible scanner / local SDK bridge
// Protected by requireDeviceKey middleware (x-device-code + x-device-key headers)
async function recordDeviceAttendance(req, res, next) {
  try {
    const device = req.device;
    const deviceUserId = String(req.body.device_user_id || '').trim();
    const eventTime = req.body.timestamp ? new Date(req.body.timestamp) : new Date();

    if (!deviceUserId) {
      return res.status(400).json({ error: 'device_user_id is required.' });
    }
    if (Number.isNaN(eventTime.getTime())) {
      return res.status(400).json({ error: 'Invalid timestamp.' });
    }

    // Update device heartbeat timestamp
    await supabaseAdmin
      .from('fingerprint_devices')
      .update({ last_seen_at: new Date().toISOString() })
      .eq('id', device.id);

    // Resolve enrolled member
    const { data: enrollment, error: enrErr } = await supabaseAdmin
      .from('fingerprint_enrollments')
      .select('member_id, status, profiles(id, full_name, member_code, is_active)')
      .eq('device_id', device.id)
      .eq('device_user_id', deviceUserId)
      .single();

    if (enrErr || !enrollment || enrollment.status !== 'enrolled') {
      return res.status(404).json({
        error: `No active fingerprint enrollment found for device_user_id '${deviceUserId}' on device '${device.device_code}'.`
      });
    }

    if (!enrollment.profiles?.is_active) {
      return res.status(403).json({ error: 'Member account is deactivated.' });
    }

    // Convert event timestamp to gym's local date (YYYY-MM-DD)
    const attendanceDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: process.env.GYM_TIMEZONE || 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(eventTime);

    const { data: existing } = await supabaseAdmin
      .from('attendance')
      .select('id, check_in_at, check_out_at')
      .eq('member_id', enrollment.member_id)
      .eq('attendance_date', attendanceDate)
      .maybeSingle();

    if (existing) {
      // Duplicate scan prevention!
      return res.status(200).json({
        recorded: false,
        duplicate: true,
        message: `${enrollment.profiles.full_name} already checked in today (${attendanceDate}).`,
        attendance: existing
      });
    }

    const { data: att, error: attErr } = await supabaseAdmin
      .from('attendance')
      .insert({
        member_id: enrollment.member_id,
        attendance_date: attendanceDate,
        check_in_at: eventTime.toISOString(),
        source: 'device',
        device_id: device.id,
        notes: `Scanned via ${device.device_name} (${device.device_code})`
      })
      .select('*')
      .single();

    if (attErr) {
      if (attErr.code === '23505') {
        return res.status(200).json({ recorded: false, duplicate: true, message: 'Duplicate scan ignored.' });
      }
      throw attErr;
    }

    res.status(201).json({
      recorded: true,
      duplicate: false,
      member: {
        name: enrollment.profiles.full_name,
        member_code: enrollment.profiles.member_code
      },
      attendance: att
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listDevices,
  createDevice,
  updateDeviceStatus,
  createEnrollment,
  deleteEnrollment,
  recordDeviceAttendance
};
