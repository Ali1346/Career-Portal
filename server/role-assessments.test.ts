import { describe, expect, it } from 'vitest'
import { roleAssessments } from './role-assessments.ts'

describe('role assessment catalog', () => {
  it('provides one 20-question test for every active seeded role', () => {
    expect(roleAssessments).toHaveLength(10)
    expect(new Set(roleAssessments.map((assessment) => assessment.jobId)).size).toBe(10)
    for (const assessment of roleAssessments) {
      expect(assessment.questions).toHaveLength(20)
      expect(assessment.durationMinutes).toBe(25)
      expect(assessment.passingScore).toBe(70)
    }
  })

  it('uses valid, unique question IDs and four valid answer choices', () => {
    const ids = roleAssessments.flatMap((assessment) => assessment.questions.map((question) => question.id))
    expect(new Set(ids).size).toBe(ids.length)
    for (const assessment of roleAssessments) {
      expect(new Set(assessment.questions.map((question) => question.prompt)).size).toBe(20)
      for (const question of assessment.questions) {
        expect(question.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/)
        expect(question.options).toHaveLength(4)
        expect(new Set(question.options).size).toBe(4)
        expect(question.correctIndex).toBeGreaterThanOrEqual(0)
        expect(question.correctIndex).toBeLessThan(4)
      }
    }
  })
})
