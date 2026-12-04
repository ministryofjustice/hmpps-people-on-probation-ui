import { dataAccess } from '../data'
import AuditService from './auditService'
import { getPeopleOnProbationService } from './peopleOnProbationService'
import config from '../config'
import MetricsService from './metricsService'

export const services = () => {
  const { applicationInfo, peopleOnProbationApiClient } = dataAccess()

  return {
    applicationInfo,
    auditService: config.sqs.audit.enabled ? new AuditService() : undefined,
    peopleOnProbationService: getPeopleOnProbationService(),
    metricsService: new MetricsService(peopleOnProbationApiClient),
  }
}

export type Services = ReturnType<typeof services>
