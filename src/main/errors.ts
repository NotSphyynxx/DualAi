/** Thrown by stubs whose real implementation is planned for a later session. */
export class NotImplementedError extends Error {
  constructor(feature: string) {
    super(`Not implemented yet: ${feature}`);
    this.name = 'NotImplementedError';
  }
}
