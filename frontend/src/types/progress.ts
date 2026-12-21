import type { InterviewRoundType } from './interview';

export interface ProgressSummary {
  interviews_completed: number;
  analyses_done: number;
  latest_interview_score: number | null;
  latest_alignment_score: number | null;
  interview_score_change: number | null;
}

export interface InterviewTrendPoint {
  id: number;
  round_type: InterviewRoundType;
  overall_score: number | null;
  question_count: number;
  completed_at: string | null;
}

export interface RoundProgressItem {
  round_type: InterviewRoundType;
  count: number;
  average_score: number;
  best_score: number;
  latest_score: number;
}

export interface InterviewTotals {
  completed: number;
  in_progress: number;
  failed: number;
}

export interface AnalysisTrendPoint {
  id: number;
  resume_filename: string;
  alignment_score: number | null;
  created_at: string | null;
}

export interface AnalysisTotals {
  done: number;
  failed: number;
}

export interface ProgressResponse {
  summary: ProgressSummary;
  interviews: {
    trend: InterviewTrendPoint[];
    by_round: RoundProgressItem[];
    recent_improvement_areas: string[];
    totals: InterviewTotals;
  };
  analyses: {
    trend: AnalysisTrendPoint[];
    totals: AnalysisTotals;
  };
}
