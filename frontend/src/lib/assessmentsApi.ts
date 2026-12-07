import { API_BASE_URL, getAccessToken, setTokens } from './api';

export type AssessmentStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED';
export type SubmissionStatus = 'DRAFT' | 'SUBMITTED' | 'RETURNED' | 'GRADED';
export interface ApiAssessment { id:string; lesson_session:string; lesson_session_title:string; teacher:string; teacher_name:string; subject_name:string; classroom_name:string; classroom_id:string; academic_year_id:string; academic_year_name:string; term_id:string; term_name:string; topic:string; title:string; description:string; assessment_type:string; status:AssessmentStatus; due_date:string|null; maximum_score:string|null; allow_resubmission:boolean; assignment_file:string|null; rubric?:ApiRubric|null; created_at:string; updated_at:string; }
export interface ApiRubricCriterion { id:string; title:string; description:string; maximum_score:string; sequence:number; }
export interface ApiRubric { id:string; title:string; description:string; criteria:ApiRubricCriterion[]; }
export type AssessmentQuestionType = 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'SHORT_ANSWER' | 'LONG_ANSWER' | 'FILE_UPLOAD';
export interface ApiSection { id:string; assessment:string; title:string; instructions:string; sequence:number; }
export interface ApiQuestion { id:string; assessment:string; section:string|null; section_title:string|null; prompt:string; question_type:AssessmentQuestionType; options:string[]; points:string; sequence:number; }\nexport interface ApiQuestionScore { id:string; submission:string; question:string; question_prompt:string; question_sequence:number; question_points:string; score:string; feedback:string; marked_at:string; }
export interface ApiSubmission { id:string; assessment:string; assessment_title:string; assessment_type:string; assessment_due_date:string|null; assessment_status:string; enrollment:string; student_name:string; admission_number:string; assessment_topic:string; subject_name:string; classroom_name:string; academic_year_name:string; term_name:string; submitted_at:string|null; submission_text:string; submission_file:string|null; submission_url:string; answers:Record<string,number|string>; auto_score:string|null; auto_graded:boolean; status:SubmissionStatus; is_late:boolean; teacher_notes:string; submitted_by:string; created_at:string; updated_at:string; }
export interface ApiEvaluation { id:string; submission:string; student_name:string; total_score:string|null; percentage:string|null; narrative_feedback:string; published:boolean; published_at:string|null; criterion_scores:ApiCriterionScore[]; question_scores:ApiQuestionScore[]; competency_evaluations:unknown[]; }
export interface ApiCriterionScore { id:string; evaluation:string; criterion:string; criterion_title:string; criterion_maximum_score:string; score:string|null; feedback:string; }
interface Paginated<T>{results:T[];count:number;next:string|null;previous:string|null;}

