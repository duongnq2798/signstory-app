export class SignSpeakError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  constructor(status: number, code: string, message: string, requestId?: string) {
    super(message);
    this.name = 'SignSpeakError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

type Obj = Record<string, unknown>;
const asObj = (v: unknown): Obj => (typeof v === 'object' && v !== null ? (v as Obj) : {});

export async function toSignSpeakError(res: Response): Promise<SignSpeakError> {
  const body = asObj(await res.json().catch(() => null));
  const err = asObj(body.error);
  return new SignSpeakError(
    res.status,
    typeof err.code === 'string' ? err.code : 'upstream_error',
    typeof err.message === 'string' ? err.message : `Sign-Speak returned ${res.status}`,
    typeof body.request_id === 'string' ? body.request_id : undefined,
  );
}
