import { randomUUID } from 'node:crypto';
import { Injectable, NestMiddleware } from '@nestjs/common';

interface RequestWithId { headers: Record<string, string | string[] | undefined>; requestId?: string; }
interface ResponseWithHeader { setHeader(name: string, value: string): void; }

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(request: RequestWithId, response: ResponseWithHeader, next: () => void): void {
    const incoming = request.headers['x-request-id'];
    const requestId = typeof incoming === 'string' && /^[0-9a-f-]{36}$/i.test(incoming) ? incoming : randomUUID();
    request.requestId = requestId;
    response.setHeader('X-Request-Id', requestId);
    next();
  }
}
