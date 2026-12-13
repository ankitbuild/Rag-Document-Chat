import { createApp } from "./app.js";
import { connectDatabase } from "./config/db.js";
import { config, validateRuntimeConfig } from "./config/env.js";
import { ensureDirExists } from "./services/storage.js";

async function startServer() {
  validateRuntimeConfig();
  await ensureDirExists(config.uploadStorageDir);
  await connectDatabase();

  const app = createApp();
  app.listen(config.port, () => {
    console.log(`Express API gateway listening on http://localhost:${config.port}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start Express backend:", err.message);
  process.exit(1);
});
