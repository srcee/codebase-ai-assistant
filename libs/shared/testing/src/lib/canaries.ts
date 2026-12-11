/** Fixed, recognisable strings that must never appear in responses, errors, or logs. */
export const CANARY_SECRET = 'canary-secret-do-not-leak';
export const CANARY_DB_PASSWORD = 'canary-db-password-do-not-leak';

/** Content of a private (`local`) source; it must never reach an external client, a log, or a response. */
export const CANARY_LOCAL_SOURCE = 'canary-local-source-do-not-leak';
/** Content of a shareable source; it may be returned to an external client but never logged. */
export const CANARY_SHAREABLE_SOURCE = 'canary-shareable-source-do-not-log';
