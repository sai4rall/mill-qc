// Shapes of the backend API (com.pafpl.qc.dto). Decimals arrive as JSON numbers, dates as "yyyy-MM-dd",
// timestamps as "yyyy-MM-ddTHH:mm:ss".

export type Role = 'DEV_ADMIN' | 'SUPPORT' | 'ADMIN' | 'QC_SUPERVISOR' | 'VIEWER' | 'SAMPLE_COLLECTOR'
export type ReportType = 'RICE' | 'DRYER'
export type ReportStatus = 'DRAFT' | 'SUBMITTED'
export type Shift = 'DAY' | 'NIGHT'
/** RICE_PROCESS / DRYER_PROCESS: the processes a line can be set to (kept by support). */
export type LookupKind = 'VARIETY' | 'OPERATOR' | 'SUPERVISOR' | 'RICE_PROCESS' | 'DRYER_PROCESS'
export type Lang = 'en' | 'te' | 'hi'

export type Values = Record<string, number | null>

export interface UserInfo {
  id: number
  username: string
  fullName: string
  role: Role
  /** Kept by the server for an earlier design choice; the app has a single design. */
  theme: string | null
  language: Lang | null
  /** The user's organization; null for a dev admin, who opens one in the app. */
  orgId: number | null
  orgName: string | null
  /** Screens this user may open (a dev admin can switch screens off per role or per user). */
  screens: Screen[]
  /** A generated or default password: the user must choose their own before anything else. */
  mustChangePassword: boolean
  /** The app signs out after this many minutes without activity. */
  idleMinutes: number
}

export type Screen = 'DASHBOARD' | 'RICE_ENTRY' | 'RICE_REPORTS' | 'PARABOIL_ENTRY' | 'PARABOIL_REPORTS' | 'SETTINGS' | 'USERS' | 'SAMPLE_COLLECTION' | 'SAMPLES' | 'SAMPLE_REPORT' | 'CATALOG'

/** A sample taken from a truck, and when it was handed in at the lab. */
export interface TruckSample {
  id: number
  unitId: number
  unitName: string | null
  sampleDate: string
  truckNumber: string
  /** 1 = the truck's first sample that day, 2 = second … */
  repeatNo: number
  collectedBy: string
  collectedByName: string
  collectedAt: string
  labSubmittedBy: string | null
  labSubmittedByName: string | null
  labSubmittedAt: string | null
}

/** POST /samples/lab: samples marked now, and those someone had already marked (left as they were). */
export interface LabSubmitResult {
  submitted: TruckSample[]
  alreadyAtLab: TruckSample[]
}

/** One row of the turnaround report. */
export interface TurnaroundRow {
  sample: TruckSample
  /** Minutes from collection to the lab; null while waiting. */
  minutesToLab: number | null
  /** For a sample still waiting: minutes since it was collected. */
  waitingMinutes: number | null
}

export interface TurnaroundReport {
  rows: TurnaroundRow[]
  page: number
  size: number
  totalRows: number
  totalPages: number
  from: string
  to: string
  summary: {
    samples: number
    atLab: number
    waiting: number
    averageMinutes: number | null
    medianMinutes: number | null
    longestMinutes: number | null
    shortestMinutes: number | null
    longestWaitingMinutes: number | null
  }
}

/** An earlier sample of the same truck the same day (the "already collected" warning). */
export interface EarlierSample {
  id: number
  truckNumber: string
  unitName: string | null
  collectedBy: string
  collectedByName: string
  collectedAt: string
  submittedAtLab: boolean
}

export interface ScreenInfo {
  key: Screen
  label: string
  roles: Role[]
}

export interface AccessOverview {
  screens: ScreenInfo[]
  roles: Partial<Record<Role, Partial<Record<Screen, boolean>>>>
  users: Record<string, Partial<Record<Screen, boolean>>>
}

export interface EffectiveAccess {
  userId: number
  role: Role
  screens: Record<Screen, boolean>
  source: Record<Screen, 'ROLE_DEFAULT' | 'ROLE_RULE' | 'USER_RULE' | 'NOT_FOR_ROLE' | 'DEV_ADMIN'>
}

export interface Organization {
  id: number
  name: string
  active: boolean
  createdAt: string | null
  users: number
  admins: number
  units: number
}

export interface CreatedOrg {
  org: Organization
  admin: UserWithPassword
}

export interface LoginResponse {
  token: string
  user: UserInfo
}

export interface Unit {
  id: number
  name: string
  active: boolean
}

export interface Line {
  id: number
  unitId: number
  code: string
  lineType: ReportType
  processLabel: string | null
  defaultVariety: string | null
  defectLabel: string | null
  sortOrder: number
  active: boolean
}

export interface Lookup {
  id: number
  kind: LookupKind
  name: string
  active: boolean
}

export interface Limit {
  id: number
  reportType: ReportType
  lineId: number | null
  parameter: string
  minValue: number | null
  maxValue: number | null
}

export interface Param {
  key: string
  label: string
  group: string | null
  averaged: boolean
  /** Rice sections 3 and 4: the sample's sources are recorded. */
  sourced: boolean
}

/** Where a rice parameter's sample can be collected from (kept by support per organization). */
export interface Source {
  id: number
  parameter: string
  name: string
  sortOrder: number
  active: boolean
}

/** Sources of the parameters whose sample was NOT mixed; a parameter left out was mixed (all sources). */
export type SourceChoice = Record<string, string[]>

