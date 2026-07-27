import { describe, expect, it } from 'vitest'
import { routeFromLocation, selectedJobFromLocation } from './navigation'

function locationFor(pathname: string, search = '', hash = '') {
  return { pathname, search, hash } as Location
}

describe('navigation helpers', () => {
  it('routes clean paths without requiring hash fragments', () => {
    expect(routeFromLocation(locationFor('/apply'))).toBe('apply')
    expect(routeFromLocation(locationFor('/status'))).toBe('status')
    expect(routeFromLocation(locationFor('/admin'))).toBe('admin')
    expect(routeFromLocation(locationFor('/online-test'))).toBe('test')
    expect(routeFromLocation(locationFor('/results'))).toBe('results')
    expect(routeFromLocation(locationFor('/complaints'))).toBe('complaints')
  })

  it('keeps legacy hash routes working', () => {
    expect(routeFromLocation(locationFor('/', '', '#apply'))).toBe('apply')
    expect(routeFromLocation(locationFor('/', '', '#invigilators'))).toBe('invigilators')
  })

  it('reads selected jobs from clean query strings and legacy hashes', () => {
    expect(selectedJobFromLocation(locationFor('/apply', '?job=job-program-operations'))).toBe('job-program-operations')
    expect(selectedJobFromLocation(locationFor('/', '', '#apply?job=job-digital-services'))).toBe('job-digital-services')
  })
})
