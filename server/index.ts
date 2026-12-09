import 'dotenv/config';
import { createApp } from './app.js';

async function main() {
  const { app, config } = await createApp();

  app.listen(config.port, () => {
    console.log(`FisioGestão API rodando em http://localhost:${config.port}`);
  });
}

main().catch((err) => {
  console.error('Erro ao iniciar servidor:', err);
  process.exit(1);
});