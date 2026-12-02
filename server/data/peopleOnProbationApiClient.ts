import { RestClient, asSystem } from '@ministryofjustice/hmpps-rest-client'
import type { AuthenticationClient } from '@ministryofjustice/hmpps-auth-clients'
import logger from '../../logger'
import config from '../config'
import type {
  MetricsQuery,
  LoginMetricsResponse,
  InviteMetricsResponse,
  SessionMetricsResponse,
  PageMetricsResponse,
  PageViewRecordsQuery,
  PageViewRecordsResponse,
  InteractionMetricsResponse,
  DeviceMetricsResponse,
  DetailsQuery,
  InviteDetailGroup,
  InviteDetailsResponse,
  UserDetailsResponse,
} from './model/metrics'

export interface PersonNameResponse {
  forename: string
  middleName?: string
  surname: string
}

export interface AddressResponse {
  houseNumber?: string
  buildingName?: string
  street?: string
  town?: string
  district?: string
  county?: string
  postcode?: string
  lastUpdatedAt?: string
}

export interface TeamResponse {
  telephoneNumber?: string
  officeAddresses: AddressResponse[]
}

export interface ManagerResponse {
  name: PersonNameResponse
  telephoneNumber?: string | null
  team?: TeamResponse
  officeLocationUrl?: string | null
  officeName?: string | null
  officePhoneNumber?: string | null
  officeAddress?: AddressResponse | null
}

export interface PersonalContactResponse {
  name: PersonNameResponse
  relationship?: string
  mobileNumber?: string
  emailAddress?: string
}

export interface PersonalDetailsResponse {
  name: PersonNameResponse
  preferredName?: string
  dateOfBirth?: string
  mainAddress?: AddressResponse
  telephoneNumber?: string
  mobileNumber?: string
  emailAddress?: string
  emergencyContacts: PersonalContactResponse[]
  practitioner?: ManagerResponse
  lastUpdatedAt?: string
}

export interface CategoryResponse {
  code: string
  description: string
}

export interface RequirementResponse {
  mainCategory?: CategoryResponse
  subCategory?: CategoryResponse
  required?: number
  completed?: number
  unit?: string
  imposedDate?: string
  expectedStartDate?: string
  expectedEndDate?: string
  actualStartDate?: string
  actualEndDate?: string
  lastUpdatedAt?: string
}

export interface LicenceConditionResponse {
  type?: string
  description?: string
  mainCategory?: CategoryResponse
  subCategory?: CategoryResponse
  startDate?: string
  expectedEndDate?: string
}

export interface OffenceResponse {
  code?: string
  description?: string
}

export interface SentenceResponse {
  eventNumber?: number
  type?: string
  // nDelius disposal type code (e.g. '327'), used to explain the sentence type.
  typeCode?: string
  // Prison book number (e.g. '76148A') for custodial sentences. Not the numeric bookingId on licences.
  bookNumber?: string
  startDate?: string
  expectedEndDate?: string
  requirements: RequirementResponse[]
  licenceConditions: LicenceConditionResponse[]
  mainOffence?: OffenceResponse
  additionalOffences?: OffenceResponse[]
  lastUpdatedAt?: string
}

export interface SentenceProgressResponse {
  sentences: SentenceResponse[]
}

// Licences come from Create and Vary a Licence (CVL). The API only returns ACTIVE licences.
export interface LicenceSummaryResponse {
  id: number
  kind?: string
  licenceType?: string
  policyVersion?: string
  version?: string
  statusCode?: string
  prisonNumber?: string
  bookingId?: number
  crn?: string
  approvedDateTime?: string
  createdDateTime?: string
  updatedDateTime?: string
  isInPssPeriod?: boolean
  // From Prisoner Search; only present when the prisoner's current booking matches this licence.
  sentenceStartDate?: string
  sentenceExpiryDate?: string
  licenceExpiryDate?: string
  // True for a sentence with no end date, such as life or IPP, so the licence never expires.
  indeterminateSentence?: boolean
}

export interface StandardLicenceConditionResponse {
  code?: string
  text?: string
}

