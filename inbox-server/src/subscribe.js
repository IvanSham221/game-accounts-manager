require('dotenv').config();
const avito = require('./avito');
const { avitoWebhookUrl } = require('./webhook-auth');

async function main() {
  const url = process.argv[2] || avitoWebhookUrl();
  console.log('Subscribe webhook:', url);
  const result = await avito.subscribeWebhook(url);
  console.log('OK', result);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
