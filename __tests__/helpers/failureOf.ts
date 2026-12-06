/**
 * The error a promise rejects with, as a value a test awaits and checks. A promise that resolves instead fails the test, with a clear message.
 * Use it when the test must start watching for the rejection before it moves timers or cancels the work.
 */
export const failureOf = (promise: Promise<unknown>): Promise<Error> => promise.then(
  () => { throw new Error('expected the promise to reject, but it resolved'); },
  (error: Error) => error,
);
