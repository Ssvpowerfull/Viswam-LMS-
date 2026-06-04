/** Mirrors web AdminManagement school form selects. */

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

export const STATE_OPTIONS = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
] as const;

export const OTT_PLAN_OPTIONS = ['basic', 'standard', 'premium', 'enterprise'] as const;

export const OTT_STATUS_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'throttled', label: 'Throttled' },
  { value: 'suspended', label: 'Suspended' },
] as const;

export const OTT_MAX_QUALITY_OPTIONS = ['480p', '720p', '1080p'] as const;
