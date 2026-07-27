export function anonymizeCandidateName(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return 'Candidate'
  if (parts.length === 1) return parts[0]
  return `${parts[0]} ${parts.at(-1)?.charAt(0).toUpperCase()}.`
}

export function assessmentSummary(total: number, passed: number) {
  const safeTotal = Math.max(0, Math.trunc(total))
  const safePassed = Math.min(safeTotal, Math.max(0, Math.trunc(passed)))
  return {
    completed: safeTotal,
    passed: safePassed,
    passRate: safeTotal ? Math.round((safePassed / safeTotal) * 100) : null,
  }
}

export type WorkingProfessional = {
  publicName: string
  avatarInitials: string
  jobCategory: string
  role: string
  department: string
  location: string
  startMonthYear: string
  consentConfirmed: true
}

export const workingProfessionals = [
  {
    publicName: 'Sikandar Ali',
    avatarInitials: 'SA',
    jobCategory: 'Online Teaching',
    role: 'Online Teaching Instructor',
    department: 'Teaching',
    location: 'Pakistan',
    startMonthYear: 'September 2024',
    consentConfirmed: true,
  },
  {
    publicName: 'Muhammad Usman',
    avatarInitials: 'MU',
    jobCategory: 'Data Entry',
    role: 'Data Entry Specialist',
    department: 'Administration',
    location: 'Pakistan',
    startMonthYear: 'January 2025',
    consentConfirmed: true,
  },
  {
    publicName: 'Ahmed Raza',
    avatarInitials: 'AR',
    jobCategory: 'Call and Chat Agent',
    role: 'Support Agent',
    department: 'Customer Support',
    location: 'Pakistan',
    startMonthYear: 'November 2024',
    consentConfirmed: true,
  },
  {
    publicName: 'Zainab Hassan',
    avatarInitials: 'ZH',
    jobCategory: 'Translator',
    role: 'Language Translator',
    department: 'Language Services',
    location: 'Pakistan',
    startMonthYear: 'August 2024',
    consentConfirmed: true,
  },
  {
    publicName: 'Farhan Nadeem',
    avatarInitials: 'FN',
    jobCategory: 'Account Handling',
    role: 'Account Handler',
    department: 'Digital Services',
    location: 'Pakistan',
    startMonthYear: 'October 2024',
    consentConfirmed: true,
  },
  {
    publicName: 'Tanveer Mahmood',
    avatarInitials: 'TM',
    jobCategory: 'Assignment Writing',
    role: 'Academic Content Writer',
    department: 'Writing',
    location: 'Pakistan',
    startMonthYear: 'February 2025',
    consentConfirmed: true,
  },
  {
    publicName: 'Hina Liaquat',
    avatarInitials: 'HL',
    jobCategory: 'Virtual Assistant',
    role: 'Virtual Assistant',
    department: 'Administration',
    location: 'Pakistan',
    startMonthYear: 'December 2024',
    consentConfirmed: true,
  },
  {
    publicName: 'Kashif Waqar',
    avatarInitials: 'KW',
    jobCategory: 'Cyber Security',
    role: 'Cyber Security Analyst',
    department: 'Technology',
    location: 'Pakistan',
    startMonthYear: 'July 2024',
    consentConfirmed: true,
  },
  {
    publicName: 'Engr. Muhammad Ali Hassan Khan',
    avatarInitials: 'MK',
    jobCategory: 'Project Management',
    role: 'Project Management Associate',
    department: 'Operations',
    location: 'Pakistan',
    startMonthYear: 'October 2023',
    consentConfirmed: true,
  },
  {
    publicName: 'Daniyal Qureshi',
    avatarInitials: 'DQ',
    jobCategory: 'Software Development',
    role: 'Software Developer',
    department: 'Technology',
    location: 'Pakistan',
    startMonthYear: 'June 2024',
    consentConfirmed: true,
  },
] as const satisfies readonly WorkingProfessional[]
