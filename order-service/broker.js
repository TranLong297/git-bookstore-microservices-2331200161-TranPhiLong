import amqplib from 'amqplib';

let connection = null;
let channel = null;
let connecting = null;

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function connectToBroker() {
  if (channel) return channel;
  if (connecting) return connecting;

  connecting = (async () => {
    const url = process.env.RABBITMQ_URL || 'amqp://message-broker:5672';
    let lastError;

    for (let attempt = 1; attempt <= 12; attempt += 1) {
      try {
        connection = await amqplib.connect(url);
        channel = await connection.createChannel();

        connection.on('close', () => {
          channel = null;
          connection = null;
          console.warn('RabbitMQ connection closed');
        });
        connection.on('error', err => {
          console.error('RabbitMQ connection error:', err.message);
        });

        console.log('Connected to RabbitMQ');
        return channel;
      } catch (err) {
        lastError = err;
        console.warn(`RabbitMQ connection attempt ${attempt}/12 failed: ${err.message}`);
        await delay(2000);
      }
    }

    throw lastError || new Error('Unable to connect to RabbitMQ');
  })();

  try {
    return await connecting;
  } finally {
    connecting = null;
  }
}

export async function publishMessage(queue, message) {
  const ch = channel || await connectToBroker();
  await ch.assertQueue(queue, { durable: true });

  const body = typeof message === 'string' ? message : JSON.stringify(message);
  const sent = ch.sendToQueue(queue, Buffer.from(body), { persistent: true });
  if (!sent) {
    await new Promise(resolve => ch.once('drain', resolve));
  }
}

export default { connectToBroker, publishMessage };
