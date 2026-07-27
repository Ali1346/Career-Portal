export type ReferralStatus = 'claimed' | 'verified' | 'fake' | 'duplicate'

export type ClaimOutcome = 'accepted' | 'already_yours' | 'taken_by_other'

export type ClaimClassification = { reference: string; outcome: ClaimOutcome }

// Pure classification of an invigilator's submitted application numbers against
// the references already owned in the referrals table. A reference belongs to
// exactly one invigilator (global UNIQUE on application_reference), so once it is
// owned it cannot move to a different invigilator.
//   accepted        -> not yet owned; caller should insert it for `myId`
//   already_yours   -> already owned by this same invigilator
//   taken_by_other  -> already owned by a different invigilator (locked)
export function classifyReferralClaims(
  references: string[],
  ownership: Map<string, string>,
  myId: string,
): ClaimClassification[] {
  const seen = new Set<string>()
  const result: ClaimClassification[] = []
  for (const reference of references) {
    if (seen.has(reference)) continue
    seen.add(reference)
    const owner = ownership.get(reference)
    const outcome: ClaimOutcome = !owner ? 'accepted' : owner === myId ? 'already_yours' : 'taken_by_other'
    result.push({ reference, outcome })
  }
  return result
}

export type ClaimInput = {
  id: string
  invigilatorId: string
  applicationReference: string
  createdAt: Date
}

export type ReferralApplication = { referredById: string | null }

// Pure, idempotent resolution of every claim's status. Safe to re-run at any time.
export function resolveClaimStatuses(
  claims: ClaimInput[],
  applications: Map<string, ReferralApplication>,
): Map<string, ReferralStatus> {
  const result = new Map<string, ReferralStatus>()
  const byReference = new Map<string, ClaimInput[]>()
  for (const item of claims) {
    const group = byReference.get(item.applicationReference) ?? []
    group.push(item)
    byReference.set(item.applicationReference, group)
  }
  for (const [reference, group] of byReference) {
    const application = applications.get(reference)
    if (!application) {
      for (const item of group) result.set(item.id, 'fake')
      continue
    }
    if (application.referredById) {
      for (const item of group) result.set(item.id, item.invigilatorId === application.referredById ? 'verified' : 'fake')
      continue
    }
    const ordered = [...group].sort((a, b) =>
      a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
    ordered.forEach((item, index) => result.set(item.id, index === 0 ? 'verified' : 'duplicate'))
  }
  return result
}
