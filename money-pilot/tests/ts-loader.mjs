// Lets Node run the app's plain TypeScript services directly: imports
// written without an extension ("./recurring") are resolved to the .ts file.
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Phone-only modules the services import, swapped for test stand-ins.
const STUBS = {
  "@react-native-async-storage/async-storage": new URL("./stubs/async-storage.mjs", import.meta.url).href,
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (STUBS[specifier]) return { url: STUBS[specifier], shortCircuit: true };
    if (specifier.startsWith(".") && !/\.[a-z]+$/.test(specifier)) {
      const candidate = new URL(specifier + ".ts", context.parentURL);
      if (existsSync(fileURLToPath(candidate))) {
        return nextResolve(candidate.href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});