export interface Masters {
  units: Unit[]
  lines: Line[]
  lookups: Lookup[]
  limits: Limit[]
  riceParams: Param[]
  dryerParams: Param[]
  /** The organization's standard rice reading times, day shift (24-hour "HH:mm"). */
  riceTimes: string[]
  sources: Source[]
  /** The same for the night shift, in shift order (21:00 … 06:00). */
  riceNightTimes?: string[]
}

export interface Audit {
  createdBy: string | null
  createdAt: string | null
  updatedBy: string | null
  updatedAt: string | null
  submittedBy: string | null
  submittedAt: string | null
}

export interface RiceReading {
  time: string
  values: Values
  sources?: SourceChoice
}

/** The state of one line inside a report: each line is submitted (locked) and reopened on its own. */
export interface LineState {
  status: ReportStatus
  submittedBy: string | null
  submittedAt: string | null
  updatedBy: string | null
  updatedAt: string | null
}

export interface RiceLine {
  lineId: number
  lineCode?: string
  varietyLabel: string | null
  yielding: number | null
  readings: RiceReading[]
  averages?: Values
  /** The line's version as loaded (send it back with a save of this line; null: the line had nothing yet). */
  version?: number | null
  /** Answers only. */
  state?: LineState
}

export interface RiceReport {
  id: number
  unitId: number
  unitName: string
  reportDate: string
  shift: Shift
  status: ReportStatus
  outOfLimitCount: number
  audit: Audit
  lines: RiceLine[]
  /** Raised on every save; send it back so a save from an out-of-date screen is refused (409). */
  version: number
  /** Standard reading times left out of this report. */
  skippedTimes?: string[]
  /** Average of each column over every reading of every rice mill shown. */
  millAverages?: Record<string, number>
  /** Average yielding of the rice mills shown. */
  millYielding?: number | null
}

export interface RiceReportRequest {
  unitId: number
  reportDate: string
  shift: Shift
  /** Only the lines being saved, each with the version it was loaded at; lines left out stay as they are. */
  lines: RiceLine[]
  /** The report's version loaded (null for a report not yet saved). */
  version: number | null
  /** Standard reading times left out of this report; sent only when changed. */
  skippedTimes?: string[]
}

export interface DryerRow {
  serialNo?: number | null
  time: string | null
  variety: string | null
  batchNo: string | null
  dryersNo: string | null
  siloNo: string | null
  operator: string | null
  qcSupervisor: string | null
  remarks: string | null
  values: Values
}

export interface DryerSection {
  lineId: number
  lineCode?: string
  processLabel?: string | null
  defectLabel?: string | null
  rows: DryerRow[]
  averages?: Values
  /** As on a rice line: the version loaded, and (answers only) the line's state. */
  version?: number | null
  state?: LineState
}

export interface DryerReport {
  id: number
  unitId: number
  unitName: string
  reportDate: string
  status: ReportStatus
  outOfLimitCount: number
  audit: Audit
  sections: DryerSection[]
  /** Raised on every save; send it back so a save from an out-of-date screen is refused (409). */
  version: number
  /** Average of each averaged column over every batch of every dryer line shown. */
  lineAverages?: Values
}

export interface DryerReportRequest {
  unitId: number
  reportDate: string
  /** Only the lines being saved, each with the version it was loaded at; lines left out stay as they are. */
  sections: DryerSection[]
  /** The report's version loaded (null for a report not yet saved). */
  version: number | null
}

export interface ReportSummary {
  type: ReportType
  id: number
  unitId: number
  unitName: string
  reportDate: string
  shift: Shift | null
  status: ReportStatus
  lineCount: number
  readingCount: number
  outOfLimitCount: number
  updatedBy: string | null
  updatedAt: string | null
  submittedBy: string | null
  submittedAt: string | null
}

export interface TrendPoint {
  date: string
  lineCode: string
  values: Values
}

export interface LineStatus {
  lineId: number
  lineCode: string
  type: ReportType
  readingsToday: number
  outOfLimitToday: number
}

export interface FlagCount {
  type: ReportType
  parameter: string
  label: string
  count: number
}

export interface Kpis {
  reports: number
  submitted: number
  readings: number
  outOfLimit: number
  riceFinalBroken: number | null
  riceMc: number | null
  riceYield: number | null
  dryerBroken: number | null
  dryerMc: number | null
  dryerBatches: number
}

export interface Dashboard {
  from: string
  to: string
  today: string
  kpis: Kpis
  previous: Kpis
  lines: LineStatus[]
  riceTrend: TrendPoint[]
  dryerTrend: TrendPoint[]
  flags: FlagCount[]
  recent: ReportSummary[]
}

export interface AdminUser {
  id: number
  username: string
  fullName: string
  role: Role
  active: boolean
  createdAt: string | null
  /** The one unit the account works in; null: the whole organization (admins, and accounts not assigned yet). */
  unitId: number | null
  /** In that unit: every line, or only `lineIds` (rice mills and dryer lines). */
  allLines: boolean
  lineIds: number[]
}

export interface UserWithPassword {
  user: AdminUser
  generatedPassword: string
}

export interface Activity {
  id: number
  at: string
  actor: string
  actorRole: Role
  orgId: number | null
  orgName: string | null
  action: string
  targetType: string
  targetId: number | null
  summary: string
  ip: string | null
  rolledBackAt: string | null
  rolledBackBy: string | null
  rollbackOf: number | null
  canRollBack: boolean
  whyNot: string | null
}

export interface ActivityDetail {
  entry: Activity
  before: unknown
  after: unknown
}

export interface PlatformUser {
  id: number
  username: string
  fullName: string
  role: Role
  active: boolean
  orgId: number | null
  orgName: string | null
  createdAt: string | null
}
