import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';

interface RequestWithId { requestId?: string; }
interface ResponseWriter { status(code: number): ResponseWriter; json(body: unknown): void; }

@Catch()
export class AppExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<ResponseWriter>();
    const request = context.getRequest<RequestWithId>();
    const isHttp = exception instanceof HttpException;
    const status = isHttp ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const responseBody = isHttp ? exception.getResponse() : undefined;
    const message = typeof responseBody === 'object' && responseBody && 'message' in responseBody
      ? String((responseBody as { message: unknown }).message)
      : isHttp ? exception.message : 'An unexpected error occurred.';

    response.status(status).json({
      error: {
        code: isHttp ? `HTTP_${status}` : 'INTERNAL_ERROR',
        message,
        details: [],
        requestId: request.requestId ?? 'unknown',
      },
    });
  }
}
