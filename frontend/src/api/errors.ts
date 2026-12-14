export class ApiError extends Error {
  status: number;
  passwordRequired?: boolean;
  constructor(message: string, status: number, passwordRequired = false) {
    super(message);
    this.status = status;
    this.passwordRequired = passwordRequired;
  }
}
