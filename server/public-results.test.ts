import { describe, expect, it } from 'vitest'
import { anonymizeCandidateName, assessmentSummary, workingProfessionals } from './public-results.ts'

describe('public results helpers', () => {
  it('publishes the ten consented working-professional profiles', () => {
    const expectedNames = [
      'Sikandar Ali',
      'Muhammad Usman',
      'Ahmed Raza',
      'Zainab Hassan',
      'Farhan Nadeem',
      'Tanveer Mahmood',
      'Hina Liaquat',
      'Kashif Waqar',
      'Engr. Muhammad Ali Hassan Khan',
      'Daniyal Qureshi',
    ]

    expect(workingProfessionals).toHaveLength(10)
    expect(new Set(workingProfessionals.map(({ jobCategory }) => jobCategory)).size).toBe(10)
    expect(workingProfessionals.map(({ publicName }) => publicName)).toEqual(expectedNames)
    expect(workingProfessionals.every(({ consentConfirmed }) => consentConfirmed)).toBe(true)
  })

  it('publishes only a first name and last initial', () => {
    expect(anonymizeCandidateName('Ayesha Noor Khan')).toBe('Ayesha K.')
    expect(anonymizeCandidateName('Omer')).toBe('Omer')
  })

  it('does not expose an empty candidate name', () => {
    expect(anonymizeCandidateName('   ')).toBe('Candidate')
  })

  it('calculates a bounded aggregate pass rate', () => {
    expect(assessmentSummary(8, 6)).toEqual({ completed: 8, passed: 6, passRate: 75 })
    expect(assessmentSummary(0, 2)).toEqual({ completed: 0, passed: 0, passRate: null })
  })
})
