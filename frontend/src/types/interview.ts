export type InterviewRoundType = 'hr' | 'technical' | 'project' | 'coding_approach';

export type InterviewStatus =
  'generating' | 'in_progress' | 'evaluating' | 'completed' | 'failed';

export interface InterviewQuestion {
  order: number;
  text: string;
  answer_text: string;
  answered_at: string | null;
  skipped: boolean;
}

export interface InterviewQuestionFeedback {
  order: number;
  score: number;
  correct_points: string[];
  missing_points: string[];
  incorrect_points: string[];
  sample_answer: string;
}

export interface PracticePlanItem {
  focus: string;
  action: string;
}

export interface InterviewFeedback {
  summary: string;
  questions: InterviewQuestionFeedback[];
  strengths: string[];
  improvement_areas: string[];
  practice_plan: PracticePlanItem[];
}

export interface InterviewAccepted {
  id: number;
  status: InterviewStatus;
  resume_id: number;
  round_type: InterviewRoundType;
  question_count: number;
  created_at: string;
}

export interface InterviewSummary {
  id: number;
  round_type: InterviewRoundType;
  status: InterviewStatus;
  overall_score: number | null;
  question_count: number;
  created_at: string;
}

export interface InterviewDetail {
  id: number;
  status: InterviewStatus;
  error_code: string;
  resume_id: number;
  resume_filename: string;
  round_type: InterviewRoundType;
  question_count: number;
  overall_score: number | null;
  feedback: InterviewFeedback | null;
  model_name: string | null;
  questions: InterviewQuestion[];
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface CreateInterviewPayload {
  resume_id: number;
  job_description: string;
  round_type: InterviewRoundType;
  question_count: number;
}

export interface SubmitAnswerPayload {
  question_order: number;
  answer_text: string;
  skipped: boolean;
}

export interface RoundTypeOption {
  value: InterviewRoundType;
  label: string;
  description: string;
}

export const ROUND_TYPE_OPTIONS: RoundTypeOption[] = [
  {
    value: 'hr',
    label: 'HR Round',
    description: 'Behavioral, motivation, teamwork, and role-interest questions.',
  },
  {
    value: 'technical',
    label: 'Technical Round',
    description: 'Conceptual and practical questions based on job description skills.',
  },
  {
    value: 'project',
    label: 'Project Deep Dive',
    description: 'Detailed questions grounded in projects listed on your resume.',
  },
  {
    value: 'coding_approach',
    label: 'Coding Approach',
    description: 'Problem-solving and design approach questions without typing code.',
  },
];

export function getRoundTypeLabel(roundType: InterviewRoundType): string {
  return (
    ROUND_TYPE_OPTIONS.find((option) => option.value === roundType)?.label ?? roundType
  );
}
