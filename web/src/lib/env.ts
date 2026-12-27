import 'server-only';
import { SIGN_SPEAK_API_BASE } from './config';

/** `batchKey` starts, reads and cancels batch jobs: a job is known only to the key that started it. */
export type ServerEnv = { apiKey: string; batchKey: string; apiBase: string };
export type EnvSource = Record<string, string | undefined>;

export const REQUIRED_SERVER_ENV = ['SIGN_SPEAK_API_KEY', 'BLOB_READ_WRITE_TOKEN', 'CRON_SECRET'] as const;

/** Missing or wrong configuration. Carries the variable's name, never its value. */
export class EnvError extends Error {
  readonly variable: string;
  constructor(variable: string, message = `${variable} is missing or invalid`) {
    super(message);
    this.name = 'EnvError';
    this.variable = variable;
  }
}

/** The value without the space or line break that pasting or piping can leave around it. Undefined when nothing is left. */
export const envText = (source: EnvSource, name: string) => source[name]?.trim() || undefined;
const isSecretKey = (v: string | undefined): v is string => v !== undefined && v.startsWith('s8k_sk_');

export function getServerEnv(source: EnvSource = process.env): ServerEnv {
  const apiKey = envText(source, 'SIGN_SPEAK_API_KEY');
  if (!isSecretKey(apiKey)) {
    throw new EnvError('SIGN_SPEAK_API_KEY', 'SIGN_SPEAK_API_KEY is missing or is not a secret key (s8k_sk_...)');
  }
  const batchKey = envText(source, 'SIGN_SPEAK_BATCH_API_KEY') ?? apiKey;
  if (!isSecretKey(batchKey)) throw new EnvError('SIGN_SPEAK_BATCH_API_KEY');
  return { apiKey, batchKey, apiBase: SIGN_SPEAK_API_BASE };
}

/** Names of the variables that are unset, blank or, for the API keys, not a secret key. Safe to log. */
export function missingServerEnv(source: EnvSource = process.env): string[] {
  const names: string[] = REQUIRED_SERVER_ENV.filter((name) =>
    name === 'SIGN_SPEAK_API_KEY' ? !isSecretKey(envText(source, name)) : !envText(source, name));
  const batchKey = envText(source, 'SIGN_SPEAK_BATCH_API_KEY');
  return batchKey === undefined || isSecretKey(batchKey) ? names : [...names, 'SIGN_SPEAK_BATCH_API_KEY'];
}