export interface AdditionalLicenceConditionResponse {
  id?: number
  category?: string
  // CVL's condition type, such as STANDARD, CURFEW, IMAGE_UPLOAD, ELECTRONIC_MONITORING or
  // ELECTRONIC_MONITORING_WITH_RESTRICTIONS. Kept as a string, as CVL may add more.
  type?: string
  code?: string
  text?: string
  // Free text for image upload conditions, such as the name of a mapped area.
  description?: string | null
  // When electronic monitoring for this condition ends (yyyy-MM-dd).
  endDate?: string | null
  // Curfew conditions' times. Not shown yet.
  curfewTimes?: LicenceConditionCurfewTimeResponse[]
  restrictions: string[]
  hasImageUpload?: boolean
}

// Times are HH:mm. An endTime earlier than startTime runs past midnight.
export interface LicenceConditionCurfewTimeResponse {
  startTime?: string | null
  endTime?: string | null
}

// The address a person on home detention curfew (HDC) must stay at during their curfew.
export interface CurfewAddressResponse {
  uprn?: string | null
  firstLine?: string | null
  secondLine?: string | null
  townOrCity?: string | null
  county?: string | null
  postcode?: string | null
}

// An HDC curfew period. Days are CVL's day names, e.g. MONDAY; the first night's curfew has none.
export interface HdcCurfewTimeResponse {
  fromDay?: string | null
  fromTime?: string | null
  untilDay?: string | null
  untilTime?: string | null
}

export interface LicenceConditionImage {
  body: Buffer
  contentType: string
}

export interface BespokeLicenceConditionResponse {
  text?: string
}

export interface LicenceConditionSetResponse {
  standard: StandardLicenceConditionResponse[]
  additional: AdditionalLicenceConditionResponse[]
  bespoke: BespokeLicenceConditionResponse[]
}

// AP = all-purpose licence conditions, PSS = post-sentence supervision conditions.
export interface LicenceConditionsResponse {
  AP?: LicenceConditionSetResponse
  PSS?: LicenceConditionSetResponse
}

export interface LicenceResponse {
  id: number
  kind?: string
  licenceType?: string
  policyVersion?: string
  version?: string
  statusCode?: string
  prisonNumber?: string
  bookingId?: number
  crn?: string
  approvedDateTime?: string
  createdDateTime?: string
  updatedDateTime?: string
  licenceStartDate?: string
  isInPssPeriod?: boolean
  conditions?: LicenceConditionsResponse
  // Home detention curfew (kind HDC) licences only; the keys are left out for other licences.
  curfewAddress?: CurfewAddressResponse
  // Not shown yet.
  firstNightCurfewTimes?: HdcCurfewTimeResponse
  // Not shown yet.
  curfewTimes?: HdcCurfewTimeResponse[]
}

export interface PractitionerResponse {
  name?: PersonNameResponse
}

export interface UnpaidWorkProjectResponse {
  code?: string
  description?: string
  address?: AddressResponse
}

export interface UnpaidWorkResponse {
  pickUpLocation?: AddressResponse
  project?: UnpaidWorkProjectResponse
}

export interface AppointmentResponse {
  date?: string
  startTime?: string
  endTime?: string
  type?: string
  typeCode?: string
  outcome?: string
  nationalStandards?: boolean
  lastUpdatedAt?: string
  practitioner?: PractitionerResponse
  location?: AddressResponse
  attended?: boolean
  complied?: boolean
  unpaidWork?: UnpaidWorkResponse | null
}

export interface PageMetadataResponse {
  size: number
  number: number
  totalElements: number
  totalPages: number
}

export interface PagedAppointmentsResponse {
  content: AppointmentResponse[]
  page: PageMetadataResponse
}

export interface RegistrationInviteValidationResponse {
  id: string
  status: string
  expiresAt: string
}

export type CompleteOneLoginRegistrationRequest = {
  token: string
  oneLoginSubject: string
  email?: string
  mobileNumber?: string
}

export type CurrentRegisteredUserRequest = {
  oneLoginSubject: string
}

export interface RegisteredUserResponse {
  id: string
  personReference: string
  email?: string
  mobileNumber?: string
  status: string
  createdAt: string
  lastSignedInAt?: string
}

export interface StepResponse {
  description?: string
  status?: string
  actor?: string
  statusDate?: string
}

