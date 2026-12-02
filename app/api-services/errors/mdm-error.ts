export class MdmError extends Error {
  constructor(
    readonly errorCode: string,
    message: string,
    readonly status = 400,
    readonly field?: string,
    readonly extras?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "MdmError";
  }

  /** Router and logs read `code`; the constructor argument is `errorCode`. */
  get code() {
    return this.errorCode;
  }

  toJson() {
    return {
      code: this.errorCode,
      message: this.message,
      ...(this.field ? { field: this.field } : {}),
      ...(this.extras ?? {}),
    };
  }
}