async function refreshAccessToken() {
  const refresh = localStorage.getItem('key_refresh_token');
  if (!refresh) return null;
  const response = await fetch(`${API_BASE_URL}/auth/token/refresh/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ refresh }),
  });
  if (!response.ok) return null;
  const data = await response.json().catch(() => ({} as { access?: string; refresh?: string }));
  if (!data.access) return null;
  setTokens(data.access, data.refresh);
  return data.access;
}

async function request<T>(path:string,init:RequestInit={},retry=true):Promise<T>{
  const headers=new Headers(init.headers);
  headers.set('Accept','application/json');
  if(init.body && !(init.body instanceof FormData) && !headers.has('Content-Type'))headers.set('Content-Type','application/json');
  const token=getAccessToken();
  if(token)headers.set('Authorization',`Bearer ${token}`);
  const response=await fetch(`${API_BASE_URL}${path}`,{...init,headers});
  if(response.status===401&&retry){
    const refreshed=await refreshAccessToken();
    if(refreshed)return request<T>(path,init,false);
  }
  if(!response.ok){const detail=await response.text().catch(()=>'');let message=detail;try{const parsed=JSON.parse(detail);message=Object.entries(parsed).map(([k,v])=>`${k}: ${Array.isArray(v)?v.join(', '):String(v)}`).join(' ');}catch{}throw new Error(message||`Assessment API request failed (${response.status})`)}
  if(response.status===204)return undefined as T;
  return response.json() as Promise<T>
}
function list<T>(path:string){return request<Paginated<T>|T[]>(path).then(d=>Array.isArray(d)?d:d.results)}
export const listAssessments=(p:{status?:string;lessonSession?:string}={})=>{const q=new URLSearchParams();if(p.status)q.set('status',p.status);if(p.lessonSession)q.set('lesson_session',p.lessonSession);return list<ApiAssessment>(`/assessments/${q.toString()?`?${q}`:''}`)};
export const createAssessment=(p:Record<string,unknown>|FormData)=>request<ApiAssessment>('/assessments/',{method:'POST',body:p instanceof FormData?p:JSON.stringify(p)});
export const updateAssessment=(id:string,p:Record<string,unknown>|FormData)=>request<ApiAssessment>(`/assessments/${id}/`,{method:'PATCH',body:p instanceof FormData?p:JSON.stringify(p)});
export const listSubmissions=(assessment?:string)=>list<ApiSubmission>(`/submissions/${assessment?`?assessment=${encodeURIComponent(assessment)}`:''}`);
export const requestSubmission=(p:Record<string,unknown>|FormData)=>request<ApiSubmission>('/submissions/',{method:'POST',body:p instanceof FormData?p:JSON.stringify(p)});
export const updateSubmission=(id:string,p:Record<string,unknown>|FormData)=>request<ApiSubmission>(`/submissions/${id}/`,{method:'PATCH',body:p instanceof FormData?p:JSON.stringify(p)});
export const createEvaluation=(p:Record<string,unknown>)=>request<ApiEvaluation>('/evaluations/',{method:'POST',body:JSON.stringify(p)});
export const updateEvaluation=(id:string,p:Record<string,unknown>)=>request<ApiEvaluation>(`/evaluations/${id}/`,{method:'PATCH',body:JSON.stringify(p)});
export const listEvaluations=(submission?:string)=>list<ApiEvaluation>(`/evaluations/${submission?`?submission=${encodeURIComponent(submission)}`:''}`);
export const createCriterionScore=(p:Record<string,unknown>)=>request<ApiCriterionScore>('/criterion-scores/',{method:'POST',body:JSON.stringify(p)});
export const updateCriterionScore=(id:string,p:Record<string,unknown>)=>request<ApiCriterionScore>(`/criterion-scores/${id}/`,{method:'PATCH',body:JSON.stringify(p)});
export const publishEvaluation=(id:string)=>request<ApiEvaluation>(`/evaluations/${id}/publish/`,{method:'POST'});
export const createRubric=(p:Record<string,unknown>)=>request<ApiRubric>('/rubrics/',{method:'POST',body:JSON.stringify(p)});
export const createRubricCriterion=(p:Record<string,unknown>)=>request<ApiRubricCriterion>('/rubric-criteria/',{method:'POST',body:JSON.stringify(p)});

export const listAssessmentQuestions=(assessment:string)=>list<ApiQuestion>(`/assessment-questions/?assessment=${encodeURIComponent(assessment)}`);
export const listAssessmentSections=(assessment:string)=>list<ApiSection>(`/assessment-sections/?assessment=${encodeURIComponent(assessment)}`);
export const listQuestionScores=(submission:string)=>list<ApiQuestionScore>(`/assessment-question-scores/?submission=${encodeURIComponent(submission)}`);
export const createQuestionScore=(p:Record<string,unknown>)=>request<ApiQuestionScore>('/assessment-question-scores/',{method:'POST',body:JSON.stringify(p)});
export const updateQuestionScore=(id:string,p:Record<string,unknown>)=>request<ApiQuestionScore>(`/assessment-question-scores/${id}/`,{method:'PATCH',body:JSON.stringify(p)});
export const createAssessmentSection=(p:Record<string,unknown>)=>request<ApiSection>('/assessment-sections/',{method:'POST',body:JSON.stringify(p)});
export const createAssessmentQuestion=(p:Record<string,unknown>)=>request<ApiQuestion>('/assessment-questions/',{method:'POST',body:JSON.stringify(p)});