export interface GoalResponse {
  goalTitle: string
  areaOfNeed: string
  relatedAreaOfNeed: string[]
  targetDate?: string
  goalStatus: string
  steps: StepResponse[]
}

export interface SentencePlanResponse {
  crn: string
  nomis: string
  planStatus?: string
  goals: GoalResponse[]
}

export type DocumentType = 'COURT_ORDER' | 'LICENCE_CONDITION'

export interface DocumentResponse {
  id: string
  name: string
  documentType: DocumentType
  uploadedAt: string
}

export interface DocumentViewResponse extends DocumentResponse {
  viewUrl: string
}

export interface DocumentsResponse {
  documents: DocumentResponse[]
}

export interface DocumentUploadPresignResponse {
  s3Key: string
  uploadUrl: string
  contentType: string
}

export type CreateDocumentRequest = {
  name: string
  s3Key: string
  documentType: DocumentType
  uploadedBy: string
}

export type AnalyticsDeviceType = 'desktop' | 'tablet' | 'mobile' | 'unknown'

export type AnalyticsEventName =
  | 'page_viewed'
  | 'page_exited'
  | 'session_started'
  | 'session_ended'
  | 'registration_succeeded'
  | 'registration_failed'
  | 'login_succeeded'
  | 'login_failed'
  | 'interaction_clicked'

export type AnalyticsEvent = {
  eventId: string
  eventName: AnalyticsEventName
  occurredAt: string
  sessionId: string
  userId?: string
  application: string
  deviceType?: AnalyticsDeviceType
  pagePath: string
  properties?: Record<string, unknown>
}

export interface PeopleOnProbationApiErrorResponse {
  status: number
  errorCode: string
  userMessage: string
  developerMessage: string
  moreInfo: string
}

export default class PeopleOnProbationApiClient extends RestClient {
  getLoginMetrics(query: MetricsQuery = {}) {
    return this.get<LoginMetricsResponse>({ path: '/v1/metrics/logins', query: { ...query } }, asSystem())
  }

  getInviteMetrics(query: MetricsQuery = {}) {
    return this.get<InviteMetricsResponse>({ path: '/v1/metrics/invites', query: { ...query } }, asSystem())
  }

  getSessionMetrics(query: MetricsQuery = {}) {
    return this.get<SessionMetricsResponse>({ path: '/v1/metrics/sessions', query: { ...query } }, asSystem())
  }

  getPageMetrics(query: MetricsQuery & { limit?: number } = {}) {
    return this.get<PageMetricsResponse>({ path: '/v1/metrics/pages', query: { ...query } }, asSystem())
  }

  getInteractionMetrics(query: MetricsQuery & { limit?: number } = {}) {
    return this.get<InteractionMetricsResponse>({ path: '/v1/metrics/interactions', query: { ...query } }, asSystem())
  }

  getDeviceMetrics(query: MetricsQuery = {}) {
    return this.get<DeviceMetricsResponse>({ path: '/v1/metrics/devices', query: { ...query } }, asSystem())
  }

  getRegisteredUserDetails(query: DetailsQuery = {}) {
    return this.get<UserDetailsResponse>(
      { path: '/v1/metrics/logins/registered-users', query: { ...query } },
      asSystem(),
    )
  }

  getUsersLoggedInDetails(query: DetailsQuery = {}) {
    return this.get<UserDetailsResponse>(
      { path: '/v1/metrics/logins/users-logged-in', query: { ...query } },
      asSystem(),
    )
  }

  getPageViewRecords(query: PageViewRecordsQuery = {}) {
    return this.get<PageViewRecordsResponse>({ path: '/v1/metrics/pages/views', query: { ...query } }, asSystem())
  }

  getInviteDetails(group: InviteDetailGroup, query: DetailsQuery = {}) {
    return this.get<InviteDetailsResponse>(
      { path: '/v1/metrics/invites/details', query: { ...query, group } },
      asSystem(),
    )
  }

  constructor(authenticationClient: AuthenticationClient) {
    super('People on Probation API', config.apis.peopleOnProbationApi, logger, authenticationClient)
  }

