import {
  ClientErrorStatusCode,
  ContentfulStatusCode,
  ServerErrorStatusCode,
} from "../http/http-status.js";

export type ErrorMeta = {
  statusCode: ClientErrorStatusCode | ServerErrorStatusCode;
  responseMessage: string;
};

export function resultToErrorResponse<E extends string, S extends number>(
  error: E,
  errorMap: Record<E, { statusCode: S; responseMessage: string }>,
) {
  const meta = errorMap[error];

  return {
    status: meta.statusCode,
    body: {
      success: false as const,
      code: error,
      message: meta.responseMessage,
      type: "domain",
    },
  };
}

export function resultToSuccessResponse<T, S extends number>(
  data: T,
  status: S,
) {
  return {
    status,
    body: {
      success: true as const,
      data,
    },
  };
}
