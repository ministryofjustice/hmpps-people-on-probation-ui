# Release notes

User-facing features of Check your probation account and the date each was turned on in production.
Add a row when a feature is switched on in prod (merge date is not enough if it is behind a feature flag).
Dates are UK dates in yyyy-MM-dd. Keep rows in date order, newest first.
Separate multiple page paths with commas. Leave optional feature flag, pages and PR cells blank when not applicable.

## Historical date evidence

The backfill uses production flag changes where available and otherwise PR merge dates as deployment proxies.
These are evidenced repository dates, not verified deployment timestamps; the team should confirm the proxies.
The initial release is grouped under #25, which first enabled the production deployment pipeline on 2026-06-24.
It includes features merged before that date rather than claiming they were already available in production.
The feedback flag was already enabled by #21 on 2026-06-18, before production deployment was enabled.

The AI assistant's 2026-07-27 date is the first explicit `FEATURE_CHATBOT=true` entry in production values (#53),
not proof of its first availability: #39 configured its production endpoint on 2026-07-09 and #47 subsequently
introduced a default-on flag. Documents were enabled on 2026-09-14 in the shared Helm values inherited by
production (#76), not in `values-prod.yaml`. Licence functionality merged behind a disabled flag is grouped
under its actual production flag enablement, #110 on 2026-11-26. Research guidance remains disabled and is excluded.
The missed-appointment alert was enabled by #53 and disabled again by #56; both changes are recorded.
Tooling, dependency, infrastructure and analytics-only changes are excluded.
Page paths describe the routes at release time; some have since been redirected.

| Prod date | Feature | Description | Feature flag | Pages | PR |
|---|---|---|---|---|---|
| 2026-11-26 | Licence dates and mobile layouts | Use the licence's own dates and improve maps and progress bars on small screens | | /your-probation, /appointments, /progress | #111 |
| 2026-11-26 | AI assistant welcome | Explain the assistant with agreed one-way welcome wording and remove suggested questions | FEATURE_CHATBOT | /chat | #109 |
| 2026-11-26 | Licence details and conditions | Enable licence sentence details, dates, progress, monitoring tags, standard and specific CVL conditions, condition groups and appointment signposting | FEATURE_LICENCE | /your-probation, /your-probation/licence, /your-probation/standard-conditions, /your-probation/specific-conditions | #110 |
| 2026-11-24 | Probation practitioner phone number | Show the practitioner's phone number on their contact page | | /probation-officer | #108 |
| 2026-11-19 | AI assistant naming | Rename Chat to AI assistant in navigation | FEATURE_CHATBOT | /chat | #107 |
| 2026-11-18 | Early termination guidance hidden | Hide unfinished ending-your-probation-early guidance until it is approved | FEATURE_EARLY_TERMINATION | /progress | #106 |
| 2026-11-17 | Concurrent orders and life sentences | Show concurrent orders and life-sentence information together on Your probation | | /your-probation, /progress | #104 |
| 2026-11-16 | Signed-in landing page | Take signed-in users straight to their dashboard and rename Fred to AI assistant | | /, /chat | #103 |
| 2026-10-30 | Sentence type explanations | Explain sentence types using the sentence type code | | /requirements | #96 |
| 2026-10-26 | Requirement progress data | Base requirement progress on the available information rather than the unit alone | | /requirements | #95 |
| 2026-10-23 | Court order document availability | Hide the court order document row when no document is available | | /requirements | #94 |
| 2026-10-23 | Requirement type guidance | Add requirement labels, explanations and help panels | | /requirements | #93 |
| 2026-10-21 | Date-based requirement progress | Calculate progress from dates for requirements measured in weeks, months or years | | /requirements | #92 |
| 2026-10-20 | Sensitive document warning | Warn people about sensitive information before opening a document | FEATURE_DOCUMENTS | /documents/:id, /documents/:id/view | #91 |
| 2026-10-20 | Progress and achievements | Show progress summaries and achievements on a dedicated page | | /progress | #90 |
| 2026-10-02 | Requirements without totals | Show requirements even when no required count or end date is available | | /requirements | #85 |
| 2026-09-22 | Court order placement | Show the court order document row within the overall order card | | /requirements | #82 |
| 2026-09-22 | Requirements with only an imposed date | Include requirements when the imposed date is the only available date | | /requirements | #81 |
| 2026-09-16 | Offence details privacy | Hide offence details on the requirements page by default | | /requirements | #80 |
| 2026-09-15 | AI assistant beta banner | Use standard page spacing and show the beta banner on the chat page | FEATURE_CHATBOT | /chat | #79 |
| 2026-09-14 | AI assistant presentation | Improve spacing, name fallbacks and suggested prompts | FEATURE_CHATBOT | /chat | #78 |
| 2026-09-14 | Court order documents | Enable document lists and viewing in production, with clearer document cards | FEATURE_DOCUMENTS | /documents, /documents/:id, /documents/:id/view | #76 |
| 2026-09-14 | Full-screen AI assistant | Provide a dedicated full-screen chat page | FEATURE_CHATBOT | /chat | #75 |
| 2026-09-09 | Sign-in verification | Use the configured One Login verification requirement for both sign-in and registration | | /sign-in/start | #73 |
| 2026-09-07 | Practitioner office contact details | Show the office phone number, address and location link | | /probation-officer | #71 |
| 2026-09-04 | Order and requirement explanations | Improve the What does this mean guidance | | /requirements | #70 |
| 2026-09-04 | Practitioner office link | Use the office name as the location link text | | /probation-officer | #69 |
| 2026-09-03 | Sentence labels | Remove the SA2020 prefix and display ORA Adult Custody as Licence | | /requirements | #68 |
| 2026-09-03 | Practitioner office location | Link to the probation practitioner's office location | | /probation-officer | #67 |
| 2026-08-28 | Order and requirement help | Add What does this mean explanations for order and requirement types | | /requirements | #66 |
| 2026-08-24 | Requirement detail pages | Redesign order requirements and add a separate page for each requirement | | /requirements, /requirements/:slug | #64 |
| 2026-08-19 | Goals wording | Clarify goal wording and appointment pagination | | /goals, /appointments | #63 |
| 2026-08-19 | Appointment navigation | Add upcoming and past tabs, pagination and back-to-top links | | /appointments | #61 |
| 2026-08-18 | Persistent chat and suggested questions | Improve chat persistence after logout and update suggested questions | FEATURE_CHATBOT | / | #62 |
| 2026-08-11 | Progress and outcome labels | Improve completed-progress alignment and outcome and detail labels | | /requirements, /appointments | #60 |
| 2026-08-05 | Remote appointment details | Hide physical locations for phone and video appointments and clarify goals wording | | /appointments, /goals | #58 |
| 2026-07-31 | Requirement and progress labels | Clarify requirement progress and improve appointment time parsing | | /requirements, /appointments | #56 |
| 2026-07-31 | Missed-appointment alert disabled | Switch off the missed-appointment alert in production | FEATURE_MISSED_APPOINTMENT_ALERT | / | #56 |
| 2026-07-30 | RAR details | Label rehabilitation activity requirement details clearly | | /requirements | #55 |
| 2026-07-30 | Account page improvements | Improve appointments, requirements and home pages and rename the probation agreement URL | | /, /appointments, /requirements, /probation-agreement | #54 |
| 2026-07-27 | Missed-appointment alert | Enable alerts for missed appointments updated after registration | FEATURE_MISSED_APPOINTMENT_ALERT | / | #53 |
| 2026-07-27 | AI assistant production flag | First explicit production flag enablement for the existing chatbot widget | FEATURE_CHATBOT | / | #53 |
| 2026-07-27 | Reused registration links | Send already registered people to sign-in instead of showing an expired invitation | | /sign-in/start | #53 |
| 2026-07-21 | Admin account preview | Allow authorised administrators to preview an account as a user | FEATURE_ADMIN_PREVIEW | /admin | #51 |
| 2026-07-15 | Appointment labels | Show user-friendly appointment types and outcomes | | /appointments | #50 |
| 2026-07-09 | Requirements update information | Show when requirements were last updated and conditional appointment guidance | | /requirements, /appointments | #40 |
| 2026-07-03 | Unpaid work appointment status | Show the status of past unpaid work appointments | | /appointments | #31 |
| 2026-07-03 | Account usability improvements | Improve unpaid work cards, appointment pagination, probation agreement, accessibility information and welcome video layout | | /appointments, /probation-agreement, /accessibility, /welcome | #30 |
| 2026-07-02 | Welcome page | Show an introductory page to newly registered people | | /welcome | #29 |
| 2026-06-29 | Feedback form sizing | Resize the embedded feedback form to fit its content | FEEDBACK_BANNER_ENABLED | /feedback | #26 |
| 2026-06-24 | Probation account | First production pipeline enablement, including registration, sign-in, account dashboard, appointments, maps and calendar downloads, requirements, goals, practitioner details and personal details | | /, /appointments, /requirements, /goals, /probation-officer, /details | #25 |
| 2026-06-24 | Probation agreement | Explain what to expect while on probation, included in the initial production release | | /expectations | #20 |
| 2026-06-24 | Cookies and feedback | Provide cookie choices and an embedded feedback form in the initial production release | FEEDBACK_BANNER_ENABLED | /cookies, /feedback | #21 |
| 2026-06-24 | Session timeout warning | Warn before an account session expires, included in the initial production release | | | #22 |
