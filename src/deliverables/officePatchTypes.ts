export type OfficePatchErrorCode = 'bad-input' | 'malformed' | 'unsupported' | 'no-match' | 'ambiguous' | 'oversize' | 'wrong-kind';

export class OfficePatchError extends Error {
  code: OfficePatchErrorCode;
  constructor(code: OfficePatchErrorCode, message: string) {
    super(message);
    this.name = 'OfficePatchError';
    this.code = code;
  }
}
