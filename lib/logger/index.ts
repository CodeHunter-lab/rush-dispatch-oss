export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  correlationId?: string;
  meta?: any;
  service: string;
  environment: string;
}

const SENSITIVE_KEY_REGEX = /(password|token|secret|key|apiKey|cdl|authorization|cookie|credential|gemini_api_key|postgres_prisma_url|stripe_secret_key)/i;

/**
 * Redacts passwords, connection strings, authorization tokens, and API credentials
 */
export function redactSensitiveData(data: any, depth = 0): any {
  if (depth > 8) return '[DEPTH_LIMIT]';
  if (data === null || data === undefined) return data;

  if (typeof data === 'string') {
    // Redact connection string passwords: e.g. postgresql://user:password@host
    let sanitized = data.replace(
      /(postgres(?:ql)?:\/\/[^:]+:)([^@]+)(@)/gi,
      '$1[REDACTED]$3'
    );
    // Redact Bearer tokens
    sanitized = sanitized.replace(/(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, '$1[REDACTED]');
    return sanitized;
  }

  if (typeof data === 'number' || typeof data === 'boolean') {
    return data;
  }

  if (Array.isArray(data)) {
    return data.map((item) => redactSensitiveData(item, depth + 1));
  }

  if (typeof data === 'object') {
    const redactedObj: Record<string, any> = {};
    for (const [key, val] of Object.entries(data)) {
      if (SENSITIVE_KEY_REGEX.test(key)) {
        redactedObj[key] = '[REDACTED]';
      } else {
        redactedObj[key] = redactSensitiveData(val, depth + 1);
      }
    }
    return redactedObj;
  }

  return data;
}

export class StructuredLogger {
  private service = 'rush-dispatch';
  private environment = process.env.NODE_ENV || 'development';
  private correlationId?: string;

  constructor(correlationId?: string) {
    this.correlationId = correlationId;
  }

  withCorrelationId(id: string): StructuredLogger {
    return new StructuredLogger(id);
  }

  private output(level: LogLevel, message: string, meta?: any) {
    const entry: StructuredLogEntry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      service: this.service,
      environment: this.environment,
    };

    if (this.correlationId) {
      entry.correlationId = this.correlationId;
    }

    if (meta !== undefined) {
      entry.meta = redactSensitiveData(meta);
    }

    const json = JSON.stringify(entry);

    switch (level) {
      case 'error':
        console.error(json);
        break;
      case 'warn':
        console.warn(json);
        break;
      case 'debug':
        if (this.environment !== 'production') {
          console.debug(json);
        }
        break;
      case 'info':
      default:
        console.log(json);
        break;
    }
  }

  info(message: string, meta?: any) {
    this.output('info', message, meta);
  }

  warn(message: string, meta?: any) {
    this.output('warn', message, meta);
  }

  error(message: string, meta?: any) {
    this.output('error', message, meta);
  }

  debug(message: string, meta?: any) {
    this.output('debug', message, meta);
  }
}

export const logger = new StructuredLogger();
