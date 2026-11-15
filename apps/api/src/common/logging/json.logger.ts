import { LoggerService } from '@nestjs/common';

type LogMetadata = Record<string, unknown>;

const redactedKeys = new Set([
  'authorization',
  'password',
  'token',
  'secret',
  'databaseUrl',
  'encryptedReserveAmount',
]);

function serializeError(error: Error): LogMetadata {
  return {
    name: error.name,
    message: error.message,
    stack: error.stack,
  };
}

function redact(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value instanceof Error) {
    return serializeError(value);
  }
  if (!value || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redact(item, seen));
  }

  return Object.fromEntries(
    Object.entries(value as LogMetadata).map(([key, item]) => [
      key,
      redactedKeys.has(key) ? '[REDACTED]' : redact(item, seen),
    ]),
  );
}

export class JsonLogger implements LoggerService {
  log(message: unknown, context?: string): void {
    this.write('info', message, context);
  }

  error(message: unknown, trace?: string, context?: string): void {
    if (message instanceof Error) {
      this.write(
        'error',
        {
          message: message.message,
          errorName: message.name,
          stack: trace ?? message.stack,
        },
        context,
      );
      return;
    }

    if (typeof message === 'object' && message !== null) {
      const serialized = redact(message) as LogMetadata;
      this.write(
        'error',
        {
          ...serialized,
          ...(trace ? { trace } : {}),
        },
        context,
      );
      return;
    }

    this.write('error', { message, ...(trace ? { trace } : {}) }, context);
  }

  warn(message: unknown, context?: string): void {
    this.write('warn', message, context);
  }

  debug?(message: unknown, context?: string): void {
    this.write('debug', message, context);
  }

  verbose?(message: unknown, context?: string): void {
    this.write('debug', message, context);
  }

  private write(level: string, message: unknown, context?: string): void {
    const payload =
      message instanceof Error
        ? serializeError(message)
        : typeof message === 'object' && message !== null
          ? (redact(message) as LogMetadata)
          : { message };

    const record = {
      timestamp: new Date().toISOString(),
      level,
      context,
      ...payload,
    };
    process.stdout.write(`${JSON.stringify(record)}\n`);
  }
}
