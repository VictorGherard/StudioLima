import 'dotenv/config';
import { createApp } from './app.js';

function main() {
  const { app, config } = createApp();

  app.listen(config.port, () => {
    console.log(`FisioGestão API rodando em http://localhost:${config.port}`);
  });
}

try {
  main();
} catch (err) {
  console.error('Erro ao iniciar servidor:', err);
  process.exit(1);
}