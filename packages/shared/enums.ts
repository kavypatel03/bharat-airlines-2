export const DATA_LABELS = ['REAL', 'SIMULATED', 'ESTIMATED', 'MANUAL', 'UNVERIFIED'] as const;
export type DataLabel = (typeof DATA_LABELS)[number];

export const USER_ROLES = [
  'MD',
  'FINANCE',
  'SAFETY',
  'ENGINEER',
  'PILOT',
  'STATION_MANAGER',
  'SUPPLIER',
  'CORPORATE',
  'CUSTOMER',
] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const PRIVILEGED_ROLES: readonly UserRole[] = [
  'MD',
  'FINANCE',
  'SAFETY',
  'ENGINEER',
  'PILOT',
  'STATION_MANAGER',
];

export const READINESS_STATUSES = [
  'NOT_STARTED',
  'IN_PROGRESS',
  'WAITING_FOR_AUTHORITY',
  'BLOCKED',
  'READY_FOR_REVIEW',
  'APPROVED',
] as const;
export type ReadinessStatus = (typeof READINESS_STATUSES)[number];

export const ACCOUNT_TYPES = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const CLOCK_MODES = ['PAUSED', 'REAL_TIME', 'FAST_FORWARD'] as const;
export type ClockMode = (typeof CLOCK_MODES)[number];

export const SUPPORTED_LANGUAGES = ['en', 'hi', 'gu'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const FORBIDDEN_CUSTOMER_WORDS = ['demo', 'sample', 'test', 'mock', 'showcase'] as const;