  getName(crn: string, options: { retries?: number } = {}) {
    return this.get<PersonNameResponse>({ path: `/v1/person/${crn}/name`, retries: options.retries }, asSystem())
  }

  getPersonalDetails(crn: string) {
    return this.get<PersonalDetailsResponse>({ path: `/v1/person/${crn}/personal-details` }, asSystem())
  }

  getSentences(crn: string) {
    return this.get<SentenceProgressResponse>({ path: `/v1/person/${crn}/sentences` }, asSystem())
  }

  getLicences(crn: string) {
    return this.get<LicenceSummaryResponse[]>({ path: `/v1/person/${crn}/licences` }, asSystem())
  }

  getLicence(crn: string, licenceId: number) {
    return this.get<LicenceResponse>({ path: `/v1/person/${crn}/licences/${licenceId}` }, asSystem())
  }

  // The image uploaded for an additional condition with hasImageUpload, e.g. an exclusion zone map, as raw
  // bytes with the content type the API detected from them (CVL's maps are usually PNG). Uses a raw get()
  // rather than stream(), which drops the response headers. Errors still reject with the API's status
  // (e.g. 404).
  async getLicenceConditionImage(crn: string, licenceId: number, conditionId: number): Promise<LicenceConditionImage> {
    const response = await this.get<{ body: Buffer; headers: Record<string, string | undefined> }>(
      {
        path: `/v1/person/${crn}/licences/${licenceId}/conditions/${conditionId}/image-upload`,
        raw: true,
        responseType: 'blob',
      },
      asSystem(),
    )
    return { body: response.body, contentType: response.headers['content-type'] ?? 'application/octet-stream' }
  }

  getFutureAppointments(crn: string, page = 0, size = 50) {
    return this.get<PagedAppointmentsResponse>(
      { path: `/v1/person/${crn}/future-appointments`, query: { page, size } },
      asSystem(),
    )
  }

  getPastAppointments(crn: string, page = 0, size = 50) {
    return this.get<PagedAppointmentsResponse>(
      { path: `/v1/person/${crn}/past-appointments`, query: { page, size } },
      asSystem(),
    )
  }

  validateRegistrationInvite(token: string) {
    return this.post<RegistrationInviteValidationResponse, PeopleOnProbationApiErrorResponse>(
      {
        path: '/v1/registration-invites/validate',
        data: { token },
      },
      asSystem(),
    )
  }

  completeOneLoginRegistration(request: CompleteOneLoginRegistrationRequest) {
    return this.post<RegisteredUserResponse, PeopleOnProbationApiErrorResponse>(
      {
        path: '/v1/registration-invites/complete-one-login',
        data: request,
      },
      asSystem(),
    )
  }

  getCurrentRegisteredUser(request: CurrentRegisteredUserRequest) {
    return this.post<RegisteredUserResponse, PeopleOnProbationApiErrorResponse>(
      {
        path: '/v1/users/current',
        data: request,
      },
      asSystem(),
    )
  }

  getSentencePlan(crn: string) {
    return this.get<SentencePlanResponse>({ path: `/v1/person/${crn}/sentence-plan` }, asSystem())
  }

  getDocuments(crn: string) {
    return this.get<DocumentsResponse>({ path: `/v1/person/${crn}/documents` }, asSystem())
  }

  getDocument(crn: string, documentId: string) {
    return this.get<DocumentViewResponse>({ path: `/v1/person/${crn}/documents/${documentId}` }, asSystem())
  }

  presignDocumentUpload(crn: string, documentType: DocumentType) {
    return this.post<DocumentUploadPresignResponse, PeopleOnProbationApiErrorResponse>(
      { path: `/v1/person/${crn}/documents/presign`, data: { documentType } },
      asSystem(),
    )
  }

  createDocument(crn: string, request: CreateDocumentRequest) {
    return this.post<DocumentResponse, PeopleOnProbationApiErrorResponse>(
      { path: `/v1/person/${crn}/documents`, data: request },
      asSystem(),
    )
  }

  postAnalyticsEvent(event: AnalyticsEvent) {
    return this.post<{ eventId: string }, PeopleOnProbationApiErrorResponse>(
      { path: '/v1/analytics/events', data: event },
      asSystem(),
    )
  }
}
