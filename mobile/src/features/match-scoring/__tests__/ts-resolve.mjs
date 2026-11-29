// Test-only: lets Node load the app's extensionless TypeScript imports ('./teams' → './teams.ts').
import { register } from 'node:module';

register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    try { return await next(specifier, context); }
    catch (err) {
      if (!specifier.startsWith('.') || /\\.[cm]?[jt]sx?$/.test(specifier)) throw err;
      return next(specifier + '.ts', context);
    }
  }
`));
