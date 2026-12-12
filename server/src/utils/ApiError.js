// /**
//  * ApiError — throwable error with HTTP status code.
//  * Use inside controllers/services; asyncHandler will forward it to errorMiddleware.
//  */
// class ApiError extends Error {
//   constructor(statusCode, message) {
//     super(message);
//     this.statusCode = statusCode;
//     this.isOperational = true;
//     Error.captureStackTrace(this, this.constructor);
//   }
// }

// export default ApiError;





/**
 * ApiError — throwable error with HTTP status code.
 * Use inside controllers/services; asyncHandler will forward it to errorMiddleware.
 */
class ApiError extends Error {
  // `details` (optional) is sent to the client as `details` — e.g. per-field
  // validation problems. Never put secrets in it.
  constructor(statusCode, message, details = undefined) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
    if (details !== undefined) this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }
}

export default ApiError;
