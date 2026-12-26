/**
 * @module serverLogger
 * @description
 * Lightweight structured logger for the Express LAN host (`server.ts`).
 * Suppresses verbose informational logs during Vitest runs while preserving
 * explicit error visibility in production and development runtimes.
 */

const sanitizeLogText = (value: string): string => {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code === 0x0d || code === 0x0a || code === 0x09) {
      out += ' ';
    } else if (code >= 0x20 && code !== 0x7f) {
      out += value[i];
    }
  }
  return out;
};

const sanitizeLogArg = (arg: unknown): unknown => {
  if (typeof arg === 'string') return sanitizeLogText(arg);
  if (arg instanceof Error) return sanitizeLogText(`${arg.name}: ${arg.message}`);
  return arg;
};

const isTestEnv = (): boolean => Boolean(process.env.VITEST);

const formatPrefix = (level: 'INFO' | 'WARN' | 'ERROR'): string => {
  return `[${new Date().toISOString()}][${level}]`;
};

export const serverLogger = {
  info(message: string, ...args: unknown[]): void {
    if (isTestEnv()) return;
    console.log(`${formatPrefix('INFO')} ${sanitizeLogText(String(message))}`, ...args.map(sanitizeLogArg));
  },

  warn(message: string, ...args: unknown[]): void {
    if (isTestEnv()) return;
    console.warn(`${formatPrefix('WARN')} ${sanitizeLogText(String(message))}`, ...args.map(sanitizeLogArg));
  },

  error(message: string, ...args: unknown[]): void {
    if (isTestEnv()) return;
    console.error(`${formatPrefix('ERROR')} ${sanitizeLogText(String(message))}`, ...args.map(sanitizeLogArg));
  },
};
