/**
 * An error the client caused or can act on (bad input, not found, conflict). The error
 * handler sends its status and message as-is; plain Errors become a generic 500.
 */
export const httpError = (status, message) => Object.assign(new Error(message), { status });
