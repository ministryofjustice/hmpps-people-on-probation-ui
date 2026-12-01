/* eslint-disable no-param-reassign */
import path from 'path'
import nunjucks from 'nunjucks'
import express from 'express'
import fs from 'fs'
import { initialiseName } from './utils'
import config, { chatbotEnabled } from '../config'
import logger from '../../logger'
import { metricsNumber, metricsPercent, metricsDuration, metricsDate } from './metricsFilters'

export default function nunjucksSetup(app: express.Express): void {
  app.set('view engine', 'njk')

  app.locals.asset_path = '/assets/'
  app.locals.applicationName = 'Probation Account'
  app.locals.environmentName = config.environmentName
  app.locals.environmentNameColour = config.environmentName === 'PRE-PRODUCTION' ? 'govuk-tag--green' : ''
  app.locals.chatbotEnabled = chatbotEnabled
  app.locals.analyticsEnabled = config.features.analytics
  app.locals.feedbackBanner = config.feedbackBanner
  app.locals.features = config.features
  app.locals.sessionExpiryMinutes = config.session.expiryMinutes
  let assetManifest: Record<string, string> = {}

  try {
    const assetMetadataPath = path.resolve(__dirname, '../../assets/manifest.json')
    assetManifest = JSON.parse(fs.readFileSync(assetMetadataPath, 'utf8'))
  } catch (e) {
    if (process.env.NODE_ENV !== 'test') {
      logger.error(e, 'Could not read asset manifest file')
    }
  }

  const njkEnv = nunjucks.configure(
    [
      path.join(__dirname, '../../server/views'),
      'node_modules/govuk-frontend/dist/',
      'node_modules/@ministryofjustice/frontend/',
    ],
    {
      autoescape: true,
      express: app,
      noCache: process.env.NODE_ENV !== 'production',
    },
  )

  njkEnv.addFilter('initialiseName', initialiseName)
  njkEnv.addFilter('metricsNumber', metricsNumber)
  njkEnv.addFilter('metricsPercent', metricsPercent)
  njkEnv.addFilter('metricsDuration', metricsDuration)
  njkEnv.addFilter('metricsDate', metricsDate)
  njkEnv.addFilter('assetMap', (url: string) => assetManifest[url] || url)
}
