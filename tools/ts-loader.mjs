import { existsSync, statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, resolve as resolvePath } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

function isFile(filePath) {
  try {
    return existsSync(filePath) && statSync(filePath).isFile();
  } catch {
    return false;
  }
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    const parentURL = context.parentURL;
    if (
      !parentURL ||
      !parentURL.startsWith('file:') ||
      parentURL.includes('/node_modules/') ||
      parentURL.includes('\\node_modules\\')
    ) {
      return nextResolve(specifier, context);
    }

    if (specifier.startsWith('./') || specifier.startsWith('../')) {
      const parentDir = dirname(fileURLToPath(parentURL));
      const basePath = resolvePath(parentDir, specifier);

      if (!isFile(basePath)) {
        const candidates = [
          `${basePath}.ts`,
          `${basePath}.tsx`,
          `${basePath}.mts`,
          `${basePath}.js`,
          `${basePath}.mjs`,
          resolvePath(basePath, 'index.ts'),
          resolvePath(basePath, 'index.tsx'),
          resolvePath(basePath, 'index.js'),
        ];

        for (const candidate of candidates) {
          if (isFile(candidate)) {
            return nextResolve(pathToFileURL(candidate).href, context);
          }
        }
      }
    }

    return nextResolve(specifier, context);
  },
});
