import { apiRequest } from './client';
import type {
  AddVerificationDocumentPayload,
  RecordVerificationDecisionPayload,
  VerificationCaseDetail,
  VerificationCasesListResponse,
  VerificationSubjectType,
  VerificationSubmissionStatus,
} from './types';

export function getMyVerificationCase(): Promise<VerificationCaseDetail> {
  return apiRequest<VerificationCaseDetail>('/verification/my-case');
}

export function uploadVerificationDocument(
  payload: AddVerificationDocumentPayload,
): Promise<VerificationCaseDetail> {
  return apiRequest<VerificationCaseDetail>('/verification/my-case/documents', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function listVerificationCases(filters?: {
  status?: VerificationSubmissionStatus | '';
  subjectType?: VerificationSubjectType | '';
}): Promise<VerificationCasesListResponse> {
  const params = new URLSearchParams();
  if (filters?.status) params.set('status', filters.status);
  if (filters?.subjectType) params.set('subjectType', filters.subjectType);
  const qs = params.toString();
  return apiRequest<VerificationCasesListResponse>(
    qs ? `/verification/cases?${qs}` : '/verification/cases',
  );
}

export function getVerificationCase(id: string): Promise<VerificationCaseDetail> {
  return apiRequest<VerificationCaseDetail>(`/verification/cases/${id}`);
}

export function submitVerificationDecision(
  id: string,
  payload: RecordVerificationDecisionPayload,
): Promise<VerificationCaseDetail> {
  return apiRequest<VerificationCaseDetail>(`/verification/cases/${id}/decision`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
