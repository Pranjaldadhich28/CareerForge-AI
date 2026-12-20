export type AnalysisStatus = 'pending' | 'processing' | 'done' | 'failed';

export interface ResumeSummary {
  id: number;
  original_filename: string;
  page_count: number;
  created_at: string;
}

export interface ResumeDetail extends ResumeSummary {
  extracted_text: string;
}

export interface AnalysisKeywords {
  present: string[];
  missing: string[];
}

export interface AnalysisSuggestion {
  section: string;
  issue: string;
  improvement: string;
}

export interface AnalysisResult {
  alignment_score: number;
  matched_skills: string[];
  missing_skills: string[];
  keywords: AnalysisKeywords;
  suggestions: AnalysisSuggestion[];
  summary: string;
}

export interface AnalysisAccepted {
  id: number;
  status: AnalysisStatus;
  resume_id: number;
  resume_filename: string;
  created_at: string;
}

export interface AnalysisSummary {
  id: number;
  status: AnalysisStatus;
  resume_filename: string;
  alignment_score: number | null;
  error_code: string;
  created_at: string;
  updated_at: string;
}

export interface AnalysisDetail {
  id: number;
  status: AnalysisStatus;
  resume_id: number;
  resume_filename: string;
  job_description: string;
  alignment_score: number | null;
  result: AnalysisResult | null;
  model_name: string | null;
  error_code: string;
  created_at: string;
  updated_at: string;
}

export interface CreateAnalysisPayload {
  resume_id: number;
  job_description: string;
}
