/** Setting keys and defaults; shared by the Settings screen registration and the server. */
export const ATTENDANCE_DEFAULTS = {
  'attendance.grace_minutes': 10,
  'attendance.rounding_minutes': 0,
  'attendance.duplicate_minutes': 3,
  'attendance.min_session_minutes': 5,
  'attendance.overtime_threshold_minutes': 30,
  'attendance.night_start': '22:00',
  'attendance.night_end': '06:00',
  'attendance.weekly_off_days': '0', // comma-separated day numbers, 0 = Sunday
  'attendance.deduct_break': true,
  'attendance.auto_approve_device': false,
  'attendance.separation_of_duties': true,
  'attendance.gateway_host': '', // LAN address of the gateway PC, as typed into a terminal
  'attendance.adms_port': 8081,
  'attendance.device_status_keys': false,
};
export type AttendanceSettingKey = keyof typeof ATTENDANCE_DEFAULTS;
