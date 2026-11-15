export interface ApiSuccessResponse<T> {
  data: T;
  meta: { requestId: string; timestamp: string };
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details: Array<{ field?: string; message: string }>;
    requestId: string;
  };
}
