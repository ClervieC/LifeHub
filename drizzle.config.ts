import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  // Modèle commun + tables des modules.
  schema: ['./src/core/db/schema.ts', './src/modules/friends/schema.ts'],
  out: './drizzle',
  dialect: 'sqlite',
  driver: 'expo',
});
