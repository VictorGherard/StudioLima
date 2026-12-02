import { createApp } from './app.js';

const { app, config } = createApp();

app.listen(config.port, () => {
  console.log(`FisioGestão API rodando em http://localhost:${config.port}`);
});
