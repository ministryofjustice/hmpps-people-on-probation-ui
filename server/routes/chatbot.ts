import { Router, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import config from '../config'
import logger from '../../logger'
import type { Services } from '../services'
import { getSessionCrn } from '../auth/sessionStore'
import { combineSentences, findLicence, groupOrders } from '../utils/concurrentOrders'
import { findCurrentLicenceSummary, findLicenceById } from '../utils/currentLicence'
import { formatPractitionerName, sanitiseOfficeLocationUrl } from '../utils/utils'
import { toAppointmentCardView } from './appointments'
import type { AppointmentCardView } from './appointments'
import { toRequirementViews } from './requirements'
import type { RequirementView } from './requirements'
import { toGoalView } from './goals'
import type { GoalView } from './goals'
import type {
  AddressResponse,
  PersonalDetailsResponse,
  PersonalContactResponse,
  ManagerResponse,
  SentenceProgressResponse,
  RequirementResponse,
  SentenceResponse,
  AppointmentResponse,
  SentencePlanResponse,
} from '../data/peopleOnProbationApiClient'

// Inactivity-only timeout. Not a cap on the whole streamed response —
// legitimate long LLM answers can easily take longer than 30s to fully
// stream. We reset this timer on every chunk we receive; if the upstream
// stops sending for this long, we abort and surface an error frame.
const UPSTREAM_INACTIVITY_TIMEOUT_MS = 30_000
const POP_USER_TOKEN_TTL_SECONDS = 5 * 60

type UserContext = Record<string, unknown>

/**
 * Flattens the raw UserContext into the shape the chatbot's EmbedUserContext
 * pydantic model accepts (name, preferred_name, order_type, supervision_type,
 * probation_practitioner_name, probation_practitioner_phone,
 * next_appointment_date/time/location, requirements[], licence_conditions[]).
 * This is a deliberately narrow, fixed-shape channel used only to sign the
 * identity-binding JWT — it is NOT the path that carries full context to the
 * LLM prompt (that's the raw user_context body, built by buildUserContext).
 * Unknown/missing fields are omitted so the model's `extra="forbid"` validation
 * on the chatbot side accepts the payload.
 */
function flattenForEmbedContext(raw: UserContext): Record<string, unknown> {
  const personalDetails = (raw.personalDetails ?? {}) as Record<string, unknown>
  const name = (personalDetails.name ?? {}) as Record<string, unknown>
  const sentenceProgress = (raw.sentenceProgress ?? {}) as Record<string, unknown>
  const sentence = ((sentenceProgress.sentences as Array<Record<string, unknown>> | undefined) ?? [])[0] ?? {}
  const practitioner = (personalDetails.practitioner ?? {}) as Record<string, unknown>
  const practitionerName = (practitioner.name ?? {}) as Record<string, unknown>
  const futureAppointments = (raw.futureAppointments ?? []) as SanitizedAppointment[]
  const nextAppt = futureAppointments[0]
  const requirements = (sentence.requirements as RequirementView[] | undefined) ?? []

  const flat: Record<string, unknown> = {
    name: [name.forename, name.surname].filter(Boolean).join(' '),
    preferred_name: personalDetails.preferredName,
    order_type: sentence.type,
    probation_practitioner_name: [practitionerName.forename, practitionerName.surname].filter(Boolean).join(' '),
    probation_practitioner_phone: practitioner.telephoneNumber,
    // date/timeRange/address are the same fields the appointments page shows
    // via toAppointmentCardView — see sanitizeAppointment above.
    next_appointment_date: nextAppt?.date,
    next_appointment_time: nextAppt?.timeRange,
    next_appointment_location: nextAppt?.address?.[0],
    // RequirementView.label is what the requirements page prints as the
    // section heading for each requirement (see requirements.ts toRequirementViews).
    requirements: requirements
      .map(r => r.label)
      .filter((r): r is string => typeof r === 'string' && r.length > 0)
      .slice(0, 20),
  }

  // Drop keys with undefined / null / empty values so the chatbot's model
  // treats them as truly absent rather than being sent as null.
  return Object.fromEntries(Object.entries(flat).filter(([, v]) => v !== undefined && v !== null && v !== ''))
}

/**
 * Mints an HS256-signed JWT carrying the flattened embed context, matching the
 * shape the chatbot backend's _verify_pop_user_token expects (claims: `ctx`,
 * `exp`, optional `sub`). Returns undefined when no signing secret is
 * configured — the proxy then falls back to sending user_context in the body.
 */
function mintPopUserToken(raw: UserContext, userId: string, secret: string | undefined): string | undefined {
  if (!secret) return undefined
  const ctx = flattenForEmbedContext(raw)
  return jwt.sign({ sub: userId, ctx }, secret, { algorithm: 'HS256', expiresIn: POP_USER_TOKEN_TTL_SECONDS })
}

/**
 * UI-parity sanitizers.
 *
 * The chatbot must never know more about a user than the POP UI already
 * shows them on screen — otherwise the chatbot can surface fields (e.g. a
 * requirement's internal expectedStartDate/expectedEndDate) that look like a
 * discrepancy or a leak to a user comparing what they see on screen against
 * what the chatbot tells them. Each function below mirrors the exact fields
 * and conditions the corresponding page in server/routes/ renders, rather
 * than forwarding the raw upstream API response.
 *
 * This is a deliberate trade-off versus the old "forward everything"
 * design: a genuinely new upstream field won't reach the chatbot until it's
 * explicitly allowlisted here — same as it wouldn't reach a user until a
 * template is built to show it.
 */
function sanitizeAddress(address?: AddressResponse): Omit<AddressResponse, 'lastUpdatedAt'> | undefined {
  if (!address) return undefined
  const { lastUpdatedAt, ...rest } = address
  return rest
}

function sanitizePersonalDetails(personalDetails: PersonalDetailsResponse): Record<string, unknown> {
  const { name, preferredName, dateOfBirth, telephoneNumber, mobileNumber, emailAddress, mainAddress, practitioner } =
    personalDetails

  const sanitizeContact = (contact: PersonalContactResponse) => ({
    name: contact.name,
    relationship: contact.relationship,
    mobileNumber: contact.mobileNumber,
    emailAddress: contact.emailAddress,
  })

  // Mirrors the probation officer page (see probationOfficer.ts): the PP's own
  // number and the office's phone, address and location link. The team's
  // telephoneNumber and officeAddresses are never shown on screen, so they are
  // not forwarded. The page hides the officer card, the PP's name and number,
  // when the practitioner is unallocated, but still shows the office details.
  const sanitizePractitioner = (mgr: ManagerResponse) => {
    const showOfficer = Boolean(formatPractitionerName(mgr.name))
    const officeLocationUrl = sanitiseOfficeLocationUrl(mgr.officeLocationUrl)
    const showOfficeLink = Boolean(officeLocationUrl && mgr.officeName)
    return {
      name: showOfficer ? mgr.name : undefined,
      telephoneNumber: showOfficer ? mgr.telephoneNumber : undefined,
      officePhoneNumber: mgr.officePhoneNumber,
      officeAddress: sanitizeAddress(mgr.officeAddress ?? undefined),
      officeName: showOfficeLink ? mgr.officeName : undefined,
      officeLocationUrl: showOfficeLink ? officeLocationUrl : undefined,
    }
  }

  return {
    name,
    preferredName,
    dateOfBirth,
    telephoneNumber,
    mobileNumber,
    emailAddress,
    mainAddress: sanitizeAddress(mainAddress),
    emergencyContacts: personalDetails.emergencyContacts?.map(sanitizeContact),
    practitioner: practitioner ? sanitizePractitioner(practitioner) : undefined,
  }
}

// toRequirementViews is the exact function requirements.ts hands to the
// requirements page (see the `res.render('pages/requirements', ...)` call),
// so the requirements here match what the page shows. lastUpdatedAt is only
// ever shown on a single requirement's own detail page (never the requirements
// list this context is built from), so it's stripped here the same way
// sanitizeAddress strips it.
const sanitizeRequirements = (requirements?: RequirementResponse[]) =>
  toRequirementViews(requirements).map(({ lastUpdatedAt, ...rest }) => rest)

function sanitizeSentence(sentence: SentenceResponse): Record<string, unknown> {
  return {
    type: sentence.type,
    startDate: sentence.startDate,
    expectedEndDate: sentence.expectedEndDate,
    mainOffence: sentence.mainOffence?.description ? { description: sentence.mainOffence.description } : undefined,
    requirements: sanitizeRequirements(sentence.requirements),
    // licenceConditions is never rendered anywhere in the UI — dropped entirely.
  }
}

// The licence's own dates and whether its sentence is indeterminate, as the licence page works them out.
type LicenceDates = {
  indeterminate: boolean
  // From CVL: when the licence started, on release.
  licenceStartDate?: string
  // From Prisoner Search: when the licence ends.
  licenceExpiryDate?: string
}

function sanitizeSentenceProgress(
  sentenceProgress: SentenceProgressResponse,
  licenceDates: LicenceDates = { indeterminate: false },
): Record<string, unknown> {
  // The same view as the "Your probation" pages: the licence first, if there is one, then each order
  // (matching orders as one, see groupOrders) with its own requirements, as on the order's page. The
  // licence has the sentence's dates from nDelius and its own start and expiry dates, as on the licence
  // page. A licence for an indeterminate sentence (such as life) has no end dates.
  const { licence } = findLicence(sentenceProgress.sentences)
  const orders = groupOrders(sentenceProgress.sentences?.filter(sentence => sentence !== licence))
  const { indeterminate, licenceStartDate, licenceExpiryDate } = licenceDates
  return {
    sentences: [
      ...(licence
        ? [
            {
              ...sanitizeSentence({
                ...licence,
                requirements: [],
                ...(indeterminate && { expectedEndDate: undefined }),
              }),
              licenceStartDate,
              licenceExpiryDate: indeterminate ? undefined : licenceExpiryDate,
            },
          ]
        : []),
      ...orders.map(order => sanitizeSentence(order)),
    ],
    // Orders that don't match, without a licence, also have their requirements listed together on the
    // summary, each once ("Requirements in your orders"); kept apart from any one order.
    ...(!licence &&
      orders.length > 1 && {
        requirements: sanitizeRequirements(combineSentences(orders)?.requirements),
      }),
  }
}

// The licence's dates, for someone on licence, as the licence page works them out: whether it's
// indeterminate and when it expires from the licence summary, and when it started from the licence's
// details. Each is looked up on its own, so if one can't be loaded the other is still sent; if the summary
// can't be loaded, no licence dates are sent and the sentence's end date is kept, as on the page.
const loadLicenceDates = async (services: Services, crn: string): Promise<LicenceDates> => {
  const summary = await findCurrentLicenceSummary(services, crn).catch((err): undefined => {
    logger.warn({ err, crn }, 'Could not load the licence summary for the chatbot; using the sentence end date')
    return undefined
  })
  if (!summary) return { indeterminate: false }
  const licence = await findLicenceById(services, crn, summary.id).catch((err): undefined => {
    logger.warn({ err, crn }, 'Could not load the licence for the chatbot; leaving out its start date')
    return undefined
  })
  return {
    indeterminate: summary.indeterminateSentence === true,
    licenceStartDate: licence?.licenceStartDate,
    licenceExpiryDate: summary.licenceExpiryDate,
  }
}

const loadSentenceProgress = async (services: Services, crn: string) => {
  const sentenceProgress = await services.peopleOnProbationService.getSentences(crn)
  const licenceDates = findLicence(sentenceProgress.sentences).licence
    ? await loadLicenceDates(services, crn)
    : undefined
  return sanitizeSentenceProgress(sentenceProgress, licenceDates)
}

type SanitizedAppointment = Omit<
  AppointmentCardView,
  'mapUrl' | 'calendarUrl' | 'pickUpMapUrl' | 'workMapUrl' | 'outcomeTagClasses'
>

// toAppointmentCardView is the exact function appointments.ts hands to the
// appointments page (see the `res.render('pages/appointments', ...)` call).
// Reusing it means anything the appointments page shows for an appointment
// row is what the chatbot sees too — mapUrl/calendarUrl/pickUpMapUrl/
// workMapUrl are click-through links rather than information about the user,
// and outcomeTagClasses is a CSS colour class for the status badge, so both
// are dropped here.
function sanitizeAppointment(appointment: AppointmentResponse): SanitizedAppointment {
  const { mapUrl, calendarUrl, pickUpMapUrl, workMapUrl, outcomeTagClasses, ...rest } =
    toAppointmentCardView(appointment)
  return rest
}

function sanitizeAppointments(appointments: AppointmentResponse[]): SanitizedAppointment[] {
  return appointments.map(sanitizeAppointment)
}

// The goals screen only ever renders these three tabs (see goals.ts, which
// filters by these exact statuses into currentGoals/futureGoals/
// achievedGoals). A goal with any other status isn't reachable from any tab,
// so it isn't "on the UI" and shouldn't be visible to the chatbot either.
const VISIBLE_GOAL_STATUSES = ['ACTIVE', 'FUTURE', 'ACHIEVED']

// toGoalView is the exact function goals.ts hands to the goals page (see
// each `.filter(...).map(toGoalView)` call feeding res.render). Reusing it
// means the chatbot's view of a goal is byte-for-byte the goals page's view.
function sanitizeSentencePlan(sentencePlan: SentencePlanResponse): { goals: GoalView[] } {
  // crn, nomis, planStatus: never shown on the goals screen — dropped.
  const visibleGoals = (sentencePlan.goals ?? []).filter(g => VISIBLE_GOAL_STATUSES.includes(g.goalStatus))
  return { goals: visibleGoals.map(toGoalView) }
}

/**
 * Builds the chatbot's user_context payload from the authenticated user's
 * profile. Driven entirely from server-side data so callers can't supply
 * or tamper with the context.
 *
 * Each source is sanitized to UI parity (see the sanitize* functions above)
 * before being included — the chatbot should only ever be able to tell a
 * user something they could already see somewhere in the POP UI.
 */
async function buildUserContext(services: Services, user: { userId: string }, crn: string): Promise<UserContext> {
  const service = services.peopleOnProbationService
  // Fetch each source independently — if one endpoint 500s or 404s, the
  // others still contribute their share of context. Previously we used
  // Promise.all which rejects the whole thing on any single failure,
  // meaning one flaky upstream call dropped ALL personalisation and the
  // chatbot fell back to its anonymous-session system prompt ("I don't
  // have access to your personal information in this session…"). Users
  // saw that even though they were signed in.
  const sources = {
    personalDetails: () => service.getPersonalDetails(crn).then(sanitizePersonalDetails),
    sentenceProgress: () => loadSentenceProgress(services, crn),
    futureAppointments: () => service.getFutureAppointments(crn, 0, 10).then(r => sanitizeAppointments(r.content)),
    pastAppointments: () => service.getPastAppointments(crn, 0, 10).then(r => sanitizeAppointments(r.content)),
    sentencePlan: () => service.getSentencePlan(crn).then(sanitizeSentencePlan),
  } as const

  const entries = await Promise.all(
    (Object.entries(sources) as Array<[keyof typeof sources, (typeof sources)[keyof typeof sources]]>).map(
      async ([key, fetchSource]) => {
        try {
          return [key, await fetchSource()] as const
        } catch (err) {
          logger.warn({ err, crn }, `${key} failed; continuing without it`)
          return [key, null] as const
        }
      },
    ),
  )

  const context = Object.fromEntries(entries.filter(([, value]) => value !== null))

  return {
    ...context,
    metadata: { crn, userId: user.userId },
  }
}

/**
 * Chatbot routes:
 *   POST /api/chatbot/chat — proxies the chat request to the live embed API
 *                            with X-API-Key auth, and streams the response
 *                            back as SSE. user_context is always built
 *                            server-side from the authenticated session.
 */
export default function chatbotRoutes(services: Services): Router {
  const router = Router()

  router.use((_req, res, next) => {
    if (res.locals.user?.previewedByAdmin) {
      res.status(403).json({ error: 'AI assistant is unavailable during admin preview' })
      return
    }
    next()
  })

  router.post('/chat', async (req: Request, res: Response) => {
    const { apiUrl } = config.popChatbot
    const { apiKey } = config.popChatbot
    const { user } = res.locals
    const crn = getSessionCrn(user)

    if (!user) {
      res.status(401).json({ error: 'Not authenticated' })
      return
    }

    res.setHeader('Content-Type', 'text/event-stream')
    res.setHeader('Cache-Control', 'no-cache, no-transform')
    res.setHeader('X-Accel-Buffering', 'no')

    const send = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`)
    }

    if (!config.features.chatbot || !apiUrl || !apiKey) {
      send({ type: 'error', text: 'Chatbot service is not configured' })
      res.end()
      return
    }

    // Only forward fields the embed API expects. user_context is always
    // built server-side from the authenticated session — never trusted
    // from the request body. session_token is echoed straight through
    // from the widget; the backend uses it to prove the caller owns the
    // conversation on any follow-up (same-conversation) request.
    const { message, conversation_id: conversationId, session_token: sessionToken } = req.body ?? {}
    let userContext: UserContext | undefined
    if (crn) {
      try {
        userContext = await buildUserContext(services, user, crn)
      } catch (err) {
        logger.warn({ err }, 'Could not build user context for chat; continuing without it')
      }
    }
    const upstreamBody = {
      message,
      conversation_id: conversationId,
      session_token: sessionToken,
      user_context: userContext,
    }

    // When POP_CHATBOT_USER_TOKEN_SECRET is set, sign a short-lived JWT
    // carrying the flattened embed context. The chatbot backend requires
    // this whenever its POP_USER_TOKEN_SECRET is set, so a leaked API
    // key alone can't be used to fabricate a user identity. When the
    // secret isn't set, the token header is omitted and the chatbot
    // falls back to trusting the body user_context — matches today's
    // behaviour.
    const popUserToken = userContext
      ? mintPopUserToken(userContext, user.userId, config.popChatbot.userTokenSecret)
      : undefined

    // Abort the upstream call if it goes idle, or if the client disconnects.
    // The timer is reset on every chunk received from upstream (see the
    // reader loop below) — so this bounds silence between chunks, not the
    // total streaming duration.
    const controller = new AbortController()
    let idleTimer: NodeJS.Timeout = setTimeout(() => controller.abort(), UPSTREAM_INACTIVITY_TIMEOUT_MS)
    const resetIdleTimer = () => {
      clearTimeout(idleTimer)
      idleTimer = setTimeout(() => controller.abort(), UPSTREAM_INACTIVITY_TIMEOUT_MS)
    }
    req.on('close', () => {
      clearTimeout(idleTimer)
      controller.abort()
    })

    // Route to the streaming variant of the embed API. The backend at
    // /chatbot/chat-embed-stream already emits properly-formatted
    // `data: {...}\n\n` SSE frames matching this route's own SSE contract,
    // so we forward the response body straight through with no wrapping.
    // Deployment config (POP_CHATBOT_API_URL in the values files) is
    // expected to point directly at the streaming endpoint.
    const upstreamHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-API-Key': apiKey,
      Accept: 'text/event-stream',
    }
    if (popUserToken) {
      upstreamHeaders['X-POP-User-Token'] = popUserToken
    }

    try {
      const upstream = await fetch(apiUrl, {
        method: 'POST',
        headers: upstreamHeaders,
        body: JSON.stringify(upstreamBody),
        signal: controller.signal,
      })

      if (!upstream.ok) {
        const text = await upstream.text().catch(() => '')
        logger.warn(
          { status: upstream.status, statusText: upstream.statusText, body: text.slice(0, 1000) },
          'Chatbot upstream returned a non-2xx response',
        )
        send({ type: 'error', text: 'Chatbot service unavailable' })
        res.end()
        return
      }

      if (!upstream.body) {
        send({ type: 'error', text: 'Chatbot service returned no response body' })
        res.end()
        return
      }

      // Pipe the SSE frames from the backend straight through to the widget.
      // Reading in chunks (rather than awaiting the whole body) preserves
      // token-by-token streaming end-to-end. Awaiting sequentially inside
      // the loop is exactly the right pattern here — we can't read chunk
      // N+1 before chunk N — so disable the no-await-in-loop rule locally.
      const reader = upstream.body.getReader()
      try {
        for (;;) {
          // eslint-disable-next-line no-await-in-loop
          const { done, value } = await reader.read()
          if (done) break
          if (value) {
            // Upstream is alive — push the idle-abort window out again.
            resetIdleTimer()
            res.write(value)
          }
        }
      } finally {
        reader.releaseLock()
        if (!res.writableEnded) res.end()
      }
    } catch (err) {
      if ((err as { name?: string }).name === 'AbortError') {
        logger.warn('Chatbot proxy aborted (timeout or client disconnect)')
        if (!res.writableEnded) {
          send({ type: 'error', text: 'Chatbot request timed out' })
          res.end()
        }
        return
      }
      logger.warn({ err }, 'Chatbot proxy failed')
      // Guard the send: we may have already streamed the whole response
      // out and called res.end() in the reader's finally block — writing
      // to a finished response throws ERR_STREAM_WRITE_AFTER_END.
      if (!res.writableEnded) {
        send({ type: 'error', text: 'Chatbot service unavailable' })
        res.end()
      }
    } finally {
      clearTimeout(idleTimer)
    }
  })

  /**
   * POST /api/chatbot/chat/feedback — proxies widget thumbs up/down to the
   * chatbot backend's /chatbot/feedback-embed endpoint. Widget calls
   * `${apiBaseUrl}/feedback` where apiBaseUrl is /api/chatbot/chat, so the
   * request lands here.
   */
  router.post('/chat/feedback', async (req: Request, res: Response) => {
    const { apiUrl, apiKey, feedbackUrl: configuredFeedbackUrl } = config.popChatbot
    const { user } = res.locals

    if (!user) {
      res.status(401).json({ error: 'Not authenticated' })
      return
    }
    if (!config.features.chatbot || !apiUrl || !apiKey) {
      res.status(503).json({ error: 'Chatbot service is not configured' })
      return
    }

    // Prefer an explicit POP_CHATBOT_FEEDBACK_URL. Fall back to deriving
    // from POP_CHATBOT_API_URL by swapping the endpoint path (works while
    // both endpoints live at the same base path). If derivation fails
    // (URL doesn't end with /chat-embed-stream) we 503 rather than
    // silently POSTing to the wrong place — otherwise chat would keep
    // working while feedback broke, and the chat smoke test wouldn't
    // catch it.
    let feedbackUrl = configuredFeedbackUrl
    if (!feedbackUrl) {
      const derived = apiUrl.replace(/\/chat-embed-stream(\/?)$/, '/feedback-embed$1')
      if (derived === apiUrl) {
        logger.warn(
          { apiUrl },
          'POP_CHATBOT_API_URL does not end with /chat-embed-stream; set POP_CHATBOT_FEEDBACK_URL explicitly',
        )
        res.status(503).json({ error: 'Chatbot feedback endpoint is not configured' })
        return
      }
      feedbackUrl = derived
    }

    // Only forward the fields the embed feedback endpoint expects. _csrf and
    // any other body fields are dropped. session_token proves the caller
    // owns the conversation — the backend requires it whenever
    // conversation_id is set (matching the chat flow) so that a leaked
    // X-API-Key alone can't be used to poison arbitrary conversations'
    // feedback aggregates.
    const {
      message_id: messageId,
      feedback_type: feedbackType,
      feedback_value: feedbackValue,
      conversation_id: conversationId,
      session_token: sessionToken,
    } = req.body ?? {}

    if (!messageId || !feedbackType) {
      res.status(400).json({ error: 'message_id and feedback_type are required' })
      return
    }

    try {
      const upstream = await fetch(feedbackUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': apiKey,
        },
        body: JSON.stringify({
          message_id: messageId,
          feedback_type: feedbackType,
          feedback_value: feedbackValue ?? null,
          conversation_id: conversationId,
          session_token: sessionToken,
        }),
      })

      if (!upstream.ok) {
        const text = await upstream.text().catch(() => '')
        logger.warn(
          { status: upstream.status, body: text.slice(0, 500) },
          'Chatbot feedback upstream returned a non-2xx response',
        )
        res.status(502).json({ error: 'Chatbot feedback service unavailable' })
        return
      }

      res.status(200).json({ message: 'Feedback recorded' })
    } catch (err) {
      logger.warn({ err }, 'Chatbot feedback proxy failed')
      res.status(502).json({ error: 'Chatbot feedback service unavailable' })
    }
  })

  return router
}
