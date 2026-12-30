import type { HttpError } from '@tf2-automatic/bot-data';
import { UnrecoverableError } from 'bullmq';
import { HttpException } from '@nestjs/common';
import { isAxiosError } from 'axios';

export function createErrorMessage(message: string, response: HttpError) {
  let errorMessage = `Upstream error: ${response.message ?? message}`;

  if (response.statusCode) {
    errorMessage += ` (HTTP ${response.statusCode})`;
  }

  return errorMessage;
}

export function extractErrorMessage(error: Error): HttpError {
  if (!error.message.startsWith('Upstream error: ')) {
    return {};
  }

  let message = error.message.substring(16);

  const match = message.match(/\(HTTP (\d+)\)/);
  let statusCode: number | undefined;
  if (match && match.index !== undefined) {
    statusCode = parseInt(match[1], 10);
    message = message.substring(0, match.index - 1);
  }

  return {
    message,
    statusCode,
  };
}

export class CustomUnrecoverableError extends UnrecoverableError {
  public readonly response: HttpError;

  constructor(message: string, response: HttpError) {
    super(createErrorMessage(message, response));
    this.response = response;
  }
}

export class CustomError extends Error {
  public readonly response: HttpError;

  constructor(message: string, response: HttpError) {
    super(createErrorMessage(message, response));
    this.response = response;
  }
}

export function errorToEvent(err: unknown): {
  error: string;
  response: HttpError | null;
  unrecoverable: boolean;
} {
  return {
    error: err instanceof Error ? err.message : 'Unknown error',
    response:
      err instanceof CustomError || err instanceof CustomUnrecoverableError
        ? err.response
        : null,
    unrecoverable: err instanceof UnrecoverableError,
  };
}

export class CustomHttpException extends HttpException {
  constructor(
    message: string,
    status: number,
    readonly retryable = false,
  ) {
    super(message, status);
  }
}

// Print errors that are not a known failure, their message alone hides the cause
export function printUnexpectedError(err: unknown): void {
  if (
    !isAxiosError(err) &&
    !(err instanceof HttpException) &&
    !(err instanceof CustomError) &&
    !(err instanceof UnrecoverableError)
  ) {
    console.error(err);
  }
}
