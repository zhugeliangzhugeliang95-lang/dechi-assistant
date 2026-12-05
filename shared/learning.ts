export interface ProfileSignals {
  portrait: boolean
  activityPhoto: boolean
  outfitPieces: number
  hasName: boolean
  hasBio: boolean
  hasInterest: boolean
  hasConversationHook: boolean
  moments: number
}

export interface ProfileTask {
  title: string
  action: string
  check: string
  href: string
  ready: boolean
}
export interface PracticeCard {
  id: string
  title: string
  skill: string
  status: 'new' | 'active' | 'complete'
  completions: number
}
export interface LearningPlan {
  tasks: ProfileTask[]
  practices: PracticeCard[]
  next: { title: string; action: string; href: string }
}
export type PracticeAction = 'write' | 'wait' | 'end'
export type ReplyState = 'open' | 'busy' | 'silent' | 'declined' | 'noInvite'
export interface DraftFeedback {
  outcome: 'ready' | 'revise' | 'pause'
  title: string
  reason: string
  tryNext: string
}
export interface PracticePrompt {
  speaker: string
  line: string
  task: string
  hint: string
  example: string
}
export interface PracticeRecap {
  task: string
  revisions: number
  reminder: string
  complete: boolean
}
export interface PracticeView {
  recap: PracticeRecap[]
  track: PracticeCard
  version: string | null
  step: number
  total: number
  prompt: PracticePrompt | null
  last: { task: string; feedback: DraftFeedback; advanced: boolean } | null
}

export interface BioReview {
  checks: { title: string; found: boolean; suggestion: string }[]
  next: string
}
