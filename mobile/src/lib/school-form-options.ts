/** Mirrors web AdminManagement school form selects. */

export {
  OTHER_DISTRICT,
  STATE_OPTIONS,
  districtPickerItems,
  getDistrictsForState,
  resolveDistrictValue,
  splitDistrictForEdit,
} from '@/src/lib/india-locations';

export const MEDIUM_OPTIONS = [
  'English',
  'Hindi',
  'Telugu',
  'Tamil',
  'Kannada',
  'Malayalam',
  'Marathi',
  'Gujarati',
  'Bengali',
  'Urdu',
  'Other',
] as const;

export const SCHOOL_TYPE_OPTIONS = [
  'Government',
  'Private',
  'Aided',
  'International',
  'Other',
] as const;

export const OTT_PLAN_OPTIONS = ['basic', 'standard', 'premium', 'enterprise'] as const;

export const OTT_STATUS_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'throttled', label: 'Throttled' },
  { value: 'suspended', label: 'Suspended' },
] as const;

export const OTT_MAX_QUALITY_OPTIONS = ['480p', '720p', '1080p'] as const;
